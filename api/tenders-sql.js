import pg from 'pg';

const { Pool } = pg;

const RAW_DATABASE_URL =
  process.env.DATABASE_URL ||
  process.env.SPRING_DATASOURCE_URL?.replace(/^jdbc:/, '') ||
  'postgresql://hospital_project_vdm_user:qvUVR9miapMAn3W7d89Uzb702bYzm1dm@dpg-dc9rppojo6nc739dj06g-a.oregon-postgres.render.com:5432/hospital_project_vdm';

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
let liveBillIntegritySchemaReady = false;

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

  // Permanent Patient Summary / Discharge Summary Reports Table
  await safeExec(
    db,
    `CREATE TABLE IF NOT EXISTS patient_summary_reports (
      id BIGSERIAL PRIMARY KEY,
      patient_id VARCHAR(128) UNIQUE NOT NULL,
      patient_name VARCHAR(255) DEFAULT '',
      age VARCHAR(64) DEFAULT '',
      gender VARCHAR(64) DEFAULT '',
      ward_name VARCHAR(128) DEFAULT '',
      case_type VARCHAR(128) DEFAULT '',
      mobile_no VARCHAR(128) DEFAULT '',
      mother_name VARCHAR(255) DEFAULT '',
      address TEXT DEFAULT '',
      admission_date VARCHAR(64) DEFAULT '',
      admission_time VARCHAR(64) DEFAULT '',
      discharge_type VARCHAR(128) DEFAULT 'Normal Discharge',
      discharge_date VARCHAR(64) DEFAULT '',
      discharge_time VARCHAR(64) DEFAULT '',
      condition_at_discharge VARCHAR(255) DEFAULT 'Stable / Improved',
      custom_condition TEXT DEFAULT '',
      clinical_summary TEXT DEFAULT '',
      saved_by VARCHAR(255) DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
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

    // 0. Server Online Current Date/Time in IST (Asia/Kolkata)
    const getIstServerDateInfo = () => {
      const now = new Date();
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).formatToParts(now);
      const get = (t) => parts.find((p) => p.type === t)?.value || '';
      const dd = get('day');
      const mm = get('month');
      const yyyy = get('year');
      const hh = get('hour');
      const min = get('minute');
      const ss = get('second');
      return {
        serverDateIst: `${dd}/${mm}/${yyyy}`,
        serverDateDashIst: `${dd}-${mm}-${yyyy}`,
        serverDateIso: `${yyyy}-${mm}-${dd}`,
        serverTimeIst: `${hh}:${min}:${ss}`,
        timezone: 'Asia/Kolkata',
        timestampIso: now.toISOString(),
      };
    };

    const parseDmyToSortNum = (dateStr) => {
      const s = String(dateStr || '').trim();
      const dmy = s.match(/^(\d{2})[-/.](\d{2})[-/.](\d{4})$/);
      if (dmy) return Number(`${dmy[3]}${dmy[2]}${dmy[1]}`);
      const ymd = s.match(/^(\d{4})[-/.](\d{2})[-/.](\d{2})$/);
      if (ymd) return Number(`${ymd[1]}${ymd[2]}${ymd[3]}`);
      return 0;
    };

    const derivePeriodFromToDates = (quotePeriod, fromStr = '', toStr = '') => {
      const fClean = String(fromStr || '').trim().replace(/-/g, '/');
      const tClean = String(toStr || '').trim().replace(/-/g, '/');
      if (parseDmyToSortNum(fClean) > 0 && parseDmyToSortNum(tClean) > 0) {
        return { fromDate: fClean, toDate: tClean };
      }
      const qp = String(quotePeriod || '').toLowerCase();
      if (qp.includes('q1') || qp.includes('april to june')) return { fromDate: '01/04/2026', toDate: '30/06/2026' };
      if (qp.includes('q2') || qp.includes('july to september')) return { fromDate: '01/07/2026', toDate: '30/09/2026' };
      if (qp.includes('q3') || qp.includes('october to december')) return { fromDate: '01/10/2026', toDate: '31/12/2026' };
      if (qp.includes('q4') || qp.includes('january to march')) return { fromDate: '01/01/2027', toDate: '31/03/2027' };
      if (qp.includes('h1') || qp.includes('april to september')) return { fromDate: '01/04/2026', toDate: '30/09/2026' };
      if (qp.includes('h2') || qp.includes('october to march')) return { fromDate: '01/10/2026', toDate: '31/03/2027' };
      return { fromDate: fClean || '01/04/2026', toDate: tClean || '31/03/2027' };
    };

    const computeQuotationStatusByDate = (fromDate, toDate, currentIso, dbStatus = '') => {
      const normalizedDb = String(dbStatus || '').trim().toUpperCase();
      if (normalizedDb === 'LAPSED_APPROVED') return 'LAPSED_APPROVED';
      const curNum = parseDmyToSortNum(currentIso);
      const fromNum = parseDmyToSortNum(fromDate);
      const toNum = parseDmyToSortNum(toDate);
      if (curNum > 0 && fromNum > 0 && curNum < fromNum) return 'UPCOMING';
      if (curNum > 0 && toNum > 0 && curNum > toNum) return 'LAPSED_PENDING';
      return 'LIVE';
    };

    if (route === 'server-time') {
      return res.status(200).json(getIstServerDateInfo());
    }

    // 0b. Atomic Lapsed Quotation Period Confirmation (`POST /api/tenders/workflow/confirm-lapsed`)
    if (route === 'confirm-lapsed' && req.method === 'POST') {
      const targetQuotePeriod = String(body.quotePeriod || body.quotationPeriod || '').trim();
      const targetRefNo = String(body.referenceNo || '').split(/\s+Dated:/i)[0].trim();
      const approvedBy = String(body.approvedBy || body.userName || 'Tender Assistant').trim();
      const ist = getIstServerDateInfo();

      if (!targetQuotePeriod && !targetRefNo) {
        return res.status(400).json({ success: false, error: 'quotePeriod or referenceNo is required' });
      }

      const txClient = await db.connect();
      try {
        await txClient.query('BEGIN');
        await safeExec(txClient, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS quotation_status VARCHAR(32) DEFAULT 'LIVE'`);
        await safeExec(txClient, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS quotation_from_date VARCHAR(20)`);
        await safeExec(txClient, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS quotation_to_date VARCHAR(20)`);
        await safeExec(txClient, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS lapsed_approved_by VARCHAR(120)`);
        await safeExec(txClient, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS lapsed_approved_at TIMESTAMPTZ`);
        await safeExec(txClient, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS lapsed_approved_date VARCHAR(20)`);
        await safeExec(txClient, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS lapsed_approved_time VARCHAR(20)`);

        const { fromDate, toDate } = derivePeriodFromToDates(targetQuotePeriod, body.fromDate, body.toDate);
        const updRes = targetRefNo
          ? await txClient.query(
              `UPDATE approved_rate_master
               SET quotation_status = 'LAPSED_APPROVED',
                   quotation_from_date = COALESCE(NULLIF(quotation_from_date, ''), $2),
                   quotation_to_date = COALESCE(NULLIF(quotation_to_date, ''), $3),
                   lapsed_approved_by = $4,
                   lapsed_approved_at = NOW(),
                   lapsed_approved_date = $5,
                   lapsed_approved_time = $6,
                   updated_at = NOW()
               WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1)
               RETURNING id`,
              [targetRefNo, fromDate, toDate, approvedBy, ist.serverDateIst, ist.serverTimeIst]
            )
          : await txClient.query(
              `UPDATE approved_rate_master
               SET quotation_status = 'LAPSED_APPROVED',
                   quotation_from_date = COALESCE(NULLIF(quotation_from_date, ''), $2),
                   quotation_to_date = COALESCE(NULLIF(quotation_to_date, ''), $3),
                   lapsed_approved_by = $4,
                   lapsed_approved_at = NOW(),
                   lapsed_approved_date = $5,
                   lapsed_approved_time = $6,
                   updated_at = NOW()
               WHERE LOWER(TRIM(COALESCE(quote_period, ''))) = LOWER(TRIM($1))
               RETURNING id`,
              [targetQuotePeriod, fromDate, toDate, approvedBy, ist.serverDateIst, ist.serverTimeIst]
            );

        await appendAuditRecord(txClient, {
          referenceNo: targetRefNo || targetQuotePeriod,
          userName: approvedBy,
          userRole: 'Tender Assistant',
          actionType: 'LAPSED_PERIOD_CONFIRMED',
          previousData: `Quotation Period: ${targetQuotePeriod} (LAPSED_PENDING)`,
          updatedData: `Status: LAPSED_APPROVED | Items Moved: ${updRes.rowCount} | Approved On: ${ist.serverDateIst} ${ist.serverTimeIst}`,
          remarks: `Tender Assistant confirmed YES to move expired Quotation Period (${fromDate} to ${toDate}) to Lapsed Price List`,
          status: 'LAPSED_APPROVED',
        });

        await txClient.query('COMMIT');
        return res.status(200).json({
          success: true,
          status: 'LAPSED_APPROVED',
          updatedCount: updRes.rowCount,
          lapsedApprovedBy: approvedBy,
          lapsedApprovedDate: ist.serverDateIst,
          lapsedApprovedTime: ist.serverTimeIst,
        });
      } catch (err) {
        await txClient.query('ROLLBACK').catch(() => {});
        return res.status(500).json({ success: false, error: err.message || 'Failed to confirm lapsed period' });
      } finally {
        txClient.release();
      }
    }

    // 0c. One-Time Backup + Re-Sort + Sequential Auto Drug Code Assignment (D0001, D0002...)
    if (route === 'resort-approved-rates' && req.method === 'POST') {
      const txClient = await db.connect();
      try {
        await txClient.query('BEGIN');
        await safeExec(txClient, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS auto_drug_code VARCHAR(32)`);
        await safeExec(txClient, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS tnmsc_drug_code VARCHAR(64)`);
        await safeExec(txClient, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS quotation_from_date VARCHAR(20)`);
        await safeExec(txClient, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS quotation_to_date VARCHAR(20)`);

        await txClient.query(`CREATE TABLE IF NOT EXISTS approved_rate_master_backup_20261212 AS TABLE approved_rate_master`);

        const dsQ = await txClient.query(`SELECT reference_no, quotation_period, period_from_date, period_to_date FROM quotation_date_settings`);
        const dsMap = new Map();
        for (const ds of dsQ.rows || []) {
          const rk = String(ds.reference_no || '').split(/\s+Dated:/i)[0].trim().toLowerCase();
          if (rk) dsMap.set(rk, derivePeriodFromToDates(ds.quotation_period, ds.period_from_date, ds.period_to_date));
        }

        const allRowsQ = await txClient.query(`SELECT * FROM approved_rate_master ORDER BY id ASC`);
        const sortedRows = [...allRowsQ.rows].sort((a, b) => {
          const aDs = dsMap.get(String(a.reference_no || '').toLowerCase()) || derivePeriodFromToDates(a.quote_period, a.quotation_from_date, a.quotation_to_date);
          const bDs = dsMap.get(String(b.reference_no || '').toLowerCase()) || derivePeriodFromToDates(b.quote_period, b.quotation_from_date, b.quotation_to_date);
          const diffDate = parseDmyToSortNum(aDs.fromDate) - parseDmyToSortNum(bDs.fromDate);
          if (diffDate !== 0) return diffDate;
          const diffName = String(a.item_name || '').localeCompare(String(b.item_name || ''), 'en', { sensitivity: 'base' });
          if (diffName !== 0) return diffName;
          const aTnmsc = String(a.tnmsc_drug_code || a.drug_code || '');
          const bTnmsc = String(b.tnmsc_drug_code || b.drug_code || '');
          const diffTnmsc = aTnmsc.localeCompare(bTnmsc, 'en', { numeric: true, sensitivity: 'base' });
          if (diffTnmsc !== 0) return diffTnmsc;
          const diffComp = String(a.company_name || '').localeCompare(String(b.company_name || ''), 'en', { sensitivity: 'base' });
          if (diffComp !== 0) return diffComp;
          return String(a.reference_no || '').localeCompare(String(b.reference_no || ''), 'en', { sensitivity: 'base' });
        });

        for (let i = 0; i < sortedRows.length; i += 1) {
          const row = sortedRows[i];
          const newAutoCode = `D${String(i + 1).padStart(4, '0')}`;
          const preservedTnmsc = String(row.tnmsc_drug_code || '').trim() || String(row.drug_code || '').trim() || String(i + 1).padStart(4, '0');
          const ds = dsMap.get(String(row.reference_no || '').toLowerCase()) || derivePeriodFromToDates(row.quote_period, row.quotation_from_date, row.quotation_to_date);
          await txClient.query(
            `UPDATE approved_rate_master
             SET auto_drug_code = $1,
                 tnmsc_drug_code = $2,
                 quotation_from_date = COALESCE(NULLIF(quotation_from_date, ''), $3),
                 quotation_to_date = COALESCE(NULLIF(quotation_to_date, ''), $4),
                 updated_at = NOW()
             WHERE id = $5`,
            [newAutoCode, preservedTnmsc, ds.fromDate, ds.toDate, row.id]
          );
        }

        await txClient.query('COMMIT');
        return res.status(200).json({
          success: true,
          backupTable: 'approved_rate_master_backup_20261212',
          totalResorted: sortedRows.length,
          firstCode: sortedRows.length > 0 ? 'D0001' : null,
          lastCode: sortedRows.length > 0 ? `D${String(sortedRows.length).padStart(4, '0')}` : null,
        });
      } catch (err) {
        await txClient.query('ROLLBACK').catch(() => {});
        return res.status(500).json({ success: false, error: err.message || 'Resort failed' });
      } finally {
        txClient.release();
      }
    }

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
                const cleanPermanentRef = `R.No:${paddedSerial}/Indent/${year}`;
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

    // 5. Workflow Transition & Atomic Forward to Assistant (Transaction-safe, Zero Partial Forwarding)
    if ((route === 'workflow-transition' || route === 'forward-to-assistant') && req.method === 'POST') {
      const reqId = String(req.query?.id || body.requirementId || '').trim();
      const origRef = String(body.originalRequirementRefNo || reqId).trim();
      const targetStage =
        route === 'forward-to-assistant'
          ? 'ASSISTANT_PENDING'
          : String(body.targetStage || 'PHARMACIST_PENDING').trim();

      const client = await db.connect();
      try {
        await client.query('BEGIN');

        const existingQ = await client.query(
          `SELECT * FROM etender_requirements
           WHERE requirement_id = $1
              OR original_requirement_ref_no = $2
              OR LOWER(SPLIT_PART(original_requirement_ref_no, ' Dated:', 1)) = LOWER(SPLIT_PART($2, ' Dated:', 1))
           LIMIT 1
           FOR UPDATE`,
          [reqId, origRef]
        );
        const existing = existingQ.rows[0] || null;
        const canonicalRef = String(existing?.original_requirement_ref_no || origRef || reqId).trim();

        const cpForwarded =
          targetStage === 'ASSISTANT_PENDING' ||
          targetStage === 'QUOTATION_CALL' ||
          targetStage === 'SUPERINTENDENT_PENDING' ||
          targetStage === 'JAO_PENDING' ||
          targetStage === 'APPROVED' ||
          Boolean(existing?.chief_pharmacist_forwarded);

        if (route === 'forward-to-assistant') {
          if (!existing) {
            await client.query('ROLLBACK');
            return res.status(404).json({
              success: false,
              error: `Reference ${canonicalRef} not found in database. Please Save & Lock first.`,
            });
          }
          if (Boolean(existing.chief_pharmacist_forwarded) && String(existing.workflow_status || '').toUpperCase() === 'ASSISTANT_PENDING') {
            await client.query('ROLLBACK');
            return res.status(409).json({
              success: false,
              error: `Reference ${canonicalRef} is already forwarded to Tender Assistant. Duplicate forwarding prevented.`,
            });
          }

          let rawItems = Array.isArray(body.items) && body.items.length > 0 ? body.items : null;
          if (!rawItems && existing.item_details_json) {
            try {
              rawItems = typeof existing.item_details_json === 'string'
                ? JSON.parse(existing.item_details_json)
                : existing.item_details_json;
            } catch {
              rawItems = [];
            }
          }
          rawItems = Array.isArray(rawItems) ? rawItems : [];

          // Deduplicate & keep only non-removed items for this single Reference Number
          const seenKeys = new Set();
          const nowIso = new Date().toISOString();
          const stampedItems = [];
          for (const it of rawItems) {
            if (!it || it.removedByPharmacist) continue;
            const dedupeKey = String(it.id || `${it.batchNo || ''}|${it.itemName || ''}`).trim().toLowerCase();
            if (dedupeKey && seenKeys.has(dedupeKey)) continue;
            if (dedupeKey) seenKeys.add(dedupeKey);
            stampedItems.push({
              ...it,
              cpSelected: true,
              verifiedByPharmacist: true,
              cpRowLocked: true,
              forwardStatus: 'FORWARDED',
              forwardedRefNo: canonicalRef,
              forwardedAt: nowIso,
            });
          }

          if (stampedItems.length === 0) {
            await client.query('ROLLBACK');
            return res.status(400).json({
              success: false,
              error: `No verified items found to forward for ${canonicalRef}. Partial or empty forwarding is not allowed.`,
            });
          }

          const itemsJsonStr = JSON.stringify(stampedItems);
          const recNote = body.remarks || body.pharmacistRecommendation || existing.pharmacist_recommendation || null;

          await client.query(
            `UPDATE etender_requirements
             SET workflow_status = 'ASSISTANT_PENDING',
                 chief_pharmacist_forwarded = TRUE,
                 item_details_json = $2,
                 pharmacist_recommendation = COALESCE($3, pharmacist_recommendation),
                 updated_at = NOW()
             WHERE id = $1`,
            [existing.id, itemsJsonStr, recNote]
          );

          await client.query(
            `UPDATE ward_medical_officer_requisitions
             SET workflow_status = 'ASSISTANT_PENDING',
                 forwarded_to_pharmacist = TRUE,
                 items_json = $2,
                 updated_at = NOW()
             WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER(SPLIT_PART($1, ' Dated:', 1))`,
            [canonicalRef, itemsJsonStr]
          );

          await appendAuditRecord(client, {
            referenceNo: canonicalRef,
            userName: body.forwardedByUser || 'Chief Pharmacist',
            userRole: 'Chief Pharmacist',
            actionType: 'CP_ATOMIC_FORWARD_TO_TA',
            previousData: `Status: ${existing.workflow_status || 'PHARMACIST_PENDING'}`,
            updatedData: `Status: ASSISTANT_PENDING | Forwarded Items: ${stampedItems.length}`,
            remarks: recNote || `All ${stampedItems.length} verified item(s) atomically forwarded under ${canonicalRef}`,
            status: 'Forwarded',
          });

          await client.query('COMMIT');
          return res.status(200).json({
            success: true,
            requirementId: reqId,
            referenceNo: canonicalRef,
            workflowStatus: 'ASSISTANT_PENDING',
            forwardedCount: stampedItems.length,
            items: stampedItems,
          });
        }

        if (existing) {
          await client.query(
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
          await client.query(
            `UPDATE ward_medical_officer_requisitions
             SET workflow_status = $2,
                 forwarded_to_pharmacist = TRUE,
                 updated_at = NOW()
             WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER(SPLIT_PART($1, ' Dated:', 1))`,
            [origRef, targetStage === 'QUOTATION_CALL' ? 'ASSISTANT_PENDING' : targetStage]
          );
        }

        await client.query('COMMIT');
        return res.status(200).json({ success: true, requirementId: reqId, workflowStatus: targetStage });
      } catch (txErr) {
        await client.query('ROLLBACK').catch(() => {});
        throw txErr;
      } finally {
        client.release();
      }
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
      defaultQuotePeriod = 'Q1 – April to June',
      queryClient = db,
      options = {}
    ) => {
      if (!Array.isArray(incomingItems) || incomingItems.length === 0) return 0;
      const forceReactivate = Boolean(options?.forceReactivate);

      if (forceReactivate && defaultRef) {
        const cleanDefaultRef = String(defaultRef).split(/\s+Dated:/i)[0].trim();
        await queryClient.query(
          `UPDATE etender_global_serial_registry
           SET status = 'APPROVED', updated_at = NOW()
           WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1)
             AND UPPER(COALESCE(status, '')) IN ('CANCELLED', 'REJECTED_DELETED')`,
          [cleanDefaultRef]
        );
      }

      // Load all CANCELLED / REJECTED_DELETED references so stale browser localStorage can NEVER resurrect deleted Approved Price List rows
      const cancelledRefs = new Set();
      try {
        const regQ = await queryClient.query(
          `SELECT reference_no FROM etender_global_serial_registry
           WHERE UPPER(COALESCE(status, '')) IN ('CANCELLED', 'REJECTED_DELETED')`
        );
        for (const row of regQ.rows) {
          const r = String(row.reference_no || '').split(/\s+Dated:/i)[0].trim().toLowerCase();
          if (r) cancelledRefs.add(r);
        }
      } catch {}

      const existingQ = await queryClient.query(`SELECT drug_code, item_name FROM approved_rate_master ORDER BY id ASC`);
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

      let upsertedCount = 0;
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
        if (cancelledRefs.has(refNo.toLowerCase())) continue;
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

        await queryClient.query(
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
        upsertedCount += 1;
      }
      return upsertedCount;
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
        const isApprovalAction = ['APPROVED', 'APPROVED_COMPARATIVE_STATEMENT'].includes(wfStatus.toUpperCase());

        const txClient = await db.connect();
        let approvedCount = 0;
        try {
          await txClient.query('BEGIN');

          // Database-Level Complete Lock Enforcement:
          // Prevent any modification to already Locked or Approved Comparative Statements unless explicit OTP unlock (`allowUnlock: true`)
          const existingTaQ = await txClient.query(
            `SELECT lock_status, workflow_status FROM tender_assistant_comparative_files WHERE LOWER(reference_no) = LOWER($1) LIMIT 1`,
            [refNo]
          );
          if (existingTaQ.rows.length > 0 && body.allowUnlock !== true) {
            const existingRow = existingTaQ.rows[0];
            const existingWf = String(existingRow.workflow_status || '').toUpperCase();
            if (
              Boolean(existingRow.lock_status) ||
              ['LOCKED_COMPARATIVE_STATEMENT', 'APPROVED', 'APPROVED_COMPARATIVE_STATEMENT'].includes(existingWf)
            ) {
              await txClient.query('ROLLBACK').catch(() => {});
              return res.status(403).json({
                success: false,
                locked: true,
                error: 'Record is permanently Locked / Approved in Database. Modifications are not permitted.',
              });
            }
          }

          await txClient.query(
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

          // If approved, atomically sync all approved items into approved_rate_master in the SAME transaction
          if (isApprovalAction) {
            const parsedItems = safeJsonParse(itemsJson, []);
            approvedCount = await upsertApprovedRateItemsIntoMaster(
              parsedItems,
              refNo,
              body.quotationPeriod || 'Q1 – April to June',
              txClient,
              { forceReactivate: true }
            );
          }

          await appendAuditRecord(txClient, {
            referenceNo: refNo,
            userName: body.savedBy || body.userName || 'Tender Assistant',
            userRole: body.userRole || 'Tender Assistant',
            actionType: body.action || 'Status Changes',
            previousData: 'Previous Stage',
            updatedData: `Workflow Stage: ${wfStatus}`,
            remarks: body.remarks || 'Updated by Tender Assistant',
            status: wfStatus || 'Updated',
          });

          await txClient.query('COMMIT');
        } catch (txErr) {
          await txClient.query('ROLLBACK').catch(() => {});
          console.error('TA File / Approval transaction rolled back:', txErr.message);
          return res.status(500).json({
            success: false,
            error: txErr.message || 'Database transaction failed and was rolled back',
          });
        } finally {
          txClient.release();
        }

        let approvedItems = [];
        if (isApprovalAction) {
          await safeExec(db, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS auto_drug_code VARCHAR(32)`);
          await safeExec(db, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS tnmsc_drug_code VARCHAR(64)`);
          const allQ = await db.query(
            `SELECT * FROM approved_rate_master
             WHERE LOWER(reference_no) NOT IN (
               SELECT LOWER(SPLIT_PART(reference_no, ' Dated:', 1))
               FROM etender_global_serial_registry
               WHERE UPPER(COALESCE(status, '')) IN ('CANCELLED', 'REJECTED_DELETED')
             )
             ORDER BY id ASC`
          );
          approvedItems = allQ.rows.map((r, idx) => ({
            id: r.id,
            slNo: idx + 1,
            autoDrugCode: String(r.auto_drug_code || '').trim() || `D${String(idx + 1).padStart(4, '0')}`,
            tnmscDrugCode: String(r.tnmsc_drug_code || '').trim() || String(r.drug_code || '').trim() || String(idx + 1).padStart(4, '0'),
            drugCode: String(r.tnmsc_drug_code || '').trim() || String(r.drug_code || '').trim() || String(idx + 1).padStart(4, '0'),
            itemName: r.item_name,
            unit: r.unit || 'No',
            approvedRate: Number(r.approved_rate),
            companyName: r.company_name,
            quotePeriod: r.quote_period,
            referenceNo: r.reference_no,
            category: r.category || 'MEDICINES',
            tenderMode: r.tender_mode || 'Manual Tender',
            createdAt: r.created_at,
            updatedAt: r.updated_at,
          }));
        }

        return res.status(200).json({
          success: true,
          referenceNo: refNo,
          approvedCount,
          items: approvedItems,
        });
      }
    }

    // 8. Approved Rate Master Database (`approved_rate_master`)
    if (route === 'approved-rates') {
      // Ensure separate permanent columns for Hospital Auto Drug Code (D0001+), Original TNMSC Drug Code & Lapsed Period Tracking
      await safeExec(db, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS auto_drug_code VARCHAR(32)`);
      await safeExec(db, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS tnmsc_drug_code VARCHAR(64)`);
      await safeExec(db, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS quotation_status VARCHAR(32) DEFAULT 'LIVE'`);
      await safeExec(db, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS quotation_from_date VARCHAR(20)`);
      await safeExec(db, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS quotation_to_date VARCHAR(20)`);
      await safeExec(db, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS lapsed_approved_by VARCHAR(120)`);
      await safeExec(db, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS lapsed_approved_at TIMESTAMPTZ`);
      await safeExec(db, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS lapsed_approved_date VARCHAR(20)`);
      await safeExec(db, `ALTER TABLE approved_rate_master ADD COLUMN IF NOT EXISTS lapsed_approved_time VARCHAR(20)`);

      const istNow = getIstServerDateInfo();
      const dateSettingsQ = await db
        .query(`SELECT reference_no, quotation_period, period_from_date, period_to_date FROM quotation_date_settings`)
        .catch(() => ({ rows: [] }));
      const refPeriodDatesMap = new Map();
      for (const ds of dateSettingsQ.rows || []) {
        const refK = String(ds.reference_no || '').split(/\s+Dated:/i)[0].trim().toLowerCase();
        if (refK) {
          refPeriodDatesMap.set(refK, derivePeriodFromToDates(ds.quotation_period, ds.period_from_date, ds.period_to_date));
        }
      }

      const sortApprovedMasterRows = (rows) => {
        return [...rows].sort((a, b) => {
          const aDates = refPeriodDatesMap.get(String(a.referenceNo || '').toLowerCase()) ||
            derivePeriodFromToDates(a.quotePeriod, a.quotationFromDate, a.quotationToDate);
          const bDates = refPeriodDatesMap.get(String(b.referenceNo || '').toLowerCase()) ||
            derivePeriodFromToDates(b.quotePeriod, b.quotationFromDate, b.quotationToDate);
          const diffDate = parseDmyToSortNum(aDates.fromDate) - parseDmyToSortNum(bDates.fromDate);
          if (diffDate !== 0) return diffDate;
          const diffName = String(a.itemName || '').localeCompare(String(b.itemName || ''), 'en', { sensitivity: 'base' });
          if (diffName !== 0) return diffName;
          const aCode = parseInt(String(a.autoDrugCode || a.drugCode || '0').replace(/\D/g, ''), 10) || 0;
          const bCode = parseInt(String(b.autoDrugCode || b.drugCode || '0').replace(/\D/g, ''), 10) || 0;
          return aCode - bCode;
        });
      };

      const formatApprovedRateRow = (r, idx) => {
        const autoCode = String(r.auto_drug_code || '').trim() || `D${String(idx + 1).padStart(4, '0')}`;
        const rawTnmsc = String(r.tnmsc_drug_code || '').trim() || String(r.drug_code || '').trim() || String(idx + 1).padStart(4, '0');
        const refK = String(r.reference_no || '').split(/\s+Dated:/i)[0].trim().toLowerCase();
        const dsDates = refPeriodDatesMap.get(refK);
        const { fromDate, toDate } = derivePeriodFromToDates(
          r.quote_period,
          r.quotation_from_date || dsDates?.fromDate,
          r.quotation_to_date || dsDates?.toDate
        );
        const computedStatus = computeQuotationStatusByDate(fromDate, toDate, istNow.serverDateIso, r.quotation_status);
        return {
          id: r.id,
          slNo: idx + 1,
          autoDrugCode: autoCode,
          tnmscDrugCode: rawTnmsc,
          drugCode: autoCode,
          itemName: r.item_name,
          unit: r.unit || 'No',
          approvedRate: Number(r.approved_rate),
          companyName: r.company_name,
          quotePeriod: r.quote_period,
          quotationFromDate: fromDate,
          quotationToDate: toDate,
          quotationStatus: computedStatus,
          lapsedApprovedBy: r.lapsed_approved_by || '',
          lapsedApprovedAt: r.lapsed_approved_at || null,
          lapsedApprovedDate: r.lapsed_approved_date || '',
          lapsedApprovedTime: r.lapsed_approved_time || '',
          serverDateIst: istNow.serverDateIst,
          referenceNo: r.reference_no,
          category: r.category || 'MEDICINES',
          tenderMode: r.tender_mode || 'Manual Tender',
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        };
      };

      if (req.method === 'GET') {
        // Auto-backfill any approved comparative files from tender_assistant_comparative_files
        try {
          const taQ = await db.query(
            `SELECT reference_no, quotation_period, items_json FROM tender_assistant_comparative_files WHERE UPPER(workflow_status) IN ('APPROVED', 'APPROVED_COMPARATIVE_STATEMENT')`
          );
          for (const tr of taQ.rows) {
            const tItems = safeJsonParse(tr.items_json, []);
            if (Array.isArray(tItems) && tItems.length > 0) {
              await upsertApprovedRateItemsIntoMaster(
                tItems,
                tr.reference_no,
                tr.quotation_period || 'Q1 – April to June',
                db,
                { forceReactivate: true }
              );
            }
          }
        } catch (backfillErr) {
          console.warn('Backfill from comparative files warning:', backfillErr.message);
        }

        const refFilter = String(req.query?.referenceNo || '').trim();
        const q = refFilter
          ? await db.query(
              `SELECT * FROM approved_rate_master
               WHERE LOWER(reference_no) = LOWER($1)
                 AND LOWER(reference_no) NOT IN (
                   SELECT LOWER(SPLIT_PART(reference_no, ' Dated:', 1))
                   FROM etender_global_serial_registry
                   WHERE UPPER(COALESCE(status, '')) IN ('CANCELLED', 'REJECTED_DELETED')
                 )
               ORDER BY id ASC`,
              [refFilter]
            )
          : await db.query(
              `SELECT * FROM approved_rate_master
               WHERE LOWER(reference_no) NOT IN (
                 SELECT LOWER(SPLIT_PART(reference_no, ' Dated:', 1))
                 FROM etender_global_serial_registry
                 WHERE UPPER(COALESCE(status, '')) IN ('CANCELLED', 'REJECTED_DELETED')
               )
               ORDER BY id ASC`
            );
        const formatted = sortApprovedMasterRows(q.rows.map(formatApprovedRateRow)).map((row, idx) => ({
          ...row,
          slNo: idx + 1,
        }));
        return res.status(200).json(formatted);
      }

      if (req.method === 'POST') {
        const incomingItems = Array.isArray(body.items) ? body.items : [];
        const defaultRef = String(body.referenceNo || '').split(/\s+Dated:/i)[0].trim();
        await upsertApprovedRateItemsIntoMaster(incomingItems, defaultRef, body.quotePeriod || 'Q1 – April to June');

        const allQ = await db.query(`SELECT * FROM approved_rate_master ORDER BY id ASC`);
        return res.status(200).json({
          success: true,
          items: allQ.rows.map(formatApprovedRateRow),
        });
      }

      if (req.method === 'DELETE') {
        const refToDelete = String(req.query?.referenceNo || body?.referenceNo || '').split(/\s+Dated:/i)[0].trim();
        if (!refToDelete) {
          return res.status(400).json({ success: false, error: 'referenceNo is required' });
        }
        const delAr = await db.query(
          `DELETE FROM approved_rate_master WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1) RETURNING id`,
          [refToDelete]
        );
        await safeExec(
          db,
          `DELETE FROM tender_assistant_comparative_files WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1)`,
          [refToDelete]
        );
        await safeExec(
          db,
          `DELETE FROM quotation_company_list WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1)`,
          [refToDelete]
        );
        // Ensure etender_global_serial_registry marks this reference CANCELLED (updating existing rows too!)
        const updReg = await db.query(
          `UPDATE etender_global_serial_registry
           SET status = 'CANCELLED', updated_at = NOW()
           WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1)`,
          [refToDelete]
        ).catch(() => ({ rowCount: 0 }));
        if (!updReg || !updReg.rowCount) {
          await safeExec(
            db,
            `INSERT INTO etender_global_serial_registry (reference_no, status, allocated_by, created_at, updated_at)
             VALUES ($1, 'CANCELLED', 'Authorised Officer', NOW(), NOW())
             ON CONFLICT (reference_no) DO UPDATE SET status = 'CANCELLED', updated_at = NOW()`,
            [refToDelete]
          );
        }
        return res.status(200).json({
          success: true,
          referenceNo: refToDelete,
          deletedCount: delAr.rowCount || 0,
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

    // 9B. Control B Dedicated Company List Lock Endpoint (`quotation_company_locks` — strictly isolated from Control A Comparative Statement / Dates)
    if (route === 'quotation-company-lock') {
      await db.query(`
        CREATE TABLE IF NOT EXISTS quotation_company_locks (
          reference_no TEXT PRIMARY KEY,
          company_list_locked BOOLEAN DEFAULT FALSE,
          updated_by TEXT,
          updated_at TIMESTAMPTZ DEFAULT NOW()
        )
      `);
      if (req.method === 'GET') {
        const refFilter = String(req.query?.referenceNo || '').split(/\s+Dated:/i)[0].trim();
        if (!refFilter) {
          const allQ = await db.query(`SELECT reference_no, company_list_locked, updated_by, updated_at FROM quotation_company_locks ORDER BY updated_at DESC LIMIT 500`);
          return res.status(200).json(
            allQ.rows.map((r) => ({
              referenceNo: r.reference_no,
              companyListLocked: Boolean(r.company_list_locked),
              updatedBy: r.updated_by || '',
              updatedAt: r.updated_at,
            }))
          );
        }
        const q = await db.query(
          `SELECT reference_no, company_list_locked, updated_by, updated_at FROM quotation_company_locks WHERE LOWER(reference_no) = LOWER($1) LIMIT 1`,
          [refFilter]
        );
        const row = q.rows[0] || null;
        return res.status(200).json({
          referenceNo: refFilter,
          companyListLocked: Boolean(row?.company_list_locked),
          updatedBy: row?.updated_by || '',
          updatedAt: row?.updated_at || null,
        });
      }
      if (req.method === 'POST') {
        const body = req.body || {};
        const refClean = String(body.referenceNo || '').split(/\s+Dated:/i)[0].trim();
        if (!refClean) return res.status(400).json({ error: 'referenceNo is required' });
        const lockedFlag = Boolean(body.companyListLocked);
        const updatedBy = String(body.updatedBy || 'Tender Assistant').trim();
        await db.query(
          `INSERT INTO quotation_company_locks (reference_no, company_list_locked, updated_by, updated_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (reference_no)
           DO UPDATE SET company_list_locked = EXCLUDED.company_list_locked, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
          [refClean, lockedFlag, updatedBy]
        );
        return res.status(200).json({
          ok: true,
          referenceNo: refClean,
          companyListLocked: lockedFlag,
          updatedBy,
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

      // Permanently DELETE from ALL 3 Dashboard DB tables AND Central SQL tables (DB + SQL cascade delete)
      await safeExec(
        db,
        `DELETE FROM ward_medical_officer_requisitions
         WHERE reference_no = $1
            OR LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($2)`,
        [refNo, cleanRef]
      );

      await safeExec(
        db,
        `DELETE FROM etender_requirements
         WHERE original_requirement_ref_no = $1
            OR LOWER(SPLIT_PART(original_requirement_ref_no, ' Dated:', 1)) = LOWER($2)
            OR requirement_id = $3`,
        [refNo, cleanRef, refId]
      );

      await safeExec(
        db,
        `DELETE FROM wmo_pdf_letters
         WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1)`,
        [cleanRef]
      );

      await safeExec(
        db,
        `DELETE FROM wmo_dashboard_db
         WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1) OR record_id = $2`,
        [cleanRef, refId]
      );

      await safeExec(
        db,
        `DELETE FROM chief_pharmacist_dashboard_db
         WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1) OR record_id = $2`,
        [cleanRef, refId]
      );

      await safeExec(
        db,
        `DELETE FROM tender_assistant_dashboard_db
         WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1) OR record_id = $2`,
        [cleanRef, refId]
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

      await safeExec(
        db,
        `DELETE FROM quotation_companies
         WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1)`,
        [cleanRef]
      );

      await safeExec(
        db,
        `DELETE FROM quotation_references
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
    // 13B. LIVE COMPLETE COMPANY MASTER (/api/companies-master-live)
    //      Direct PostgreSQL A-Z query for Dynamic Bulk Excel Template downloads
    // ---------------------------------------------------------
    if (route === 'companies-master-live') {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      const formatCanonCode = (rawCode, id) => {
        const numId = Number(id);
        if (rawCode && String(rawCode).trim() !== '') {
          const upper = String(rawCode).trim().toUpperCase();
          const stripped = upper.replace(/^(COMP-|C)0*/, '').replace(/^0+/, '');
          if (stripped && /^\d+$/.test(stripped)) return `C${stripped}`;
          return upper.startsWith('C') ? upper : `C${upper}`;
        }
        return (!isNaN(numId) && numId > 0) ? `C${numId}` : '';
      };

      const compRes = await db.query(`
        SELECT *
        FROM companies
        WHERE name IS NOT NULL AND TRIM(name) <> ''
        ORDER BY UPPER(TRIM(name)) ASC, id ASC
      `);
      const companies = compRes.rows.map((row) => {
        const idNum = Number(row.id);
        const companyCode = formatCanonCode(row.company_code || row.companyCode, idNum);
        return {
          id: idNum,
          companyId: idNum,
          originalId: idNum,
          name: String(row.name || '').trim().toUpperCase(),
          companyCode,
          code: companyCode,
          address: String(row.address || '').trim(),
          gstNumber: String(row.gst_number || row.gstNumber || '').trim(),
          phoneNumber: String(row.phone_number || row.phoneNumber || '').trim(),
          bankAccountNumber: String(row.bank_account_number || row.bankAccountNumber || '').trim(),
          ifscCode: String(row.ifsc_code || row.ifscCode || '').trim().toUpperCase(),
          bankName: String(row.bank_name || row.bankName || '').trim().toUpperCase(),
          emailId: String(row.email_id || row.emailId || '').trim().toLowerCase(),
        };
      });
      return res.status(200).json({
        success: true,
        total: companies.length,
        fetchedAt: new Date().toISOString(),
        companies,
      });
    }

    // ---------------------------------------------------------
    // 13C. BULK UPLOAD STAGING PERSISTENCE (/api/bulk-upload-staging)
    //      Zero-data-loss PostgreSQL staging for invalid & pending Excel records
    // ---------------------------------------------------------
    if (route === 'bulk-upload-staging') {
      await db.query(`
        CREATE TABLE IF NOT EXISTS bulk_upload_staging_records (
          record_id TEXT PRIMARY KEY,
          upload_batch_id TEXT NOT NULL,
          file_name TEXT NOT NULL,
          row_number INTEGER NOT NULL,
          status TEXT NOT NULL,
          original_data JSONB NOT NULL,
          current_data JSONB NOT NULL,
          validation_errors JSONB DEFAULT '[]'::jsonb,
          remarks TEXT DEFAULT '',
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);
      await safeExec(db, `CREATE INDEX IF NOT EXISTS idx_bulk_staging_batch ON bulk_upload_staging_records (upload_batch_id)`);
      await safeExec(db, `CREATE INDEX IF NOT EXISTS idx_bulk_staging_status ON bulk_upload_staging_records (status)`);

      if (req.method === 'GET') {
        let targetBatchId = req.query?.batchId || null;
        if (!targetBatchId) {
          const latestRes = await db.query(`
            SELECT upload_batch_id
            FROM bulk_upload_staging_records
            WHERE status IN ('INVALID_PENDING', 'VALID_READY', 'CORRECTED_READY')
            ORDER BY updated_at DESC
            LIMIT 1
          `);
          if (latestRes.rows.length > 0) targetBatchId = latestRes.rows[0].upload_batch_id;
        }
        if (!targetBatchId) {
          return res.status(200).json({ success: true, activeBatch: null, records: [] });
        }
        const rowsRes = await db.query(
          `SELECT record_id, upload_batch_id, file_name, row_number, status, original_data, current_data, validation_errors, remarks, created_at, updated_at
           FROM bulk_upload_staging_records
           WHERE upload_batch_id = $1 AND status <> 'CANCELLED'
           ORDER BY row_number ASC`,
          [targetBatchId]
        );
        const records = rowsRes.rows;
        return res.status(200).json({
          success: true,
          activeBatch: {
            uploadBatchId: targetBatchId,
            fileName: records[0]?.file_name || 'Pending_Bulk_Upload.xlsx',
            totalRecords: records.length,
            uploadedCount: records.filter(r => r.status === 'UPLOADED_SAVED').length,
            validReadyCount: records.filter(r => r.status === 'VALID_READY' || r.status === 'CORRECTED_READY').length,
            invalidPendingCount: records.filter(r => r.status === 'INVALID_PENDING').length,
          },
          records,
        });
      }

      if (req.method === 'POST') {
        const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
        const { action } = body;
        if (action === 'SAVE_BATCH') {
          const { uploadBatchId, fileName, records } = body;
          if (!uploadBatchId || !Array.isArray(records) || records.length === 0) {
            return res.status(400).json({ success: false, message: 'Missing uploadBatchId or records' });
          }
          for (const rec of records) {
            const recordId = rec.recordId || `${uploadBatchId}_R${rec.rowNumber}`;
            await db.query(
              `INSERT INTO bulk_upload_staging_records
                (record_id, upload_batch_id, file_name, row_number, status, original_data, current_data, validation_errors, remarks, updated_at)
               VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9, NOW())
               ON CONFLICT (record_id) DO UPDATE SET
                 status = EXCLUDED.status,
                 current_data = EXCLUDED.current_data,
                 validation_errors = EXCLUDED.validation_errors,
                 remarks = EXCLUDED.remarks,
                 updated_at = NOW()`,
              [
                recordId,
                uploadBatchId,
                fileName || 'Bulk_Upload.xlsx',
                Number(rec.rowNumber) || 1,
                rec.status || 'INVALID_PENDING',
                JSON.stringify(rec.originalData || rec.currentData || {}),
                JSON.stringify(rec.currentData || rec.originalData || {}),
                JSON.stringify(Array.isArray(rec.validationErrors) ? rec.validationErrors : []),
                String(rec.remarks || ''),
              ]
            );
          }
          return res.status(200).json({ success: true, savedCount: records.length, uploadBatchId });
        }
        if (action === 'MARK_UPLOADED') {
          const { uploadBatchId, recordIds } = body;
          if (!uploadBatchId || !Array.isArray(recordIds) || recordIds.length === 0) {
            return res.status(400).json({ success: false, message: 'Missing uploadBatchId or recordIds' });
          }
          await db.query(
            `UPDATE bulk_upload_staging_records
             SET status = 'UPLOADED_SAVED', validation_errors = '[]'::jsonb, remarks = 'Uploaded – Permanently Saved', updated_at = NOW()
             WHERE upload_batch_id = $1 AND record_id = ANY($2::text[])`,
            [uploadBatchId, recordIds]
          );
          return res.status(200).json({ success: true, updatedCount: recordIds.length });
        }
        if (action === 'UPDATE_ROW') {
          const { recordId, currentData, status, validationErrors, remarks } = body;
          if (!recordId) return res.status(400).json({ success: false, message: 'Missing recordId' });
          await db.query(
            `UPDATE bulk_upload_staging_records
             SET current_data = $2::jsonb, status = $3, validation_errors = $4::jsonb, remarks = $5, updated_at = NOW()
             WHERE record_id = $1`,
            [
              recordId,
              JSON.stringify(currentData || {}),
              status || 'INVALID_PENDING',
              JSON.stringify(Array.isArray(validationErrors) ? validationErrors : []),
              String(remarks || ''),
            ]
          );
          return res.status(200).json({ success: true, recordId });
        }
        if (action === 'CANCEL_BATCH') {
          const { uploadBatchId } = body;
          if (!uploadBatchId) return res.status(400).json({ success: false, message: 'Missing uploadBatchId' });
          await db.query(
            `UPDATE bulk_upload_staging_records
             SET status = 'CANCELLED', updated_at = NOW()
             WHERE upload_batch_id = $1 AND status <> 'UPLOADED_SAVED'`,
            [uploadBatchId]
          );
          return res.status(200).json({ success: true, cancelledBatchId: uploadBatchId });
        }
        return res.status(400).json({ success: false, message: 'Unknown action' });
      }
      return res.status(405).json({ success: false, message: 'Method not allowed' });
    }

    // ---------------------------------------------------------
    // 14. BILLS WORKFLOW DIRECT SQL SYNC (/api/bills-workflow-sync)
    //     Permanent storage, B1/CMCHIS forwarding, status management & audit trail
    // ---------------------------------------------------------
    if (route === 'bills-workflow-sync') {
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
              companyCode: c.company_code ? String(c.company_code).trim().toUpperCase().replace(/^(COMP-|C)0*(\d+)$/, 'C$2') : `C${Number(c.id)}`,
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

        const normInvStrict = (v) => String(v || '').trim().replace(/\s+/g, '').replace(/[|/]/g, '-').toUpperCase();
        const normCodeStrict = (v) => String(v || '').trim().replace(/\s+/g, '').toUpperCase();
        const normCompanyCodeKey = (code) => {
          const upper = String(code || '').trim().toUpperCase();
          if (!upper) return '';
          const stripped = upper.replace(/^(COMP-|C)0*/, '').replace(/^0+/, '');
          if (stripped && /^\d+$/.test(stripped)) return stripped;
          return upper.replace(/[^A-Z0-9]/g, '');
        };
        const formatCanonicalCompanyCode = (code, fallbackId = null) => {
          const key = normCompanyCodeKey(code);
          if (key && /^\d+$/.test(key)) return `C${key}`;
          if (key) return key.startsWith('C') ? key : `C${key}`;
          if (fallbackId != null && Number(fallbackId) > 0) return `C${Number(fallbackId)}`;
          return '';
        };
        const generateUniqueTxnId = (prefix = 'TXN') =>
          `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

        const ensureLiveBillIntegritySchema = async () => {
          if (liveBillIntegritySchemaReady) return;
          await safeExec(
            db,
            `CREATE TABLE IF NOT EXISTS db_master_bills (
              id BIGSERIAL PRIMARY KEY,
              transaction_id TEXT UNIQUE NOT NULL,
              idempotency_key TEXT UNIQUE,
              bill_register_no TEXT UNIQUE NOT NULL,
              received_date DATE,
              company_code TEXT NOT NULL,
              company_code_key TEXT NOT NULL,
              company_name TEXT NOT NULL,
              company_name_address TEXT,
              invoice_no TEXT NOT NULL,
              invoice_no_key TEXT NOT NULL,
              invoice_date DATE,
              amount NUMERIC(14,2) DEFAULT 0,
              supply_order_no TEXT,
              supply_order_date DATE,
              supply_to TEXT,
              bill_forward_to TEXT,
              is_live_duplicate_eligible BOOLEAN NOT NULL DEFAULT TRUE,
              record_lifecycle TEXT NOT NULL DEFAULT 'LIVE',
              created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
              updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`
          );
          await safeExec(
            db,
            `CREATE UNIQUE INDEX IF NOT EXISTS uq_db_master_live_company_invoice
             ON db_master_bills (company_code_key, invoice_no_key)
             WHERE is_live_duplicate_eligible = TRUE AND record_lifecycle = 'LIVE'`
          );
          await safeExec(
            db,
            `CREATE TABLE IF NOT EXISTS bill_live_duplicate_registry (
              id BIGSERIAL PRIMARY KEY,
              scope TEXT NOT NULL,
              company_code TEXT NOT NULL,
              company_code_key TEXT NOT NULL,
              invoice_no TEXT NOT NULL,
              invoice_no_key TEXT NOT NULL,
              bill_register_no TEXT,
              bill_status TEXT DEFAULT 'Pending',
              is_live BOOLEAN NOT NULL DEFAULT TRUE,
              transaction_id TEXT,
              created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
              updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`
          );
          await safeExec(
            db,
            `CREATE UNIQUE INDEX IF NOT EXISTS uq_bill_live_dup_scope_company_invoice
             ON bill_live_duplicate_registry (scope, company_code_key, invoice_no_key)
             WHERE is_live = TRUE`
          );
          await safeExec(
            db,
            `CREATE TABLE IF NOT EXISTS bill_forward_audit_log (
              id BIGSERIAL PRIMARY KEY,
              request_id TEXT,
              transaction_id TEXT NOT NULL,
              bill_register_no TEXT NOT NULL,
              company_code TEXT,
              invoice_no TEXT,
              forward_status TEXT NOT NULL,
              forwarded_to TEXT NOT NULL,
              target_stage TEXT NOT NULL,
              forwarded_by TEXT,
              forwarded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
              remarks TEXT
            )`
          );
          await safeExec(
            db,
            `CREATE UNIQUE INDEX IF NOT EXISTS uq_bill_forward_audit_req_reg
             ON bill_forward_audit_log (request_id, bill_register_no)
             WHERE request_id IS NOT NULL`
          );
          await safeExec(
            db,
            `CREATE TABLE IF NOT EXISTS bill_save_idempotency (
              idempotency_key TEXT PRIMARY KEY,
              bill_register_no TEXT,
              transaction_id TEXT,
              company_code TEXT,
              invoice_no TEXT,
              created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`
          );
          await safeExec(db, `ALTER TABLE bill_save_idempotency ADD COLUMN IF NOT EXISTS transaction_id TEXT`);
          await safeExec(db, `ALTER TABLE bill_save_idempotency ADD COLUMN IF NOT EXISTS company_code TEXT`);
          await safeExec(db, `ALTER TABLE bill_save_idempotency ADD COLUMN IF NOT EXISTS invoice_no TEXT`);
          liveBillIntegritySchemaReady = true;
        };

        const loadCompanyCodeLookupMap = async () => {
          const mapByName = new Map();
          const mapByCodeKey = new Map();
          const compRows = await db
            .query(`SELECT id, company_code, name, address FROM company_details ORDER BY id DESC`)
            .catch(() => ({ rows: [] }));
          for (const c of compRows.rows || []) {
            const canonCode = formatCanonicalCompanyCode(c.company_code, c.id);
            const codeKey = normCompanyCodeKey(canonCode);
            const nameKey = normCompanyKey(c.name);
            const entry = {
              id: Number(c.id),
              companyCode: canonCode,
              companyCodeKey: codeKey,
              name: String(c.name || '').split(',')[0].trim().toUpperCase(),
              address: String(c.address || '').trim().toUpperCase()
            };
            if (nameKey && !mapByName.has(nameKey)) mapByName.set(nameKey, entry);
            if (codeKey && !mapByCodeKey.has(codeKey)) mapByCodeKey.set(codeKey, entry);
          }
          return { mapByName, mapByCodeKey };
        };

        const resolveBillCompanyIdentity = (billObj, lookup) => {
          const rawCode = billObj?.companyCode || billObj?.company_code || '';
          const rawAddr = billObj?.companyNameAndAddress || billObj?.company_name_address || '';
          const rawName = billObj?.companyName || billObj?.company_name || String(rawAddr).split(',')[0] || '';
          const codeKeyFromInput = normCompanyCodeKey(rawCode);
          const nameKey = normCompanyKey(rawName || rawAddr);
          const matched =
            (codeKeyFromInput && lookup.mapByCodeKey.get(codeKeyFromInput)) ||
            (nameKey && lookup.mapByName.get(nameKey)) ||
            null;
          const companyCode =
            formatCanonicalCompanyCode(rawCode, matched?.id || billObj?.companyId) ||
            matched?.companyCode ||
            '';
          const companyCodeKey = normCompanyCodeKey(companyCode) || (nameKey ? `NAME:${nameKey}` : '');
          const companyName = String(rawName || matched?.name || 'HOSPITAL VENDOR').split(',')[0].trim().toUpperCase();
          return { companyCode: companyCode || companyCodeKey, companyCodeKey, companyName };
        };

        // Strictly count ONLY Active Pending Bills & Active Paid Bills (NEVER Hidden/Removed/Deleted/Archived/Historical/Inactive/Cancelled/Obsolete records)
        const INACTIVE_STATUS_KEYWORDS = ['HIDDEN', 'REMOVED', 'DELETED', 'ARCHIVED', 'HISTORICAL', 'INACTIVE', 'CANCELLED', 'OBSOLETE', 'REJECTED'];
        const isActiveBillForDuplicateCheck = (row) => {
          if (!row) return false;
          const st = String(row.status || row.bill_status || '').toUpperCase();
          const stg = String(row.current_stage || '').toUpperCase();
          const pp = String(row.pending_paid || '').toUpperCase();
          if (INACTIVE_STATUS_KEYWORDS.some(k => st.includes(k) || stg.includes(k) || pp.includes(k))) {
            return false;
          }
          // Returned / Pushback rows in a1/a4 are no longer active in those assistant tables
          if ((row.src_tbl === 'A1' || row.src_tbl === 'A4') && (st.startsWith('RETURNED') || st.includes('PUSHBACK'))) {
            return false;
          }
          return true;
        };

        // Centralised Global Active-Only Duplicate Check (Active Pending & Active Paid Bills across Billing Entry, B1, CMCHIS)
        const findGlobalDuplicateAcrossAllTables = async ({ companyCode, companyName, companyNameAndAddress, invoiceNo, excludeBillRegisterNo }) => {
          const targetInv = normInvStrict(invoiceNo);
          if (!targetInv) return null;
          const targetCode = normCodeStrict(companyCode);
          const targetComp = normCompanyKey(companyName || companyNameAndAddress);
          const exclReg = String(excludeBillRegisterNo || '').trim().toUpperCase();

          const unionRes = await db.query(
            `SELECT 'MASTER' AS src_tbl, bill_register_no, company_name_address, invoice_no, pending_paid, bill_status AS status, current_stage
             FROM new_bill_details
             WHERE COALESCE(TRIM(invoice_no), '') <> ''
               AND UPPER(COALESCE(bill_status, '')) NOT SIMILAR TO '%(HIDDEN|REMOVED|DELETED|ARCHIVED|INACTIVE|CANCELLED|OBSOLETE|REJECTED)%'
             UNION ALL
             SELECT 'A1' AS src_tbl, bill_register_no, company_name_address, invoice_no, pending_paid, status, 'A1' AS current_stage
             FROM a1
             WHERE COALESCE(TRIM(invoice_no), '') <> ''
               AND UPPER(COALESCE(status, '')) NOT SIMILAR TO '%(HIDDEN|REMOVED|DELETED|ARCHIVED|INACTIVE|CANCELLED|OBSOLETE|REJECTED|RETURNED|PUSHBACK)%'
             UNION ALL
             SELECT 'A4' AS src_tbl, bill_register_no, company_name_address, invoice_no, pending_paid, status, 'A4' AS current_stage
             FROM a4
             WHERE COALESCE(TRIM(invoice_no), '') <> ''
               AND UPPER(COALESCE(status, '')) NOT SIMILAR TO '%(HIDDEN|REMOVED|DELETED|ARCHIVED|INACTIVE|CANCELLED|OBSOLETE|REJECTED|RETURNED|PUSHBACK)%'`
          );

          for (const row of unionRes.rows || []) {
            if (!isActiveBillForDuplicateCheck(row)) continue;
            const rowReg = String(row.bill_register_no || '').trim().toUpperCase();
            if (exclReg && rowReg && rowReg === exclReg) continue;
            const rowInv = normInvStrict(row.invoice_no);
            if (!rowInv || rowInv !== targetInv) continue;

            const rowComp = normCompanyKey(row.company_name_address);
            const rowCodeMatch = targetCode && String(row.company_name_address || '').toUpperCase().includes(targetCode);
            const sameCompany = (targetComp && rowComp && targetComp === rowComp) || Boolean(rowCodeMatch);
            if (!sameCompany) continue;

            const st = String(row.status || '').toUpperCase();
            const pp = String(row.pending_paid || '').toUpperCase();
            const isPaid = pp === 'PAID' || st === 'PAID_CLOSED';
            const stage = String(row.current_stage || row.src_tbl || '').toUpperCase();
            const dashboard =
              stage === 'A4' || stage === 'CMCHIS' || st.includes('A4') || st.includes('CMCHIS')
                ? 'CMCHIS (Assistant-4)'
                : stage === 'A1' || st.includes('A1') || st.includes('B1')
                  ? 'B1 (Assistant-1)'
                  : 'Billing Entry';

            return {
              billRegisterNo: String(row.bill_register_no || '—').trim(),
              invoiceNo: String(row.invoice_no || invoiceNo).trim(),
              companyName: String(row.company_name_address || '').split(',')[0].trim(),
              dashboard,
              tableStatus: isPaid ? 'Paid' : 'Pending',
              locationLabel: `${dashboard} – ${isPaid ? 'Paid Bills' : 'Pending Bills'}`
            };
          }
          return null;
        };

        // 1. Centralised Global Duplicate Invoice Validation Endpoint
        if (action === 'VALIDATE_INVOICE') {
          const match = await findGlobalDuplicateAcrossAllTables({
            companyCode: body.companyCode,
            companyName: body.companyName,
            companyNameAndAddress: body.companyNameAndAddress,
            invoiceNo: body.invoiceNo,
            excludeBillRegisterNo: body.excludeBillRegisterNo
          });
          return res.status(200).json({
            success: true,
            isDuplicate: Boolean(match),
            match: match || null
          });
        }

        // 2. Permanent Duplicate Deletion across ALL Tables (Billing Entry, B1 Pending/Paid, CMCHIS Pending/Paid)
        // SAFETY: Always preserves PAID bills first, then earliest original bill; records Audit Backup BEFORE deleting!
        if (action === 'CLEAN_DUPLICATES_PERMANENT') {
          const deletedBy = String(body.deletedBy || 'Hospital Admin').trim();
          const removedDetails = [];
          try {
            await db.query('BEGIN');

            const masterRes = await db.query(
              `SELECT id, bill_register_no, company_name_address, invoice_no, pending_paid, bill_status, current_stage, amount, invoice_date, created_at
               FROM new_bill_details ORDER BY id ASC`
            );

            // Group by (Normalized Company + Normalized Invoice Number)
            const groups = new Map();
            for (const row of masterRes.rows || []) {
              const cKey = normCompanyKey(row.company_name_address);
              const iKey = normInvStrict(row.invoice_no);
              if (!cKey || !iKey) continue;
              const combo = `${cKey}|${iKey}`;
              if (!groups.has(combo)) groups.set(combo, []);
              groups.get(combo).push(row);
            }

            const regNosToDelete = [];
            const idsToDelete = [];

            for (const [, list] of groups.entries()) {
              if (list.length <= 1) continue;
              // Sort: PAID bills FIRST (NEVER delete Paid over Pending!), then forwarded (A1/A4), then earliest ID
              list.sort((a, b) => {
                const paidA = String(a.pending_paid || '').toUpperCase() === 'PAID' || String(a.bill_status || '').toUpperCase() === 'PAID_CLOSED' ? 1 : 0;
                const paidB = String(b.pending_paid || '').toUpperCase() === 'PAID' || String(b.bill_status || '').toUpperCase() === 'PAID_CLOSED' ? 1 : 0;
                if (paidB !== paidA) return paidB - paidA;
                const stageA = ['A1', 'A4'].includes(String(a.current_stage || '').toUpperCase()) ? 1 : 0;
                const stageB = ['A1', 'A4'].includes(String(b.current_stage || '').toUpperCase()) ? 1 : 0;
                if (stageB !== stageA) return stageB - stageA;
                return Number(a.id) - Number(b.id);
              });

              const keepRow = list[0];
              const duplicates = list.slice(1);
              for (const dup of duplicates) {
                // Safety guard: never delete a Paid bill if there is any doubt
                const dupIsPaid = String(dup.pending_paid || '').toUpperCase() === 'PAID' || String(dup.bill_status || '').toUpperCase() === 'PAID_CLOSED';
                const keepIsPaid = String(keepRow.pending_paid || '').toUpperCase() === 'PAID' || String(keepRow.bill_status || '').toUpperCase() === 'PAID_CLOSED';
                if (dupIsPaid && !keepIsPaid) continue;

                idsToDelete.push(Number(dup.id));
                const reg = String(dup.bill_register_no || '').trim();
                if (reg) regNosToDelete.push(reg.toUpperCase());
                removedDetails.push({
                  billRegisterNo: reg,
                  invoiceNo: dup.invoice_no,
                  companyName: String(dup.company_name_address || '').split(',')[0].trim(),
                  amount: dup.amount,
                  keptBillRegisterNo: keepRow.bill_register_no
                });
              }
            }

            // Record Audit Backup in bill_correction_audit_trails BEFORE permanent deletion
            if (removedDetails.length > 0) {
              try {
                for (const item of removedDetails) {
                  await db.query(
                    `INSERT INTO bill_correction_audit_trails (
                      bill_register_no, created_at, from_role, from_user_name, to_role, action, reasons, remarks
                    ) VALUES ($1, CURRENT_TIMESTAMP, 'GLOBAL_AUDIT', $2, 'PERMANENT_DELETE', 'DUPLICATE_CLEANED', $3, $4)`,
                    [
                      item.billRegisterNo || 'DUP',
                      deletedBy,
                      `Permanent Duplicate Removal (Company + Invoice: ${item.invoiceNo})`,
                      `Removed duplicate ${item.billRegisterNo} (Amt: ${item.amount}) — Retained original ${item.keptBillRegisterNo}`
                    ]
                  );
                }
              } catch (auditErr) {}

              if (regNosToDelete.length > 0) {
                await db.query(`DELETE FROM a1 WHERE UPPER(TRIM(bill_register_no)) = ANY($1::text[])`, [regNosToDelete]);
                await db.query(`DELETE FROM a4 WHERE UPPER(TRIM(bill_register_no)) = ANY($1::text[])`, [regNosToDelete]);
              }
              if (idsToDelete.length > 0) {
                await db.query(`DELETE FROM new_bill_details WHERE id = ANY($1::bigint[])`, [idsToDelete]);
              }
            }

            // Also clean any extra same-(Company+Invoice) duplicates inside a1 and a4 directly (preserving Paid first, then lowest ID)
            for (const tbl of ['a1', 'a4']) {
              const tblRes = await db.query(`SELECT id, bill_register_no, company_name_address, invoice_no, pending_paid, status FROM ${tbl} ORDER BY id ASC`);
              const tGroups = new Map();
              for (const r of tblRes.rows || []) {
                const ck = normCompanyKey(r.company_name_address);
                const ik = normInvStrict(r.invoice_no);
                if (!ck || !ik) continue;
                const k = `${ck}|${ik}`;
                if (!tGroups.has(k)) tGroups.set(k, []);
                tGroups.get(k).push(r);
              }
              const extraTblIds = [];
              for (const [, arr] of tGroups.entries()) {
                if (arr.length <= 1) continue;
                arr.sort((a, b) => {
                  const pA = String(a.pending_paid || '').toUpperCase() === 'PAID' || String(a.status || '').toUpperCase() === 'PAID_CLOSED' ? 1 : 0;
                  const pB = String(b.pending_paid || '').toUpperCase() === 'PAID' || String(b.status || '').toUpperCase() === 'PAID_CLOSED' ? 1 : 0;
                  if (pB !== pA) return pB - pA;
                  return Number(a.id) - Number(b.id);
                });
                arr.slice(1).forEach(d => extraTblIds.push(Number(d.id)));
              }
              if (extraTblIds.length > 0) {
                await db.query(`DELETE FROM ${tbl} WHERE id = ANY($1::bigint[])`, [extraTblIds]);
              }
            }

            await db.query('COMMIT');
          } catch (cleanErr) {
            await db.query('ROLLBACK').catch(() => {});
            throw cleanErr;
          }

          const state = await fetchSynchronizedBillState();
          return res.status(200).json({
            ...state,
            cleanedCount: removedDetails.length,
            removedDetails,
            message: `${removedDetails.length} Duplicate Record(s) permanently deleted from PostgreSQL (Original & Paid records preserved).`
          });
        }

        if (action === 'SET_DB_MASTER_LIFECYCLE') {
          await ensureLiveBillIntegritySchema();
          const targetReg = String(body.billRegisterNo || '').trim();
          const lifecycle = String(body.recordLifecycle || 'HISTORICAL').trim().toUpperCase();
          const allowedLifecycles = new Set(['LIVE', 'DELETED', 'REMOVED', 'HIDDEN', 'ARCHIVED', 'HISTORICAL']);
          if (!targetReg || !allowedLifecycles.has(lifecycle)) {
            return res.status(400).json({ success: false, message: 'Valid billRegisterNo and recordLifecycle required.' });
          }
          const isLiveFlag = lifecycle === 'LIVE';
          const client = await db.connect();
          try {
            await client.query('BEGIN');
            const upd = await client.query(
              `UPDATE db_master_bills
               SET is_live_duplicate_eligible = $1,
                   record_lifecycle = $2,
                   updated_at = CURRENT_TIMESTAMP
               WHERE UPPER(TRIM(bill_register_no)) = UPPER(TRIM($3))
               RETURNING bill_register_no, company_code, invoice_no, is_live_duplicate_eligible, record_lifecycle`,
              [isLiveFlag, lifecycle, targetReg]
            );
            await client.query(
              `UPDATE bill_live_duplicate_registry
               SET is_live = $1,
                   updated_at = CURRENT_TIMESTAMP
               WHERE scope = 'DB_MASTER' AND UPPER(TRIM(bill_register_no)) = UPPER(TRIM($2))`,
              [isLiveFlag, targetReg]
            );
            await client.query('COMMIT');
            return res.status(200).json({
              success: true,
              updatedCount: upd.rowCount || 0,
              record: upd.rows?.[0] || null
            });
          } catch (lcErr) {
            await client.query('ROLLBACK').catch(() => {});
            throw lcErr;
          } finally {
            client.release();
          }
        }

        if (action === 'BULK_SYNC') {
          await ensureLiveBillIntegritySchema();
          const uploadedBills = Array.isArray(body.bills) ? body.bills : [];
          const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).trim().slice(0, 128) : '';
          const requestTxnId = body.transactionId ? String(body.transactionId).trim().slice(0, 128) : generateUniqueTxnId('TXN-SAVE');
          const companyLookup = await loadCompanyCodeLookupMap();
          // Atomic PostgreSQL Transaction (dedicated client) + Advisory Lock + Idempotency Key + Partial Unique Constraint
          let skippedDuplicates = 0;
          let firstDuplicateMatch = null;
          let idempotentReplayRegNo = null;
          let idempotentReplayTxnId = null;
          const insertedRecords = [];

          const client = await db.connect();
          try {
            await client.query('BEGIN');
            await client.query(`SELECT pg_advisory_xact_lock(hashtext('ghvdm_db_master_live_save_lock'))`);

            // 1. Idempotency check (network retries NEVER create duplicate transactions or double saves)
            if (idempotencyKey) {
              const idemCheck = await client.query(
                `SELECT bill_register_no, transaction_id FROM bill_save_idempotency WHERE idempotency_key = $1`,
                [idempotencyKey]
              );
              if ((idemCheck.rows || []).length > 0) {
                idempotentReplayRegNo = idemCheck.rows[0].bill_register_no || null;
                idempotentReplayTxnId = idemCheck.rows[0].transaction_id || requestTxnId;
                await client.query('COMMIT');
                const state = body.fastMode === true ? { success: true } : await fetchSynchronizedBillState();
                return res.status(200).json({
                  ...state,
                  success: true,
                  insertedCount: 0,
                  skippedDuplicates: 0,
                  idempotentReplay: true,
                  transactionId: idempotentReplayTxnId,
                  idempotencyKey,
                  savedBillRegisterNo: idempotentReplayRegNo,
                  duplicateBlocked: false,
                  duplicateMatch: null
                });
              }
            }

            // 2. Check ONLY ELIGIBLE LIVE DB MASTER RECORDS (Strictly excludes Deleted/Hidden/Removed/Archived/Historical records)
            const liveDbMasterRes = await client.query(
              `SELECT bill_register_no, company_code, company_code_key, company_name, invoice_no, invoice_no_key, record_lifecycle
               FROM db_master_bills
               WHERE is_live_duplicate_eligible = TRUE AND record_lifecycle = 'LIVE'`
            );
            const liveRegRes = await client.query(
              `SELECT bill_register_no, company_code, company_code_key, invoice_no, invoice_no_key, bill_status
               FROM bill_live_duplicate_registry
               WHERE scope = 'DB_MASTER' AND is_live = TRUE`
            );
            const activeNbdRes = await client.query(
              `SELECT bill_register_no, company_name_address, invoice_no, pending_paid, bill_status AS status, current_stage
               FROM new_bill_details
               WHERE COALESCE(TRIM(invoice_no), '') <> ''
                 AND UPPER(COALESCE(current_stage, 'REGISTERING')) IN ('REGISTERING', 'BILLING_ENTRY')
                 AND UPPER(COALESCE(bill_status, '')) NOT SIMILAR TO '%(HIDDEN|REMOVED|DELETED|ARCHIVED|HISTORICAL|INACTIVE|CANCELLED|OBSOLETE|REJECTED)%'`
            );
            const maxRegRes = await client.query(
              `SELECT bill_register_no FROM new_bill_details
               UNION
               SELECT bill_register_no FROM db_master_bills`
            );

            let maxSeq2026 = 0;
            const existingRegNoSet = new Set();
            for (const r of maxRegRes.rows || []) {
              const rRegU = String(r.bill_register_no || '').trim().toUpperCase();
              if (rRegU) existingRegNoSet.add(rRegU);
              const m = String(r.bill_register_no || '').trim().match(/^(\d{4})-(\d+)$/);
              if (m) {
                const s = parseInt(m[2], 10);
                if (!isNaN(s) && s > maxSeq2026 && s < 9000) maxSeq2026 = s;
              }
            }

            // Duplicate key is STRICTLY: Company Code Key + Invoice Number Key
            const liveDbMasterComboMap = new Map();

            for (const r of liveDbMasterRes.rows || []) {
              const combo = `${r.company_code_key}|${r.invoice_no_key}`;
              if (r.company_code_key && r.invoice_no_key && !liveDbMasterComboMap.has(combo)) {
                liveDbMasterComboMap.set(combo, {
                  billRegisterNo: r.bill_register_no || '—',
                  companyCode: r.company_code || '',
                  companyName: r.company_name || '',
                  invoiceNo: r.invoice_no || '',
                  dashboard: 'Billing Entry – DB Master',
                  tableStatus: 'LIVE',
                  locationLabel: 'Billing Entry – LIVE DB Master'
                });
              }
            }

            for (const r of liveRegRes.rows || []) {
              const combo = `${r.company_code_key}|${r.invoice_no_key}`;
              if (r.company_code_key && r.invoice_no_key && !liveDbMasterComboMap.has(combo)) {
                liveDbMasterComboMap.set(combo, {
                  billRegisterNo: r.bill_register_no || '—',
                  companyCode: r.company_code || '',
                  invoiceNo: r.invoice_no || '',
                  dashboard: 'Billing Entry – DB Master',
                  tableStatus: r.bill_status || 'LIVE',
                  locationLabel: 'Billing Entry – LIVE DB Master'
                });
              }
            }

            for (const r of activeNbdRes.rows || []) {
              if (!isActiveBillForDuplicateCheck(r)) continue;
              const identity = resolveBillCompanyIdentity(r, companyLookup);
              const iKey = normInvStrict(r.invoice_no);
              if (identity.companyCodeKey && iKey) {
                const combo = `${identity.companyCodeKey}|${iKey}`;
                if (!liveDbMasterComboMap.has(combo)) {
                  liveDbMasterComboMap.set(combo, {
                    billRegisterNo: r.bill_register_no || '—',
                    companyCode: identity.companyCode,
                    companyName: identity.companyName,
                    invoiceNo: r.invoice_no || '',
                    dashboard: 'Billing Entry – New Bill Details',
                    tableStatus: 'Pending',
                    locationLabel: 'Billing Entry – LIVE DB Master / Active Table'
                  });
                }
              }
            }

            // 3. Server-Side Validation (NEVER skipped) + Atomic Insert into db_master_bills, bill_live_duplicate_registry & new_bill_details
            for (let idx = 0; idx < uploadedBills.length; idx += 1) {
              const pb = uploadedBills[idx];
              if (!pb) continue;
              const compAddr = pb.companyNameAndAddress || [pb.companyName, pb.address].filter(Boolean).join(', ') || 'Hospital Vendor';
              const cleanInv = String(pb.invoiceNo || '').trim().replace(/\s*[|/]\s*/g, '-');
              const identity = resolveBillCompanyIdentity(pb, companyLookup);
              const iKey = normInvStrict(cleanInv);

              if (identity.companyCodeKey && iKey) {
                const comboKey = `${identity.companyCodeKey}|${iKey}`;
                if (liveDbMasterComboMap.has(comboKey)) {
                  skippedDuplicates += 1;
                  if (!firstDuplicateMatch) firstDuplicateMatch = liveDbMasterComboMap.get(comboKey);
                  continue;
                }
              }

              let regNo = String(pb.billRegisterNo || '').trim();
              if (!regNo || regNo.includes('--') || existingRegNoSet.has(regNo.toUpperCase())) {
                do {
                  maxSeq2026 += 1;
                  regNo = `2026-${maxSeq2026}`;
                } while (existingRegNoSet.has(regNo.toUpperCase()));
              }

              const billTxnId = idx === 0 ? requestTxnId : `${requestTxnId}-${idx + 1}`;
              const billIdemKey = idempotencyKey ? (idx === 0 ? idempotencyKey : `${idempotencyKey}#${idx + 1}`) : null;
              const spName = `sp_save_${idx}`;

              await client.query(`SAVEPOINT ${spName}`);
              try {
                // 3a. Permanent DB Master Auto Save (enforces DB-level partial unique index uq_db_master_live_company_invoice)
                await client.query(
                  `INSERT INTO db_master_bills (
                    transaction_id, idempotency_key, bill_register_no, received_date,
                    company_code, company_code_key, company_name, company_name_address,
                    invoice_no, invoice_no_key, invoice_date, amount,
                    supply_order_no, supply_order_date, supply_to, bill_forward_to,
                    is_live_duplicate_eligible, record_lifecycle, created_at, updated_at
                  ) VALUES (
                    $1, $2, $3, COALESCE($4::date, CURRENT_DATE),
                    $5, $6, $7, $8,
                    $9, $10, COALESCE($11::date, CURRENT_DATE), $12,
                    $13, $14::date, $15, $16,
                    TRUE, 'LIVE', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
                  )`,
                  [
                    billTxnId,
                    billIdemKey,
                    regNo,
                    pb.receivedDate || null,
                    identity.companyCode,
                    identity.companyCodeKey,
                    identity.companyName,
                    compAddr,
                    cleanInv,
                    iKey,
                    pb.invoiceDate || null,
                    Number(pb.amount) || 0,
                    pb.supplyOrderNo || '',
                    pb.supplyOrderDate || null,
                    pb.supplyTo || 'General | General',
                    pb.billForwardTo || 'Stock Officer-1'
                  ]
                );

                // 3b. Concurrency-Safe Live Duplicate Registry (scope = 'DB_MASTER', enforces uq_bill_live_dup_scope_company_invoice)
                if (identity.companyCodeKey && iKey) {
                  await client.query(
                    `INSERT INTO bill_live_duplicate_registry (
                      scope, company_code, company_code_key, invoice_no, invoice_no_key,
                      bill_register_no, bill_status, is_live, transaction_id, created_at, updated_at
                    ) VALUES ('DB_MASTER', $1, $2, $3, $4, $5, 'Pending', TRUE, $6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
                    [identity.companyCode, identity.companyCodeKey, cleanInv, iKey, regNo, billTxnId]
                  );
                }

                // 3c. Insert into New Bill Details Active Table (immediately visible in existing New Bill Details Table)
                await client.query(
                  `INSERT INTO new_bill_details (
                    bill_register_no, received_date, company_name_address, invoice_no, invoice_date,
                    amount, supply_order_no, supply_order_date, supply_to, bill_forward_to,
                    pending_paid, bill_status, current_stage, workflow_type, target_stock_officer,
                    route1_status, created_at, updated_at
                  ) VALUES (
                    $1, COALESCE($2::date, CURRENT_DATE), $3, $4, COALESCE($5::date, CURRENT_DATE),
                    $6, $7, $8::date, $9, $10,
                    'Pending', 'PENDING', 'REGISTERING', 'WAY_1', 'Stock Officer-1',
                    'PENDING', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
                  )`,
                  [
                    regNo,
                    pb.receivedDate || null,
                    compAddr,
                    cleanInv,
                    pb.invoiceDate || null,
                    Number(pb.amount) || 0,
                    pb.supplyOrderNo || '',
                    pb.supplyOrderDate || null,
                    pb.supplyTo || 'General | General',
                    pb.billForwardTo || 'Stock Officer-1'
                  ]
                );

                await client.query(`RELEASE SAVEPOINT ${spName}`);
                existingRegNoSet.add(regNo.toUpperCase());
                if (identity.companyCodeKey && iKey) {
                  liveDbMasterComboMap.set(`${identity.companyCodeKey}|${iKey}`, {
                    billRegisterNo: regNo,
                    companyCode: identity.companyCode,
                    companyName: identity.companyName,
                    invoiceNo: cleanInv,
                    dashboard: 'Billing Entry – DB Master',
                    tableStatus: 'LIVE',
                    locationLabel: 'Current Submission Batch'
                  });
                }
                insertedRecords.push({
                  billRegisterNo: regNo,
                  transactionId: billTxnId,
                  companyCode: identity.companyCode,
                  invoiceNo: cleanInv
                });
              } catch (insertErr) {
                await client.query(`ROLLBACK TO SAVEPOINT ${spName}`);
                if (insertErr && insertErr.code === '23505') {
                  skippedDuplicates += 1;
                  if (!firstDuplicateMatch) {
                    firstDuplicateMatch = {
                      billRegisterNo: regNo,
                      companyCode: identity.companyCode,
                      companyName: identity.companyName,
                      invoiceNo: cleanInv,
                      dashboard: 'Billing Entry – DB Master',
                      tableStatus: 'LIVE',
                      locationLabel: 'Billing Entry – LIVE DB Master (DB Unique Constraint)'
                    };
                  }
                  continue;
                }
                throw insertErr;
              }
            }

            if (idempotencyKey && insertedRecords.length > 0) {
              await client.query(
                `INSERT INTO bill_save_idempotency (idempotency_key, bill_register_no, transaction_id, company_code, invoice_no)
                 VALUES ($1, $2, $3, $4, $5)
                 ON CONFLICT (idempotency_key) DO NOTHING`,
                [
                  idempotencyKey,
                  insertedRecords[0].billRegisterNo,
                  insertedRecords[0].transactionId,
                  insertedRecords[0].companyCode,
                  insertedRecords[0].invoiceNo
                ]
              );
            }

            await client.query('COMMIT');
          } catch (bulkErr) {
            await client.query('ROLLBACK').catch(() => {});
            throw bulkErr;
          } finally {
            client.release();
          }

          const state = body.fastMode === true ? { success: true } : await fetchSynchronizedBillState();
          return res.status(200).json({
            ...state,
            success: true,
            insertedCount: insertedRecords.length,
            insertedRecords,
            skippedDuplicates,
            transactionId: insertedRecords[0]?.transactionId || requestTxnId,
            idempotencyKey: idempotencyKey || null,
            savedBillRegisterNo: insertedRecords[0]?.billRegisterNo || idempotentReplayRegNo || null,
            duplicateBlocked: uploadedBills.length === 1 && skippedDuplicates > 0,
            duplicateMatch: firstDuplicateMatch
          });
        }

        if (action === 'FORWARD') {
          await ensureLiveBillIntegritySchema();
          const rawIds = Array.isArray(body.ids) ? body.ids.map(x => Number(x)).filter(n => !isNaN(n) && n > 0) : [];
          const rawRegNos = Array.isArray(body.regNos) ? body.regNos.map(x => String(x || '').trim()).filter(Boolean) : [];
          const targetRaw = String(body.targetStage || 'A1').toUpperCase();
          const targetStage = (targetRaw === 'CMCHIS' || targetRaw === 'A4' || targetRaw === 'B4') ? 'A4' : 'A1';
          const destScope = targetStage === 'A4' ? 'CMCHIS' : 'B1';
          const targetTbl = targetStage === 'A4' ? 'a4' : 'a1';
          const targetDisplay = targetStage === 'A4' ? 'CMCHIS (Assistant-4)' : 'B1 (Assistant-1)';
          const forwardedBy = String(body.forwardedBy || 'Billing Entry Staff').trim();
          const receivedBy = String(body.receivedBy || targetDisplay).trim();
          const passedBills = Array.isArray(body.bills) ? body.bills : [];
          const requestId = body.requestId
            ? String(body.requestId).trim().slice(0, 128)
            : (body.idempotencyKey ? String(body.idempotencyKey).trim().slice(0, 128) : generateUniqueTxnId('REQ-FWD'));
          const forwardTxnId = body.transactionId
            ? String(body.transactionId).trim().slice(0, 128)
            : generateUniqueTxnId('TXN-FWD');
          const companyLookup = await loadCompanyCodeLookupMap();

          if (rawIds.length === 0 && rawRegNos.length === 0 && passedBills.length === 0) {
            return res.status(400).json({ success: false, message: 'No bills selected to forward.' });
          }

          let forwardedRows = [];
          const blockedDuplicates = [];
          const passedBillByReg = new Map();
          for (const pb of passedBills) {
            if (pb && pb.billRegisterNo) {
              const r = String(pb.billRegisterNo).trim();
              if (r) {
                passedBillByReg.set(r.toUpperCase(), pb);
                if (!rawRegNos.includes(r)) rawRegNos.push(r);
              }
            }
          }

          const client = await db.connect();
          try {
            await client.query('BEGIN');
            await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`ghvdm_forward_lock_${targetStage}`]);

            // 0. Idempotent Forwarding Check (network retry with same requestId returns prior result without duplicate)
            if (body.requestId || body.idempotencyKey) {
              const priorFwd = await client.query(
                `SELECT bill_register_no, transaction_id, forwarded_to, forwarded_at
                 FROM bill_forward_audit_log
                 WHERE request_id = $1 AND forward_status = 'SUCCESS'`,
                [requestId]
              );
              if ((priorFwd.rows || []).length > 0) {
                const priorRegs = priorFwd.rows.map(r => r.bill_register_no);
                await client.query('COMMIT');
                const state = body.fastMode === true ? { success: true } : await fetchSynchronizedBillState();
                return res.status(200).json({
                  ...state,
                  success: true,
                  idempotentReplay: true,
                  requestId,
                  transactionId: priorFwd.rows[0].transaction_id || forwardTxnId,
                  forwardedCount: priorRegs.length,
                  forwardedRegNos: priorRegs,
                  blockedDuplicates: [],
                  duplicateBlocked: false,
                  confirmationMessage: `${priorRegs.length} BILLS ALREADY FORWARDED (IDEMPOTENT REPLAY).`
                });
              }
            }

            // 1. Load candidate source bills from new_bill_details (ONLY unforwarded / active bills in New Bill Details)
            const candidateRes = await client.query(
              `SELECT * FROM new_bill_details
               WHERE (cardinality($1::bigint[]) > 0 AND id = ANY($1::bigint[]))
                  OR (cardinality($2::text[]) > 0 AND UPPER(TRIM(bill_register_no)) = ANY($2::text[]))
               ORDER BY id ASC`,
              [rawIds, rawRegNos.map(r => r.toUpperCase())]
            );
            const candidateRows = (candidateRes.rows || []).filter(r => {
              const st = String(r.bill_status || '').toUpperCase();
              const stg = String(r.current_stage || '').toUpperCase();
              if (st.startsWith('FORWARDED_TO_') || st.startsWith('FORWARDED TO ')) return false;
              if (['A1', 'B1', 'A4', 'B4', 'CMCHIS', 'OS', 'JAO', 'PAID_CLOSED'].includes(stg)) return false;
              return true;
            });

            if (candidateRows.length === 0) {
              await client.query('COMMIT');
              const state = body.fastMode === true ? { success: true } : await fetchSynchronizedBillState();
              return res.status(200).json({
                ...state,
                success: true,
                requestId,
                transactionId: forwardTxnId,
                forwardedCount: 0,
                forwardedRegNos: [],
                blockedDuplicates: [],
                duplicateBlocked: false,
                message: 'No pending unforwarded bills found to forward.'
              });
            }

            // 2. INDEPENDENT DESTINATION LIVE SCREEN DUPLICATE CHECK (Pending + Paid ONLY in targetTbl: a1 for B1, a4 for CMCHIS)
            //    STRICTLY excludes Deleted/Hidden/Removed/Archived/Historical/Returned/Pushback records and NEVER mixes B1 & CMCHIS!
            const destLiveRes = await client.query(
              `SELECT bill_register_no, company_name_address, invoice_no, pending_paid, status
               FROM ${targetTbl}
               WHERE COALESCE(TRIM(invoice_no), '') <> ''
                 AND UPPER(COALESCE(status, '')) NOT SIMILAR TO '%(HIDDEN|REMOVED|DELETED|ARCHIVED|HISTORICAL|INACTIVE|CANCELLED|OBSOLETE|REJECTED|RETURNED|PUSHBACK)%'`
            );
            const destRegRes = await client.query(
              `SELECT bill_register_no, company_code, company_code_key, invoice_no, invoice_no_key, bill_status
               FROM bill_live_duplicate_registry
               WHERE scope = $1 AND is_live = TRUE`,
              [destScope]
            );

            // Map destination LIVE (Pending + Paid) by STRICT key: Company Code Key + Invoice Number Key
            const destLiveComboMap = new Map();
            const destExistingRegSet = new Set();

            for (const r of destLiveRes.rows || []) {
              const rRegU = String(r.bill_register_no || '').trim().toUpperCase();
              if (rRegU) destExistingRegSet.add(rRegU);
              if (!isActiveBillForDuplicateCheck({ ...r, src_tbl: targetStage })) continue;
              const identity = resolveBillCompanyIdentity(r, companyLookup);
              const iKey = normInvStrict(r.invoice_no);
              if (identity.companyCodeKey && iKey) {
                const combo = `${identity.companyCodeKey}|${iKey}`;
                if (!destLiveComboMap.has(combo)) {
                  const stU = String(r.status || '').toUpperCase();
                  const ppU = String(r.pending_paid || '').toUpperCase();
                  const isPaid = ppU === 'PAID' || stU === 'PAID_CLOSED';
                  destLiveComboMap.set(combo, {
                    billRegisterNo: r.bill_register_no || '—',
                    companyCode: identity.companyCode,
                    invoiceNo: r.invoice_no || '',
                    status: isPaid ? 'Paid' : 'Pending',
                    locationLabel: `${targetDisplay} – LIVE ${isPaid ? 'Paid Bills' : 'Pending Bills'}`
                  });
                }
              }
            }

            for (const r of destRegRes.rows || []) {
              const combo = `${r.company_code_key}|${r.invoice_no_key}`;
              if (r.company_code_key && r.invoice_no_key && !destLiveComboMap.has(combo)) {
                destLiveComboMap.set(combo, {
                  billRegisterNo: r.bill_register_no || '—',
                  companyCode: r.company_code || '',
                  invoiceNo: r.invoice_no || '',
                  status: r.bill_status || 'Pending',
                  locationLabel: `${targetDisplay} – LIVE Registry`
                });
              }
            }

            // 3. Validate each candidate bill & perform DESTINATION-FIRST atomic insert before removing from New Bill Details
            const statusVal = `FORWARDED_TO_${targetStage}`;
            const receivedCol = targetStage === 'A4' ? 'cmchis_received_at' : 'b1_received_at';
            const batchSeenKeys = new Set();

            for (let idx = 0; idx < candidateRows.length; idx += 1) {
              const row = candidateRows[idx];
              const regNo = String(row.bill_register_no || '').trim();
              const regU = regNo.toUpperCase();
              const passedOverride = passedBillByReg.get(regU) || {};
              const identity = resolveBillCompanyIdentity(
                {
                  companyCode: passedOverride.companyCode || row.company_code || '',
                  companyName: passedOverride.companyName || '',
                  companyNameAndAddress: row.company_name_address || passedOverride.companyNameAndAddress || ''
                },
                companyLookup
              );
              const cleanInv = String(row.invoice_no || '').trim();
              const iKey = normInvStrict(cleanInv);
              const comboKey = identity.companyCodeKey && iKey ? `${identity.companyCodeKey}|${iKey}` : '';

              // Check batch-internal duplicate
              if (comboKey && batchSeenKeys.has(comboKey)) {
                blockedDuplicates.push({
                  billRegisterNo: regNo,
                  companyCode: identity.companyCode,
                  companyName: identity.companyName,
                  invoiceNo: cleanInv,
                  reason: `Duplicate within selected forward batch (${identity.companyCode} + ${cleanInv})`
                });
                continue;
              }

              // Check destination assistant LIVE Pending + LIVE Paid
              if (comboKey && destLiveComboMap.has(comboKey)) {
                const match = destLiveComboMap.get(comboKey);
                if (String(match.billRegisterNo || '').trim().toUpperCase() !== regU) {
                  blockedDuplicates.push({
                    billRegisterNo: regNo,
                    companyCode: identity.companyCode,
                    companyName: identity.companyName,
                    invoiceNo: cleanInv,
                    existingBillRegisterNo: match.billRegisterNo,
                    existingStatus: match.status,
                    locationLabel: match.locationLabel,
                    reason: `Duplicate Invoice in ${match.locationLabel} (${match.billRegisterNo}) — Company Code: ${identity.companyCode}, Invoice: ${cleanInv}`
                  });
                  continue;
                }
              }

              const billFwdTxnId = idx === 0 ? forwardTxnId : `${forwardTxnId}-${idx + 1}`;
              const spName = `sp_fwd_${idx}`;
              await client.query(`SAVEPOINT ${spName}`);
              try {
                // Step 3a: Reserve in concurrency-safe destination live duplicate registry (DB-level UNIQUE constraint)
                if (comboKey) {
                  await client.query(
                    `INSERT INTO bill_live_duplicate_registry (
                      scope, company_code, company_code_key, invoice_no, invoice_no_key,
                      bill_register_no, bill_status, is_live, transaction_id, created_at, updated_at
                    ) VALUES ($1, $2, $3, $4, $5, $6, 'Pending', TRUE, $7, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
                    [destScope, identity.companyCode, identity.companyCodeKey, cleanInv, iKey, regNo, billFwdTxnId]
                  );
                }

                // Step 3b: Insert (or update if same regNo already exists) into DESTINATION assistant table (a1 or a4)
                if (destExistingRegSet.has(regU)) {
                  await client.query(
                    `UPDATE ${targetTbl}
                     SET status = $1,
                         pending_paid = 'Pending',
                         ${receivedCol} = COALESCE(${receivedCol}, CURRENT_TIMESTAMP),
                         forwarded_by = $2
                     WHERE UPPER(TRIM(bill_register_no)) = $3`,
                    [statusVal, forwardedBy, regU]
                  );
                } else {
                  await client.query(
                    `INSERT INTO ${targetTbl} (
                      bill_register_no, received_date, company_name_address, invoice_no, invoice_date,
                      amount, supply_order_no, supply_order_date, supply_to, stock_book_name, stock_book_page_no,
                      pending_paid, status, ${receivedCol}, forwarded_by
                    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'Pending', $12, CURRENT_TIMESTAMP, $13)`,
                    [
                      regNo,
                      row.received_date,
                      row.company_name_address,
                      row.invoice_no,
                      row.invoice_date,
                      row.amount,
                      row.supply_order_no,
                      row.supply_order_date,
                      row.supply_to,
                      row.stock_book_name,
                      row.stock_book_page_no,
                      statusVal,
                      forwardedBy
                    ]
                  );
                }

                // Step 3c: ONLY AFTER destination insert succeeds -> remove from New Bill Details active table
                await client.query(
                  `UPDATE new_bill_details
                   SET current_stage = $1,
                       bill_status = $2,
                       pending_paid = 'Pending',
                       ${receivedCol} = COALESCE(${receivedCol}, CURRENT_TIMESTAMP),
                       updated_at = CURRENT_TIMESTAMP
                   WHERE id = $3`,
                  [targetStage, statusVal, row.id]
                );

                // Step 3d: PERMANENT DB MASTER RETENTION — NEVER delete or modify existing db_master_bills row!
                //          If legacy bill predates db_master_bills, insert it once without overwriting any existing record.
                await client.query(
                  `INSERT INTO db_master_bills (
                    transaction_id, bill_register_no, received_date,
                    company_code, company_code_key, company_name, company_name_address,
                    invoice_no, invoice_no_key, invoice_date, amount,
                    supply_order_no, supply_order_date, supply_to, bill_forward_to,
                    is_live_duplicate_eligible, record_lifecycle, created_at, updated_at
                  ) VALUES (
                    $1, $2, $3,
                    $4, $5, $6, $7,
                    $8, $9, $10, $11,
                    $12, $13, $14, $15,
                    TRUE, 'LIVE', COALESCE($16, CURRENT_TIMESTAMP), CURRENT_TIMESTAMP
                  )
                  ON CONFLICT (bill_register_no) DO NOTHING`,
                  [
                    `LEGACY-${billFwdTxnId}`,
                    regNo,
                    row.received_date,
                    identity.companyCode,
                    identity.companyCodeKey,
                    identity.companyName,
                    row.company_name_address,
                    cleanInv,
                    iKey,
                    row.invoice_date,
                    Number(row.amount) || 0,
                    row.supply_order_no || '',
                    row.supply_order_date || null,
                    row.supply_to || 'General | General',
                    row.bill_forward_to || 'Stock Officer-1',
                    row.created_at || null
                  ]
                );

                // Step 3e: Store forwarding audit info SEPARATELY (Forward Status, Forwarded To, Forwarded At, Transaction ID, Request ID)
                await client.query(
                  `INSERT INTO bill_forward_audit_log (
                    request_id, transaction_id, bill_register_no, company_code, invoice_no,
                    forward_status, forwarded_to, target_stage, forwarded_by, forwarded_at, remarks
                  ) VALUES ($1, $2, $3, $4, $5, 'SUCCESS', $6, $7, $8, CURRENT_TIMESTAMP, $9)
                  ON CONFLICT (request_id, bill_register_no) WHERE request_id IS NOT NULL DO NOTHING`,
                  [
                    requestId,
                    billFwdTxnId,
                    regNo,
                    identity.companyCode,
                    cleanInv,
                    receivedBy,
                    targetStage,
                    forwardedBy,
                    `Bill ${regNo} (${cleanInv}) forwarded by ${forwardedBy} to ${receivedBy}`
                  ]
                );

                await client.query(
                  `INSERT INTO bill_correction_audit_trails (
                    bill_register_no, created_at, from_role, from_user_name, to_role, action, reasons, remarks
                  ) VALUES ($1, CURRENT_TIMESTAMP, 'BILLING_ENTRY', $2, $3, 'FORWARDED', $4, $5)`,
                  [
                    regNo,
                    forwardedBy,
                    receivedBy,
                    `Forwarded from Billing Entry Dashboard to ${receivedBy}`,
                    `Bill ${regNo} (${cleanInv}) forwarded by ${forwardedBy} to ${receivedBy} [TXN: ${billFwdTxnId}, REQ: ${requestId}]`
                  ]
                ).catch(() => {});

                await client.query(`RELEASE SAVEPOINT ${spName}`);
                if (comboKey) {
                  batchSeenKeys.add(comboKey);
                  destLiveComboMap.set(comboKey, {
                    billRegisterNo: regNo,
                    companyCode: identity.companyCode,
                    invoiceNo: cleanInv,
                    status: 'Pending',
                    locationLabel: `${targetDisplay} – Current Batch`
                  });
                }
                forwardedRows.push({
                  ...row,
                  bill_register_no: regNo,
                  company_code: identity.companyCode,
                  transaction_id: billFwdTxnId
                });
              } catch (fwdItemErr) {
                await client.query(`ROLLBACK TO SAVEPOINT ${spName}`);
                if (fwdItemErr && fwdItemErr.code === '23505') {
                  blockedDuplicates.push({
                    billRegisterNo: regNo,
                    companyCode: identity.companyCode,
                    companyName: identity.companyName,
                    invoiceNo: cleanInv,
                    locationLabel: `${targetDisplay} – LIVE Unique Constraint`,
                    reason: `Concurrent Duplicate Blocked in ${targetDisplay} — Company Code: ${identity.companyCode}, Invoice: ${cleanInv}`
                  });
                  continue;
                }
                throw fwdItemErr;
              }
            }

            await client.query('COMMIT');
          } catch (txErr) {
            await client.query('ROLLBACK').catch(() => {});
            throw txErr;
          } finally {
            client.release();
          }

          const state = body.fastMode === true ? { success: true } : await fetchSynchronizedBillState();
          const fCount = forwardedRows.length;
          const forwardedRegNos = forwardedRows.map(r => String(r.bill_register_no || '').trim()).filter(Boolean);
          return res.status(200).json({
            ...state,
            success: true,
            requestId,
            transactionId: forwardTxnId,
            forwardedCount: fCount,
            forwardedRegNos,
            blockedDuplicates,
            duplicateBlocked: fCount === 0 && blockedDuplicates.length > 0,
            confirmationMessage:
              fCount > 0
                ? `${fCount} BILLS FORWARDED SUCCESSFULLY TO ${targetDisplay} – REMOVED FROM NEW BILL DETAILS ONLY (DB MASTER RETAINED).`
                : `FORWARD BLOCKED: ${blockedDuplicates.length} DUPLICATE BILL(S) DETECTED IN ${targetDisplay} LIVE RECORDS.`
          });
        }

        // Synchronised Permanent Delete across Active Table & Central Master Table (new_bill_details + a1 + a4)
        // Identifies by bill_register_no, id, OR (Company + Invoice No), removes permanently so re-entry is allowed immediately
        if (action === 'DELETE_BILL_SYNC') {
          const rawIds = Array.isArray(body.ids) ? body.ids.map(x => Number(x)).filter(n => !isNaN(n) && n > 0) : [];
          const rawRegNos = Array.isArray(body.regNos) ? body.regNos.map(x => String(x || '').trim().toUpperCase()).filter(Boolean) : [];
          const targetInvNorm = body.invoiceNo ? normInvStrict(body.invoiceNo) : '';
          const targetCompNorm = (body.companyName || body.companyNameAndAddress) ? normCompanyKey(body.companyName || body.companyNameAndAddress) : '';
          const deletedBy = String(body.deletedBy || 'Billing Entry Staff').trim();

          if (rawIds.length === 0 && rawRegNos.length === 0 && !targetInvNorm) {
            return res.status(400).json({ success: false, message: 'No bill ID, Register No, or Invoice No provided for deletion.' });
          }

          let deletedCount = 0;
          let deletedRegArr = [];
          try {
            await db.query('BEGIN');
            const targetRegs = new Set(rawRegNos);
            if (rawIds.length > 0) {
              const idLookup = await db.query(
                `SELECT bill_register_no FROM new_bill_details WHERE id = ANY($1::bigint[])
                 UNION
                 SELECT bill_register_no FROM a1 WHERE id = ANY($1::bigint[])
                 UNION
                 SELECT bill_register_no FROM a4 WHERE id = ANY($1::bigint[])`,
                [rawIds]
              );
              (idLookup.rows || []).forEach(r => {
                if (r.bill_register_no) targetRegs.add(String(r.bill_register_no).trim().toUpperCase());
              });
            }
            // Also resolve by Company + Invoice No ONLY if regNos was not already supplied (keeps fastMode < 150ms)
            if (targetInvNorm && targetRegs.size === 0) {
              const invLookup = await db.query(
                `SELECT bill_register_no, company_name_address, invoice_no FROM new_bill_details WHERE COALESCE(TRIM(invoice_no), '') <> ''
                 UNION ALL
                 SELECT bill_register_no, company_name_address, invoice_no FROM a1 WHERE COALESCE(TRIM(invoice_no), '') <> ''
                 UNION ALL
                 SELECT bill_register_no, company_name_address, invoice_no FROM a4 WHERE COALESCE(TRIM(invoice_no), '') <> ''`
              );
              (invLookup.rows || []).forEach(r => {
                if (normInvStrict(r.invoice_no) !== targetInvNorm) return;
                if (targetCompNorm && normCompanyKey(r.company_name_address) !== targetCompNorm) return;
                if (r.bill_register_no) targetRegs.add(String(r.bill_register_no).trim().toUpperCase());
              });
            }

            const regArr = Array.from(targetRegs);
            deletedRegArr = regArr;
            if (regArr.length > 0) {
              const dA1 = await db.query(`DELETE FROM a1 WHERE UPPER(TRIM(bill_register_no)) = ANY($1::text[])`, [regArr]);
              const dA4 = await db.query(`DELETE FROM a4 WHERE UPPER(TRIM(bill_register_no)) = ANY($1::text[])`, [regArr]);
              const dM = await db.query(`DELETE FROM new_bill_details WHERE UPPER(TRIM(bill_register_no)) = ANY($1::text[])`, [regArr]);
              try {
                await db.query(`DELETE FROM bill_save_idempotency WHERE UPPER(TRIM(bill_register_no)) = ANY($1::text[])`, [regArr]);
              } catch (idemDelErr) {}
              // Release live duplicate lock while retaining permanent db_master_bills audit record intact
              try {
                await db.query(
                  `UPDATE bill_live_duplicate_registry
                   SET is_live = FALSE, updated_at = CURRENT_TIMESTAMP
                   WHERE UPPER(TRIM(bill_register_no)) = ANY($1::text[])`,
                  [regArr]
                );
                await db.query(
                  `UPDATE db_master_bills
                   SET is_live_duplicate_eligible = FALSE,
                       record_lifecycle = 'DELETED',
                       updated_at = CURRENT_TIMESTAMP
                   WHERE UPPER(TRIM(bill_register_no)) = ANY($1::text[])`,
                  [regArr]
                );
              } catch (liveRelErr) {}
              deletedCount = Math.max(dM.rowCount || 0, dA1.rowCount || 0, dA4.rowCount || 0);
            } else if (rawIds.length > 0) {
              const dM = await db.query(`DELETE FROM new_bill_details WHERE id = ANY($1::bigint[])`, [rawIds]);
              const dA1 = await db.query(`DELETE FROM a1 WHERE id = ANY($1::bigint[])`, [rawIds]);
              const dA4 = await db.query(`DELETE FROM a4 WHERE id = ANY($1::bigint[])`, [rawIds]);
              deletedCount = Math.max(dM.rowCount || 0, dA1.rowCount || 0, dA4.rowCount || 0);
            }
            await db.query('COMMIT');
          } catch (delErr) {
            await db.query('ROLLBACK').catch(() => {});
            throw delErr;
          }

          // Fast Mode (Quick Delete): skip heavy 6-table full state hydration -> responds in < 150ms!
          if (body.fastMode === true) {
            return res.status(200).json({
              success: true,
              deletedCount,
              deletedRegNos: deletedRegArr,
              message: `${deletedCount} bill(s) permanently deleted.`
            });
          }

          const state = await fetchSynchronizedBillState();
          return res.status(200).json({
            ...state,
            deletedCount,
            message: `${deletedCount} bill(s) permanently deleted from Active Table and Central Master Table.`
          });
        }

        // Synchronised Edit -> Save -> Update across Existing PostgreSQL Tables (new_bill_details + a1 + a4)
        // Strictly updates EXISTING records only (NEVER creates a new DB, NEVER deletes or inserts duplicate rows)
        if (action === 'UPDATE_BILL') {
          const billId = Number(body.id) || 0;
          const origReg = String(body.originalBillRegisterNo || body.billRegisterNo || '').trim();
          const newReg = String(body.billRegisterNo || origReg).trim();
          const compAddr = String(body.companyNameAndAddress || [body.companyName, body.address].filter(Boolean).join(', ') || '').trim();
          const cleanInv = String(body.invoiceNo || '').trim().replace(/\s*[|/]\s*/g, '-');
          const parsedAmt = Math.round(Number(body.amount) || 0);
          const editedBy = String(body.editedBy || body.lastEditedBy || 'Staff').trim();
          const editComment = String(body.editComment || 'Bill updated').trim();
          const sourceTbl = String(body.sourceTable || '').toUpperCase();

          const toIsoDate = (val) => {
            if (!val) return null;
            const s = String(val).trim();
            if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.substring(0, 10);
            const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
            if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
            return null;
          };
          const isoReceivedDate = toIsoDate(body.receivedDate || body.billRegisterDate);
          const isoInvoiceDate = toIsoDate(body.invoiceDate);
          const isoSupplyOrderDate = toIsoDate(body.supplyOrderDate);
          const supplyOrderNo = body.supplyOrderNo != null ? String(body.supplyOrderNo).trim() : null;
          const supplyTo = body.supplyTo != null ? String(body.supplyTo).trim() : null;
          const billForwardTo = body.billForwardTo != null ? String(body.billForwardTo).trim() : null;

          if (!origReg && !billId) {
            return res.status(400).json({ success: false, message: 'Bill ID or Register No is required to update.' });
          }

          // Duplicate Check (Company + Invoice No, excluding this bill itself)
          // For B1 (A1) & CMCHIS (A4): LIVE PENDING BILLS + LIVE PAID BILLS ONLY (NEVER old DB / new_bill_details / hidden / deleted / returned / forwarded)
          if (cleanInv && compAddr) {
            let dupMatch = null;
            if (sourceTbl === 'A1' || sourceTbl === 'A4') {
              const liveTable = sourceTbl === 'A4' ? 'a4' : 'a1';
              const targetInvNorm = normInvStrict(cleanInv);
              const targetCompNorm = normCompanyKey(body.companyName || compAddr);
              const exclOrig = String(origReg || '').trim().toUpperCase();
              const exclNew = String(newReg || '').trim().toUpperCase();
              const liveRes = await db.query(
                `SELECT DISTINCT ON (UPPER(TRIM(bill_register_no)))
                        id, bill_register_no, company_name_address, invoice_no, pending_paid, status
                 FROM ${liveTable}
                 WHERE bill_register_no IS NOT NULL AND TRIM(bill_register_no) <> ''
                   AND COALESCE(TRIM(invoice_no), '') <> ''
                 ORDER BY UPPER(TRIM(bill_register_no)), id DESC`
              );
              for (const row of liveRes.rows || []) {
                const st = String(row.status || '').toUpperCase();
                const pp = String(row.pending_paid || '').toUpperCase();
                const isPaid = st === 'PAID_CLOSED' || pp === 'PAID';
                const isExcludedStatus =
                  /(HIDDEN|REMOVED|DELETED|ARCHIVED|INACTIVE|CANCELLED|OBSOLETE|REJECTED)/.test(st) ||
                  (!isPaid && (
                    st.includes('JAO') ||
                    st.includes('FORWARDED_TO_OS') ||
                    st.includes('FORWARDED_TO_DISTRIBUTE') ||
                    st.includes('FORWARDED_TO_SUPERINTENDENT') ||
                    st.startsWith('RETURNED') ||
                    st.includes('PUSHBACK')
                  ));
                if (isExcludedStatus) continue;

                const rowReg = String(row.bill_register_no || '').trim().toUpperCase();
                if (billId > 0 && Number(row.id) === billId) continue;
                if ((exclOrig && rowReg === exclOrig) || (exclNew && rowReg === exclNew)) continue;

                const rowInv = normInvStrict(row.invoice_no);
                if (!rowInv || rowInv !== targetInvNorm) continue;

                const rowComp = normCompanyKey(row.company_name_address);
                if (targetCompNorm && rowComp && targetCompNorm === rowComp) {
                  dupMatch = {
                    invoiceNo: String(row.invoice_no || cleanInv).trim(),
                    billRegisterNo: String(row.bill_register_no || '—').trim(),
                    tableStatus: isPaid ? 'Paid' : 'Pending',
                    locationLabel: `${sourceTbl === 'A4' ? 'CMCHIS' : 'B1 Assistant'} (${isPaid ? 'Paid Bills' : 'Pending Bills'})`
                  };
                  break;
                }
              }
            } else {
              dupMatch = await findGlobalDuplicateAcrossAllTables({
                companyCode: body.companyCode,
                companyName: body.companyName,
                companyNameAndAddress: compAddr,
                invoiceNo: cleanInv,
                excludeBillRegisterNo: origReg || newReg
              });
            }
            if (dupMatch) {
              return res.status(409).json({
                success: false,
                duplicateBlocked: true,
                match: dupMatch,
                message: `Duplicate Invoice No. "${cleanInv}" already exists in ${dupMatch.locationLabel} (${dupMatch.billRegisterNo}).`
              });
            }
          }

          let updatedMasterCount = 0;
          let updatedA1Count = 0;
          let updatedA4Count = 0;
          let oldSnapshot = null;
          const origRegU = origReg.toUpperCase();
          const newRegU = (newReg || origReg).toUpperCase();
          const isA1Edit = sourceTbl === 'A1' || sourceTbl === 'B1';
          const isA4Edit = sourceTbl === 'A4' || sourceTbl === 'B4' || sourceTbl === 'CMCHIS';

          try {
            // 0. Capture Old Values for Audit History BEFORE Transaction
            try {
              const oldRes = await db.query(
                `SELECT id, bill_register_no, invoice_no, invoice_date, amount, company_name_address
                 FROM new_bill_details
                 WHERE ($1 <> '' AND UPPER(TRIM(bill_register_no)) = $1)
                    OR ($2 > 0 AND $3 = 'MASTER' AND id = $2)
                 LIMIT 1`,
                [origRegU, billId, sourceTbl || 'MASTER']
              );
              if (oldRes.rows && oldRes.rows.length > 0) {
                oldSnapshot = oldRes.rows[0];
              }
            } catch (oldErr) {}

            await db.query('BEGIN');

            // 1. Update existing record in new_bill_details (DB MASTER) — NEVER INSERT
            const mRes = await db.query(
              `UPDATE new_bill_details
               SET bill_register_no = COALESCE(NULLIF($1, ''), bill_register_no),
                   received_date = COALESCE($2::date, received_date),
                   company_name_address = COALESCE(NULLIF($3, ''), company_name_address),
                   invoice_no = COALESCE(NULLIF($4, ''), invoice_no),
                   invoice_date = COALESCE($5::date, invoice_date),
                   amount = $6,
                   supply_order_no = COALESCE($7, supply_order_no),
                   supply_order_date = COALESCE($8::date, supply_order_date),
                   supply_to = COALESCE($9, supply_to),
                   bill_forward_to = COALESCE($10, bill_forward_to),
                   updated_at = CURRENT_TIMESTAMP
               WHERE ($11 <> '' AND UPPER(TRIM(bill_register_no)) = $11)
                  OR ($12 > 0 AND $13 = 'MASTER' AND id = $12)`,
              [
                newReg, isoReceivedDate, compAddr, cleanInv, isoInvoiceDate, parsedAmt,
                supplyOrderNo, isoSupplyOrderDate, supplyTo, billForwardTo,
                origRegU, billId, sourceTbl || 'MASTER'
              ]
            );
            updatedMasterCount = mRes.rowCount || 0;

            // 2. Update existing record in a1 (B1 Assistant Existing Master DB)
            const a1Res = await db.query(
              `UPDATE a1
               SET bill_register_no = COALESCE(NULLIF($1, ''), bill_register_no),
                   received_date = COALESCE($2::date, received_date),
                   company_name_address = COALESCE(NULLIF($3, ''), company_name_address),
                   invoice_no = COALESCE(NULLIF($4, ''), invoice_no),
                   invoice_date = COALESCE($5::date, invoice_date),
                   amount = $6,
                   supply_order_no = COALESCE($7, supply_order_no)
               WHERE ($8 <> '' AND UPPER(TRIM(bill_register_no)) = $8)
                  OR ($9 > 0 AND ($10 = 'A1' OR $10 = 'B1') AND id = $9)`,
              [newReg, isoReceivedDate, compAddr, cleanInv, isoInvoiceDate, parsedAmt, supplyOrderNo, origRegU, billId, sourceTbl]
            );
            updatedA1Count = a1Res.rowCount || 0;

            // 3. Update existing record in a4 (B4 CMCHIS Assistant Existing Master DB)
            const a4Res = await db.query(
              `UPDATE a4
               SET bill_register_no = COALESCE(NULLIF($1, ''), bill_register_no),
                   received_date = COALESCE($2::date, received_date),
                   company_name_address = COALESCE(NULLIF($3, ''), company_name_address),
                   invoice_no = COALESCE(NULLIF($4, ''), invoice_no),
                   invoice_date = COALESCE($5::date, invoice_date),
                   amount = $6,
                   supply_order_no = COALESCE($7, supply_order_no)
               WHERE ($8 <> '' AND UPPER(TRIM(bill_register_no)) = $8)
                  OR ($9 > 0 AND ($10 = 'A4' OR $10 = 'B4' OR $10 = 'CMCHIS') AND id = $9)`,
              [newReg, isoReceivedDate, compAddr, cleanInv, isoInvoiceDate, parsedAmt, supplyOrderNo, origRegU, billId, sourceTbl]
            );
            updatedA4Count = a4Res.rowCount || 0;

            // MANDATORY ROLLBACK GUARD: DB MASTER must be updated, and source Assistant table must be updated
            if (updatedMasterCount === 0 || (isA1Edit && updatedA1Count === 0) || (isA4Edit && updatedA4Count === 0)) {
              await db.query('ROLLBACK');
              return res.status(500).json({
                success: false,
                dbMasterUpdated: false,
                assistantSynchronised: false,
                verified: false,
                updatedMasterCount,
                updatedA1Count,
                updatedA4Count,
                message: 'Bill Update Failed! DB MASTER Synchronisation Failed. Changes have not been confirmed. Please retry.'
              });
            }

            // 4. Permanent Audit Trail (Old Value -> New Value + Edited Date)
            try {
              const oldSummary = oldSnapshot
                ? `OLD[Reg:${oldSnapshot.bill_register_no || '—'}, Inv:${oldSnapshot.invoice_no || '—'}, Amt:${oldSnapshot.amount ?? '—'}]`
                : 'OLD[N/A]';
              const newSummary = `NEW[Reg:${newReg || origReg}, Inv:${cleanInv}, Amt:${parsedAmt}]`;
              await db.query(
                `INSERT INTO bill_correction_audit_trails (
                  bill_register_no, created_at, from_role, from_user_name, to_role, action, reasons, remarks
                ) VALUES ($1, CURRENT_TIMESTAMP, $2, $3, $2, 'EDITED', $4, $5)`,
                [
                  newReg || origReg || String(billId),
                  sourceTbl || 'BILLING_ENTRY',
                  editedBy,
                  editComment,
                  `${oldSummary} -> ${newSummary} | EditedAt:${new Date().toISOString()} (Master:${updatedMasterCount}, A1:${updatedA1Count}, A4:${updatedA4Count})`
                ]
              );
            } catch (auditErr) {}

            await db.query('COMMIT');
          } catch (updErr) {
            await db.query('ROLLBACK').catch(() => {});
            throw updErr;
          }

          // 5. MANDATORY READ-AFTER-WRITE VERIFICATION (Re-read DB MASTER & Assistant table after COMMIT)
          const verifyMasterRes = await db.query(
            `SELECT id, bill_register_no, invoice_no, invoice_date, amount, company_name_address
             FROM new_bill_details
             WHERE ($1 <> '' AND UPPER(TRIM(bill_register_no)) = $1)
                OR ($2 > 0 AND $3 = 'MASTER' AND id = $2)
             LIMIT 1`,
            [newRegU, billId, sourceTbl || 'MASTER']
          );
          const verifiedMasterRow = (verifyMasterRes.rows && verifyMasterRes.rows[0]) || null;

          let verifiedAssistantRow = null;
          if (isA1Edit) {
            const verifyA1Res = await db.query(
              `SELECT id, bill_register_no, invoice_no, invoice_date, amount, company_name_address
               FROM a1
               WHERE ($1 <> '' AND UPPER(TRIM(bill_register_no)) = $1) OR ($2 > 0 AND id = $2)
               ORDER BY id DESC LIMIT 1`,
              [newRegU, billId]
            );
            verifiedAssistantRow = (verifyA1Res.rows && verifyA1Res.rows[0]) || null;
          } else if (isA4Edit) {
            const verifyA4Res = await db.query(
              `SELECT id, bill_register_no, invoice_no, invoice_date, amount, company_name_address
               FROM a4
               WHERE ($1 <> '' AND UPPER(TRIM(bill_register_no)) = $1) OR ($2 > 0 AND id = $2)
               ORDER BY id DESC LIMIT 1`,
              [newRegU, billId]
            );
            verifiedAssistantRow = (verifyA4Res.rows && verifyA4Res.rows[0]) || null;
          }

          const masterVerified = Boolean(
            verifiedMasterRow &&
            (!cleanInv || normInvStrict(verifiedMasterRow.invoice_no) === normInvStrict(cleanInv)) &&
            Math.round(Number(verifiedMasterRow.amount) || 0) === parsedAmt
          );
          const assistantVerified = (!isA1Edit && !isA4Edit) || Boolean(
            verifiedAssistantRow &&
            (!cleanInv || normInvStrict(verifiedAssistantRow.invoice_no) === normInvStrict(cleanInv)) &&
            Math.round(Number(verifiedAssistantRow.amount) || 0) === parsedAmt
          );

          if (!masterVerified || !assistantVerified) {
            return res.status(500).json({
              success: false,
              dbMasterUpdated: masterVerified,
              assistantSynchronised: assistantVerified,
              verified: false,
              message: 'Bill Update Failed! DB MASTER Read-After-Write Verification Failed. Changes have not been confirmed. Please retry.'
            });
          }

          const state = await fetchSynchronizedBillState();
          return res.status(200).json({
            ...state,
            success: true,
            dbMasterUpdated: true,
            assistantSynchronised: true,
            verified: true,
            verifiedMasterRow,
            verifiedAssistantRow,
            updatedMasterCount,
            updatedA1Count,
            updatedA4Count,
            message: 'Bill Updated Successfully! DB MASTER Updated & Verified.'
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
    // ---------------------------------------------------------
    // 14B. PERMANENT PATIENT SUMMARY REPORTS
    //      (/api/patient-summary-reports)
    // ---------------------------------------------------------
    if (route === 'patient-summary-reports') {
      const mapReportRow = (r) => ({
        id: Number(r.id),
        patientId: r.patient_id,
        patientName: r.patient_name || '',
        age: r.age || '',
        gender: r.gender || '',
        wardName: r.ward_name || '',
        caseType: r.case_type || '',
        mobileNo: r.mobile_no || '',
        motherName: r.mother_name || '',
        address: r.address || '',
        admissionDate: r.admission_date || '',
        admissionTime: r.admission_time || '',
        dischargeType: r.discharge_type || 'Normal Discharge',
        dischargeDate: r.discharge_date || '',
        dischargeTime: r.discharge_time || '',
        conditionAtDischarge: r.condition_at_discharge || 'Stable / Improved',
        customCondition: r.custom_condition || '',
        clinicalSummary: r.clinical_summary || '',
        savedBy: r.saved_by || '',
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
        updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : ''
      });

      if (req.method === 'GET') {
        const patientId = String(req.query?.patientId || '').trim();
        const search = String(req.query?.search || '').trim();
        if (patientId) {
          const singleRes = await db.query(
            `SELECT * FROM patient_summary_reports WHERE LOWER(TRIM(patient_id)) = LOWER(TRIM($1)) LIMIT 1`,
            [patientId]
          );
          const row = singleRes.rows?.[0];
          return res.status(200).json({
            success: true,
            report: row ? mapReportRow(row) : null
          });
        }

        const listRes = search
          ? await db.query(
              `SELECT * FROM patient_summary_reports
               WHERE LOWER(patient_id) LIKE LOWER($1) OR LOWER(patient_name) LIKE LOWER($1)
               ORDER BY updated_at DESC, id DESC
               LIMIT 500`,
              [`%${search}%`]
            )
          : await db.query(
              `SELECT * FROM patient_summary_reports ORDER BY updated_at DESC, id DESC LIMIT 500`
            );
        return res.status(200).json({
          success: true,
          reports: (listRes.rows || []).map(mapReportRow)
        });
      }

      if (req.method === 'POST' || req.method === 'PUT') {
        const patientId = String(body.patientId || '').trim();
        if (!patientId) {
          return res.status(400).json({ success: false, error: 'patientId is required' });
        }
        const upsertRes = await db.query(
          `INSERT INTO patient_summary_reports (
            patient_id, patient_name, age, gender, ward_name, case_type,
            mobile_no, mother_name, address, admission_date, admission_time,
            discharge_type, discharge_date, discharge_time,
            condition_at_discharge, custom_condition, clinical_summary, saved_by,
            created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6,
            $7, $8, $9, $10, $11,
            $12, $13, $14,
            $15, $16, $17, $18,
            CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
          )
          ON CONFLICT (patient_id) DO UPDATE SET
            patient_name = COALESCE(NULLIF(EXCLUDED.patient_name, ''), patient_summary_reports.patient_name),
            age = COALESCE(NULLIF(EXCLUDED.age, ''), patient_summary_reports.age),
            gender = COALESCE(NULLIF(EXCLUDED.gender, ''), patient_summary_reports.gender),
            ward_name = COALESCE(NULLIF(EXCLUDED.ward_name, ''), patient_summary_reports.ward_name),
            case_type = COALESCE(NULLIF(EXCLUDED.case_type, ''), patient_summary_reports.case_type),
            mobile_no = COALESCE(NULLIF(EXCLUDED.mobile_no, ''), patient_summary_reports.mobile_no),
            mother_name = COALESCE(NULLIF(EXCLUDED.mother_name, ''), patient_summary_reports.mother_name),
            address = COALESCE(NULLIF(EXCLUDED.address, ''), patient_summary_reports.address),
            admission_date = COALESCE(NULLIF(EXCLUDED.admission_date, ''), patient_summary_reports.admission_date),
            admission_time = COALESCE(NULLIF(EXCLUDED.admission_time, ''), patient_summary_reports.admission_time),
            discharge_type = EXCLUDED.discharge_type,
            discharge_date = EXCLUDED.discharge_date,
            discharge_time = EXCLUDED.discharge_time,
            condition_at_discharge = EXCLUDED.condition_at_discharge,
            custom_condition = EXCLUDED.custom_condition,
            clinical_summary = EXCLUDED.clinical_summary,
            saved_by = COALESCE(NULLIF(EXCLUDED.saved_by, ''), patient_summary_reports.saved_by),
            updated_at = CURRENT_TIMESTAMP
          RETURNING *`,
          [
            patientId,
            String(body.patientName || '').trim(),
            body.age != null ? String(body.age).trim() : '',
            String(body.gender || '').trim(),
            String(body.wardName || '').trim(),
            String(body.caseType || '').trim(),
            String(body.mobileNo || '').trim(),
            String(body.motherName || '').trim(),
            String(body.address || '').trim(),
            String(body.admissionDate || '').trim(),
            String(body.admissionTime || '').trim(),
            String(body.dischargeType || 'Normal Discharge').trim(),
            String(body.dischargeDate || '').trim(),
            String(body.dischargeTime || '').trim(),
            String(body.conditionAtDischarge || 'Stable / Improved').trim(),
            String(body.customCondition || '').trim(),
            String(body.clinicalSummary || ''),
            String(body.savedBy || '').trim()
          ]
        );
        return res.status(200).json({
          success: true,
          report: mapReportRow(upsertRes.rows[0])
        });
      }

      return res.status(405).json({ success: false, error: 'Method not allowed' });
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

    // 19. Dedicated 3-Dashboard SQL DB Tables (`wmo_dashboard_db`, `chief_pharmacist_dashboard_db`, `tender_assistant_dashboard_db`) + SQL File Export + Hard Cascade Delete + Audit History
    if (route === 'dashboard-db') {
      const DASHBOARD_TABLE_MAP = {
        WARD_MO: 'wmo_dashboard_db',
        PHARMACIST: 'chief_pharmacist_dashboard_db',
        TENDER_ASST: 'tender_assistant_dashboard_db',
      };
      const DASHBOARD_LABEL_MAP = {
        WARD_MO: 'Ward Medical Officer Dashboard',
        PHARMACIST: 'Chief Pharmacist Dashboard',
        TENDER_ASST: 'Tender Assistant Dashboard',
      };

      for (const tbl of Object.values(DASHBOARD_TABLE_MAP)) {
        await safeExec(
          db,
          `CREATE TABLE IF NOT EXISTS ${tbl} (
            id BIGSERIAL PRIMARY KEY,
            record_id VARCHAR(255) NOT NULL,
            reference_no VARCHAR(255) NOT NULL,
            ward_name VARCHAR(255),
            doctor_name VARCHAR(255),
            category VARCHAR(255),
            requirement_type VARCHAR(120),
            status VARCHAR(120),
            items_count INTEGER DEFAULT 0,
            total_amount NUMERIC(14,2) DEFAULT 0,
            payload_json TEXT,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
          );`
        );
      }

      const sqlEscape = (val) => {
        if (val === null || val === undefined) return 'NULL';
        return `'${String(val).replace(/'/g, "''")}'`;
      };

      if (req.method === 'GET') {
        const dashParam = String(req.query?.dashboard || 'ALL').trim().toUpperCase();
        const formatParam = String(req.query?.format || 'json').trim().toLowerCase();

        // Downloadable .sql dump file for a single dashboard table
        if (formatParam === 'sql' && DASHBOARD_TABLE_MAP[dashParam]) {
          const tbl = DASHBOARD_TABLE_MAP[dashParam];
          const rowsQ = await db.query(`SELECT * FROM ${tbl} ORDER BY updated_at DESC, id DESC LIMIT 2000`);
          const lines = [
            `-- Government Hospital, Virudhachalam — ${DASHBOARD_LABEL_MAP[dashParam]} SQL DB File`,
            `-- Table: ${tbl}`,
            `-- Exported At: ${new Date().toISOString()}`,
            `-- Total Records: ${rowsQ.rows.length}`,
            ``,
            `CREATE TABLE IF NOT EXISTS ${tbl} (`,
            `  id BIGSERIAL PRIMARY KEY,`,
            `  record_id VARCHAR(255) NOT NULL,`,
            `  reference_no VARCHAR(255) NOT NULL,`,
            `  ward_name VARCHAR(255),`,
            `  doctor_name VARCHAR(255),`,
            `  category VARCHAR(255),`,
            `  requirement_type VARCHAR(120),`,
            `  status VARCHAR(120),`,
            `  items_count INTEGER DEFAULT 0,`,
            `  total_amount NUMERIC(14,2) DEFAULT 0,`,
            `  payload_json TEXT,`,
            `  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,`,
            `  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP`,
            `);`,
            ``,
          ];
          for (const r of rowsQ.rows) {
            lines.push(
              `INSERT INTO ${tbl} (record_id, reference_no, ward_name, doctor_name, category, requirement_type, status, items_count, total_amount, payload_json, created_at, updated_at) VALUES (${sqlEscape(r.record_id)}, ${sqlEscape(r.reference_no)}, ${sqlEscape(r.ward_name)}, ${sqlEscape(r.doctor_name)}, ${sqlEscape(r.category)}, ${sqlEscape(r.requirement_type)}, ${sqlEscape(r.status)}, ${Number(r.items_count || 0)}, ${Number(r.total_amount || 0).toFixed(2)}, ${sqlEscape(r.payload_json)}, ${sqlEscape(r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString())}, ${sqlEscape(r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString())});`
            );
          }
          res.setHeader('Content-Type', 'application/sql; charset=utf-8');
          res.setHeader('Content-Disposition', `attachment; filename="${tbl}_${new Date().toISOString().slice(0, 10)}.sql"`);
          return res.status(200).send(lines.join('\n'));
        }

        const [wmoQ, cpQ, taQ, auditQ] = await Promise.all([
          db.query(`SELECT * FROM wmo_dashboard_db ORDER BY updated_at DESC, id DESC LIMIT 500`),
          db.query(`SELECT * FROM chief_pharmacist_dashboard_db ORDER BY updated_at DESC, id DESC LIMIT 500`),
          db.query(`SELECT * FROM tender_assistant_dashboard_db ORDER BY updated_at DESC, id DESC LIMIT 500`),
          db.query(`SELECT * FROM tender_audit_history ORDER BY created_at DESC, id DESC LIMIT 300`),
        ]);

        const mapRow = (r, dashKey) => ({
          id: Number(r.id),
          dashboard: dashKey,
          tableName: DASHBOARD_TABLE_MAP[dashKey],
          recordId: r.record_id,
          referenceNo: r.reference_no,
          wardName: r.ward_name || '',
          doctorName: r.doctor_name || '',
          category: r.category || '',
          requirementType: r.requirement_type || '',
          status: r.status || '',
          itemsCount: Number(r.items_count || 0),
          totalAmount: Number(r.total_amount || 0),
          payload: safeJsonParse(r.payload_json, null),
          createdAt: formatDateTimeCol(r.created_at),
          updatedAt: formatDateTimeCol(r.updated_at),
        });

        return res.status(200).json({
          success: true,
          tables: DASHBOARD_TABLE_MAP,
          counts: {
            WARD_MO: wmoQ.rows.length,
            PHARMACIST: cpQ.rows.length,
            TENDER_ASST: taQ.rows.length,
          },
          records: {
            WARD_MO: wmoQ.rows.map((r) => mapRow(r, 'WARD_MO')),
            PHARMACIST: cpQ.rows.map((r) => mapRow(r, 'PHARMACIST')),
            TENDER_ASST: taQ.rows.map((r) => mapRow(r, 'TENDER_ASST')),
          },
          auditHistory: auditQ.rows.map((a) => ({
            id: Number(a.id),
            referenceNo: a.reference_no || '',
            userName: a.user_name || '',
            userRole: a.user_role || '',
            actionType: a.action_type || '',
            previousData: a.previous_data || '',
            updatedData: a.updated_data || '',
            remarks: a.remarks || '',
            status: a.status || '',
            timestamp: formatDateTimeCol(a.created_at),
          })),
        });
      }

      if (req.method === 'POST') {
        const action = String(body.action || '').trim().toUpperCase();
        const dashKey = String(body.dashboard || 'WARD_MO').trim().toUpperCase();
        const tbl = DASHBOARD_TABLE_MAP[dashKey] || 'wmo_dashboard_db';

        if (action === 'SYNC_BATCH' || action === 'SYNC_RECORD') {
          const list = action === 'SYNC_BATCH'
            ? (Array.isArray(body.records) ? body.records : [])
            : (body.record ? [body.record] : []);
          let synced = 0;
          for (const rec of list) {
            const refNo = String(rec.referenceNo || rec.originalRefNo || rec.tenderFileNo || '').trim();
            const recId = String(rec.recordId || rec.id || refNo).trim();
            if (!refNo || !recId) continue;
            const cleanRef = refNo.split(/\s+Dated:/i)[0].trim();
            const itemsArr = Array.isArray(rec.items) ? rec.items : [];
            const totalAmt = Number(
              rec.totalAmount ??
                itemsArr.reduce((s, it) => s + Number(it.approvedRate || it.rate || 0) * Number(it.requiredQty || 1), 0)
            );
            const existing = await db.query(
              `SELECT id FROM ${tbl} WHERE record_id = $1 OR LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($2) LIMIT 1`,
              [recId, cleanRef]
            );
            if (existing.rows.length > 0) {
              await db.query(
                `UPDATE ${tbl}
                 SET reference_no = $2, ward_name = $3, doctor_name = $4, category = $5,
                     requirement_type = $6, status = $7, items_count = $8, total_amount = $9,
                     payload_json = $10, updated_at = NOW()
                 WHERE id = $1`,
                [
                  existing.rows[0].id,
                  refNo,
                  rec.wardName || '',
                  rec.doctorName || '',
                  rec.category || '',
                  rec.requirementType || (rec.isIndentRequisition ? 'Indent Preparation' : 'Quotation Preparation'),
                  rec.status || rec.workflowStatus || 'ACTIVE',
                  itemsArr.length || Number(rec.itemsCount || 0),
                  totalAmt,
                  JSON.stringify(rec),
                ]
              );
            } else {
              await db.query(
                `INSERT INTO ${tbl}
                  (record_id, reference_no, ward_name, doctor_name, category, requirement_type, status, items_count, total_amount, payload_json, created_at, updated_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW(),NOW())`,
                [
                  recId,
                  refNo,
                  rec.wardName || '',
                  rec.doctorName || '',
                  rec.category || '',
                  rec.requirementType || (rec.isIndentRequisition ? 'Indent Preparation' : 'Quotation Preparation'),
                  rec.status || rec.workflowStatus || 'ACTIVE',
                  itemsArr.length || Number(rec.itemsCount || 0),
                  totalAmt,
                  JSON.stringify(rec),
                ]
              );
            }
            synced += 1;
          }
          return res.status(200).json({ success: true, table: tbl, synced });
        }

        if (action === 'DELETE_RECORD') {
          const refNo = String(body.referenceNo || '').trim();
          const cleanRef = refNo.split(/\s+Dated:/i)[0].trim();
          const recId = String(body.recordId || '').trim();
          if (!cleanRef && !recId) {
            return res.status(400).json({ success: false, error: 'referenceNo or recordId required' });
          }

          // Hard-DELETE from ALL 3 Dashboard DB tables + ALL Central SQL tables
          const deleteTargets = [
            `DELETE FROM wmo_dashboard_db WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1) OR record_id = $2`,
            `DELETE FROM chief_pharmacist_dashboard_db WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1) OR record_id = $2`,
            `DELETE FROM tender_assistant_dashboard_db WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1) OR record_id = $2`,
            `DELETE FROM etender_requirements WHERE LOWER(SPLIT_PART(original_requirement_ref_no, ' Dated:', 1)) = LOWER($1) OR requirement_id = $2`,
          ];
          for (const qStr of deleteTargets) {
            await safeExec(db, qStr, [cleanRef, recId]);
          }
          const deleteByRefOnly = [
            `DELETE FROM ward_medical_officer_requisitions WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1)`,
            `DELETE FROM wmo_pdf_letters WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1)`,
            `DELETE FROM tender_assistant_comparative_files WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1)`,
            `DELETE FROM quotation_date_settings WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1)`,
            `DELETE FROM quotation_company_list WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1)`,
            `DELETE FROM quotation_companies WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1)`,
            `DELETE FROM quotation_references WHERE LOWER(SPLIT_PART(reference_no, ' Dated:', 1)) = LOWER($1)`,
          ];
          for (const qStr of deleteByRefOnly) {
            await safeExec(db, qStr, [cleanRef]);
          }

          await appendAuditRecord(db, {
            referenceNo: cleanRef || recId,
            userName: body.userName || DASHBOARD_LABEL_MAP[dashKey] || 'Admin',
            userRole: DASHBOARD_LABEL_MAP[dashKey] || dashKey,
            actionType: 'PERMANENT_DELETE_DB_SQL',
            previousData: `Dashboard: ${tbl} | Record: ${cleanRef || recId}`,
            updatedData: 'Permanently Deleted from DB & PostgreSQL SQL Tables',
            remarks: body.reason || `Deleted permanently from ${tbl} and all SQL tables`,
            status: 'Deleted (DB + SQL)',
          });

          return res.status(200).json({
            success: true,
            deleted: true,
            referenceNo: cleanRef || recId,
            message: `Record "${cleanRef || recId}" permanently deleted from DB & SQL tables (logged in Audit History).`,
          });
        }

        return res.status(400).json({ success: false, error: `Unsupported action: ${action}` });
      }
    }

    // 20. Isolated Stock / Storage Management (`storage_management_records` & permanent `storage_management_audit_history`)
    // Strictly isolated from Quotation Entry — never touches Quotation tables!
    if (route === 'storage-management') {
      await safeExec(
        db,
        `CREATE TABLE IF NOT EXISTS storage_management_records (
          id BIGSERIAL PRIMARY KEY,
          entry_date VARCHAR(64) NOT NULL,
          reference_no VARCHAR(255) NOT NULL,
          item_name VARCHAR(500) NOT NULL,
          unit VARCHAR(64) DEFAULT 'No',
          qty NUMERIC(14,2) DEFAULT 0,
          received_details TEXT DEFAULT '',
          send_details TEXT DEFAULT '',
          other_details TEXT DEFAULT '',
          created_by VARCHAR(255) DEFAULT 'Hospital Staff',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );`
      );
      await safeExec(
        db,
        `CREATE TABLE IF NOT EXISTS storage_management_audit_history (
          id BIGSERIAL PRIMARY KEY,
          reference_no VARCHAR(255) NOT NULL,
          item_name VARCHAR(500) DEFAULT '',
          qty NUMERIC(14,2) DEFAULT 0,
          action_type VARCHAR(120) DEFAULT 'PERMANENT_DELETE',
          deleted_by VARCHAR(255) DEFAULT 'Hospital Admin',
          deleted_date VARCHAR(64) NOT NULL,
          deleted_time VARCHAR(64) NOT NULL,
          details TEXT DEFAULT '',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );`
      );

      const sqlEsc = (val) => (val === null || val === undefined ? 'NULL' : `'${String(val).replace(/'/g, "''")}'`);

      if (req.method === 'GET') {
        const formatParam = String(req.query?.format || 'json').trim().toLowerCase();
        const recQ = await db.query(`SELECT * FROM storage_management_records ORDER BY updated_at DESC, id DESC LIMIT 2000`);
        if (formatParam === 'sql') {
          const lines = [
            `-- Government Hospital, Virudhachalam — Stock / Storage Management SQL DB File`,
            `-- Table: storage_management_records`,
            `-- Exported At: ${new Date().toISOString()}`,
            `-- Total Active Records: ${recQ.rows.length}`,
            ``,
            `CREATE TABLE IF NOT EXISTS storage_management_records (`,
            `  id BIGSERIAL PRIMARY KEY,`,
            `  entry_date VARCHAR(64) NOT NULL,`,
            `  reference_no VARCHAR(255) NOT NULL,`,
            `  item_name VARCHAR(500) NOT NULL,`,
            `  unit VARCHAR(64) DEFAULT 'No',`,
            `  qty NUMERIC(14,2) DEFAULT 0,`,
            `  received_details TEXT DEFAULT '',`,
            `  send_details TEXT DEFAULT '',`,
            `  other_details TEXT DEFAULT '',`,
            `  created_by VARCHAR(255) DEFAULT 'Hospital Staff',`,
            `  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,`,
            `  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP`,
            `);`,
            ``,
          ];
          for (const r of recQ.rows) {
            lines.push(
              `INSERT INTO storage_management_records (entry_date, reference_no, item_name, unit, qty, received_details, send_details, other_details, created_by) VALUES (${sqlEsc(r.entry_date)}, ${sqlEsc(r.reference_no)}, ${sqlEsc(r.item_name)}, ${sqlEsc(r.unit)}, ${Number(r.qty || 0)}, ${sqlEsc(r.received_details)}, ${sqlEsc(r.send_details)}, ${sqlEsc(r.other_details)}, ${sqlEsc(r.created_by)});`
            );
          }
          res.setHeader('Content-Type', 'application/sql; charset=utf-8');
          res.setHeader('Content-Disposition', `attachment; filename="Storage_Management_SQL_DB_${new Date().toISOString().slice(0, 10)}.sql"`);
          return res.status(200).send(lines.join('\n'));
        }

        const auditQ = await db.query(`SELECT * FROM storage_management_audit_history ORDER BY created_at DESC, id DESC LIMIT 1000`);
        return res.status(200).json({
          success: true,
          records: recQ.rows.map((r) => ({
            id: Number(r.id),
            date: r.entry_date || '',
            referenceNo: r.reference_no || '',
            itemName: r.item_name || '',
            unit: r.unit || 'No',
            qty: Number(r.qty || 0),
            receivedDetails: r.received_details || '',
            sendDetails: r.send_details || '',
            otherDetails: r.other_details || '',
            createdBy: r.created_by || '',
            updatedAt: formatDateTimeCol(r.updated_at),
          })),
          auditHistory: auditQ.rows.map((a) => ({
            id: Number(a.id),
            referenceNo: a.reference_no || '',
            itemName: a.item_name || '',
            qty: Number(a.qty || 0),
            actionType: a.action_type || 'PERMANENT_DELETE',
            deletedBy: a.deleted_by || '',
            deletedDate: a.deleted_date || '',
            deletedTime: a.deleted_time || '',
            details: a.details || '',
          })),
        });
      }

      if (req.method === 'POST') {
        const action = String(body.action || '').trim().toUpperCase();

        if (action === 'SAVE_RECORD') {
          const entryDate = String(body.date || new Date().toLocaleDateString('en-GB')).trim();
          const refNo = String(body.referenceNo || '').trim();
          const itemName = String(body.itemName || '').trim();
          const unit = String(body.unit || 'No').trim();
          const qty = Number(body.qty || 0);
          const receivedDetails = String(body.receivedDetails || '').trim();
          const sendDetails = String(body.sendDetails || '').trim();
          const otherDetails = String(body.otherDetails || '').trim();
          const createdBy = String(body.createdBy || 'Hospital Staff').trim();

          if (!refNo || !itemName) {
            return res.status(400).json({ success: false, error: 'Reference No. and Item Name are required.' });
          }

          const existing = await db.query(
            `SELECT id FROM storage_management_records WHERE LOWER(reference_no) = LOWER($1) LIMIT 1`,
            [refNo]
          );
          if (existing.rows.length > 0) {
            await db.query(
              `UPDATE storage_management_records
               SET entry_date = $2, item_name = $3, unit = $4, qty = $5,
                   received_details = $6, send_details = $7, other_details = $8,
                   created_by = $9, updated_at = NOW()
               WHERE id = $1`,
              [existing.rows[0].id, entryDate, itemName, unit, qty, receivedDetails, sendDetails, otherDetails, createdBy]
            );
          } else {
            await db.query(
              `INSERT INTO storage_management_records
                (entry_date, reference_no, item_name, unit, qty, received_details, send_details, other_details, created_by, created_at, updated_at)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW(),NOW())`,
              [entryDate, refNo, itemName, unit, qty, receivedDetails, sendDetails, otherDetails, createdBy]
            );
          }
          return res.status(200).json({ success: true, referenceNo: refNo });
        }

        if (action === 'DELETE_RECORD') {
          const refNo = String(body.referenceNo || '').trim();
          if (!refNo) {
            return res.status(400).json({ success: false, error: 'Reference No. is required for deletion.' });
          }

          const targetQ = await db.query(
            `SELECT * FROM storage_management_records WHERE LOWER(reference_no) = LOWER($1) LIMIT 1`,
            [refNo]
          );
          const targetRow = targetQ.rows[0] || null;
          const itemName = String(targetRow?.item_name || body.itemName || '').trim();
          const qty = Number(targetRow?.qty ?? body.qty ?? 0);
          const deletedBy = String(body.deletedBy || 'Hospital Admin').trim();

          await db.query(`DELETE FROM storage_management_records WHERE LOWER(reference_no) = LOWER($1)`, [refNo]);

          // Verify deletion status in SQL before reporting success
          const verifyQ = await db.query(
            `SELECT COUNT(*)::int AS cnt FROM storage_management_records WHERE LOWER(reference_no) = LOWER($1)`,
            [refNo]
          );
          if (Number(verifyQ.rows[0]?.cnt || 0) > 0) {
            return res.status(500).json({
              success: false,
              error: `Verification failed: Record "${refNo}" still exists in SQL Database.`,
            });
          }

          // Permanent Audit History record (NEVER deleted)
          const nowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
          const dd = String(nowIst.getUTCDate()).padStart(2, '0');
          const mm = String(nowIst.getUTCMonth() + 1).padStart(2, '0');
          const yyyy = nowIst.getUTCFullYear();
          const hh = String(nowIst.getUTCHours()).padStart(2, '0');
          const min = String(nowIst.getUTCMinutes()).padStart(2, '0');
          const sec = String(nowIst.getUTCSeconds()).padStart(2, '0');
          const deletedDate = `${dd}-${mm}-${yyyy}`;
          const deletedTime = `${hh}:${min}:${sec} IST`;

          await db.query(
            `INSERT INTO storage_management_audit_history
              (reference_no, item_name, qty, action_type, deleted_by, deleted_date, deleted_time, details, created_at)
             VALUES ($1,$2,$3,'PERMANENT_DELETE',$4,$5,$6,$7,NOW())`,
            [
              refNo,
              itemName,
              qty,
              deletedBy,
              deletedDate,
              deletedTime,
              'Verified Permanent Deletion from Main Software, SQL DB, DB File & DB Excel',
            ]
          );

          return res.status(200).json({
            success: true,
            verifiedDeleted: true,
            referenceNo: refNo,
            deletedDate,
            deletedTime,
          });
        }

        return res.status(400).json({ success: false, error: `Unsupported action: ${action}` });
      }
    }

    // 21. Record Room Master Register Inventory (`record_room_register_inventory`)
    // Shared Master DB between standalone Register Inventory Input (/register-input) & Record Room Dashboard
    if (route === 'record-room-inventory') {
      await safeExec(
        db,
        `CREATE TABLE IF NOT EXISTS record_room_register_inventory (
          id BIGSERIAL PRIMARY KEY,
          ref_no VARCHAR(100) NOT NULL,
          record_type VARCHAR(32) DEFAULT 'DEPARTMENT',
          employee_name VARCHAR(255) NOT NULL,
          designation VARCHAR(255) DEFAULT '',
          department_or_ward VARCHAR(255) NOT NULL,
          register_name VARCHAR(500) NOT NULL,
          total_pages INTEGER DEFAULT 0,
          book_size VARCHAR(64) DEFAULT 'A4 Size Book',
          auto_no VARCHAR(64) DEFAULT '',
          lock_status VARCHAR(32) DEFAULT 'Unlocked',
          received_date VARCHAR(32) DEFAULT '',
          period_from VARCHAR(32) DEFAULT '',
          period_to VARCHAR(32) DEFAULT '',
          rack_no VARCHAR(64) DEFAULT '',
          shelf_no VARCHAR(64) DEFAULT '',
          retention_period VARCHAR(64) DEFAULT '5 Years',
          source VARCHAR(64) DEFAULT 'REGISTER_INPUT',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );`
      );
      await safeExec(db, `ALTER TABLE record_room_register_inventory ADD COLUMN IF NOT EXISTS total_pages INTEGER DEFAULT 0;`);
      await safeExec(db, `ALTER TABLE record_room_register_inventory ADD COLUMN IF NOT EXISTS book_size VARCHAR(64) DEFAULT 'A4 Size Book';`);
      await safeExec(db, `ALTER TABLE record_room_register_inventory ADD COLUMN IF NOT EXISTS auto_no VARCHAR(64) DEFAULT '';`);
      await safeExec(db, `ALTER TABLE record_room_register_inventory ADD COLUMN IF NOT EXISTS lock_status VARCHAR(32) DEFAULT 'Unlocked';`);
      await safeExec(db, `ALTER TABLE record_room_register_inventory ADD COLUMN IF NOT EXISTS box_no VARCHAR(64) DEFAULT '';`);
      await safeExec(db, `ALTER TABLE record_room_register_inventory ADD COLUMN IF NOT EXISTS received_id_no VARCHAR(64) DEFAULT '';`);
      await safeExec(db, `ALTER TABLE record_room_register_inventory ADD COLUMN IF NOT EXISTS manual_ref_no VARCHAR(120) DEFAULT '';`);
      await safeExec(db, `ALTER TABLE record_room_register_inventory ADD COLUMN IF NOT EXISTS inventory_received BOOLEAN DEFAULT FALSE;`);
      await safeExec(db, `ALTER TABLE record_room_register_inventory ADD COLUMN IF NOT EXISTS inventory_status VARCHAR(32) DEFAULT 'ACTIVE';`);
      await safeExec(db, `ALTER TABLE record_room_register_inventory ADD COLUMN IF NOT EXISTS completed_date VARCHAR(32) DEFAULT '';`);
      await safeExec(db, `ALTER TABLE record_room_register_inventory ADD COLUMN IF NOT EXISTS remarks TEXT DEFAULT '';`);
      await safeExec(db, `ALTER TABLE record_room_register_inventory ADD COLUMN IF NOT EXISTS handover_history_json TEXT DEFAULT '[]';`);
      for (let nf = 1; nf <= 8; nf++) {
        await safeExec(db, `ALTER TABLE record_room_register_inventory ADD COLUMN IF NOT EXISTS next_field_${nf} TEXT DEFAULT '';`);
      }
      await safeExec(
        db,
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_rr_inv_auto_no_unique ON record_room_register_inventory (UPPER(TRIM(auto_no))) WHERE TRIM(auto_no) <> '';`
      );
      await safeExec(
        db,
        `CREATE TABLE IF NOT EXISTS record_room_received_registers (
          id BIGSERIAL PRIMARY KEY,
          inventory_source_id BIGINT,
          ref_no VARCHAR(100) NOT NULL,
          record_type VARCHAR(32) DEFAULT 'Completed',
          employee_name VARCHAR(255) NOT NULL,
          designation VARCHAR(255) DEFAULT '',
          department_or_ward VARCHAR(255) NOT NULL,
          register_name VARCHAR(500) NOT NULL,
          total_pages INTEGER DEFAULT 0,
          book_size VARCHAR(64) DEFAULT 'A4 Size Book',
          auto_no VARCHAR(64) NOT NULL,
          lock_status VARCHAR(32) DEFAULT 'Unlocked',
          received_date VARCHAR(32) DEFAULT '',
          received_id_no VARCHAR(64) DEFAULT '',
          manual_ref_no VARCHAR(120) DEFAULT '',
          period_from VARCHAR(32) DEFAULT '',
          period_to VARCHAR(32) DEFAULT '',
          box_no VARCHAR(64) DEFAULT '',
          rack_no VARCHAR(64) DEFAULT '',
          shelf_no VARCHAR(64) DEFAULT '',
          retention_period VARCHAR(64) DEFAULT '5 Years',
          completed_date VARCHAR(32) DEFAULT '',
          remarks TEXT DEFAULT '',
          handover_history_json TEXT DEFAULT '[]',
          source VARCHAR(64) DEFAULT 'REGISTER_INPUT',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          received_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );`
      );
      await safeExec(
        db,
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_rr_rec_auto_no_unique ON record_room_received_registers (UPPER(TRIM(auto_no))) WHERE TRIM(auto_no) <> '';`
      );
      // Remove any invalid records from record_room_received_registers where Box Number is 0, '-', '—', NULL, or Empty
      // (Preserving all records with valid Box Numbers, and never deleting valid Inventory records)
      await safeExec(
        db,
        `DELETE FROM record_room_received_registers
         WHERE box_no IS NULL
            OR TRIM(box_no) IN ('', '0', '-', '—')`
      );
      await safeExec(
        db,
        `DO $$
         BEGIN
           IF NOT EXISTS (
             SELECT 1 FROM pg_constraint WHERE conname = 'chk_rr_rec_valid_box_no'
           ) THEN
             ALTER TABLE record_room_received_registers
               ADD CONSTRAINT chk_rr_rec_valid_box_no
               CHECK (box_no IS NOT NULL AND TRIM(box_no) NOT IN ('', '0', '-', '—'));
           END IF;
         END $$;`
      );
      // One-time / idempotent migration: move any already-received records out of Inventory into Record Room Received table & permanently delete from Inventory
      try {
        const legacyReceived = await db.query(
          `SELECT * FROM record_room_register_inventory
           WHERE inventory_received = TRUE
              OR UPPER(COALESCE(inventory_status, '')) = 'REMOVED'
              OR TRIM(COALESCE(box_no, '')) <> ''`
        );
        if (legacyReceived.rows && legacyReceived.rows.length > 0) {
          await db.query('BEGIN');
          try {
            for (const lr of legacyReceived.rows) {
              const autoNoVal = String(lr.auto_no || '').trim();
              const lrBox = String(lr.box_no || '').trim();
              const isValidBox = lrBox !== '' && lrBox !== '0' && lrBox !== '-' && lrBox !== '—';
              if (!autoNoVal || !isValidBox) continue;
              const existsRec = await db.query(
                `SELECT id FROM record_room_received_registers WHERE UPPER(TRIM(auto_no)) = UPPER(TRIM($1)) LIMIT 1`,
                [autoNoVal]
              );
              if (!existsRec.rows || existsRec.rows.length === 0) {
                await db.query(
                  `INSERT INTO record_room_received_registers (
                    inventory_source_id, ref_no, record_type, employee_name, designation, department_or_ward,
                    register_name, total_pages, book_size, auto_no, lock_status, received_date, received_id_no,
                    manual_ref_no, period_from, period_to, box_no, rack_no, shelf_no, retention_period,
                    completed_date, remarks, handover_history_json, source, created_at
                  ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)`,
                  [
                    Number(lr.id),
                    lr.ref_no || '',
                    lr.record_type || 'Completed',
                    lr.employee_name || '',
                    lr.designation || '',
                    lr.department_or_ward || '',
                    lr.register_name || '',
                    Number(lr.total_pages) || 0,
                    lr.book_size || 'A4 Size Book',
                    autoNoVal,
                    lr.lock_status || 'Unlocked',
                    lr.received_date || '',
                    lr.received_id_no || '',
                    lr.manual_ref_no || '',
                    lr.period_from || '',
                    lr.period_to || '',
                    lr.box_no || '',
                    lr.rack_no || '',
                    lr.shelf_no || '',
                    lr.retention_period || '5 Years',
                    lr.completed_date || '',
                    lr.remarks || '',
                    lr.handover_history_json || '[]',
                    lr.source || 'REGISTER_INPUT',
                    lr.created_at || new Date()
                  ]
                );
              }
              const verifyRec = await db.query(
                `SELECT id FROM record_room_received_registers WHERE UPPER(TRIM(auto_no)) = UPPER(TRIM($1)) LIMIT 1`,
                [autoNoVal]
              );
              if (verifyRec.rows && verifyRec.rows.length > 0) {
                await db.query(`DELETE FROM record_room_register_inventory WHERE id = $1`, [lr.id]);
              }
            }
            await db.query('COMMIT');
          } catch (migErr) {
            await db.query('ROLLBACK');
            console.error('Migration of received registers rolled back:', migErr?.message || migErr);
          }
        }
        // Guarantee no Inventory row remains if its Register Number already exists in Record Room Received table
        await db.query(
          `DELETE FROM record_room_register_inventory i
           WHERE TRIM(COALESCE(i.auto_no, '')) <> ''
             AND EXISTS (
               SELECT 1 FROM record_room_received_registers r
               WHERE UPPER(TRIM(r.auto_no)) = UPPER(TRIM(i.auto_no))
             )`
        );
      } catch {}
      await safeExec(
        db,
        `UPDATE record_room_register_inventory
         SET auto_no = 'REG-000001', updated_at = NOW()
         WHERE id = 11
           AND UPPER(TRIM(auto_no)) = 'REG-000011'
           AND LOWER(TRIM(register_name)) = 'attendance register'
           AND LOWER(employee_name) LIKE '%rajaji%'
           AND NOT EXISTS (SELECT 1 FROM record_room_register_inventory WHERE UPPER(TRIM(auto_no)) = 'REG-000001');`
      );

      let urlAction = '';
      try {
        urlAction = new URL(req.url || '', 'http://localhost').searchParams.get('action') || '';
      } catch {}
      const action = String(req.query.action || req.body?.action || urlAction || '').trim().toLowerCase();
      if (action === 'bulk_template_create' || action === 'bulk_template_get' || action === 'bulk_template_complete') {
        await safeExec(
          db,
          `CREATE TABLE IF NOT EXISTS record_room_bulk_templates (
            id BIGSERIAL PRIMARY KEY,
            template_id VARCHAR(64) UNIQUE NOT NULL,
            box_no VARCHAR(64) NOT NULL,
            rack_no VARCHAR(64) NOT NULL,
            shelf_no VARCHAR(64) NOT NULL,
            selected_register_numbers TEXT NOT NULL,
            status VARCHAR(32) DEFAULT 'DOWNLOADED',
            download_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            completed_at TIMESTAMP WITH TIME ZONE,
            rejected_audit_json TEXT DEFAULT '[]'
          );`
        );

        const mapTemplate = (t) => {
          let sel = [];
          try {
            const parsed = JSON.parse(t.selected_register_numbers || '[]');
            if (Array.isArray(parsed)) sel = parsed;
          } catch {}
          return {
            id: Number(t.id),
            templateId: t.template_id,
            boxNo: t.box_no || '',
            rackNo: t.rack_no || '',
            shelfNo: t.shelf_no || '',
            selectedRegisterNumbers: sel,
            status: t.status || 'DOWNLOADED',
            downloadAt: t.download_at,
            completedAt: t.completed_at
          };
        };

        if (action === 'bulk_template_create' && req.method === 'POST') {
          const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
          const boxNo = String(body.boxNo || '').trim();
          const rackNo = String(body.rackNo || '').trim();
          const shelfNo = String(body.shelfNo || '').trim();
          const selectedRegisterNumbers = Array.isArray(body.selectedRegisterNumbers) ? body.selectedRegisterNumbers : [];

          if (!boxNo || !rackNo || !shelfNo) {
            return res.status(400).json({ success: false, error: 'Box Number, Rack Number, and Shelf Number are mandatory.' });
          }
          if (selectedRegisterNumbers.length === 0) {
            return res.status(400).json({ success: false, error: 'At least one Register Number must be selected.' });
          }

          const year = new Date().getFullYear();
          const maxRes = await db.query(`SELECT COALESCE(MAX(id), 0) AS max_id FROM record_room_bulk_templates`);
          const nextSeq = Number(maxRes.rows?.[0]?.max_id || 0) + 1;
          const templateId = `BULK-${year}-${String(nextSeq).padStart(5, '0')}`;

          const ins = await db.query(
            `INSERT INTO record_room_bulk_templates (template_id, box_no, rack_no, shelf_no, selected_register_numbers, status)
             VALUES ($1, $2, $3, $4, $5, 'DOWNLOADED')
             RETURNING *`,
            [templateId, boxNo, rackNo, shelfNo, JSON.stringify(selectedRegisterNumbers)]
          );
          return res.status(201).json({ success: true, template: mapTemplate(ins.rows[0]) });
        }

        if (action === 'bulk_template_get') {
          let tid = String(req.query.templateId || '').trim();
          if (!tid) {
            try { tid = new URL(req.url || '', 'http://localhost').searchParams.get('templateId') || ''; } catch {}
          }
          if (!tid) {
            return res.status(400).json({ success: false, error: 'Template ID is required.' });
          }
          const qRes = await db.query(
            `SELECT * FROM record_room_bulk_templates WHERE UPPER(TRIM(template_id)) = UPPER(TRIM($1)) LIMIT 1`,
            [tid]
          );
          if (!qRes.rows || qRes.rows.length === 0) {
            return res.status(404).json({ success: false, error: `Invalid or unknown Template ID: ${tid}` });
          }
          return res.status(200).json({ success: true, template: mapTemplate(qRes.rows[0]) });
        }

        if (action === 'bulk_template_complete' && req.method === 'POST') {
          const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
          const tid = String(body.templateId || '').trim();
          const rejectedAuditJson = JSON.stringify(Array.isArray(body.rejectedRecords) ? body.rejectedRecords : []);
          if (!tid) {
            return res.status(400).json({ success: false, error: 'Template ID is required.' });
          }
          const upd = await db.query(
            `UPDATE record_room_bulk_templates
             SET status = 'COMPLETED', completed_at = NOW(), rejected_audit_json = $2
             WHERE UPPER(TRIM(template_id)) = UPPER(TRIM($1))
             RETURNING *`,
            [tid, rejectedAuditJson]
          );
          if (!upd.rows || upd.rows.length === 0) {
            return res.status(404).json({ success: false, error: `Template ID not found: ${tid}` });
          }
          return res.status(200).json({ success: true, template: mapTemplate(upd.rows[0]) });
        }

        return res.status(405).json({ success: false, error: 'Method not allowed for bulk template action.' });
      }
      if (action === 'temporary_list' || action === 'temporary_issue' || action === 'temporary_return' || action === 'temporary_restore') {
        await safeExec(
          db,
          `CREATE TABLE IF NOT EXISTS record_room_temporary_registers (
            id BIGSERIAL PRIMARY KEY,
            transaction_id VARCHAR(64) UNIQUE NOT NULL,
            register_record_id VARCHAR(64) DEFAULT '',
            register_auto_no VARCHAR(64) DEFAULT '',
            register_name VARCHAR(500) NOT NULL,
            reference_no VARCHAR(120) NOT NULL,
            number_of_registers INTEGER DEFAULT 1,
            receiver_name VARCHAR(255) NOT NULL,
            receiver_designation VARCHAR(255) DEFAULT '',
            receiver_address TEXT DEFAULT '',
            receiver_institution TEXT DEFAULT '',
            phone_number VARCHAR(32) DEFAULT '',
            aadhaar_number VARCHAR(32) DEFAULT '',
            issue_date VARCHAR(32) NOT NULL,
            expected_return_date VARCHAR(32) NOT NULL,
            max_temp_days INTEGER DEFAULT 2,
            issued_by VARCHAR(255) NOT NULL,
            issued_by_designation VARCHAR(255) DEFAULT '',
            issued_by_office TEXT DEFAULT '',
            issued_at VARCHAR(64) NOT NULL,
            returned_by VARCHAR(255) DEFAULT '',
            received_by VARCHAR(255) DEFAULT '',
            returned_at VARCHAR(64) DEFAULT '',
            return_remarks TEXT DEFAULT '',
            remarks TEXT DEFAULT '',
            status VARCHAR(32) DEFAULT 'Issued',
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
          );`
        );
        await safeExec(db, `ALTER TABLE record_room_temporary_registers ADD COLUMN IF NOT EXISTS register_auto_no VARCHAR(64) DEFAULT '';`);
        await safeExec(db, `ALTER TABLE record_room_temporary_registers ADD COLUMN IF NOT EXISTS phone_number VARCHAR(32) DEFAULT '';`);
        await safeExec(db, `ALTER TABLE record_room_temporary_registers ADD COLUMN IF NOT EXISTS aadhaar_number VARCHAR(32) DEFAULT '';`);
        await safeExec(db, `ALTER TABLE record_room_temporary_registers ADD COLUMN IF NOT EXISTS remarks TEXT DEFAULT '';`);
        await safeExec(
          db,
          `CREATE TABLE IF NOT EXISTS record_room_temporary_audit (
            id BIGSERIAL PRIMARY KEY,
            transaction_id VARCHAR(64) NOT NULL,
            action VARCHAR(64) NOT NULL,
            actor_name VARCHAR(255) DEFAULT '',
            actor_designation VARCHAR(255) DEFAULT '',
            details TEXT DEFAULT '',
            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
          );`
        );

        const mapTempRow = (r) => ({
          id: Number(r.id),
          transactionId: r.transaction_id || '',
          registerRecordId: r.register_record_id || '',
          registerAutoNo: r.register_auto_no || '',
          registerName: r.register_name || '',
          referenceNo: r.reference_no || '',
          numberOfRegisters: Number(r.number_of_registers) || 1,
          receiverName: r.receiver_name || '',
          receiverDesignation: r.receiver_designation || '',
          receiverAddress: r.receiver_address || '',
          receiverInstitution: r.receiver_institution || '',
          phoneNumber: r.phone_number || '',
          aadhaarNumber: r.aadhaar_number || '',
          issueDate: r.issue_date || '',
          expectedReturnDate: r.expected_return_date || '',
          maxTempDays: Number(r.max_temp_days) || 2,
          issuedBy: r.issued_by || '',
          issuedByDesignation: r.issued_by_designation || '',
          issuedByOffice: r.issued_by_office || '',
          issuedAt: r.issued_at || '',
          returnedBy: r.returned_by || '',
          receivedBy: r.received_by || '',
          returnedAt: r.returned_at || '',
          returnRemarks: r.return_remarks || '',
          remarks: r.remarks || r.return_remarks || '',
          status: r.status || 'Issued',
        });

        if (req.method === 'GET' && action === 'temporary_list') {
          const tRes = await db.query(`SELECT * FROM record_room_temporary_registers ORDER BY id DESC`);
          const aRes = await db.query(`SELECT * FROM record_room_temporary_audit ORDER BY id DESC LIMIT 200`);
          return res.status(200).json({
            records: (tRes.rows || []).map(mapTempRow),
            audit: (aRes.rows || []).map((a) => ({
              id: Number(a.id),
              transactionId: a.transaction_id,
              action: a.action,
              actorName: a.actor_name,
              actorDesignation: a.actor_designation,
              details: a.details,
              createdAt: a.created_at,
            })),
          });
        }

        if (req.method === 'POST' && action === 'temporary_issue') {
          const b = req.body || {};
          const refNo = String(b.referenceNo || '').trim();
          const activeDup = await db.query(
            `SELECT transaction_id FROM record_room_temporary_registers WHERE LOWER(TRIM(reference_no)) = LOWER(TRIM($1)) AND status != 'Returned' LIMIT 1`,
            [refNo]
          );
          if (activeDup.rows && activeDup.rows.length > 0) {
            return res.status(409).json({
              error: `Register ${refNo} is already issued out (Transaction ${activeDup.rows[0].transaction_id}). Return it before issuing again.`,
            });
          }
          const txId = String(b.transactionId || `TMP-${Date.now()}`).trim();
          const ins = await db.query(
            `INSERT INTO record_room_temporary_registers (
              transaction_id, register_record_id, register_auto_no, register_name, reference_no, number_of_registers,
              receiver_name, receiver_designation, receiver_address, receiver_institution, phone_number, aadhaar_number,
              issue_date, expected_return_date, max_temp_days,
              issued_by, issued_by_designation, issued_by_office, issued_at, remarks, status
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,'Issued') RETURNING *`,
            [
              txId,
              String(b.registerRecordId || ''),
              String(b.registerAutoNo || ''),
              String(b.registerName || ''),
              refNo,
              Number(b.numberOfRegisters) || 1,
              String(b.receiverName || ''),
              String(b.receiverDesignation || ''),
              String(b.receiverAddress || ''),
              String(b.receiverInstitution || ''),
              String(b.phoneNumber || ''),
              String(b.aadhaarNumber || ''),
              String(b.issueDate || ''),
              String(b.expectedReturnDate || ''),
              2,
              String(b.issuedBy || ''),
              String(b.issuedByDesignation || ''),
              String(b.issuedByOffice || ''),
              String(b.issuedAt || ''),
              String(b.remarks || ''),
            ]
          );
          await db.query(
            `INSERT INTO record_room_temporary_audit (transaction_id, action, actor_name, actor_designation, details) VALUES ($1,$2,$3,$4,$5)`,
            [
              txId,
              'TEMPORARY_ISSUE',
              String(b.issuedBy || ''),
              String(b.issuedByDesignation || ''),
              `Issued ${refNo} (${b.registerName || ''}) to ${b.receiverName || ''} (${b.receiverDesignation || ''}). Expected Return: ${b.expectedReturnDate || ''}`,
            ]
          );
          return res.status(200).json({ record: mapTempRow(ins.rows[0]) });
        }

        if (req.method === 'POST' && action === 'temporary_return') {
          const b = req.body || {};
          const txId = String(b.transactionId || '').trim();
          const upd = await db.query(
            `UPDATE record_room_temporary_registers
             SET returned_by = $1, received_by = $2, returned_at = $3, return_remarks = $4, remarks = CASE WHEN COALESCE($4, '') != '' THEN $4 ELSE remarks END, status = 'Returned', updated_at = CURRENT_TIMESTAMP
             WHERE transaction_id = $5 RETURNING *`,
            [
              String(b.returnedBy || ''),
              String(b.receivedBy || ''),
              String(b.returnedAt || ''),
              String(b.returnRemarks || ''),
              txId,
            ]
          );
          if (!upd.rows || upd.rows.length === 0) {
            return res.status(404).json({ error: 'Transaction not found' });
          }
          await db.query(
            `INSERT INTO record_room_temporary_audit (transaction_id, action, actor_name, actor_designation, details) VALUES ($1,$2,$3,$4,$5)`,
            [
              txId,
              'TEMPORARY_RETURN',
              String(b.receivedBy || ''),
              'Record Room Officer',
              `Returned by ${b.returnedBy || ''}, received by ${b.receivedBy || ''} at ${b.returnedAt || ''}. Remarks: ${b.returnRemarks || 'OK'}`,
            ]
          );
          return res.status(200).json({ record: mapTempRow(upd.rows[0]) });
        }

        if (req.method === 'POST' && action === 'temporary_restore') {
          const list = Array.isArray(req.body?.records) ? req.body.records : [];
          let restoredCount = 0;
          for (const b of list) {
            const txId = String(b.transactionId || '').trim();
            if (!txId) continue;
            await db.query(
              `INSERT INTO record_room_temporary_registers (
                transaction_id, register_record_id, register_auto_no, register_name, reference_no, number_of_registers,
                receiver_name, receiver_designation, receiver_address, receiver_institution, phone_number, aadhaar_number,
                issue_date, expected_return_date, max_temp_days,
                issued_by, issued_by_designation, issued_by_office, issued_at,
                returned_by, received_by, returned_at, return_remarks, remarks, status
              ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)
              ON CONFLICT (transaction_id) DO NOTHING`,
              [
                txId,
                String(b.registerRecordId || ''),
                String(b.registerAutoNo || ''),
                String(b.registerName || ''),
                String(b.referenceNo || ''),
                Number(b.numberOfRegisters) || 1,
                String(b.receiverName || ''),
                String(b.receiverDesignation || ''),
                String(b.receiverAddress || ''),
                String(b.receiverInstitution || ''),
                String(b.phoneNumber || ''),
                String(b.aadhaarNumber || ''),
                String(b.issueDate || ''),
                String(b.expectedReturnDate || ''),
                Number(b.maxTempDays) || 2,
                String(b.issuedBy || ''),
                String(b.issuedByDesignation || ''),
                String(b.issuedByOffice || ''),
                String(b.issuedAt || ''),
                String(b.returnedBy || ''),
                String(b.receivedBy || ''),
                String(b.returnedAt || ''),
                String(b.returnRemarks || ''),
                String(b.remarks || b.returnRemarks || ''),
                String(b.status || 'Issued'),
              ]
            );
            restoredCount++;
          }
          const tRes = await db.query(`SELECT * FROM record_room_temporary_registers ORDER BY id DESC`);
          return res.status(200).json({ restoredCount, records: (tRes.rows || []).map(mapTempRow) });
        }
      }

      if (req.method === 'GET') {
        const format = String(req.query.format || '').toLowerCase();
        const includeReceived = String(req.query.includeReceived || '').toLowerCase() === 'true';
        const scope = String(req.query.scope || '').toLowerCase();

        const mapInventoryRow = (r, idx, isReceivedTable) => ({
          id: Number(r.id),
          inventorySourceId: isReceivedTable ? (Number(r.inventory_source_id) || Number(r.id)) : Number(r.id),
          refNo: r.ref_no || '',
          recordType: r.record_type || 'DEPARTMENT',
          submittedBy: r.employee_name || '',
          employeeName: r.employee_name || '',
          designation: r.designation || '',
          department: r.department_or_ward || '',
          departmentOrWard: r.department_or_ward || '',
          registerName: r.register_name || '',
          totalPages: Number(r.total_pages) || 0,
          bookSize: r.book_size || 'A4 Size Book',
          autoNo: r.auto_no || `REG-${String(idx + 1).padStart(6, '0')}`,
          lockStatus: r.lock_status || 'Unlocked',
          receivedDate: r.received_date || '',
          receivedIdNo: r.received_id_no || '',
          manualRefNo: r.manual_ref_no || '',
          inventoryReceived: isReceivedTable,
          inventoryStatus: isReceivedTable ? 'REMOVED' : 'ACTIVE',
          periodFrom: r.period_from || '',
          periodTo: r.period_to || '',
          boxNo: r.box_no || '',
          rackNo: r.rack_no || '',
          shelfNo: r.shelf_no || '',
          retentionPeriod: r.retention_period || '5 Years',
          completedDate: r.completed_date || '',
          remarks: r.remarks || '',
          handoverHistory: (() => {
            try {
              const arr = JSON.parse(r.handover_history_json || '[]');
              return Array.isArray(arr) ? arr : [];
            } catch {
              return [];
            }
          })(),
          nextField1: r.next_field_1 || '',
          nextField2: r.next_field_2 || '',
          nextField3: r.next_field_3 || '',
          nextField4: r.next_field_4 || '',
          nextField5: r.next_field_5 || '',
          nextField6: r.next_field_6 || '',
          nextField7: r.next_field_7 || '',
          nextField8: r.next_field_8 || '',
          source: r.source || 'REGISTER_INPUT',
          createdAt: r.created_at,
          updatedAt: r.updated_at
        });

        const invResult = await db.query(`SELECT * FROM record_room_register_inventory ORDER BY id ASC`);
        const inventoryRows = (invResult.rows || []).map((r, idx) => mapInventoryRow(r, idx, false));

        let receivedRows = [];
        if (includeReceived || scope === 'received') {
          const recResult = await db.query(
            `SELECT * FROM record_room_received_registers
             WHERE box_no IS NOT NULL AND TRIM(box_no) NOT IN ('', '0', '-', '—')
             ORDER BY id ASC`
          );
          receivedRows = (recResult.rows || []).map((r, idx) => mapInventoryRow(r, idx, true));
        }

        const rows = scope === 'received'
          ? receivedRows
          : (includeReceived ? receivedRows : inventoryRows);

        if (format === 'sql') {
          const esc = (v) => `'${String(v ?? '').replace(/'/g, "''")}'`;
          const lines = [
            '-- GHVDM Record Room Master Register Inventory SQL Backup',
            `-- Generated At: ${new Date().toISOString()}`,
            `-- Total Records: ${rows.length}`,
            '-- Column Order: Sl. No. | Ref. No. | Type | Department / Ward | Register Name | From Date | To Date | Total Pages | Size | Auto No. | Employee Name | Designation | Date | Lock Status',
            '',
            `CREATE TABLE IF NOT EXISTS record_room_register_inventory (`,
            `  id BIGSERIAL PRIMARY KEY,`,
            `  ref_no VARCHAR(100) NOT NULL,`,
            `  record_type VARCHAR(32) DEFAULT 'DEPARTMENT',`,
            `  department_or_ward VARCHAR(255) NOT NULL,`,
            `  register_name VARCHAR(500) NOT NULL,`,
            `  period_from VARCHAR(32) DEFAULT '',`,
            `  period_to VARCHAR(32) DEFAULT '',`,
            `  total_pages INTEGER DEFAULT 0,`,
            `  book_size VARCHAR(64) DEFAULT 'A4 Size Book',`,
            `  auto_no VARCHAR(64) DEFAULT '',`,
            `  employee_name VARCHAR(255) NOT NULL,`,
            `  designation VARCHAR(255) DEFAULT '',`,
            `  received_date VARCHAR(32) DEFAULT '',`,
            `  received_id_no VARCHAR(64) DEFAULT '',`,
            `  box_no VARCHAR(64) DEFAULT '',`,
            `  rack_no VARCHAR(64) DEFAULT '',`,
            `  shelf_no VARCHAR(64) DEFAULT '',`,
            `  retention_period VARCHAR(64) DEFAULT '5 Years',`,
            `  completed_date VARCHAR(32) DEFAULT '',`,
            `  remarks TEXT DEFAULT '',`,
            `  handover_history_json TEXT DEFAULT '[]',`,
            `  inventory_status VARCHAR(32) DEFAULT 'ACTIVE',`,
            `  lock_status VARCHAR(32) DEFAULT 'Unlocked',`,
            `  source VARCHAR(64) DEFAULT 'REGISTER_INPUT',`,
            `  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP`,
            `);`,
            ''
          ];
          rows.forEach((r) => {
            lines.push(
              `INSERT INTO record_room_register_inventory (ref_no, record_type, department_or_ward, register_name, period_from, period_to, total_pages, book_size, auto_no, employee_name, designation, received_date, received_id_no, box_no, rack_no, shelf_no, retention_period, completed_date, remarks, handover_history_json, inventory_status, lock_status, source) VALUES (${esc(r.refNo)}, ${esc(r.recordType)}, ${esc(r.departmentOrWard)}, ${esc(r.registerName)}, ${esc(r.periodFrom)}, ${esc(r.periodTo)}, ${Number(r.totalPages) || 0}, ${esc(r.bookSize)}, ${esc(r.autoNo)}, ${esc(r.employeeName)}, ${esc(r.designation)}, ${esc(r.receivedDate)}, ${esc(r.receivedIdNo)}, ${esc(r.boxNo)}, ${esc(r.rackNo)}, ${esc(r.shelfNo)}, ${esc(r.retentionPeriod)}, ${esc(r.completedDate)}, ${esc(r.remarks)}, ${esc(JSON.stringify(r.handoverHistory || []))}, ${esc(r.inventoryStatus)}, ${esc(r.lockStatus)}, ${esc(r.source)});`
            );
          });
          res.setHeader('Content-Type', 'application/sql; charset=utf-8');
          res.setHeader('Content-Disposition', `attachment; filename="GHVDM_Record_Room_Master_DB_${new Date().toISOString().slice(0, 10)}.sql"`);
          return res.status(200).send(lines.join('\n'));
        }

        return res.status(200).json({
          success: true,
          records: rows,
          inventoryRecords: inventoryRows,
          receivedRecords: receivedRows,
          total: rows.length
        });
      }

      if (req.method === 'POST') {
        const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
        if (Array.isArray(body.volumes) && body.volumes.length > 0) {
          const employeeName = String(body.employeeName || body.submittedBy || '').trim();
          const designation = String(body.designation || '').trim();
          const departmentOrWard = String(body.departmentOrWard || body.department || '').trim();
          const registerName = String(body.registerName || '').trim();
          const manualRefNo = String(body.refNo || '').trim();
          const source = String(body.source || 'REGISTER_INVENTORY_PORTAL').trim();
          const receivedDate = String(body.receivedDate || new Date().toISOString().slice(0, 10)).trim();
          if (!employeeName || !departmentOrWard || !registerName) {
            return res.status(400).json({ success: false, error: 'Employee Name, Department/Ward, and Register Name are required.' });
          }
          const parseDmyStrict = (val) => {
            const s = String(val || '').trim();
            const m = s.match(/^(\d{2})-(\d{2})-(\d{4})$/);
            if (!m) return null;
            const dd = Number(m[1]);
            const mm = Number(m[2]);
            const yyyy = Number(m[3]);
            const dt = new Date(Date.UTC(yyyy, mm - 1, dd));
            if (dt.getUTCFullYear() !== yyyy || dt.getUTCMonth() !== mm - 1 || dt.getUTCDate() !== dd) return null;
            return dt;
          };
          const addOneDayStr = (dt) => {
            const nxt = new Date(dt.getTime() + 86400000);
            return `${String(nxt.getUTCDate()).padStart(2, '0')}-${String(nxt.getUTCMonth() + 1).padStart(2, '0')}-${nxt.getUTCFullYear()}`;
          };

          const existingRegRes = await db.query(
            `SELECT period_from, period_to FROM record_room_register_inventory WHERE LOWER(TRIM(register_name)) = LOWER(TRIM($1))`,
            [registerName]
          );
          const existingPeriods = (existingRegRes.rows || [])
            .map((er) => ({
              from: parseDmyStrict(er.period_from) || (() => {
                const iso = String(er.period_from || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
                return iso ? new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))) : null;
              })(),
              to: parseDmyStrict(er.period_to) || (() => {
                const iso = String(er.period_to || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
                return iso ? new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))) : null;
              })(),
            }))
            .filter((p) => p.from);

          for (let vi = 0; vi < body.volumes.length; vi++) {
            const v = body.volumes[vi] || {};
            const recType = String(v.recordType || body.recordType || 'In Use').trim();
            const fStr = String(v.fromDate || v.periodFrom || '').trim();
            const tStr = String(v.toDate || v.periodTo || '').trim();
            if (!fStr || ((recType === 'Completed' || vi < body.volumes.length - 1) && !tStr)) {
              return res.status(400).json({ success: false, error: 'From Date and To Date Are Required!' });
            }
            const fDt = parseDmyStrict(fStr);
            if (!fDt) {
              return res.status(400).json({ success: false, error: 'Please Enter Date in DD-MM-YYYY Format!' });
            }
            let tDt = null;
            if (tStr) {
              tDt = parseDmyStrict(tStr);
              if (!tDt) {
                return res.status(400).json({ success: false, error: 'Please Enter Date in DD-MM-YYYY Format!' });
              }
              if (tDt.getTime() < fDt.getTime()) {
                return res.status(400).json({ success: false, error: 'Date Overlap Not Allowed Between Volumes!' });
              }
            }
            if (vi > 0) {
              const prevV = body.volumes[vi - 1] || {};
              const prevToDt = parseDmyStrict(String(prevV.toDate || prevV.periodTo || '').trim());
              if (!prevToDt) {
                return res.status(400).json({ success: false, error: 'From Date and To Date Are Required!' });
              }
              if (fDt.getTime() <= prevToDt.getTime()) {
                return res.status(400).json({ success: false, error: 'Date Overlap Not Allowed Between Volumes!' });
              }
              if (fStr !== addOneDayStr(prevToDt)) {
                return res.status(400).json({ success: false, error: 'From Date Must Be the Next Day of Previous Volume To Date!' });
              }
            }
            for (const ep of existingPeriods) {
              const epEnd = ep.to || ep.from;
              const vEnd = tDt || fDt;
              if (fDt.getTime() <= epEnd.getTime() && vEnd.getTime() >= ep.from.getTime()) {
                return res.status(409).json({ success: false, error: 'This Register Name and Period Already Exists!' });
              }
            }
          }

          const seqRes = await db.query(
            `SELECT
              COUNT(*)::int AS cnt,
              COALESCE(MAX(CASE WHEN auto_no ~ '^REG-[0-9]+$' THEN SUBSTRING(auto_no FROM 5)::int ELSE 0 END), 0)::int AS max_reg
             FROM record_room_register_inventory`
          );
          const sRow = seqRes.rows[0] || {};
          let seqCursor = Math.max(Number(sRow.cnt) || 0, Number(sRow.max_reg) || 0);
          const existingAutoRes = await db.query(`SELECT UPPER(TRIM(auto_no)) AS ano FROM record_room_register_inventory WHERE TRIM(auto_no) <> ''`);
          const usedAutoNos = new Set((existingAutoRes.rows || []).map((x) => x.ano));
          const year = new Date().getFullYear();
          const inserted = [];
          await db.query('BEGIN');
          try {
            for (let vi = 0; vi < body.volumes.length; vi++) {
              const v = body.volumes[vi] || {};
              seqCursor += 1;
              while (usedAutoNos.has(`REG-${String(seqCursor).padStart(6, '0')}`)) {
                seqCursor += 1;
              }
              const autoNo = `REG-${String(seqCursor).padStart(6, '0')}`;
              usedAutoNos.add(autoNo);
              const refNo = manualRefNo
                ? (body.volumes.length > 1 ? `${manualRefNo}/V${String(vi + 1).padStart(2, '0')}` : manualRefNo)
                : `INV/${year}/${String(seqCursor).padStart(4, '0')}`;
              const totalPagesRaw = Number(v.totalPages);
              const totalPages = Number.isInteger(totalPagesRaw) && totalPagesRaw >= 1 ? totalPagesRaw : 0;
              if (totalPages < 1) {
                throw new Error(`Volume ${vi + 1}: Total Pages must be at least 1.`);
              }
              const recType = String(v.recordType || body.recordType || 'In Use').trim();
              const periodFrom = String(v.fromDate || v.periodFrom || '').trim();
              const periodTo = String(v.toDate || v.periodTo || '').trim();
              if (!periodFrom) {
                throw new Error(`Volume ${vi + 1}: From Date is required.`);
              }
              if ((recType === 'Completed' || recType === 'Closed') && !periodTo) {
                throw new Error(`Volume ${vi + 1}: To Date is mandatory when Record Type is ${recType}.`);
              }
              const bookSize = String(v.bookSize || v.size || 'A4 Size Book').trim();
              const retentionPeriod = String(v.retentionPeriod || body.retentionPeriod || '5 Years').trim();
              const ins = await db.query(
                `INSERT INTO record_room_register_inventory
                  (ref_no, record_type, employee_name, designation, department_or_ward, register_name, total_pages, book_size, auto_no, lock_status, received_date, period_from, period_to, rack_no, shelf_no, retention_period, source, created_at, updated_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,NOW(),NOW())
                 RETURNING *`,
                [refNo, recType, employeeName, designation, departmentOrWard, registerName, totalPages, bookSize, autoNo, 'Unlocked', receivedDate, periodFrom, periodTo, '', '', retentionPeriod, source]
              );
              const r = ins.rows[0];
              inserted.push({
                id: Number(r.id),
                refNo: r.ref_no,
                recordType: r.record_type,
                submittedBy: r.employee_name,
                employeeName: r.employee_name,
                designation: r.designation,
                department: r.department_or_ward,
                departmentOrWard: r.department_or_ward,
                registerName: r.register_name,
                totalPages: Number(r.total_pages) || 0,
                bookSize: r.book_size || 'A4 Size Book',
                autoNo: r.auto_no,
                lockStatus: r.lock_status || 'Unlocked',
                receivedDate: r.received_date,
                periodFrom: r.period_from,
                periodTo: r.period_to,
                rackNo: r.rack_no || '',
                shelfNo: r.shelf_no || '',
                retentionPeriod: r.retention_period,
                source: r.source,
                createdAt: r.created_at
              });
            }
            await db.query('COMMIT');
          } catch (txErr) {
            await db.query('ROLLBACK');
            return res.status(400).json({ success: false, error: txErr.message || 'Failed to save volumes.' });
          }
          return res.status(200).json({ success: true, records: inserted, record: inserted[0] || null });
        }

        const recordType = String(body.recordType || 'DEPARTMENT').toUpperCase() === 'WARD' ? 'WARD' : 'DEPARTMENT';
        const employeeName = String(body.employeeName || body.submittedBy || '').trim();
        const designation = String(body.designation || '').trim();
        const departmentOrWard = String(body.departmentOrWard || body.department || '').trim();
        const registerName = String(body.registerName || '').trim();
        const totalPagesRaw = Number(body.totalPages);
        const totalPages = Number.isInteger(totalPagesRaw) && totalPagesRaw >= 1 ? totalPagesRaw : 0;
        const bookSize = String(body.bookSize || body.size || 'A4 Size Book').trim();
        const lockStatus = String(body.lockStatus || 'Unlocked').trim();
        const receivedDate = String(body.receivedDate || new Date().toISOString().slice(0, 10)).trim();
        const periodFrom = String(body.periodFrom || '').trim();
        const periodTo = String(body.periodTo || '').trim();
        const rackNo = String(body.rackNo || '').trim();
        const shelfNo = String(body.shelfNo || '').trim();
        const retentionPeriod = String(body.retentionPeriod || '5 Years').trim();
        const source = String(body.source || 'REGISTER_INPUT').trim();

        if (!employeeName || !departmentOrWard || !registerName) {
          return res.status(400).json({ success: false, error: 'Employee Name, Department/Ward, and Register Name are required.' });
        }
        if (body.totalPages !== undefined && totalPages < 1) {
          return res.status(400).json({ success: false, error: 'Total Pages must be a whole number of at least 1.' });
        }

        // Auto-generate sequential Ref No & Auto No across BOTH Inventory & Received tables (never reuse or duplicate)
        const seqRes = await db.query(
          `SELECT
            (SELECT COUNT(*)::int FROM record_room_register_inventory) + (SELECT COUNT(*)::int FROM record_room_received_registers) AS cnt,
            GREATEST(
              COALESCE((SELECT MAX(CASE WHEN auto_no ~ '^REG-[0-9]+$' THEN SUBSTRING(auto_no FROM 5)::int ELSE 0 END) FROM record_room_register_inventory), 0),
              COALESCE((SELECT MAX(CASE WHEN auto_no ~ '^REG-[0-9]+$' THEN SUBSTRING(auto_no FROM 5)::int ELSE 0 END) FROM record_room_received_registers), 0)
            )::int AS max_reg`
        );
        const sRow = seqRes.rows[0] || {};
        let nextNum = Math.max(Number(sRow.cnt) || 0, Number(sRow.max_reg) || 0) + 1;
        const existingAutoRes = await db.query(
          `SELECT UPPER(TRIM(auto_no)) AS ano FROM record_room_register_inventory WHERE TRIM(auto_no) <> ''
           UNION
           SELECT UPPER(TRIM(auto_no)) AS ano FROM record_room_received_registers WHERE TRIM(auto_no) <> ''`
        );
        const usedAutoNos = new Set((existingAutoRes.rows || []).map((x) => x.ano));
        while (usedAutoNos.has(`REG-${String(nextNum).padStart(6, '0')}`)) {
          nextNum += 1;
        }
        let refNo = String(body.refNo || '').trim();
        if (!refNo) {
          const year = new Date().getFullYear();
          refNo = `RR/${year}/${String(nextNum).padStart(4, '0')}`;
        }
        const autoNo = String(body.autoNo || '').trim() || `REG-${String(nextNum).padStart(6, '0')}`;
        if (usedAutoNos.has(autoNo.toUpperCase())) {
          return res.status(409).json({ success: false, error: `Duplicate Register Number (${autoNo}) is not allowed.` });
        }

        const ins = await db.query(
          `INSERT INTO record_room_register_inventory
            (ref_no, record_type, employee_name, designation, department_or_ward, register_name, total_pages, book_size, auto_no, lock_status, received_date, period_from, period_to, rack_no, shelf_no, retention_period, source, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,NOW(),NOW())
           RETURNING *`,
          [refNo, recordType, employeeName, designation, departmentOrWard, registerName, totalPages, bookSize, autoNo, lockStatus, receivedDate, periodFrom, periodTo, rackNo, shelfNo, retentionPeriod, source]
        );
        const r = ins.rows[0];
        return res.status(200).json({
          success: true,
          record: {
            id: Number(r.id),
            refNo: r.ref_no,
            recordType: r.record_type,
            submittedBy: r.employee_name,
            employeeName: r.employee_name,
            designation: r.designation,
            department: r.department_or_ward,
            departmentOrWard: r.department_or_ward,
            registerName: r.register_name,
            totalPages: Number(r.total_pages) || 0,
            bookSize: r.book_size || 'A4 Size Book',
            autoNo: r.auto_no || autoNo,
            lockStatus: r.lock_status || 'Unlocked',
            receivedDate: r.received_date,
            periodFrom: r.period_from,
            periodTo: r.period_to,
            rackNo: r.rack_no,
            shelfNo: r.shelf_no,
            retentionPeriod: r.retention_period,
            source: r.source,
            createdAt: r.created_at
          }
        });
      }

      if (req.method === 'PUT') {
        const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
        const id = Number(body.id || req.query.id) || 0;
        const regNoMatch = String(body.autoNo || body.registerNumber || '').trim();
        if (!id && !regNoMatch) return res.status(400).json({ success: false, error: 'Record ID or Register Number is required.' });
        const wantsReceive = Boolean(body.inventoryReceived) || String(body.inventoryStatus || '').trim().toUpperCase() === 'REMOVED';
        const handoverJsonStr = Array.isArray(body.handoverHistory) ? JSON.stringify(body.handoverHistory) : '';
        const tpVal = body.totalPages !== undefined && body.totalPages !== '' ? Math.max(0, parseInt(body.totalPages, 10) || 0) : null;

        if (wantsReceive) {
          // Check if record is still in Inventory
          const invCheck = await db.query(
            `SELECT * FROM record_room_register_inventory
             WHERE ($1 > 0 AND id = $1) OR ($1 = 0 AND $2 != '' AND UPPER(TRIM(auto_no)) = UPPER(TRIM($2)))
             LIMIT 1`,
            [id, regNoMatch]
          );

          if (!invCheck.rows || invCheck.rows.length === 0) {
            // Check if it's already in Record Room Received table
            const recCheck = await db.query(
              `SELECT * FROM record_room_received_registers
               WHERE ($1 > 0 AND (id = $1 OR inventory_source_id = $1)) OR ($2 != '' AND UPPER(TRIM(auto_no)) = UPPER(TRIM($2)))
               LIMIT 1`,
              [id, regNoMatch]
            );
            if (!recCheck.rows || recCheck.rows.length === 0) {
              return res.status(404).json({ success: false, error: 'Register record not found in Inventory or Record Room.' });
            }
            if (body.strictTransfer) {
              return res.status(409).json({
                success: false,
                error: `Duplicate Register Number: ${recCheck.rows[0].auto_no} is already received in Record Room.`
              });
            }
            // Update existing Record Room Received record (e.g., from Edit Modal)
            const recRow = recCheck.rows[0];
            if (body.boxNo !== undefined) {
              const bx = String(body.boxNo || '').trim();
              if (!bx || bx === '0' || bx === '-' || bx === '—') {
                return res.status(400).json({ success: false, error: 'Invalid Box Number. Box Number cannot be 0, -, NULL, or empty.' });
              }
            }
            const updRec = await db.query(
              `UPDATE record_room_received_registers
               SET ref_no = COALESCE(NULLIF($2, ''), ref_no),
                   employee_name = COALESCE(NULLIF($3, ''), employee_name),
                   designation = COALESCE(NULLIF($4, ''), designation),
                   department_or_ward = COALESCE(NULLIF($5, ''), department_or_ward),
                   register_name = COALESCE(NULLIF($6, ''), register_name),
                   total_pages = COALESCE($7, total_pages),
                   book_size = COALESCE(NULLIF($8, ''), book_size),
                   auto_no = COALESCE(NULLIF($9, ''), auto_no),
                   received_date = COALESCE(NULLIF($10, ''), received_date),
                   period_from = COALESCE(NULLIF($11, ''), period_from),
                   period_to = COALESCE(NULLIF($12, ''), period_to),
                   rack_no = COALESCE(NULLIF($13, ''), rack_no),
                   shelf_no = COALESCE(NULLIF($14, ''), shelf_no),
                   retention_period = COALESCE(NULLIF($15, ''), retention_period),
                   box_no = COALESCE(NULLIF($16, ''), box_no),
                   received_id_no = COALESCE(NULLIF($17, ''), received_id_no),
                   manual_ref_no = CASE WHEN $18 <> '__KEEP__' THEN $18 ELSE manual_ref_no END,
                   updated_at = NOW()
               WHERE id = $1
               RETURNING *`,
              [
                recRow.id,
                String(body.refNo || '').trim(),
                String(body.employeeName || body.submittedBy || '').trim(),
                String(body.designation || '').trim(),
                String(body.departmentOrWard || body.department || '').trim(),
                String(body.registerName || '').trim(),
                tpVal,
                String(body.bookSize || body.size || '').trim(),
                String(body.autoNo || '').trim(),
                String(body.receivedDate || '').trim(),
                String(body.periodFrom || '').trim(),
                String(body.periodTo || '').trim(),
                String(body.rackNo || '').trim(),
                String(body.shelfNo || '').trim(),
                String(body.retentionPeriod || '').trim(),
                String(body.boxNo || '').trim(),
                String(body.receivedIdNo || '').trim(),
                body.manualRefNo !== undefined ? String(body.manualRefNo || '').trim() : '__KEEP__'
              ]
            );
            const ur = updRec.rows[0];
            return res.status(200).json({
              success: true,
              record: {
                id: Number(ur.id),
                refNo: ur.ref_no || '',
                autoNo: ur.auto_no || '',
                bookSize: ur.book_size || 'A4 Size Book',
                boxNo: ur.box_no || '',
                rackNo: ur.rack_no || '',
                shelfNo: ur.shelf_no || '',
                retentionPeriod: ur.retention_period || '5 Years',
                receivedDate: ur.received_date || '',
                receivedIdNo: ur.received_id_no || '',
                manualRefNo: ur.manual_ref_no || '',
                inventoryReceived: true,
                inventoryStatus: 'REMOVED'
              }
            });
          }

          // TRANSACTIONAL TRANSFER: Inventory -> Record Room Received -> Permanent DELETE from Inventory
          await db.query('BEGIN');
          try {
            // 1. Fetch Inventory Register Record (locked for update)
            const lockedInv = await db.query(
              `SELECT * FROM record_room_register_inventory WHERE id = $1 FOR UPDATE`,
              [invCheck.rows[0].id]
            );
            const invRow = lockedInv.rows[0];
            if (!invRow) {
              throw new Error('Inventory Register Record no longer exists.');
            }

            // 2. Verify Register Number & Completed status & required fields
            const finalAutoNo = String(invRow.auto_no || regNoMatch).trim();
            const curType = String(body.recordType || invRow.record_type || '').trim().toLowerCase();
            if (curType !== 'completed') {
              throw new Error('Only Completed registers can be received in Record Room.');
            }
            if (!finalAutoNo || !invRow.department_or_ward || !invRow.employee_name || !invRow.register_name) {
              throw new Error('Missing mandatory Inventory fields (Register Number, Department/Ward, Employee Name, or Register Name).');
            }

            // 3. Check whether Record Room already contains the same Register Number
            const dupCheck = await db.query(
              `SELECT id FROM record_room_received_registers WHERE UPPER(TRIM(auto_no)) = UPPER(TRIM($1)) LIMIT 1`,
              [finalAutoNo]
            );
            if (dupCheck.rows && dupCheck.rows.length > 0) {
              await db.query('ROLLBACK');
              return res.status(409).json({
                success: false,
                error: `Duplicate Register Number: ${finalAutoNo} already exists in Record Room Database.`
              });
            }

            // 4. Insert record into Record Room Database
            const finalReceivedDate = String(body.receivedDate || invRow.received_date || '').trim();
            const finalReceivedIdNo = String(body.receivedIdNo || invRow.received_id_no || '').trim();
            const finalBoxNo = String(body.boxNo || invRow.box_no || '').trim();
            const finalRackNo = String(body.rackNo || invRow.rack_no || '').trim();
            const finalShelfNo = String(body.shelfNo || invRow.shelf_no || '').trim();
            const finalRetention = String(body.retentionPeriod || invRow.retention_period || '5 Years').trim();
            const finalManualRef = body.manualRefNo !== undefined ? String(body.manualRefNo || '').trim() : String(invRow.manual_ref_no || '').trim();

            const isInvalidLoc = (v) => {
              const s = String(v ?? '').trim();
              return !s || s === '0' || s === '-' || s === '—';
            };
            if (isInvalidLoc(finalBoxNo) || isInvalidLoc(finalRackNo) || isInvalidLoc(finalShelfNo) || !finalReceivedDate || !finalReceivedIdNo) {
              throw new Error('Valid Box Number, Rack Number, Shelf Number (not 0, -, or empty), Received Date, and Received ID Number are required.');
            }

            const insRec = await db.query(
              `INSERT INTO record_room_received_registers (
                inventory_source_id, ref_no, record_type, employee_name, designation, department_or_ward,
                register_name, total_pages, book_size, auto_no, lock_status, received_date, received_id_no,
                manual_ref_no, period_from, period_to, box_no, rack_no, shelf_no, retention_period,
                completed_date, remarks, handover_history_json, source, created_at
              ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)
              RETURNING *`,
              [
                Number(invRow.id),
                String(body.refNo || invRow.ref_no || ''),
                'Completed',
                String(body.employeeName || invRow.employee_name || ''),
                String(body.designation || invRow.designation || ''),
                String(body.departmentOrWard || body.department || invRow.department_or_ward || ''),
                String(body.registerName || invRow.register_name || ''),
                tpVal !== null ? tpVal : (Number(invRow.total_pages) || 0),
                String(body.bookSize || body.size || invRow.book_size || 'A4 Size Book'),
                finalAutoNo,
                invRow.lock_status || 'Unlocked',
                finalReceivedDate,
                finalReceivedIdNo,
                finalManualRef,
                String(body.periodFrom || invRow.period_from || ''),
                String(body.periodTo || invRow.period_to || ''),
                finalBoxNo,
                finalRackNo,
                finalShelfNo,
                finalRetention,
                String(body.completedDate || invRow.completed_date || ''),
                body.remarks !== undefined ? String(body.remarks || '').trim() : String(invRow.remarks || ''),
                handoverJsonStr || String(invRow.handover_history_json || '[]'),
                invRow.source || 'REGISTER_INPUT',
                invRow.created_at || new Date()
              ]
            );

            const insertedRow = insRec.rows?.[0];
            if (!insertedRow || !insertedRow.id) {
              throw new Error('Failed to verify insertion into Record Room Database.');
            }

            // 5 & 6. Verify successful insertion & all required fields in Record Room DB
            const verifyIns = await db.query(
              `SELECT id, auto_no, box_no, rack_no, shelf_no, received_id_no FROM record_room_received_registers WHERE id = $1`,
              [insertedRow.id]
            );
            const vr = verifyIns.rows?.[0];
            if (!vr || !vr.auto_no || !vr.box_no || !vr.rack_no || !vr.shelf_no || !vr.received_id_no) {
              throw new Error('Record Room verification failed after insert.');
            }

            // 7. Permanently DELETE the corresponding record from Inventory Database
            await db.query(`DELETE FROM record_room_register_inventory WHERE id = $1`, [invRow.id]);

            // 8. Verify deletion from Inventory Database
            const verifyDel = await db.query(
              `SELECT COUNT(*)::int AS cnt FROM record_room_register_inventory WHERE id = $1`,
              [invRow.id]
            );
            if ((verifyDel.rows?.[0]?.cnt || 0) !== 0) {
              throw new Error('Failed to verify permanent deletion from Inventory Database.');
            }

            await db.query('COMMIT');

            return res.status(200).json({
              success: true,
              transferred: true,
              deletedFromInventoryId: Number(invRow.id),
              record: {
                id: Number(insertedRow.id),
                inventorySourceId: Number(invRow.id),
                refNo: insertedRow.ref_no || '',
                autoNo: insertedRow.auto_no || '',
                bookSize: insertedRow.book_size || 'A4 Size Book',
                boxNo: insertedRow.box_no || '',
                rackNo: insertedRow.rack_no || '',
                shelfNo: insertedRow.shelf_no || '',
                retentionPeriod: insertedRow.retention_period || '5 Years',
                receivedDate: insertedRow.received_date || '',
                receivedIdNo: insertedRow.received_id_no || '',
                manualRefNo: insertedRow.manual_ref_no || '',
                inventoryReceived: true,
                inventoryStatus: 'REMOVED'
              }
            });
          } catch (txErr) {
            await db.query('ROLLBACK');
            return res.status(400).json({
              success: false,
              error: txErr?.message || 'Transaction failed and rolled back; Inventory record retained.'
            });
          }
        }
        const upd = await db.query(
          `UPDATE record_room_register_inventory
           SET ref_no = COALESCE(NULLIF($2, ''), ref_no),
               record_type = COALESCE(NULLIF($3, ''), record_type),
               employee_name = COALESCE(NULLIF($4, ''), employee_name),
               designation = COALESCE(NULLIF($5, ''), designation),
               department_or_ward = COALESCE(NULLIF($6, ''), department_or_ward),
               register_name = COALESCE(NULLIF($7, ''), register_name),
               total_pages = COALESCE($8, total_pages),
               book_size = COALESCE(NULLIF($24, ''), book_size),
               auto_no = COALESCE(NULLIF($25, ''), auto_no),
               received_date = COALESCE(NULLIF($9, ''), received_date),
               period_from = COALESCE(NULLIF($10, ''), period_from),
               period_to = COALESCE(NULLIF($11, ''), period_to),
               rack_no = COALESCE(NULLIF($12, ''), rack_no),
               shelf_no = COALESCE(NULLIF($13, ''), shelf_no),
               retention_period = COALESCE(NULLIF($14, ''), retention_period),
               box_no = COALESCE(NULLIF($15, ''), box_no),
               received_id_no = COALESCE(NULLIF($16, ''), received_id_no),
               manual_ref_no = CASE WHEN $23 <> '__KEEP__' THEN $23 ELSE manual_ref_no END,
               inventory_received = CASE WHEN $17 IS TRUE OR UPPER(COALESCE($18, '')) = 'REMOVED' THEN TRUE ELSE inventory_received END,
               inventory_status = COALESCE(NULLIF($18, ''), CASE WHEN $17 IS TRUE THEN 'REMOVED' ELSE inventory_status END),
               completed_date = CASE WHEN $20 <> '' THEN $20 ELSE completed_date END,
               remarks = CASE WHEN $21 <> '__KEEP__' THEN $21 ELSE remarks END,
               handover_history_json = CASE WHEN $22 <> '' THEN $22 ELSE handover_history_json END,
               updated_at = NOW()
           WHERE ($1 > 0 AND id = $1) OR ($1 = 0 AND $19 != '' AND UPPER(TRIM(auto_no)) = UPPER(TRIM($19)))
           RETURNING *`,
          [
            id,
            String(body.refNo || '').trim(),
            String(body.recordType || '').trim(),
            String(body.employeeName || body.submittedBy || '').trim(),
            String(body.designation || '').trim(),
            String(body.departmentOrWard || body.department || '').trim(),
            String(body.registerName || '').trim(),
            tpVal,
            String(body.receivedDate || '').trim(),
            String(body.periodFrom || '').trim(),
            String(body.periodTo || '').trim(),
            String(body.rackNo || '').trim(),
            String(body.shelfNo || '').trim(),
            String(body.retentionPeriod || '').trim(),
            String(body.boxNo || '').trim(),
            String(body.receivedIdNo || '').trim(),
            Boolean(body.inventoryReceived),
            String(body.inventoryStatus || '').trim().toUpperCase(),
            regNoMatch,
            String(body.completedDate || '').trim(),
            body.remarks !== undefined ? String(body.remarks || '').trim() : '__KEEP__',
            handoverJsonStr,
            body.manualRefNo !== undefined ? String(body.manualRefNo || '').trim() : '__KEEP__',
            String(body.bookSize || body.size || '').trim(),
            String(body.autoNo || '').trim()
          ]
        );
        const ur = upd.rows[0] || null;
        return res.status(200).json({
          success: true,
          record: ur ? {
            id: Number(ur.id),
            refNo: ur.ref_no || '',
            autoNo: ur.auto_no || '',
            bookSize: ur.book_size || 'A4 Size Book',
            boxNo: ur.box_no || '',
            rackNo: ur.rack_no || '',
            shelfNo: ur.shelf_no || '',
            retentionPeriod: ur.retention_period || '5 Years',
            receivedDate: ur.received_date || '',
            receivedIdNo: ur.received_id_no || '',
            manualRefNo: ur.manual_ref_no || '',
            inventoryReceived: Boolean(ur.inventory_received) || String(ur.inventory_status || '').toUpperCase() === 'REMOVED',
            inventoryStatus: ur.inventory_status || (ur.inventory_received ? 'REMOVED' : 'ACTIVE'),
          } : null
        });
      }

      if (req.method === 'DELETE') {
        if (action === 'purge_all_testing') {
          await safeExec(db, `TRUNCATE TABLE record_room_register_inventory RESTART IDENTITY`);
          await safeExec(db, `TRUNCATE TABLE record_room_temporary_registers RESTART IDENTITY`);
          await safeExec(db, `TRUNCATE TABLE record_room_temporary_audit RESTART IDENTITY`);
          return res.status(200).json({ success: true, message: 'All Testing Data Permanently Deleted Successfully!' });
        }
        const id = Number(req.query.id || (req.body && req.body.id));
        if (!id) return res.status(400).json({ success: false, error: 'Record ID is required.' });
        await db.query(`DELETE FROM record_room_register_inventory WHERE id = $1`, [id]);
        return res.status(200).json({ success: true, deletedId: id });
      }

      return res.status(405).json({ error: 'Method not allowed' });
    }

    // ---------------------------------------------------------
    // 14. ACCOUNTS — BANK STATEMENT LETTER (DB MASTER PERSISTENCE)
    // ---------------------------------------------------------
    if (route === 'bank-statement-letters' || req.query.route === 'bank-statement-letters') {
      await safeExec(
        db,
        `CREATE TABLE IF NOT EXISTS db_master_bank_statement_letters (
          id BIGSERIAL PRIMARY KEY,
          letter_no VARCHAR(120) DEFAULT '',
          sender_address TEXT NOT NULL,
          recipient_address TEXT NOT NULL,
          letter_date VARCHAR(32) NOT NULL,
          period_from VARCHAR(32) NOT NULL,
          period_to VARCHAR(32) NOT NULL,
          bank_accounts_json TEXT NOT NULL DEFAULT '[]',
          email_id VARCHAR(255) NOT NULL DEFAULT '',
          bank_email VARCHAR(255) DEFAULT '',
          email_sent_status VARCHAR(64) DEFAULT 'Pending',
          email_sent_at VARCHAR(64) DEFAULT '',
          source_module VARCHAR(64) DEFAULT 'ACCOUNTS_BANK_STATEMENT_LETTER',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );`
      );
      await safeExec(
        db,
        `CREATE TABLE IF NOT EXISTS db_master_bank_accounts (
          id BIGSERIAL PRIMARY KEY,
          account_name VARCHAR(255) NOT NULL,
          account_number VARCHAR(120) NOT NULL UNIQUE,
          is_active BOOLEAN DEFAULT TRUE,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );`
      );

      if (req.method === 'GET') {
        const [lettersRes, accountsRes] = await Promise.all([
          db.query(`SELECT * FROM db_master_bank_statement_letters ORDER BY id DESC`),
          db.query(`SELECT * FROM db_master_bank_accounts WHERE is_active = TRUE ORDER BY id ASC`),
        ]);
        const letters = (lettersRes.rows || []).map((r) => {
          let accounts = [];
          try {
            const parsed = JSON.parse(r.bank_accounts_json || '[]');
            if (Array.isArray(parsed)) accounts = parsed;
          } catch {}
          return {
            id: Number(r.id),
            letterNo: r.letter_no || '',
            senderAddress: r.sender_address || '',
            recipientAddress: r.recipient_address || '',
            letterDate: r.letter_date || '',
            periodFrom: r.period_from || '',
            periodTo: r.period_to || '',
            bankAccounts: accounts,
            emailId: r.email_id || '',
            bankEmail: r.bank_email || '',
            emailSentStatus: r.email_sent_status || 'Pending',
            emailSentAt: r.email_sent_at || '',
            createdAt: r.created_at,
            updatedAt: r.updated_at,
          };
        });
        const masterAccounts = (accountsRes.rows || []).map((a) => ({
          id: Number(a.id),
          accountName: a.account_name,
          accountNumber: a.account_number,
        }));
        return res.status(200).json({ success: true, letters, masterAccounts });
      }

      if (req.method === 'POST') {
        const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
        const senderAddress = String(body.senderAddress || '').trim();
        const recipientAddress = String(body.recipientAddress || '').trim();
        const letterDate = String(body.letterDate || '').trim();
        const periodFrom = String(body.periodFrom || '').trim();
        const periodTo = String(body.periodTo || '').trim();
        const emailId = String(body.emailId || '').trim();
        const bankEmail = String(body.bankEmail || '').trim();
        const bankAccounts = Array.isArray(body.bankAccounts)
          ? body.bankAccounts
              .map((a) => ({
                accountName: String(a?.accountName || '').trim(),
                accountNumber: String(a?.accountNumber || '').trim(),
              }))
              .filter((a) => a.accountName || a.accountNumber)
          : [];

        if (!senderAddress || !recipientAddress || !letterDate || !periodFrom || !periodTo) {
          return res.status(400).json({
            success: false,
            error: 'Sender, Recipient, Date, and Statement Period are required.',
          });
        }
        if (bankAccounts.length === 0) {
          return res.status(400).json({
            success: false,
            error: 'At least one Bank Account entry is required.',
          });
        }

        const countRes = await db.query(`SELECT COUNT(*)::int AS cnt FROM db_master_bank_statement_letters`);
        const nextNum = Number(countRes.rows[0]?.cnt || 0) + 1;
        const year = new Date().getFullYear();
        const letterNo = String(body.letterNo || '').trim() || `BSL/${year}/${String(nextNum).padStart(4, '0')}`;
        const emailSentStatus = String(body.emailSentStatus || 'Saved').trim();
        const emailSentAt = String(body.emailSentAt || '').trim();

        const ins = await db.query(
          `INSERT INTO db_master_bank_statement_letters
            (letter_no, sender_address, recipient_address, letter_date, period_from, period_to, bank_accounts_json, email_id, bank_email, email_sent_status, email_sent_at, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW(),NOW())
           RETURNING *`,
          [
            letterNo,
            senderAddress,
            recipientAddress,
            letterDate,
            periodFrom,
            periodTo,
            JSON.stringify(bankAccounts),
            emailId,
            bankEmail,
            emailSentStatus,
            emailSentAt,
          ]
        );

        // Also upsert each Bank Account into DB Master bank accounts table
        for (const acc of bankAccounts) {
          if (acc.accountName && acc.accountNumber) {
            await safeExec(
              db,
              `INSERT INTO db_master_bank_accounts (account_name, account_number, is_active, updated_at)
               VALUES ($1, $2, TRUE, NOW())
               ON CONFLICT (account_number) DO UPDATE SET account_name = EXCLUDED.account_name, is_active = TRUE, updated_at = NOW()`,
              [acc.accountName, acc.accountNumber]
            );
          }
        }

        const r = ins.rows[0];
        return res.status(200).json({
          success: true,
          letter: {
            id: Number(r.id),
            letterNo: r.letter_no,
            senderAddress: r.sender_address,
            recipientAddress: r.recipient_address,
            letterDate: r.letter_date,
            periodFrom: r.period_from,
            periodTo: r.period_to,
            bankAccounts,
            emailId: r.email_id,
            bankEmail: r.bank_email,
            emailSentStatus: r.email_sent_status,
            emailSentAt: r.email_sent_at,
            createdAt: r.created_at,
          },
        });
      }

      if (req.method === 'PUT') {
        const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
        const id = Number(body.id || req.query.id);
        if (!id) return res.status(400).json({ success: false, error: 'Record ID is required.' });
        const bankAccounts = Array.isArray(body.bankAccounts)
          ? body.bankAccounts
              .map((a) => ({
                accountName: String(a?.accountName || '').trim(),
                accountNumber: String(a?.accountNumber || '').trim(),
              }))
              .filter((a) => a.accountName || a.accountNumber)
          : null;

        const upd = await db.query(
          `UPDATE db_master_bank_statement_letters
           SET sender_address = COALESCE(NULLIF($2, ''), sender_address),
               recipient_address = COALESCE(NULLIF($3, ''), recipient_address),
               letter_date = COALESCE(NULLIF($4, ''), letter_date),
               period_from = COALESCE(NULLIF($5, ''), period_from),
               period_to = COALESCE(NULLIF($6, ''), period_to),
               bank_accounts_json = COALESCE($7, bank_accounts_json),
               email_id = COALESCE(NULLIF($8, ''), email_id),
               bank_email = COALESCE($9, bank_email),
               email_sent_status = COALESCE(NULLIF($10, ''), email_sent_status),
               email_sent_at = COALESCE(NULLIF($11, ''), email_sent_at),
               updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [
            id,
            String(body.senderAddress || '').trim(),
            String(body.recipientAddress || '').trim(),
            String(body.letterDate || '').trim(),
            String(body.periodFrom || '').trim(),
            String(body.periodTo || '').trim(),
            bankAccounts ? JSON.stringify(bankAccounts) : null,
            String(body.emailId || '').trim(),
            body.bankEmail !== undefined ? String(body.bankEmail || '').trim() : null,
            String(body.emailSentStatus || '').trim(),
            String(body.emailSentAt || '').trim(),
          ]
        );
        return res.status(200).json({ success: true, letter: upd.rows[0] || null });
      }

      if (req.method === 'DELETE') {
        const id = Number(req.query.id || (req.body && req.body.id));
        if (!id) return res.status(400).json({ success: false, error: 'Record ID is required.' });
        await db.query(`DELETE FROM db_master_bank_statement_letters WHERE id = $1`, [id]);
        return res.status(200).json({ success: true, deletedId: id });
      }

      return res.status(405).json({ error: 'Method not allowed' });
    }

    // ---------------------------------------------------------
    // 22A. GPF EMPLOYEE MASTER (PERMANENT STORAGE, SEARCH & AUTO-FILL)
    // ---------------------------------------------------------
    if (route === 'gpf-employees' || req.query.route === 'gpf-employees') {
      await safeExec(db, `CREATE TABLE IF NOT EXISTS gpf_employee_master (id BIGSERIAL PRIMARY KEY, employee_id VARCHAR(48) UNIQUE, employee_name VARCHAR(255) NOT NULL, designation VARCHAR(255) DEFAULT '', office_name VARCHAR(255) DEFAULT '', gpf_number VARCHAR(80) UNIQUE NOT NULL, basic_pay NUMERIC(14,2) DEFAULT 0, date_of_birth VARCHAR(32) DEFAULT '', date_of_appointment VARCHAR(32) DEFAULT '', date_of_retirement VARCHAR(64) DEFAULT '', reference_number VARCHAR(120) DEFAULT '', created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP);`);

      if (req.method === 'GET') {
        const gpfNum = String(req.query.gpfNumber || '').trim();
        const q = String(req.query.q || '').trim().toLowerCase();

        if (gpfNum) {
          const exactRes = await db.query(
            `SELECT * FROM gpf_employee_master WHERE LOWER(TRIM(gpf_number)) = LOWER($1) LIMIT 1`,
            [gpfNum]
          );
          if (exactRes.rows && exactRes.rows[0]) {
            const r = exactRes.rows[0];
            return res.status(200).json({
              success: true,
              found: true,
              employee: {
                id: Number(r.id),
                employeeId: r.employee_id,
                employeeName: r.employee_name,
                designation: r.designation,
                officeName: r.office_name,
                gpfAccountNo: r.gpf_number,
                basicPay: Number(r.basic_pay) || 0,
                dob: r.date_of_birth,
                dateOfAppointment: r.date_of_appointment,
                dateOfRetirement: r.date_of_retirement,
                referenceNo: r.reference_number,
                createdAt: r.created_at,
                updatedAt: r.updated_at,
              },
            });
          }
          return res.status(200).json({ success: true, found: false, employee: null });
        }

        const resEmp = await db.query(
          `SELECT * FROM gpf_employee_master ORDER BY employee_name ASC, id ASC LIMIT 500`
        );
        let employees = (resEmp.rows || []).map((r) => ({
          id: Number(r.id),
          employeeId: r.employee_id,
          employeeName: r.employee_name,
          designation: r.designation,
          officeName: r.office_name,
          gpfAccountNo: r.gpf_number,
          basicPay: Number(r.basic_pay) || 0,
          dob: r.date_of_birth,
          dateOfAppointment: r.date_of_appointment,
          dateOfRetirement: r.date_of_retirement,
          referenceNo: r.reference_number,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        }));
        if (q) {
          employees = employees.filter(
            (e) =>
              e.employeeName.toLowerCase().includes(q) ||
              e.gpfAccountNo.toLowerCase().includes(q) ||
              (e.employeeId || '').toLowerCase().includes(q)
          );
        }
        return res.status(200).json({ success: true, employees });
      }

      if (req.method === 'POST') {
        const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
        const gpfNumber = String(body.gpfAccountNo || body.gpfNumber || '').trim();
        const employeeName = String(body.employeeName || '').trim();
        if (!gpfNumber || !employeeName) {
          return res.status(400).json({ success: false, error: 'Employee Name and GPF Account Number are required.' });
        }

        const existing = await db.query(
          `SELECT id, employee_id FROM gpf_employee_master WHERE LOWER(TRIM(gpf_number)) = LOWER($1) LIMIT 1`,
          [gpfNumber]
        );

        let saved = null;
        if (existing.rows && existing.rows[0]) {
          const upd = await db.query(
            `UPDATE gpf_employee_master
             SET employee_name = $2, designation = $3, office_name = $4, basic_pay = $5,
                 date_of_birth = $6, date_of_appointment = $7, date_of_retirement = $8,
                 reference_number = $9, updated_at = NOW()
             WHERE id = $1 RETURNING *`,
            [
              existing.rows[0].id,
              employeeName,
              String(body.designation || ''),
              String(body.officeName || ''),
              Number(body.basicPay) || 0,
              String(body.dob || ''),
              String(body.dateOfAppointment || ''),
              String(body.dateOfRetirement || ''),
              String(body.referenceNo || ''),
            ]
          );
          saved = upd.rows[0];
        } else {
          const seqRes = await db.query(`SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM gpf_employee_master`);
          const nextNum = Number(seqRes.rows?.[0]?.next_id) || 1;
          const uniqueEmpId = `EMP-GPF-${String(nextNum).padStart(4, '0')}`;
          const ins = await db.query(
            `INSERT INTO gpf_employee_master (employee_id, employee_name, designation, office_name, gpf_number, basic_pay, date_of_birth, date_of_appointment, date_of_retirement, reference_number, created_at, updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW(),NOW()) RETURNING *`,
            [
              uniqueEmpId,
              employeeName,
              String(body.designation || ''),
              String(body.officeName || ''),
              gpfNumber,
              Number(body.basicPay) || 0,
              String(body.dob || ''),
              String(body.dateOfAppointment || ''),
              String(body.dateOfRetirement || ''),
              String(body.referenceNo || ''),
            ]
          );
          saved = ins.rows[0];
        }

        return res.status(200).json({
          success: true,
          isUpdate: Boolean(existing.rows && existing.rows[0]),
          employee: {
            id: Number(saved.id),
            employeeId: saved.employee_id,
            employeeName: saved.employee_name,
            designation: saved.designation,
            officeName: saved.office_name,
            gpfAccountNo: saved.gpf_number,
            basicPay: Number(saved.basic_pay) || 0,
            dob: saved.date_of_birth,
            dateOfAppointment: saved.date_of_appointment,
            dateOfRetirement: saved.date_of_retirement,
            referenceNo: saved.reference_number,
            createdAt: saved.created_at,
            updatedAt: saved.updated_at,
          },
        });
      }

      return res.status(405).json({ error: 'Method not allowed' });
    }

    // ---------------------------------------------------------
    // 22. GPF PART FINAL & TEMPORARY ADVANCE (PERSISTENT DB)
    // ---------------------------------------------------------
    if (route === 'gpf-applications' || req.query.route === 'gpf-applications') {
      await safeExec(db, `CREATE TABLE IF NOT EXISTS gpf_employee (id BIGSERIAL PRIMARY KEY, gpf_account_no VARCHAR(80) UNIQUE NOT NULL, employee_name VARCHAR(255) NOT NULL, designation VARCHAR(255) DEFAULT '', office_name VARCHAR(255) DEFAULT '', dob VARCHAR(32) DEFAULT '', date_of_appointment VARCHAR(32) DEFAULT '', date_of_retirement VARCHAR(64) DEFAULT '', created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP);`);
      await safeExec(db, `CREATE TABLE IF NOT EXISTS gpf_account (id BIGSERIAL PRIMARY KEY, gpf_account_no VARCHAR(80) UNIQUE NOT NULL, basic_pay NUMERIC(14,2) DEFAULT 0, updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP);`);
      await safeExec(db, `CREATE TABLE IF NOT EXISTS gpf_account_slip (id BIGSERIAL PRIMARY KEY, application_id BIGINT NOT NULL, slip_year VARCHAR(32) DEFAULT '', from_date VARCHAR(32) DEFAULT '', to_date VARCHAR(32) DEFAULT '', slip_amount NUMERIC(14,2) DEFAULT 0);`);
      await safeExec(db, `CREATE TABLE IF NOT EXISTS gpf_monthly_subscription (id BIGSERIAL PRIMARY KEY, application_id BIGINT NOT NULL, slip_year VARCHAR(32) DEFAULT '', month_name VARCHAR(32) DEFAULT '', year_num INTEGER DEFAULT 0, subscription_amount NUMERIC(14,2) DEFAULT 0, refund_amount NUMERIC(14,2) DEFAULT 0);`);
      await safeExec(db, `CREATE TABLE IF NOT EXISTS gpf_withdrawal (id BIGSERIAL PRIMARY KEY, application_id BIGINT NOT NULL, withdrawal_date VARCHAR(32) DEFAULT '', month_name VARCHAR(32) DEFAULT '', year_num INTEGER DEFAULT 0, reference_no VARCHAR(120) DEFAULT '', withdrawal_amount NUMERIC(14,2) DEFAULT 0);`);
      await safeExec(db, `CREATE TABLE IF NOT EXISTS gpf_calculation (id BIGSERIAL PRIMARY KEY, application_id BIGINT UNIQUE NOT NULL, calc_json TEXT DEFAULT '{}', updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP);`);
      await safeExec(db, `CREATE TABLE IF NOT EXISTS gpf_application (id BIGSERIAL PRIMARY KEY, application_no VARCHAR(64) UNIQUE, application_type VARCHAR(64) NOT NULL DEFAULT 'PART_FINAL', gpf_account_no VARCHAR(80) NOT NULL, employee_name VARCHAR(255) NOT NULL, reference_no VARCHAR(120) DEFAULT '', rule_applied VARCHAR(120) DEFAULT '', percentage_selected INTEGER DEFAULT 75, calculated_amount NUMERIC(14,2) DEFAULT 0, rounded_amount NUMERIC(14,2) DEFAULT 0, application_date VARCHAR(32) DEFAULT '', application_time VARCHAR(32) DEFAULT '', application_iso_date VARCHAR(16) DEFAULT '', pdf_generated_date VARCHAR(32) DEFAULT '', last_modified_date VARCHAR(48) DEFAULT '', payload_json TEXT NOT NULL DEFAULT '{}', created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP);`);
      await safeExec(db, `ALTER TABLE gpf_application ADD COLUMN IF NOT EXISTS application_no VARCHAR(64) UNIQUE;`);
      await safeExec(db, `ALTER TABLE gpf_application ADD COLUMN IF NOT EXISTS application_date VARCHAR(32) DEFAULT '';`);
      await safeExec(db, `ALTER TABLE gpf_application ADD COLUMN IF NOT EXISTS application_time VARCHAR(32) DEFAULT '';`);
      await safeExec(db, `ALTER TABLE gpf_application ADD COLUMN IF NOT EXISTS application_iso_date VARCHAR(16) DEFAULT '';`);
      await safeExec(db, `ALTER TABLE gpf_application ADD COLUMN IF NOT EXISTS pdf_generated_date VARCHAR(32) DEFAULT '';`);
      await safeExec(db, `ALTER TABLE gpf_application ADD COLUMN IF NOT EXISTS last_modified_date VARCHAR(48) DEFAULT '';`);
      await safeExec(db, `CREATE TABLE IF NOT EXISTS gpf_pdf_records (id BIGSERIAL PRIMARY KEY, application_id BIGINT NOT NULL, application_no VARCHAR(64) DEFAULT '', proc_no VARCHAR(120) DEFAULT '', proc_date VARCHAR(32) DEFAULT '', generated_date VARCHAR(32) DEFAULT '', snapshot_json TEXT DEFAULT '{}', generated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP);`);
      await safeExec(db, `ALTER TABLE gpf_pdf_records ADD COLUMN IF NOT EXISTS application_no VARCHAR(64) DEFAULT '';`);
      await safeExec(db, `ALTER TABLE gpf_pdf_records ADD COLUMN IF NOT EXISTS generated_date VARCHAR(32) DEFAULT '';`);
      await safeExec(db, `ALTER TABLE gpf_pdf_records ADD COLUMN IF NOT EXISTS snapshot_json TEXT DEFAULT '{}';`);
      await safeExec(db, `CREATE TABLE IF NOT EXISTS gpf_audit_history (id BIGSERIAL PRIMARY KEY, application_id BIGINT NOT NULL, application_no VARCHAR(64) NOT NULL, action_type VARCHAR(32) NOT NULL DEFAULT 'CREATED', action_date VARCHAR(32) DEFAULT '', action_time VARCHAR(32) DEFAULT '', snapshot_json TEXT NOT NULL DEFAULT '{}', created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP);`);

      const nowIST = new Date(Date.now() + 5.5 * 3600 * 1000);
      const dd = String(nowIST.getUTCDate()).padStart(2, '0');
      const mm = String(nowIST.getUTCMonth() + 1).padStart(2, '0');
      const yyyy = String(nowIST.getUTCFullYear());
      const curDateDDMMYYYY = `${dd}/${mm}/${yyyy}`;
      const curIsoDate = `${yyyy}-${mm}-${dd}`;
      const hr24 = nowIST.getUTCHours();
      const min = String(nowIST.getUTCMinutes()).padStart(2, '0');
      const sec = String(nowIST.getUTCSeconds()).padStart(2, '0');
      const ampm = hr24 >= 12 ? 'PM' : 'AM';
      const hr12 = String(hr24 % 12 || 12).padStart(2, '0');
      const curTimeStr = `${hr12}:${min}:${sec} ${ampm}`;

      if (req.method === 'GET') {
        const historyId = Number(req.query.historyId || 0);
        if (historyId > 0) {
          const histRes = await db.query(
            `SELECT id, application_id, application_no, action_type, action_date, action_time, snapshot_json, created_at
             FROM gpf_audit_history WHERE application_id = $1 ORDER BY id DESC`,
            [historyId]
          );
          return res.status(200).json({
            success: true,
            history: (histRes.rows || []).map((h) => {
              let snapshot = {};
              try { snapshot = JSON.parse(h.snapshot_json || '{}'); } catch {}
              return {
                id: Number(h.id),
                applicationId: Number(h.application_id),
                applicationNo: h.application_no,
                actionType: h.action_type,
                actionDate: h.action_date,
                actionTime: h.action_time,
                snapshot,
                createdAt: h.created_at,
              };
            }),
          });
        }

        const resApps = await db.query(`SELECT * FROM gpf_application ORDER BY application_iso_date DESC, created_at DESC, id DESC LIMIT 500`);
        const applications = (resApps.rows || []).map((r) => {
          let payload = {};
          try { payload = JSON.parse(r.payload_json || '{}'); } catch {}
          const fallbackNo = `GPF/PF/${yyyy}/${String(r.id).padStart(4, '0')}`;
          return {
            id: Number(r.id),
            applicationNo: r.application_no || fallbackNo,
            applicationType: r.application_type,
            gpfAccountNo: r.gpf_account_no,
            employeeName: r.employee_name,
            referenceNo: r.reference_no,
            ruleApplied: r.rule_applied,
            percentageSelected: Number(r.percentage_selected) || 75,
            calculatedAmount: Number(r.calculated_amount) || 0,
            roundedAmount: Number(r.rounded_amount) || 0,
            applicationDate: r.application_date || curDateDDMMYYYY,
            applicationTime: r.application_time || '',
            applicationIsoDate: r.application_iso_date || (r.created_at ? String(r.created_at).slice(0, 10) : curIsoDate),
            pdfGeneratedDate: r.pdf_generated_date || r.application_date || curDateDDMMYYYY,
            lastModifiedDate: r.last_modified_date || '',
            payload,
            createdAt: r.created_at,
            updatedAt: r.updated_at,
          };
        });
        return res.status(200).json({ success: true, applications });
      }

      if (req.method === 'POST') {
        const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
        const emp = body.employee || {};
        const calc = body.calculation || {};
        const gpfAccountNo = String(emp.gpfAccountNo || body.gpfAccountNo || '').trim();
        const employeeName = String(emp.employeeName || body.employeeName || '').trim();
        if (!gpfAccountNo || !employeeName) {
          return res.status(400).json({ success: false, error: 'Employee Name and GPF Account Number are required.' });
        }

        await db.query(
          `INSERT INTO gpf_employee (gpf_account_no, employee_name, designation, office_name, dob, date_of_appointment, date_of_retirement, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())
           ON CONFLICT (gpf_account_no) DO UPDATE
           SET employee_name = EXCLUDED.employee_name, designation = EXCLUDED.designation, office_name = EXCLUDED.office_name,
               dob = EXCLUDED.dob, date_of_appointment = EXCLUDED.date_of_appointment, date_of_retirement = EXCLUDED.date_of_retirement, updated_at = NOW()`,
          [gpfAccountNo, employeeName, String(emp.designation || ''), String(emp.officeName || ''), String(emp.dob || ''), String(emp.dateOfAppointment || ''), String(emp.dateOfRetirement || '')]
        );
        await db.query(
          `INSERT INTO gpf_account (gpf_account_no, basic_pay, updated_at)
           VALUES ($1,$2,NOW())
           ON CONFLICT (gpf_account_no) DO UPDATE SET basic_pay = EXCLUDED.basic_pay, updated_at = NOW()`,
          [gpfAccountNo, Number(emp.basicPay) || 0]
        );
        await safeExec(db, `CREATE TABLE IF NOT EXISTS gpf_employee_master (id BIGSERIAL PRIMARY KEY, employee_id VARCHAR(48) UNIQUE, employee_name VARCHAR(255) NOT NULL, designation VARCHAR(255) DEFAULT '', office_name VARCHAR(255) DEFAULT '', gpf_number VARCHAR(80) UNIQUE NOT NULL, basic_pay NUMERIC(14,2) DEFAULT 0, date_of_birth VARCHAR(32) DEFAULT '', date_of_appointment VARCHAR(32) DEFAULT '', date_of_retirement VARCHAR(64) DEFAULT '', reference_number VARCHAR(120) DEFAULT '', created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP);`);
        const masterCheck = await db.query(`SELECT id FROM gpf_employee_master WHERE LOWER(TRIM(gpf_number)) = LOWER($1) LIMIT 1`, [gpfAccountNo]);
        if (masterCheck.rows && masterCheck.rows[0]) {
          await db.query(
            `UPDATE gpf_employee_master SET employee_name = $2, designation = $3, office_name = $4, basic_pay = $5, date_of_birth = $6, date_of_appointment = $7, date_of_retirement = $8, reference_number = $9, updated_at = NOW() WHERE id = $1`,
            [masterCheck.rows[0].id, employeeName, String(emp.designation || ''), String(emp.officeName || ''), Number(emp.basicPay) || 0, String(emp.dob || ''), String(emp.dateOfAppointment || ''), String(emp.dateOfRetirement || ''), String(emp.referenceNo || '')]
          );
        } else {
          const seqEmp = await db.query(`SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM gpf_employee_master`);
          const nextEmpId = `EMP-GPF-${String(Number(seqEmp.rows?.[0]?.next_id) || 1).padStart(4, '0')}`;
          await db.query(
            `INSERT INTO gpf_employee_master (employee_id, employee_name, designation, office_name, gpf_number, basic_pay, date_of_birth, date_of_appointment, date_of_retirement, reference_number, created_at, updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW(),NOW())`,
            [nextEmpId, employeeName, String(emp.designation || ''), String(emp.officeName || ''), gpfAccountNo, Number(emp.basicPay) || 0, String(emp.dob || ''), String(emp.dateOfAppointment || ''), String(emp.dateOfRetirement || ''), String(emp.referenceNo || '')]
          );
        }

        const appId = Number(body.id) || 0;
        const appType = String(body.applicationType || 'PART_FINAL');
        const typePrefix = appType === 'TEMP_ADVANCE' ? 'TA' : appType === 'RETIREMENT_90' ? 'RW' : 'PF';
        let savedRow = null;
        let actionType = 'CREATED';
        let assignedAppNo = '';

        if (appId > 0) {
          const existingRes = await db.query(`SELECT id, application_no, application_date, application_time, application_iso_date, pdf_generated_date FROM gpf_application WHERE id = $1`, [appId]);
          const existing = existingRes.rows && existingRes.rows[0];
          if (existing) {
            actionType = 'MODIFIED';
            assignedAppNo = existing.application_no || `GPF/${typePrefix}/${yyyy}/${String(appId).padStart(4, '0')}`;
            const updatedPayload = { ...body, applicationNo: assignedAppNo, applicationDate: existing.application_date || curDateDDMMYYYY, applicationTime: existing.application_time || curTimeStr, pdfGeneratedDate: existing.pdf_generated_date || curDateDDMMYYYY, lastModifiedDate: `${curDateDDMMYYYY} ${curTimeStr}` };
            const upd = await db.query(
              `UPDATE gpf_application
               SET application_no = $2, application_type = $3, gpf_account_no = $4, employee_name = $5, reference_no = $6,
                   rule_applied = $7, percentage_selected = $8, calculated_amount = $9, rounded_amount = $10,
                   last_modified_date = $11, payload_json = $12, updated_at = NOW()
               WHERE id = $1 RETURNING *`,
              [
                appId,
                assignedAppNo,
                appType,
                gpfAccountNo,
                employeeName,
                String(emp.referenceNo || ''),
                String(calc.ruleApplied || ''),
                Number(calc.selectedPercentage) || 75,
                Number(calc.calculatedAmount) || 0,
                Number(calc.roundedAmount) || 0,
                `${curDateDDMMYYYY} ${curTimeStr}`,
                JSON.stringify(updatedPayload),
              ]
            );
            savedRow = upd.rows[0] || null;
          }
        }

        if (!savedRow) {
          actionType = 'CREATED';
          const seqRes = await db.query(
            `SELECT COALESCE(MAX(CAST(NULLIF(SPLIT_PART(application_no, '/', 4), '') AS INTEGER)), 0) AS max_seq
             FROM gpf_application WHERE application_no LIKE $1`,
            [`GPF/%/${yyyy}/%`]
          );
          const nextSeq = (Number(seqRes.rows?.[0]?.max_seq) || 0) + 1;
          assignedAppNo = `GPF/${typePrefix}/${yyyy}/${String(nextSeq).padStart(4, '0')}`;
          const newPayload = { ...body, applicationNo: assignedAppNo, applicationDate: curDateDDMMYYYY, applicationTime: curTimeStr, pdfGeneratedDate: curDateDDMMYYYY, lastModifiedDate: `${curDateDDMMYYYY} ${curTimeStr}` };
          const ins = await db.query(
            `INSERT INTO gpf_application (application_no, application_type, gpf_account_no, employee_name, reference_no, rule_applied, percentage_selected, calculated_amount, rounded_amount, application_date, application_time, application_iso_date, pdf_generated_date, last_modified_date, payload_json, created_at, updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,NOW(),NOW()) RETURNING *`,
            [
              assignedAppNo,
              appType,
              gpfAccountNo,
              employeeName,
              String(emp.referenceNo || ''),
              String(calc.ruleApplied || ''),
              Number(calc.selectedPercentage) || 75,
              Number(calc.calculatedAmount) || 0,
              Number(calc.roundedAmount) || 0,
              curDateDDMMYYYY,
              curTimeStr,
              curIsoDate,
              curDateDDMMYYYY,
              `${curDateDDMMYYYY} ${curTimeStr}`,
              JSON.stringify(newPayload),
            ]
          );
          savedRow = ins.rows[0];
        }

        const finalAppId = Number(savedRow.id);
        await db.query(`DELETE FROM gpf_account_slip WHERE application_id = $1`, [finalAppId]);
        for (const s of Array.isArray(body.slips) ? body.slips : []) {
          await db.query(
            `INSERT INTO gpf_account_slip (application_id, slip_year, from_date, to_date, slip_amount) VALUES ($1,$2,$3,$4,$5)`,
            [finalAppId, String(s.slipYear || ''), String(s.fromDate || ''), String(s.toDate || ''), Number(s.slipAmount) || 0]
          );
        }
        await db.query(`DELETE FROM gpf_monthly_subscription WHERE application_id = $1`, [finalAppId]);
        for (const m of Array.isArray(body.subscriptions) ? body.subscriptions : []) {
          await db.query(
            `INSERT INTO gpf_monthly_subscription (application_id, slip_year, month_name, year_num, subscription_amount, refund_amount) VALUES ($1,$2,$3,$4,$5,$6)`,
            [finalAppId, String(m.slipYear || ''), String(m.month || ''), Number(m.year) || 0, Number(m.subscription) || 0, Number(m.refund) || 0]
          );
        }
        await db.query(`DELETE FROM gpf_withdrawal WHERE application_id = $1`, [finalAppId]);
        for (const w of Array.isArray(body.withdrawals) ? body.withdrawals : []) {
          await db.query(
            `INSERT INTO gpf_withdrawal (application_id, withdrawal_date, month_name, year_num, reference_no, withdrawal_amount) VALUES ($1,$2,$3,$4,$5,$6)`,
            [finalAppId, String(w.withdrawalDate || ''), String(w.month || ''), Number(w.year) || 0, String(w.referenceNo || ''), Number(w.amount) || 0]
          );
        }
        await db.query(
          `INSERT INTO gpf_calculation (application_id, calc_json, updated_at) VALUES ($1,$2,NOW())
           ON CONFLICT (application_id) DO UPDATE SET calc_json = EXCLUDED.calc_json, updated_at = NOW()`,
          [finalAppId, JSON.stringify(calc)]
        );
        await db.query(
          `INSERT INTO gpf_pdf_records (application_id, application_no, proc_no, proc_date, generated_date, snapshot_json) VALUES ($1,$2,$3,$4,$5,$6)`,
          [finalAppId, assignedAppNo, String(body.orderForm?.procNo || emp.referenceNo || ''), String(body.orderForm?.procDate || ''), curDateDDMMYYYY, JSON.stringify(body)]
        );
        await db.query(
          `INSERT INTO gpf_audit_history (application_id, application_no, action_type, action_date, action_time, snapshot_json) VALUES ($1,$2,$3,$4,$5,$6)`,
          [finalAppId, assignedAppNo, actionType, curDateDDMMYYYY, curTimeStr, JSON.stringify(body)]
        );

        return res.status(200).json({
          success: true,
          id: finalAppId,
          applicationNo: assignedAppNo,
          applicationDate: savedRow.application_date || curDateDDMMYYYY,
          applicationTime: savedRow.application_time || curTimeStr,
          pdfGeneratedDate: savedRow.pdf_generated_date || curDateDDMMYYYY,
          lastModifiedDate: savedRow.last_modified_date || `${curDateDDMMYYYY} ${curTimeStr}`,
          application: savedRow,
        });
      }

      if (req.method === 'DELETE') {
        return res.status(403).json({ success: false, error: 'Permanent GPF Audit Records cannot be deleted without authorization.' });
      }

      return res.status(405).json({ error: 'Method not allowed' });
    }

    return res.status(404).json({ error: `Unknown route: ${route}` });
  } catch (err) {
    console.error('tenders-sql error:', err);
    return res.status(500).json({ error: err.message || 'Database error' });
  }
}

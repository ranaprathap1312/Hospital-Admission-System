import crypto from 'node:crypto';
import pg from 'pg';

const { Pool } = pg;

const RAW_DATABASE_URL =
  process.env.DATABASE_URL ||
  process.env.SPRING_DATASOURCE_URL?.replace(/^jdbc:/, '') ||
  'postgresql://hospital_project_vdm_user:qvUVR9miapMAn3W7d89Uzb702bYzm1dm@dpg-dc9rppojo6nc739dj06g-a.oregon-postgres.render.com:5432/hospital_project_vdm';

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

let schemaReady = false;

async function ensureTicketSchema(db) {
  if (schemaReady) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS help_correction_tickets (
      id BIGSERIAL PRIMARY KEY,
      ticket_no VARCHAR(50) UNIQUE NOT NULL,
      dashboard_name VARCHAR(200) NOT NULL,
      sub_dashboard_name VARCHAR(255) DEFAULT '',
      user_name VARCHAR(255) DEFAULT 'Guest / Staff',
      department_section VARCHAR(255) DEFAULT '',
      page_url TEXT NOT NULL,
      module_reference VARCHAR(255) DEFAULT '',
      correction_request VARCHAR(500) NOT NULL,
      request_hash VARCHAR(64) NOT NULL,
      image_1_name VARCHAR(255) DEFAULT '',
      image_1_data TEXT DEFAULT '',
      image_2_name VARCHAR(255) DEFAULT '',
      image_2_data TEXT DEFAULT '',
      status VARCHAR(40) NOT NULL DEFAULT 'Pending',
      admin_remarks TEXT DEFAULT '',
      approved_by VARCHAR(255) DEFAULT '',
      implemented_version VARCHAR(100) DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS help_ticket_audit_logs (
      id BIGSERIAL PRIMARY KEY,
      ticket_id BIGINT REFERENCES help_correction_tickets(id) ON DELETE CASCADE,
      ticket_no VARCHAR(50) NOT NULL,
      action VARCHAR(100) NOT NULL,
      previous_status VARCHAR(40) DEFAULT '',
      new_status VARCHAR(40) DEFAULT '',
      changed_by VARCHAR(255) DEFAULT 'System',
      remarks TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await db.query(`CREATE INDEX IF NOT EXISTS idx_help_tickets_status ON help_correction_tickets(status);`);
  await db.query(`CREATE INDEX IF NOT EXISTS idx_help_tickets_hash ON help_correction_tickets(request_hash);`);
  await db.query(`CREATE INDEX IF NOT EXISTS idx_help_tickets_created ON help_correction_tickets(created_at DESC);`);
  schemaReady = true;
}

const VALID_STATUSES = ['Pending', 'Under Review', 'Approved', 'In Progress', 'Completed', 'Rejected'];

function computeRequestHash({ dashboardName, pageUrl, userName, correctionRequest }) {
  const normalized = [
    String(dashboardName || '').trim().toLowerCase(),
    String(pageUrl || '').trim().toLowerCase(),
    String(userName || '').trim().toLowerCase(),
    String(correctionRequest || '').trim().replace(/\s+/g, ' ').toLowerCase(),
  ].join('|');
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

function formatTicketRow(row, includeImages = false) {
  const base = {
    id: Number(row.id),
    ticketNo: row.ticket_no,
    dashboardName: row.dashboard_name,
    subDashboardName: row.sub_dashboard_name || '',
    userName: row.user_name || 'Guest / Staff',
    departmentSection: row.department_section || '',
    pageUrl: row.page_url,
    moduleReference: row.module_reference || '',
    correctionRequest: row.correction_request,
    image1Name: row.image_1_name || '',
    image2Name: row.image_2_name || '',
    hasImage1: Boolean(row.has_image_1 ?? row.image_1_data),
    hasImage2: Boolean(row.has_image_2 ?? row.image_2_data),
    status: row.status,
    adminRemarks: row.admin_remarks || '',
    approvedBy: row.approved_by || '',
    implementedVersion: row.implemented_version || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (includeImages) {
    base.image1Data = row.image_1_data || '';
    base.image2Data = row.image_2_data || '';
  }
  return base;
}

export default async function handleHelpTickets(req, res) {
  const db = getPool();
  await ensureTicketSchema(db);

  const method = req.method || 'GET';
  const ticketIdParam = req.query?.id ? String(req.query.id).trim() : '';
  const actionParam = req.query?.action ? String(req.query.action).trim() : '';

  // GET /api/help-tickets/:id
  if (method === 'GET' && ticketIdParam) {
    const isNumeric = /^\d+$/.test(ticketIdParam);
    const ticketRes = await db.query(
      isNumeric
        ? `SELECT * FROM help_correction_tickets WHERE id = $1`
        : `SELECT * FROM help_correction_tickets WHERE ticket_no = $1`,
      [isNumeric ? Number(ticketIdParam) : ticketIdParam]
    );
    if (ticketRes.rows.length === 0) {
      return res.status(404).json({ error: 'Ticket not found' });
    }
    const row = ticketRes.rows[0];
    const auditRes = await db.query(
      `SELECT id, ticket_id, ticket_no, action, previous_status, new_status, changed_by, remarks, created_at
       FROM help_ticket_audit_logs
       WHERE ticket_id = $1
       ORDER BY created_at DESC, id DESC`,
      [row.id]
    );
    return res.status(200).json({
      ticket: formatTicketRow(row, true),
      auditLogs: auditRes.rows.map((a) => ({
        id: Number(a.id),
        ticketNo: a.ticket_no,
        action: a.action,
        previousStatus: a.previous_status || '',
        newStatus: a.new_status || '',
        changedBy: a.changed_by || 'System',
        remarks: a.remarks || '',
        createdAt: a.created_at,
      })),
    });
  }

  // GET /api/help-tickets
  if (method === 'GET') {
    const status = String(req.query?.status || '').trim();
    const dashboard = String(req.query?.dashboard || '').trim();
    const userName = String(req.query?.userName || '').trim();
    const search = String(req.query?.search || '').trim();

    const conditions = [];
    const params = [];

    if (status && status !== 'ALL') {
      params.push(status);
      conditions.push(`status = $${params.length}`);
    }
    if (dashboard && dashboard !== 'ALL') {
      params.push(dashboard);
      conditions.push(`dashboard_name = $${params.length}`);
    }
    if (userName) {
      params.push(`%${userName}%`);
      conditions.push(`LOWER(user_name) LIKE LOWER($${params.length})`);
    }
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(
        `(LOWER(ticket_no) LIKE LOWER($${idx}) OR LOWER(dashboard_name) LIKE LOWER($${idx}) OR LOWER(sub_dashboard_name) LIKE LOWER($${idx}) OR LOWER(user_name) LIKE LOWER($${idx}) OR LOWER(correction_request) LIKE LOWER($${idx}))`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const listQuery = `
      SELECT
        id, ticket_no, dashboard_name, sub_dashboard_name, user_name, department_section,
        page_url, module_reference, correction_request, image_1_name, image_2_name,
        (image_1_data IS NOT NULL AND image_1_data <> '') AS has_image_1,
        (image_2_data IS NOT NULL AND image_2_data <> '') AS has_image_2,
        status, admin_remarks, approved_by, implemented_version, created_at, updated_at
      FROM help_correction_tickets
      ${whereClause}
      ORDER BY created_at DESC, id DESC
      LIMIT 300
    `;
    const listRes = await db.query(listQuery, params);

    const countsRes = await db.query(`
      SELECT status, COUNT(*)::int AS cnt
      FROM help_correction_tickets
      GROUP BY status
    `);
    const counts = {
      Total: 0,
      Pending: 0,
      'Under Review': 0,
      Approved: 0,
      'In Progress': 0,
      Completed: 0,
      Rejected: 0,
    };
    for (const r of countsRes.rows) {
      counts[r.status] = r.cnt;
      counts.Total += r.cnt;
    }

    return res.status(200).json({
      tickets: listRes.rows.map((r) => formatTicketRow(r, false)),
      counts,
    });
  }

  // POST /api/help-tickets — Submit new ticket (with duplicate prevention)
  if (method === 'POST') {
    const body = req.body || {};
    const dashboardName = String(body.dashboardName || 'General Dashboard').trim().slice(0, 200);
    const subDashboardName = String(body.subDashboardName || '').trim().slice(0, 255);
    const userName = String(body.userName || 'Guest / Staff').trim().slice(0, 255);
    const departmentSection = String(body.departmentSection || '').trim().slice(0, 255);
    const pageUrl = String(body.pageUrl || '/').trim();
    const moduleReference = String(body.moduleReference || pageUrl).trim().slice(0, 255);
    const correctionRequest = String(body.correctionRequest || '').trim();
    const image1Name = String(body.image1Name || '').trim().slice(0, 255);
    const image1Data = String(body.image1Data || '');
    const image2Name = String(body.image2Name || '').trim().slice(0, 255);
    const image2Data = String(body.image2Data || '');

    if (!correctionRequest) {
      return res.status(400).json({ error: 'Correction request description is required.' });
    }
    if (correctionRequest.length > 500) {
      return res.status(400).json({ error: 'Correction request must not exceed 500 characters.' });
    }

    const requestHash = computeRequestHash({ dashboardName, pageUrl, userName, correctionRequest });

    // Prevent duplicate ticket submissions (same request on same dashboard/URL while active or within last 24h)
    const dupRes = await db.query(
      `SELECT id, ticket_no, status, created_at
       FROM help_correction_tickets
       WHERE request_hash = $1
         AND (status IN ('Pending', 'Under Review', 'Approved', 'In Progress') OR created_at >= NOW() - INTERVAL '24 hours')
       ORDER BY created_at DESC
       LIMIT 1`,
      [requestHash]
    );
    if (dupRes.rows.length > 0) {
      const existing = dupRes.rows[0];
      return res.status(409).json({
        error: `Duplicate ticket prevented: This request was already submitted as ${existing.ticket_no} (${existing.status}).`,
        duplicateTicketNo: existing.ticket_no,
        duplicateStatus: existing.status,
      });
    }

    const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randTag = String(Math.floor(1000 + Math.random() * 9000));
    const ticketNo = `TKT-${dateTag}-${randTag}`;

    const insertRes = await db.query(
      `INSERT INTO help_correction_tickets (
        ticket_no, dashboard_name, sub_dashboard_name, user_name, department_section,
        page_url, module_reference, correction_request, request_hash,
        image_1_name, image_1_data, image_2_name, image_2_data, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'Pending')
      RETURNING *`,
      [
        ticketNo,
        dashboardName,
        subDashboardName,
        userName,
        departmentSection,
        pageUrl,
        moduleReference,
        correctionRequest,
        requestHash,
        image1Name,
        image1Data,
        image2Name,
        image2Data,
      ]
    );
    const created = insertRes.rows[0];

    await db.query(
      `INSERT INTO help_ticket_audit_logs (
        ticket_id, ticket_no, action, previous_status, new_status, changed_by, remarks
      ) VALUES ($1, $2, 'TICKET_SUBMITTED', '', 'Pending', $3, $4)`,
      [
        created.id,
        created.ticket_no,
        userName,
        `Ticket submitted from ${dashboardName}${subDashboardName ? ` (${subDashboardName})` : ''}`,
      ]
    );

    return res.status(201).json({
      message: `Ticket ${created.ticket_no} submitted successfully.`,
      ticket: formatTicketRow(created, false),
    });
  }

  // PATCH /api/help-tickets/:id/status — Update ticket status & audit trail
  if ((method === 'PATCH' || method === 'PUT') && ticketIdParam && (actionParam === 'status' || !actionParam)) {
    const body = req.body || {};
    const newStatus = String(body.status || '').trim();
    const adminRemarks = String(body.adminRemarks || '').trim();
    const approvedBy = String(body.approvedBy || 'Admin / Developer').trim().slice(0, 255);
    const implementedVersion = String(body.implementedVersion || '').trim().slice(0, 100);

    if (!VALID_STATUSES.includes(newStatus)) {
      return res.status(400).json({ error: `Invalid status. Allowed: ${VALID_STATUSES.join(', ')}` });
    }

    const isNumeric = /^\d+$/.test(ticketIdParam);
    const existingRes = await db.query(
      isNumeric
        ? `SELECT * FROM help_correction_tickets WHERE id = $1`
        : `SELECT * FROM help_correction_tickets WHERE ticket_no = $1`,
      [isNumeric ? Number(ticketIdParam) : ticketIdParam]
    );
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Ticket not found' });
    }
    const existing = existingRes.rows[0];

    const updateRes = await db.query(
      `UPDATE help_correction_tickets
       SET status = $1,
           admin_remarks = $2,
           approved_by = $3,
           implemented_version = $4,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $5
       RETURNING *`,
      [
        newStatus,
        adminRemarks || existing.admin_remarks || '',
        approvedBy,
        implementedVersion || existing.implemented_version || '',
        existing.id,
      ]
    );

    await db.query(
      `INSERT INTO help_ticket_audit_logs (
        ticket_id, ticket_no, action, previous_status, new_status, changed_by, remarks
      ) VALUES ($1, $2, 'STATUS_UPDATED', $3, $4, $5, $6)`,
      [
        existing.id,
        existing.ticket_no,
        existing.status,
        newStatus,
        approvedBy,
        adminRemarks || `Status changed from ${existing.status} to ${newStatus}${implementedVersion ? ` (Version: ${implementedVersion})` : ''}`,
      ]
    );

    return res.status(200).json({
      message: `Ticket ${existing.ticket_no} updated to ${newStatus}.`,
      ticket: formatTicketRow(updateRes.rows[0], false),
    });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

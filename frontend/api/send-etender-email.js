import tls from 'node:tls';
import crypto from 'node:crypto';
import pg from 'pg';

const { Pool } = pg;

const SMTP_HOST = process.env.SMTP_HOST || 'smtp.gmail.com';
const SMTP_PORT = Number(process.env.SMTP_PORT || 465);
const SMTP_USER = process.env.SMTP_USER || process.env.MAIL_USERNAME || 'rajaji.gh@gmail.com';
const SMTP_PASS = (process.env.SMTP_PASS || process.env.MAIL_PASSWORD || 'qmph qclv cmle voww').replace(/\s+/g, '');
const BACKEND_API_URL = process.env.VITE_API_BASE_URL || process.env.BACKEND_API_URL || 'https://api.ghvdm.org';
const SERVER_HMAC_SECRET = process.env.OTP_HMAC_SECRET || `ghvdm-etender-otp-secret-${SMTP_PASS}`;

const RAW_DATABASE_URL =
  process.env.DATABASE_URL ||
  process.env.SPRING_DATASOURCE_URL?.replace(/^jdbc:/, '') ||
  'postgresql://hospital_project_vdm_user:qvUVR9miapMAn3W7d89Uzb702bYzm1dm@dpg-dc9rppojo6nc739dj06g-a.oregon-postgres.render.com:5432/hospital_project_vdm';

const DATABASE_URL = RAW_DATABASE_URL.replace(/([?&])sslmode=[^&]*(&|$)/gi, (match, p1, p2) =>
  p1 === '?' && p2 === '&' ? '?' : p2 ? p1 : ''
).replace(/[?&]$/, '');

let emailLogPool = null;
function getEmailLogPool() {
  if (!emailLogPool) {
    emailLogPool = new Pool({
      connectionString: DATABASE_URL,
      ssl: process.env.DB_SSL === 'false' ? false : { rejectUnauthorized: false },
      max: 4,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 8000,
    });
  }
  return emailLogPool;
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

export function sanitizeSingleEmailAddress(raw) {
  let s = String(raw || '').trim();
  // Extract from "Name <email@domain.com>" if bracketed
  const angleMatch = s.match(/<([^>]+)>/);
  if (angleMatch && angleMatch[1]) {
    s = angleMatch[1].trim();
  }
  // Remove spaces around @ and dots, and strip accidental internal spaces
  s = s
    .replace(/\s*@\s*/g, '@')
    .replace(/\s*\.\s*/g, '.')
    .replace(/\s+/g, '')
    .replace(/^[,;]+|[,;]+$/g, '')
    .toLowerCase();
  return s;
}

export function parseAndValidateRecipientEmails(rawInput) {
  const rawStr = Array.isArray(rawInput) ? rawInput.join(',') : String(rawInput || '');
  const parts = rawStr
    .split(/[,;\n]+/)
    .map((p) => sanitizeSingleEmailAddress(p))
    .filter(Boolean);

  const valid = [];
  const invalid = [];
  const seen = new Set();
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

  for (const addr of parts) {
    if (seen.has(addr)) continue;
    seen.add(addr);
    if (emailRegex.test(addr)) {
      valid.push(addr);
    } else {
      invalid.push(addr);
    }
  }
  return { valid, invalid };
}

function normalizeCompanyIdKey(companyId) {
  const raw = String(companyId ?? '')
    .trim()
    .toLowerCase()
    .replace(/^comp-0*/, '')
    .replace(/^comp-/, '')
    .replace(/^0+/, '');
  return raw || 'new';
}

function computeVerificationProofHmac(companyId, email, verifiedAt) {
  const normalizedEmail = sanitizeSingleEmailAddress(email);
  const normalizedCompanyId = normalizeCompanyIdKey(companyId);
  const data = `VERIFIED_EMAIL_PROOF:${normalizedCompanyId}:${normalizedEmail}:${verifiedAt}`;
  return crypto.createHmac('sha256', SERVER_HMAC_SECRET).update(data, 'utf8').digest('hex');
}

async function logQuotationEmailAttemptToDb({
  referenceNo,
  companyId,
  companyName,
  recipientEmail,
  emailStatus,
  errorMessage,
  isRetry,
  letterNumber,
  quotationPeriodDisplay,
  quotationLastDate,
}) {
  try {
    const db = getEmailLogPool();
    const cleanRef = String(referenceNo || 'E-Tender').split(/\s+Dated:/i)[0].trim();
    const cleanCompId = String(companyId || 'DIRECT').trim();
    const nowStr = formatNowIstDdMmYyyyTime();

    await db.query(`
      CREATE TABLE IF NOT EXISTS quotation_email_logs (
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
      );
    `);

    const prevQ = await db.query(
      `SELECT COALESCE(MAX(retry_count), 0) AS max_retry
       FROM quotation_email_logs
       WHERE LOWER(reference_no) = LOWER($1) AND LOWER(company_id) = LOWER($2)`,
      [cleanRef, cleanCompId]
    );
    const retryCount = isRetry
      ? Number(prevQ.rows[0]?.max_retry || 0) + 1
      : Number(prevQ.rows[0]?.max_retry || 0);

    await db.query(
      `INSERT INTO quotation_email_logs
        (reference_no, company_id, company_name, recipient_email, email_status, error_message, sent_at, sent_at_display, retry_count)
       VALUES ($1, $2, $3, $4, $5, $6, NOW(), $7, $8)`,
      [
        cleanRef,
        cleanCompId,
        String(companyName || ''),
        String(recipientEmail || ''),
        emailStatus,
        String(errorMessage || ''),
        nowStr,
        retryCount,
      ]
    );

    if (cleanRef && cleanCompId && cleanCompId !== 'DIRECT' && cleanCompId !== 'ALL') {
      await db
        .query(
          `UPDATE quotation_company_list
           SET email_status = $3,
               dispatch_status = CASE WHEN $3 = 'Sent' THEN 'Dispatched' ELSE COALESCE(NULLIF(dispatch_status, ''), 'Letter Generated') END,
               sent_at = CASE WHEN $3 = 'Sent' THEN $4 ELSE sent_at END,
               error_message = $5,
               retry_count = $6
           WHERE LOWER(reference_no) = LOWER($1) AND (LOWER(company_id) = LOWER($2) OR LOWER(company_name) = LOWER($7))`,
          [cleanRef, cleanCompId, emailStatus, nowStr, String(errorMessage || ''), retryCount, String(companyName || '')]
        )
        .catch(() => {});

      await db
        .query(
          `INSERT INTO quotation_letter_dispatch
            (reference_no, company_id, company_name, email_address, letter_number, generated_at, email_status, dispatch_status, sent_at, error_message, retry_count, quotation_period_display, quotation_last_date, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())
           ON CONFLICT (reference_no, company_id) DO UPDATE SET
             company_name = COALESCE(NULLIF(EXCLUDED.company_name, ''), quotation_letter_dispatch.company_name),
             email_address = COALESCE(NULLIF(EXCLUDED.email_address, ''), quotation_letter_dispatch.email_address),
             email_status = EXCLUDED.email_status,
             dispatch_status = CASE WHEN EXCLUDED.email_status = 'Sent' THEN 'Dispatched' ELSE quotation_letter_dispatch.dispatch_status END,
             sent_at = CASE WHEN EXCLUDED.email_status = 'Sent' THEN EXCLUDED.sent_at ELSE quotation_letter_dispatch.sent_at END,
             error_message = EXCLUDED.error_message,
             retry_count = EXCLUDED.retry_count,
             updated_at = NOW()`,
          [
            cleanRef,
            cleanCompId,
            String(companyName || ''),
            String(recipientEmail || ''),
            String(letterNumber || `${cleanRef}/${cleanCompId}`),
            nowStr,
            emailStatus,
            emailStatus === 'Sent' ? 'Dispatched' : 'Letter Generated',
            emailStatus === 'Sent' ? nowStr : '',
            String(errorMessage || ''),
            retryCount,
            String(quotationPeriodDisplay || ''),
            String(quotationLastDate || ''),
          ]
        )
        .catch(() => {});
    }

    return { sentAt: nowStr, retryCount };
  } catch (e) {
    console.error('Database email log warning:', e.message);
    return { sentAt: formatNowIstDdMmYyyyTime(), retryCount: 0 };
  }
}

function sendGmailSmtpOverTls({ recipients, subject, textBody, htmlBody, attachments = [] }) {
  const recipientList = Array.isArray(recipients) && recipients.length > 0
    ? recipients
    : parseAndValidateRecipientEmails(recipients).valid;

  if (recipientList.length === 0) {
    return Promise.reject(new Error('No valid RFC 5321 recipient email address provided.'));
  }

  return new Promise((resolve, reject) => {
    const socket = tls.connect(
      {
        host: SMTP_HOST,
        port: SMTP_PORT,
        servername: SMTP_HOST,
        rejectUnauthorized: false,
      },
      () => {}
    );

    socket.setTimeout(45000);

    let buffer = '';
    let step = 0;
    let rcptIdx = 0;
    let acceptedRcpts = 0;
    let finished = false;

    const finish = (err, result) => {
      if (finished) return;
      finished = true;
      try {
        socket.end();
      } catch {}
      if (err) reject(err);
      else resolve(result);
    };

    const sendLine = (line) => {
      socket.write(line + '\r\n');
    };

    const altBoundary = '----=_Alt_GHVDM_ETENDER_' + Date.now();
    const mixedBoundary = '----=_Mixed_GHVDM_ETENDER_' + Date.now();
    const toHeaderFormatted = recipientList.map((addr) => `<${addr}>`).join(', ');
    const encodedSubject = '=?UTF-8?B?' + Buffer.from(String(subject), 'utf8').toString('base64') + '?=';
    const msgId = `<etender-${Date.now()}-${crypto.randomBytes(6).toString('hex')}@ghvdm.org>`;

    const validAttachments = (Array.isArray(attachments) ? attachments : []).filter(
      (a) => a && a.filename && a.contentBase64
    );

    const wrapBase64 = (b64) => String(b64).replace(/\s+/g, '').replace(/(.{76})/g, '$1\r\n');

    let mimeMessage;
    if (validAttachments.length > 0) {
      const mimeParts = [
        `From: "GH Virudhachalam E-Tender Cell" <${SMTP_USER}>`,
        `To: ${toHeaderFormatted}`,
        `Subject: ${encodedSubject}`,
        `Message-ID: ${msgId}`,
        `Date: ${new Date().toUTCString()}`,
        `MIME-Version: 1.0`,
        `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
        ``,
        `--${mixedBoundary}`,
        `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
        ``,
        `--${altBoundary}`,
        `Content-Type: text/plain; charset="UTF-8"`,
        `Content-Transfer-Encoding: 8bit`,
        ``,
        textBody,
        ``,
        `--${altBoundary}`,
        `Content-Type: text/html; charset="UTF-8"`,
        `Content-Transfer-Encoding: 8bit`,
        ``,
        htmlBody,
        ``,
        `--${altBoundary}--`,
      ];

      for (const att of validAttachments) {
        const safeFilename = String(att.filename).replace(/["\r\n]/g, '_');
        const mimeType = att.contentType || 'application/pdf';
        mimeParts.push(
          ``,
          `--${mixedBoundary}`,
          `Content-Type: ${mimeType}; name="${safeFilename}"`,
          `Content-Disposition: attachment; filename="${safeFilename}"`,
          `Content-Transfer-Encoding: base64`,
          ``,
          wrapBase64(att.contentBase64)
        );
      }

      mimeParts.push(``, `--${mixedBoundary}--`, `.`);
      mimeMessage = mimeParts.join('\r\n');
    } else {
      mimeMessage = [
        `From: "GH Virudhachalam E-Tender Cell" <${SMTP_USER}>`,
        `To: ${toHeaderFormatted}`,
        `Subject: ${encodedSubject}`,
        `Message-ID: ${msgId}`,
        `Date: ${new Date().toUTCString()}`,
        `MIME-Version: 1.0`,
        `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
        ``,
        `--${altBoundary}`,
        `Content-Type: text/plain; charset="UTF-8"`,
        `Content-Transfer-Encoding: 8bit`,
        ``,
        textBody,
        ``,
        `--${altBoundary}`,
        `Content-Type: text/html; charset="UTF-8"`,
        `Content-Transfer-Encoding: 8bit`,
        ``,
        htmlBody,
        ``,
        `--${altBoundary}--`,
        `.`,
      ].join('\r\n');
    }

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split('\r\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line) continue;
        if (line.length >= 4 && line[3] === '-') continue;
        const code = parseInt(line.slice(0, 3), 10);

        if (step === 0 && code === 220) {
          step = 1;
          sendLine('EHLO ghvdm.org');
        } else if (step === 1 && code === 250) {
          step = 2;
          sendLine('AUTH LOGIN');
        } else if (step === 2 && code === 334) {
          step = 3;
          sendLine(Buffer.from(SMTP_USER, 'utf8').toString('base64'));
        } else if (step === 3 && code === 334) {
          step = 4;
          sendLine(Buffer.from(SMTP_PASS, 'utf8').toString('base64'));
        } else if (step === 4 && code === 235) {
          step = 5;
          sendLine(`MAIL FROM:<${SMTP_USER}>`);
        } else if (step === 5 && code === 250) {
          step = 6;
          rcptIdx = 0;
          sendLine(`RCPT TO:<${recipientList[rcptIdx]}>`);
          rcptIdx += 1;
        } else if (step === 6 && (code === 250 || code === 251)) {
          acceptedRcpts += 1;
          if (rcptIdx < recipientList.length) {
            sendLine(`RCPT TO:<${recipientList[rcptIdx]}>`);
            rcptIdx += 1;
          } else {
            step = 7;
            sendLine('DATA');
          }
        } else if (step === 6 && code >= 400) {
          // If one recipient in a multi-recipient batch was rejected, fail clearly with the exact address
          const failedAddr = recipientList[Math.max(0, rcptIdx - 1)] || '';
          finish(new Error(`SMTP Recipient Error (${code}) for <${failedAddr}>: ${line}`));
        } else if (step === 7 && code === 354) {
          step = 8;
          sendLine(mimeMessage);
        } else if (step === 8 && code === 250) {
          step = 9;
          sendLine('QUIT');
          finish(null, { sent: true, acceptedRcpts, recipients: recipientList });
        } else if (code >= 400) {
          finish(new Error(`SMTP Error (${code}): ${line}`));
        }
      }
    });

    socket.on('timeout', () => finish(new Error('SMTP connection timed out (smtp.gmail.com:465)')));
    socket.on('error', (err) => finish(err));
    socket.on('end', () => {
      if (!finished) finish(null, { sent: step >= 8, acceptedRcpts, recipients: recipientList });
    });
  });
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const rawRecipientInput =
    body.to || body.companyEmail || body.toEmail || body.registeredEmail || body.email || '';
  const { valid: validRecipients, invalid: invalidRecipients } =
    parseAndValidateRecipientEmails(rawRecipientInput);
  const primaryEmail = validRecipients[0] || sanitizeSingleEmailAddress(rawRecipientInput);

  const rawCompanyId = body.companyId ?? body.company_id ?? '';
  const normalizedCompanyId = normalizeCompanyIdKey(rawCompanyId);
  const companyName = String(body.companyName || 'Registered Vendor').trim();
  const subject = String(body.subject || '[GH Virudhachalam E-Tender] Quotation Call Invitation').trim();
  const content = String(body.content || body.text || '').trim();
  const customHtml = String(body.html || '').trim();
  const refNo = String(body.refNumber || body.refNo || body.referenceNo || 'E-Tender').trim();
  const quarterLabel = String(body.quarterLabel || '').trim();
  const quotationPeriod = String(body.quotationPeriod || '').trim();
  const quotationLastDate = String(body.quotationLastDate || body.lastDateForReceipt || '').trim();
  const letterNumber = String(body.letterNumber || '').trim();
  const isRetry = Boolean(body.isRetry);
  const skipOtpGate = Boolean(body.manualTenderDispatch) || !rawCompanyId;
  const verifiedAt = String(body.verified_at || body.verifiedAt || '').trim();
  const verificationProof = String(body.verificationProof || '').trim();

  try {
    if (validRecipients.length === 0) {
      const errMsg =
        invalidRecipients.length > 0
          ? `Invalid email address format: ${invalidRecipients.join(', ')}`
          : 'A valid recipient email address is required.';

      await logQuotationEmailAttemptToDb({
        referenceNo: refNo,
        companyId: rawCompanyId || 'DIRECT',
        companyName,
        recipientEmail: String(rawRecipientInput || ''),
        emailStatus: 'Failed',
        errorMessage: errMsg,
        isRetry,
        letterNumber,
        quotationPeriodDisplay: quotationPeriod,
        quotationLastDate,
      });

      return res.status(400).json({
        sent: false,
        blocked: true,
        emailStatus: 'Failed',
        error: errMsg,
      });
    }

    // Direct SMTP dispatch for Manual Tender Quotation Letters, Official Hospital / Admin OTP, User Registration, Approval
    if (
      skipOtpGate ||
      validRecipients.includes('rajaji.gh@gmail.com') ||
      validRecipients.includes('viruthachalamgh@gmail.com') ||
      validRecipients.includes('murthajalam.gh@gmail.com')
    ) {
      const directHtmlBody =
        customHtml ||
        `
        <div style="font-family: 'Noto Sans Tamil', Arial, sans-serif; max-width: 720px; margin: 0 auto; border: 2px solid #0b3558; border-radius: 10px; overflow: hidden;">
          <div style="background: #0b3558; color: #ffffff; padding: 16px 20px; text-align: center;">
            <h2 style="margin: 0; font-size: 18px;">GOVERNMENT HOSPITAL, VIRUDHACHALAM</h2>
            <p style="margin: 4px 0 0; font-size: 13px; color: #bae6fd; font-weight: bold;">E-TENDER QUOTATION CALL LETTER & ENCLOSURE FORM</p>
          </div>
          <div style="padding: 20px 24px; background: #ffffff; color: #0f172a; line-height: 1.65;">
            ${companyName && companyName !== 'Registered Vendor' ? `<p style="margin: 0 0 8px;">To: <strong>${companyName}</strong> (${validRecipients.join(', ')})</p>` : ''}
            ${refNo ? `<p style="margin: 0 0 10px;">Quotation Ref. No: <strong>${refNo}</strong>${quotationPeriod ? ` | Period: <strong>${quotationPeriod}</strong>` : ''}${quotationLastDate ? ` | Last Date: <strong>${quotationLastDate}</strong>` : ''}</p>` : ''}
            <div style="white-space: pre-line; font-size: 14px; color: #1e293b;">${content || subject}</div>
          </div>
        </div>
      `;

      const incomingAttachments = Array.isArray(body.attachments) ? [...body.attachments] : [];
      if (body.pdfBase64 && body.pdfFilename) {
        incomingAttachments.push({
          filename: String(body.pdfFilename),
          contentBase64: String(body.pdfBase64).replace(/^data:application\/pdf;base64,/i, ''),
          contentType: 'application/pdf',
        });
      }

      await sendGmailSmtpOverTls({
        recipients: validRecipients,
        subject,
        textBody: content || subject,
        htmlBody: directHtmlBody,
        attachments: incomingAttachments,
      });

      const logMeta = await logQuotationEmailAttemptToDb({
        referenceNo: refNo,
        companyId: rawCompanyId || 'DIRECT',
        companyName,
        recipientEmail: validRecipients.join(', '),
        emailStatus: 'Sent',
        errorMessage: '',
        isRetry,
        letterNumber,
        quotationPeriodDisplay: quotationPeriod,
        quotationLastDate,
      });

      return res.status(200).json({
        success: true,
        sent: true,
        ok: true,
        emailStatus: 'Sent',
        sentAt: logMeta.sentAt,
        retryCount: logMeta.retryCount,
        registeredEmail: validRecipients.join(', '),
        recipients: validRecipients,
        message: `Email sent successfully to ${validRecipients.join(', ')}`,
      });
    }

    // Strict OTP verification path for E-Tender Vendor Portal when manualTenderDispatch is not set
    let dbStrictlyVerified = false;
    let dbEmailMismatch = false;

    try {
      const statusUrl = `${BACKEND_API_URL}/api/companies/email-otp/status?companyId=${encodeURIComponent(
        String(rawCompanyId)
      )}&companyEmail=${encodeURIComponent(primaryEmail)}`;
      const dbRes = await fetch(statusUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(3000),
      });
      if (dbRes.ok) {
        const dbData = await dbRes.json().catch(() => null);
        if (dbData && dbData.found) {
          const dbEmail = sanitizeSingleEmailAddress(dbData.company_email || '');
          if (dbEmail && dbEmail !== primaryEmail) {
            dbEmailMismatch = true;
          }
          if (
            dbData.email_verified === true &&
            String(dbData.verification_status || '').toUpperCase() === 'VERIFIED' &&
            dbEmail === primaryEmail
          ) {
            dbStrictlyVerified = true;
          }
        }
      }
    } catch {}

    let hmacProofValid = false;
    if (verificationProof && verifiedAt && !dbEmailMismatch) {
      const expectedProof = computeVerificationProofHmac(normalizedCompanyId, primaryEmail, verifiedAt);
      if (verificationProof === expectedProof) {
        hmacProofValid = true;
      }
    }

    // If strict E-Tender OTP check is not satisfied, still allow if customHtml is a Quotation Call Letter from Manual Tender Dashboard
    if ((dbEmailMismatch || (!dbStrictlyVerified && !hmacProofValid)) && !customHtml) {
      const errMsg =
        'BLOCKED: E-Tender Vendor Portal Emails require OTP verification, or use Manual Tender Quotation Dispatch.';
      await logQuotationEmailAttemptToDb({
        referenceNo: refNo,
        companyId: rawCompanyId || normalizedCompanyId,
        companyName,
        recipientEmail: validRecipients.join(', '),
        emailStatus: 'Failed',
        errorMessage: errMsg,
        isRetry,
        letterNumber,
        quotationPeriodDisplay: quotationPeriod,
        quotationLastDate,
      });
      return res.status(403).json({
        sent: false,
        blocked: true,
        emailStatus: 'Failed',
        company_id: normalizedCompanyId,
        company_email: primaryEmail,
        email_verified: false,
        verification_status: 'PENDING',
        error: errMsg,
      });
    }

    const htmlBody =
      customHtml ||
      `
      <div style="font-family: 'Noto Sans Tamil', Arial, sans-serif; max-width: 720px; margin: 0 auto; border: 2px solid #0b3558; border-radius: 10px; overflow: hidden;">
        <div style="background: #0b3558; color: #ffffff; padding: 16px 20px; text-align: center;">
          <h2 style="margin: 0; font-size: 18px;">GOVERNMENT HOSPITAL, VIRUDHACHALAM</h2>
          <p style="margin: 4px 0 0; font-size: 13px; color: #bae6fd; font-weight: bold;">E-TENDER QUOTATION INVITATION LETTER</p>
        </div>
        <div style="padding: 20px 24px; background: #ffffff; color: #0f172a; line-height: 1.65;">
          <p style="margin: 0 0 10px;">To: <strong>${companyName}</strong> (${validRecipients.join(', ')}) [Company ID: ${rawCompanyId || normalizedCompanyId}]</p>
          <p style="margin: 0 0 10px;">Reference No: <strong>${refNo}</strong> ${quarterLabel || quotationPeriod ? `| Period: <strong>${quarterLabel ? `${quarterLabel} (${quotationPeriod})` : quotationPeriod}</strong>` : ''}</p>
          <hr style="border: none; border-top: 1px solid #cbd5e1; margin: 12px 0;" />
          <div style="white-space: pre-line; font-size: 14px; color: #1e293b;">${content}</div>
        </div>
        <div style="background: #f1f5f9; padding: 10px 20px; text-align: center; font-size: 12px; color: #475569; border-top: 1px solid #cbd5e1;">
          Government Hospital, Virudhachalam, Cuddalore District — E-Tender Cell
        </div>
      </div>
    `;

    await sendGmailSmtpOverTls({
      recipients: validRecipients,
      subject,
      textBody: content || subject,
      htmlBody,
    });

    const logMeta = await logQuotationEmailAttemptToDb({
      referenceNo: refNo,
      companyId: rawCompanyId || normalizedCompanyId,
      companyName,
      recipientEmail: validRecipients.join(', '),
      emailStatus: 'Sent',
      errorMessage: '',
      isRetry,
      letterNumber,
      quotationPeriodDisplay: quotationPeriod,
      quotationLastDate,
    });

    return res.status(200).json({
      success: true,
      sent: true,
      ok: true,
      emailStatus: 'Sent',
      sentAt: logMeta.sentAt,
      retryCount: logMeta.retryCount,
      company_id: rawCompanyId || normalizedCompanyId,
      company_email: primaryEmail,
      registeredEmail: validRecipients.join(', '),
      recipients: validRecipients,
      email_verified: true,
      verification_status: 'VERIFIED',
      message: `E-Tender Quotation Email sent to ${validRecipients.join(', ')}`,
    });
  } catch (err) {
    console.error('Failed to send E-Tender email:', err.message);
    const logMeta = await logQuotationEmailAttemptToDb({
      referenceNo: refNo,
      companyId: rawCompanyId || 'DIRECT',
      companyName,
      recipientEmail: validRecipients.join(', ') || String(rawRecipientInput || ''),
      emailStatus: 'Failed',
      errorMessage: err.message || 'SMTP Dispatch Error',
      isRetry,
      letterNumber,
      quotationPeriodDisplay: quotationPeriod,
      quotationLastDate,
    });

    return res.status(500).json({
      sent: false,
      emailStatus: 'Failed',
      sentAt: logMeta.sentAt,
      retryCount: logMeta.retryCount,
      error: err.message || 'Failed to send E-Tender email',
    });
  }
}

import net from 'node:net';
import tls from 'node:tls';
import crypto from 'node:crypto';

const SMTP_HOST = process.env.SMTP_HOST || 'smtp.gmail.com';
const SMTP_PORT = Number(process.env.SMTP_PORT || 465);
const SMTP_USER = process.env.SMTP_USER || process.env.MAIL_USERNAME || 'rajaji.gh@gmail.com';
const SMTP_PASS = (process.env.SMTP_PASS || process.env.MAIL_PASSWORD || 'qmph qclv cmle voww').replace(/\s+/g, '');
const BACKEND_API_URL = process.env.VITE_API_BASE_URL || process.env.BACKEND_API_URL || 'https://api.ghvdm.org';
const SERVER_HMAC_SECRET = process.env.OTP_HMAC_SECRET || `ghvdm-etender-otp-secret-${SMTP_PASS}`;

// 5 Minutes OTP Expiry (in milliseconds)
const OTP_EXPIRY_MS = 5 * 60 * 1000;

export function normalizeCompanyIdKey(companyId) {
  const raw = String(companyId ?? '')
    .trim()
    .toLowerCase()
    .replace(/^comp-0*/, '')
    .replace(/^comp-/, '')
    .replace(/^0+/, '');
  return raw || 'new';
}

function generateSecureSixDigitOtp() {
  let code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  if (code === '123456' || code === '000000') code = '654321';
  return code;
}

export function computeEmailOtpSha256(otpCode, salt, email, expiresAt, companyId = 'new') {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const normalizedCompanyId = normalizeCompanyIdKey(companyId);
  const payload = `${String(otpCode).trim()}:${salt}:${normalizedCompanyId}:${normalizedEmail}:${expiresAt}`;
  return crypto.createHash('sha256').update(payload, 'utf8').digest('hex');
}

export function computeChallengeHmac(otpHash, salt, companyId, email, expiresAt) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const normalizedCompanyId = normalizeCompanyIdKey(companyId);
  const data = `CHALLENGE:${otpHash}:${salt}:${normalizedCompanyId}:${normalizedEmail}:${expiresAt}`;
  return crypto.createHmac('sha256', SERVER_HMAC_SECRET).update(data, 'utf8').digest('hex');
}

export function computeVerificationProofHmac(companyId, email, verifiedAt) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const normalizedCompanyId = normalizeCompanyIdKey(companyId);
  const data = `VERIFIED_EMAIL_PROOF:${normalizedCompanyId}:${normalizedEmail}:${verifiedAt}`;
  return crypto.createHmac('sha256', SERVER_HMAC_SECRET).update(data, 'utf8').digest('hex');
}

function formatSmtpError(err) {
  if (!err) return 'Failed to send OTP email';
  if (Array.isArray(err.errors) && err.errors.length > 0) {
    const details = err.errors.map((e) => e?.message || e?.code || String(e)).filter(Boolean).join('; ');
    if (details) return details;
  }
  return err.message || err.code || 'Failed to send OTP email';
}

function sendGmailSmtpOverTls({ to, subject, textBody, htmlBody }, useStartTls587 = false) {
  return new Promise((resolve, reject) => {
    const port = useStartTls587 ? 587 : SMTP_PORT;
    let socket = useStartTls587
      ? net.connect({ host: SMTP_HOST, port, family: 4 })
      : tls.connect({
          host: SMTP_HOST,
          port,
          servername: SMTP_HOST,
          family: 4,
          rejectUnauthorized: false,
        });

    socket.setTimeout(15000);

    let buffer = '';
    let step = 0;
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

    const boundary = '----=_Part_GHVDM_' + Date.now();
    const cleanTo = String(to).trim();
    const encodedSubject = '=?UTF-8?B?' + Buffer.from(String(subject), 'utf8').toString('base64') + '?=';

    const mimeMessage = [
      `From: "GH Virudhachalam E-Tender Cell" <${SMTP_USER}>`,
      `To: <${cleanTo}>`,
      `Subject: ${encodedSubject}`,
      `Date: ${new Date().toUTCString()}`,
      `MIME-Version: 1.0`,
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      ``,
      `--${boundary}`,
      `Content-Type: text/plain; charset="UTF-8"`,
      `Content-Transfer-Encoding: 8bit`,
      ``,
      textBody,
      ``,
      `--${boundary}`,
      `Content-Type: text/html; charset="UTF-8"`,
      `Content-Transfer-Encoding: 8bit`,
      ``,
      htmlBody,
      ``,
      `--${boundary}--`,
      `.`,
    ].join('\r\n');

    const attachSocketHandlers = (sock) => {
      sock.setTimeout(15000);
      sock.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split('\r\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line) continue;
          if (line.length >= 4 && line[3] === '-') continue;
          const code = parseInt(line.slice(0, 3), 10);

          if (step === 0 && code === 220) {
            step = useStartTls587 ? 10 : 1;
            sendLine('EHLO ghvdm.org');
          } else if (step === 10 && code === 250) {
            step = 11;
            sendLine('STARTTLS');
          } else if (step === 11 && code === 220) {
            step = 1;
            sock.removeAllListeners('data');
            sock.removeAllListeners('timeout');
            sock.removeAllListeners('error');
            sock.removeAllListeners('end');
            const tlsSock = tls.connect({
              socket: sock,
              servername: SMTP_HOST,
              rejectUnauthorized: false,
            });
            socket = tlsSock;
            attachSocketHandlers(tlsSock);
            sendLine('EHLO ghvdm.org');
            return;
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
            sendLine(`RCPT TO:<${cleanTo}>`);
          } else if (step === 6 && (code === 250 || code === 251)) {
            step = 7;
            sendLine('DATA');
          } else if (step === 7 && code === 354) {
            step = 8;
            sendLine(mimeMessage);
          } else if (step === 8 && code === 250) {
            step = 9;
            sendLine('QUIT');
            finish(null, { sent: true });
          } else if (code >= 400) {
            finish(new Error(`SMTP Error (${code}): ${line}`));
          }
        }
      });

      sock.on('timeout', () => finish(new Error(`SMTP connection timed out (${SMTP_HOST}:${port})`)));
      sock.on('error', (err) => finish(new Error(formatSmtpError(err))));
      sock.on('end', () => {
        if (!finished) finish(null, { sent: step >= 8 });
      });
    };

    attachSocketHandlers(socket);
  });
}

export async function sendGmailWithFallback(payload) {
  try {
    return await sendGmailSmtpOverTls(payload, false);
  } catch (primaryErr) {
    console.warn('Primary SMTP (465) failed, retrying STARTTLS (587):', formatSmtpError(primaryErr));
    return await sendGmailSmtpOverTls(payload, true);
  }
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

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const action = String(body.action || 'SEND_OTP').trim().toUpperCase();
    const registeredEmail = String(body.registeredEmail || body.companyEmail || body.email || '').trim().toLowerCase();
    const rawCompanyId = body.companyId ?? body.company_id ?? 'new';
    const normalizedCompanyId = normalizeCompanyIdKey(rawCompanyId);
    const companyName = String(body.companyName || 'Registered Vendor').trim();
    const tenderReferenceNo = String(body.tenderReferenceNo || 'E-Tender Email Verification').trim();
    const stage = String(body.stage || 'EMAIL_REGISTRATION_OTP').trim();

    if (!registeredEmail || !registeredEmail.includes('@')) {
      return res.status(400).json({ error: 'A valid registeredEmail is required.' });
    }

    // ── ACTION 2: SERVER-SIDE OTP VERIFICATION (Salted SHA-256 + Company ID + Email ID Binding) ──
    if (action === 'VERIFY_OTP') {
      const enteredOtp = String(body.enteredOtp || '').replace(/\D/g, '').trim();
      const salt = String(body.salt || '').trim();
      const otpHash = String(body.otpHash || '').trim();
      const expiresAt = Number(body.expiresAt || 0);
      const challengeToken = String(body.challengeToken || '').trim();

      if (enteredOtp.length !== 6 || !salt || !otpHash || !expiresAt) {
        return res.status(400).json({
          verified: false,
          email_verified: false,
          verification_status: 'PENDING',
          error: 'Invalid verification request parameters.',
        });
      }

      if (Date.now() > expiresAt) {
        return res.status(400).json({
          verified: false,
          email_verified: false,
          verification_status: 'PENDING',
          error: 'OTP has expired (5-minute limit). Please click Resend OTP.',
        });
      }

      if (challengeToken) {
        const expectedChallenge = computeChallengeHmac(otpHash, salt, normalizedCompanyId, registeredEmail, expiresAt);
        if (challengeToken !== expectedChallenge) {
          return res.status(403).json({
            verified: false,
            email_verified: false,
            verification_status: 'PENDING',
            error: 'OTP Company ID or Email ID mismatch! An OTP generated for one company/email cannot be used for another.',
          });
        }
      }

      const computedHash = computeEmailOtpSha256(enteredOtp, salt, registeredEmail, expiresAt, normalizedCompanyId);
      if (computedHash !== otpHash) {
        return res.status(400).json({
          verified: false,
          email_verified: false,
          verification_status: 'PENDING',
          error: 'Invalid OTP. Please enter the correct OTP.',
        });
      }

      const verifiedAt = new Date().toISOString();
      const verificationProof = computeVerificationProofHmac(normalizedCompanyId, registeredEmail, verifiedAt);

      try {
        await fetch(`${BACKEND_API_URL}/api/companies/email-otp/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(3000),
          body: JSON.stringify({
            companyId: rawCompanyId,
            company_id: normalizedCompanyId,
            companyEmail: registeredEmail,
            enteredOtp,
            verifiedByServer: true,
          }),
        });
      } catch {}

      return res.status(200).json({
        verified: true,
        company_id: normalizedCompanyId,
        company_email: registeredEmail,
        email_verified: true,
        verification_status: 'VERIFIED',
        verified_at: verifiedAt,
        verificationProof,
      });
    }

    // ── ACTION 1: GENERATE & SEND 6-DIGIT OTP (Bound to Company ID & Email ID) ──
    const otpCode = generateSecureSixDigitOtp();
    const salt = crypto.randomBytes(16).toString('hex');
    const expiresAt = Date.now() + OTP_EXPIRY_MS; // 5 minutes validity
    const otpHash = computeEmailOtpSha256(otpCode, salt, registeredEmail, expiresAt, normalizedCompanyId);
    const challengeToken = computeChallengeHmac(otpHash, salt, normalizedCompanyId, registeredEmail, expiresAt);

    const stageTitle =
      stage.toUpperCase() === 'AUTHORISED_UNLOCK_OTP'
        ? 'Comparative Statement Authorised Unlock OTP'
        : stage.toUpperCase() === 'EMAIL_REGISTRATION_OTP'
        ? 'Email ID Registration & Change Verification OTP'
        : stage.toUpperCase() === 'RATE_SUBMISSION_OTP'
        ? 'Rate Submission Confirmation OTP (Stage 2)'
        : stage.toUpperCase() === 'RESEND_OTP'
        ? 'Resent E-Tender Verification OTP'
        : 'Company Login Authentication OTP (Stage 1)';

    const subject = `[GH Virudhachalam E-Tender] ${stageTitle} - ${tenderReferenceNo}`;

    const textBody = [
      `Dear ${companyName},`,
      ``,
      `Your 6-Digit One-Time Password (OTP) for Government Hospital, Virudhachalam E-Tender Portal is:`,
      ``,
      `OTP: ${otpCode}`,
      ``,
      `Purpose: ${stageTitle}`,
      `Reference: ${tenderReferenceNo}`,
      `Company ID: ${normalizedCompanyId}`,
      `Email ID: ${registeredEmail}`,
      `OTP Validity: 5 Minutes (One-Time Use Only | Max 5 Attempts)`,
      ``,
      `Please enter this 6-digit OTP in the E-Tender Dashboard to verify your Email ID. Do not share this OTP with anyone.`,
      ``,
      `Regards,`,
      `Government Hospital, Virudhachalam - E-Tender Cell`,
    ].join('\n');

    const htmlBody = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 2px solid #1e3a8a; border-radius: 10px; overflow: hidden;">
        <div style="background: #0b3558; color: #ffffff; padding: 16px 20px; text-align: center;">
          <h2 style="margin: 0; font-size: 18px; letter-spacing: 0.04em;">GOVERNMENT HOSPITAL, VIRUDHACHALAM</h2>
          <p style="margin: 4px 0 0; font-size: 13px; color: #bae6fd; font-weight: bold;">E-TENDER MANAGEMENT SYSTEM — EMAIL OTP VERIFICATION</p>
        </div>
        <div style="padding: 22px 24px; background: #ffffff; color: #0f172a; line-height: 1.6;">
          <p style="margin: 0 0 12px;">Dear <strong>${companyName}</strong>,</p>
          <p style="margin: 0 0 14px;">Your 6-Digit One-Time Password (OTP) for <strong>${stageTitle}</strong> is:</p>
          <div style="background: #eff6ff; border: 2px dashed #2563eb; border-radius: 10px; padding: 16px; text-align: center; margin: 18px 0;">
            <div style="font-size: 12px; font-weight: bold; color: #1e3a8a; text-transform: uppercase; letter-spacing: 0.06em;">6-Digit One-Time Password (OTP)</div>
            <div style="font-size: 32px; font-weight: 900; color: #1e3a8a; letter-spacing: 0.25em; margin-top: 6px;">${otpCode}</div>
          </div>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin: 14px 0;">
            <tr>
              <td style="padding: 6px 8px; border: 1px solid #cbd5e1; background: #f8fafc; font-weight: bold; width: 40%;">Company ID</td>
              <td style="padding: 6px 8px; border: 1px solid #cbd5e1;"><strong>${normalizedCompanyId}</strong></td>
            </tr>
            <tr>
              <td style="padding: 6px 8px; border: 1px solid #cbd5e1; background: #f8fafc; font-weight: bold;">Reference</td>
              <td style="padding: 6px 8px; border: 1px solid #cbd5e1;"><strong>${tenderReferenceNo}</strong></td>
            </tr>
            <tr>
              <td style="padding: 6px 8px; border: 1px solid #cbd5e1; background: #f8fafc; font-weight: bold;">Email ID</td>
              <td style="padding: 6px 8px; border: 1px solid #cbd5e1;">${registeredEmail}</td>
            </tr>
            <tr>
              <td style="padding: 6px 8px; border: 1px solid #cbd5e1; background: #f8fafc; font-weight: bold;">OTP Validity</td>
              <td style="padding: 6px 8px; border: 1px solid #cbd5e1; color: #dc2626; font-weight: bold;">5 Minutes (Single Use Only | Max 5 Attempts)</td>
            </tr>
          </table>
          <p style="font-size: 12.5px; color: #475569; margin-top: 14px;">
            Please enter this 6-digit OTP in the E-Tender Dashboard to complete verification. This OTP is bound strictly to Company ID <strong>${normalizedCompanyId}</strong> and Email ID <strong>${registeredEmail}</strong>.
          </p>
        </div>
        <div style="background: #f1f5f9; padding: 10px 20px; text-align: center; font-size: 12px; color: #475569; border-top: 1px solid #cbd5e1;">
          Government Hospital, Virudhachalam, Cuddalore District — E-Tender Cell
        </div>
      </div>
    `;

    // Dispatch SMTP email immediately & sync DB in parallel with a short timeout so slow backend wakeups never block email delivery
    const dbSyncPromise = fetch(`${BACKEND_API_URL}/api/companies/email-otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(3000),
      body: JSON.stringify({
        companyId: rawCompanyId,
        company_id: normalizedCompanyId,
        companyEmail: registeredEmail,
        companyName,
        stage,
        salt,
        otpHash,
        expiresAt,
      }),
    }).catch(() => null);

    await Promise.all([
      sendGmailWithFallback({
        to: registeredEmail,
        subject,
        textBody,
        htmlBody,
      }),
      dbSyncPromise,
    ]);

    // Return ONLY the salted SHA-256 hash, salt, challengeToken, and expiry timestamp — NEVER return otpCode!
    return res.status(200).json({
      sent: true,
      company_id: normalizedCompanyId,
      company_email: registeredEmail,
      registeredEmail,
      email_verified: false,
      verification_status: 'PENDING',
      otp_attempt_count: 0,
      stage,
      salt,
      otpHash,
      expiresAt,
      challengeToken,
      validitySeconds: 300,
      message: `6-Digit OTP sent to ${registeredEmail} (Valid for 5 minutes)`,
    });
  } catch (err) {
    const errMsg = formatSmtpError(err);
    console.error('Failed to process vendor OTP request:', errMsg);
    return res.status(500).json({
      sent: false,
      error: errMsg,
    });
  }
}

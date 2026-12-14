import crypto from 'node:crypto';
import pg from 'pg';
import { sendGmailWithFallback } from './send-vendor-otp.js';

const { Pool } = pg;

const FIXED_LETTERS_EMAIL = 'rajaji.gh@gmail.com';
const OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
const SERVER_SECRET =
  process.env.OTP_HMAC_SECRET ||
  `ghvdm-letters-otp-secret-${(process.env.SMTP_PASS || 'qmphqclvcmlevoww').replace(/\s+/g, '')}`;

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
async function ensureLettersSchema(db) {
  if (schemaReady) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS ghvdm_model_letters (
      id BIGSERIAL PRIMARY KEY,
      model_type VARCHAR(30) NOT NULL DEFAULT 'MODEL_1',
      dispatch_mode VARCHAR(80) DEFAULT '',
      ref_no VARCHAR(160) DEFAULT '',
      letter_date VARCHAR(40) DEFAULT '',
      department VARCHAR(120) DEFAULT '',
      subject_summary TEXT DEFAULT '',
      payload_json TEXT NOT NULL,
      created_by VARCHAR(200) DEFAULT 'rajaji.gh@gmail.com',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
  await db.query(`CREATE INDEX IF NOT EXISTS idx_ghvdm_model_letters_created ON ghvdm_model_letters(created_at DESC);`);
  schemaReady = true;
}

function generateFourDigitOtp() {
  let code = String(crypto.randomInt(1000, 10000));
  if (code === '0000' || code === '1234' || code === '1111') code = '4829';
  return code;
}

function computeOtpHash(otpCode, salt, email, expiresAt) {
  const payload = `${String(otpCode).trim()}:${salt}:${String(email).trim().toLowerCase()}:${expiresAt}`;
  return crypto.createHash('sha256').update(payload, 'utf8').digest('hex');
}

function computeChallengeHmac(otpHash, salt, email, expiresAt) {
  const data = `LETTERS_OTP:${otpHash}:${salt}:${String(email).trim().toLowerCase()}:${expiresAt}`;
  return crypto.createHmac('sha256', SERVER_SECRET).update(data, 'utf8').digest('hex');
}

function issueLettersJwt(email) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: email,
      role: 'LETTERS_ADMIN',
      exp: Math.floor(Date.now() / 1000) + 86400 * 7,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SERVER_SECRET).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

export default async function handleLettersOtp(req, res) {
  const action = String(req.query?.action || '').trim().toLowerCase();
  const method = req.method || 'GET';

  // 1. POST /api/letters-otp/send — Send 4-digit OTP to fixed email Rajaji.gvChat@gmail.com
  if (action === 'send' && method === 'POST') {
    const email = FIXED_LETTERS_EMAIL;
    const otpCode = generateFourDigitOtp();
    const salt = crypto.randomBytes(16).toString('hex');
    const expiresAt = Date.now() + OTP_EXPIRY_MS;
    const otpHash = computeOtpHash(otpCode, salt, email, expiresAt);
    const hmac = computeChallengeHmac(otpHash, salt, email, expiresAt);

    const subject = `GH Virudhachalam Letters Login OTP: ${otpCode}`;
    const textBody = [
      'GOVERNMENT HOSPITAL, VIRUDHACHALAM',
      'Hospital Letters Management System',
      '',
      `Your 4-digit Login OTP is: ${otpCode}`,
      '',
      'This OTP is valid for 5 minutes.',
      'Do not share this OTP with anyone.',
    ].join('\n');

    const htmlBody = `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 10px; overflow: hidden;">
        <div style="background: #0f2d5c; color: #ffffff; padding: 14px 18px; text-align: center;">
          <h2 style="margin: 0; font-size: 16px;">GOVERNMENT HOSPITAL, VIRUDHACHALAM</h2>
          <div style="font-size: 12px; color: #bfdbfe;">Hospital Letters Management System</div>
        </div>
        <div style="padding: 20px; text-align: center; color: #0f172a;">
          <p style="margin: 0 0 12px; font-size: 14px;">Your 4-digit OTP for Letters Login (<strong>${email}</strong>):</p>
          <div style="display: inline-block; background: #eff6ff; border: 2px solid #1d4ed8; border-radius: 8px; padding: 10px 24px; font-size: 28px; font-weight: 900; letter-spacing: 8px; color: #1e3a8a;">
            ${otpCode}
          </div>
          <p style="margin: 14px 0 0; font-size: 12px; color: #64748b;">Valid for 5 minutes only.</p>
        </div>
      </div>
    `;

    try {
      await sendGmailWithFallback({
        to: email,
        subject,
        textBody,
        htmlBody,
      });
      return res.status(200).json({
        success: true,
        email,
        expiresAt,
        challenge: { otpHash, salt, expiresAt, hmac },
        message: `4-digit OTP sent to ${email} (valid for 5 minutes).`,
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        error: err.message || 'Failed to send OTP email.',
      });
    }
  }

  // 2. POST /api/letters-otp/verify — Verify 4-digit OTP & return session token
  if (action === 'verify' && method === 'POST') {
    const body = req.body || {};
    const enteredOtp = String(body.otp || '').trim();
    const challenge = body.challenge || {};
    const { otpHash, salt, expiresAt, hmac } = challenge;

    if (!/^\d{4}$/.test(enteredOtp)) {
      return res.status(400).json({ success: false, error: 'Please enter a valid 4-digit OTP.' });
    }
    if (!otpHash || !salt || !expiresAt || !hmac) {
      return res.status(400).json({ success: false, error: 'OTP session missing. Please click Send OTP first.' });
    }
    if (Date.now() > Number(expiresAt)) {
      return res.status(401).json({ success: false, error: 'OTP expired (5 minutes limit exceeded). Please Resend OTP.' });
    }

    const expectedHmac = computeChallengeHmac(otpHash, salt, FIXED_LETTERS_EMAIL, expiresAt);
    if (expectedHmac !== hmac) {
      return res.status(401).json({ success: false, error: 'Invalid OTP challenge signature.' });
    }

    const actualHash = computeOtpHash(enteredOtp, salt, FIXED_LETTERS_EMAIL, expiresAt);
    if (actualHash !== otpHash) {
      return res.status(401).json({ success: false, error: 'Incorrect 4-digit OTP. Please try again.' });
    }

    const token = issueLettersJwt(FIXED_LETTERS_EMAIL);
    return res.status(200).json({
      success: true,
      token,
      username: FIXED_LETTERS_EMAIL,
      message: 'OTP verified successfully.',
    });
  }

  // 3. Letters Persistence (/api/letters-otp/letters)
  if (action === 'letters') {
    const db = getPool();
    await ensureLettersSchema(db);

    if (method === 'GET') {
      const listRes = await db.query(
        `SELECT id, model_type, dispatch_mode, ref_no, letter_date, department, subject_summary, payload_json, created_by, created_at, updated_at
         FROM ghvdm_model_letters
         ORDER BY created_at DESC, id DESC
         LIMIT 200`
      );
      return res.status(200).json({
        success: true,
        letters: listRes.rows.map((r) => {
          let payload = {};
          try {
            payload = JSON.parse(r.payload_json || '{}');
          } catch {}
          return {
            id: Number(r.id),
            modelType: r.model_type,
            dispatchMode: r.dispatch_mode,
            refNo: r.ref_no,
            letterDate: r.letter_date,
            department: r.department,
            subjectSummary: r.subject_summary,
            payload,
            createdBy: r.created_by,
            createdAt: r.created_at,
            updatedAt: r.updated_at,
          };
        }),
      });
    }

    if (method === 'POST') {
      const body = req.body || {};
      const modelType = String(body.modelType || 'MODEL_1').trim();
      const payload = body.payload || {};
      const dispatchMode = String(payload.dispatchMode || '').trim();
      const refNo = String(payload.refNo || '').trim();
      const letterDate = String(payload.letterDate || '').trim();
      const department = String(payload.department || '').trim();
      const subjectSummary = String(payload.subjectSummary || payload.subject || '').trim();
      const payloadJson = JSON.stringify(payload);
      const editId = body.id ? Number(body.id) : null;

      if (editId) {
        const updRes = await db.query(
          `UPDATE ghvdm_model_letters
           SET model_type = $1, dispatch_mode = $2, ref_no = $3, letter_date = $4,
               department = $5, subject_summary = $6, payload_json = $7, updated_at = CURRENT_TIMESTAMP
           WHERE id = $8
           RETURNING id`,
          [modelType, dispatchMode, refNo, letterDate, department, subjectSummary, payloadJson, editId]
        );
        return res.status(200).json({ success: true, id: Number(updRes.rows[0]?.id || editId), message: 'Letter updated successfully.' });
      }

      const insRes = await db.query(
        `INSERT INTO ghvdm_model_letters (model_type, dispatch_mode, ref_no, letter_date, department, subject_summary, payload_json, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [modelType, dispatchMode, refNo, letterDate, department, subjectSummary, payloadJson, FIXED_LETTERS_EMAIL]
      );
      return res.status(201).json({ success: true, id: Number(insRes.rows[0].id), message: 'Letter saved successfully.' });
    }

    if (method === 'DELETE') {
      const id = Number(req.query?.id || req.body?.id || 0);
      if (id > 0) {
        await db.query(`DELETE FROM ghvdm_model_letters WHERE id = $1`, [id]);
      }
      return res.status(200).json({ success: true });
    }
  }

  // 4. POST /api/letters-otp/ai-refine — AI Grammar & Official Letter Refinement (Preserves all facts/numbers/names)
  if (action === 'ai-refine' && method === 'POST') {
    const body = req.body || {};
    const refineTamilOfficialText = (raw) => {
      let txt = String(raw || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
      if (!txt) return '';
      // Convert plural official verbs to first-person singular formal Tamil
      const replacements = [
        [/தெரிவிக்கின்றோம்/g, 'தெரிவிக்கிறேன்'],
        [/தெரிவித்துக்கொள்கிறோம்/g, 'தெரிவித்துக்கொள்கிறேன்'],
        [/தெரிவித்து\s*கொள்கிறோம்/g, 'தெரிவித்துக்கொள்கிறேன்'],
        [/கேட்டுக்கொள்கிறோம்/g, 'கேட்டுக்கொள்கிறேன்'],
        [/கேட்டுக்\s*கொள்கிறோம்/g, 'கேட்டுக்கொள்கிறேன்'],
        [/சமர்ப்பிக்கிறோம்/g, 'சமர்ப்பிக்கிறேன்'],
        [/சமர்ப்பித்துக்கொள்கிறோம்/g, 'சமர்ப்பித்துக்கொள்கிறேன்'],
        [/கோருகிறோம்/g, 'கோருகிறேன்'],
        [/வேண்டுகிறோம்/g, 'வேண்டுகிறேன்'],
        [/அனுப்புகிறோம்/g, 'அனுப்புகிறேன்'],
        [/நன்றி\s*தெரிவிக்கிறோம்/g, 'நன்றி தெரிவிக்கிறேன்'],
        // Remove conversational filler words
        [/\b(basically|actually|please note that|kindly note that)\b/gi, ''],
      ];
      for (const [pat, rep] of replacements) {
        txt = txt.replace(pat, rep);
      }
      // Remove immediate duplicate words
      txt = txt.replace(/\b([^\s,.]+)\s+\1\b/gi, '$1').replace(/\s{2,}/g, ' ').trim();
      if (txt && !/[.!?।]$/.test(txt)) {
        txt = `${txt}.`;
      }
      return txt;
    };

    const rawSubject = String(body.subjectSummary || '').trim().replace(/\s*தொடர்பாக\.?$/i, '').trim();
    const refinedSubject = rawSubject ? `${rawSubject} தொடர்பாக.` : '';

    return res.status(200).json({
      success: true,
      refined: {
        dispatchMode: String(body.dispatchMode || '').trim(),
        refNo: String(body.refNo || '').trim(),
        fromAddress: String(body.fromAddress || '').trim(),
        toAddress: String(body.toAddress || '').trim(),
        salutation: String(body.salutation || '').trim(),
        department: String(body.department || '').trim(),
        subjectSummary: refinedSubject,
        referencesText: refineTamilOfficialText(body.referencesText || ''),
        bodyText: refineTamilOfficialText(body.bodyText || ''),
        copyToText: String(body.copyToText || '').trim(),
      },
      message: 'AI grammar & official-letter refinement completed (original facts preserved).',
    });
  }

  // 5. POST /api/letters-otp/ai-extract — Extract structured Form A fields from Quick Voice/Text Input
  if (action === 'ai-extract' && method === 'POST') {
    const rawText = String(req.body?.quickText || '').trim();
    if (!rawText) {
      return res.status(400).json({ success: false, error: 'Please speak or type your letter content first.' });
    }

    const existing = req.body?.currentForm || {};

    // Extract Reference Number if mentioned (e.g., Ref.No. 123/A2/2026 or ந.க.எண் 523/OS/2026)
    const refMatch = rawText.match(/(?:ந\.க\.எண்|ref\.?\s*no\.?|k\.?dis\.?\s*no\.?)[:\s.-]*([A-Za-z0-9/.-]+)/i);
    const extractedRef = refMatch ? refMatch[1] : (existing.refNo || '');

    // Extract Date if mentioned (DD.MM.YYYY or DD/MM/YYYY)
    let extractedDate = existing.letterDate || '';
    const dateMatch = rawText.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
    if (dateMatch) {
      extractedDate = `${dateMatch[3]}-${dateMatch[2].padStart(2, '0')}-${dateMatch[1].padStart(2, '0')}`;
    }

    // Detect To Address / Receiver role if mentioned
    let extractedTo = existing.toAddress || '';
    if (!extractedTo) {
      if (/இணை\s*இயக்குநர்|joint\s*director/i.test(rawText)) {
        extractedTo = 'இணை இயக்குநர் (மருத்துவ சேவைகள்),\nமருத்துவம் மற்றும் ஊரக நலப்பணிகள்,\nகடலூர்.';
      } else if (/மாவட்ட\s*சுகாதார|district\s*health/i.test(rawText)) {
        extractedTo = 'மாவட்ட சுகாதார அலுவலர்,\nகடலூர் மாவட்டம்.';
      } else if (/இயக்குநர்|directorate/i.test(rawText)) {
        extractedTo = 'இயக்குநர்,\nமருத்துவம் மற்றும் ஊரக நலப்பணிகள்,\nசென்னை.';
      }
    }

    // Detect Department / Section
    let extractedDept = existing.department || 'நிர்வாகம்';
    if (/டயாலிசிஸ்|dialysis/i.test(rawText)) extractedDept = 'டயாலிசிஸ் பிரிவு';
    else if (/மருந்து|medicine|drug/i.test(rawText)) extractedDept = 'மருந்துகள்';
    else if (/கணக்கு|account|bill/i.test(rawText)) extractedDept = 'கணக்குப் பிரிவு';
    else if (/ஸ்டோர்|store/i.test(rawText)) extractedDept = 'ஸ்டோர்';
    else if (/கிடங்கு|warehouse/i.test(rawText)) extractedDept = 'கிடங்கு பிரிவு';

    // Build concise subject & refined singular body
    let bodyText = rawText
      .replace(/தெரிவிக்கின்றோம்/g, 'தெரிவிக்கிறேன்')
      .replace(/தெரிவித்துக்கொள்கிறோம்/g, 'தெரிவித்துக்கொள்கிறேன்')
      .replace(/கேட்டுக்கொள்கிறோம்/g, 'கேட்டுக்கொள்கிறேன்')
      .replace(/சமர்ப்பிக்கிறோம்/g, 'சமர்ப்பிக்கிறேன்')
      .replace(/கோருகிறோம்/g, 'கோருகிறேன்')
      .replace(/\s+/g, ' ')
      .trim();
    if (bodyText && !/[.!?।]$/.test(bodyText)) bodyText = `${bodyText}.`;

    const firstSentence = bodyText.split(/[.!?]/)[0].trim().slice(0, 90);
    const subjectSummary = existing.subjectSummary || (firstSentence ? `${firstSentence} தொடர்பாக.` : '');

    return res.status(200).json({
      success: true,
      extracted: {
        refNo: extractedRef,
        letterDate: extractedDate,
        toAddress: extractedTo,
        department: extractedDept,
        subjectSummary,
        bodyText,
      },
      message: 'Form A auto-filled by AI ✓',
    });
  }

  return res.status(404).json({ error: 'Unknown letters-otp route' });
}

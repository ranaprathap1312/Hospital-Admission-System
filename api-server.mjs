import http from 'node:http';
import tendersSql from './api/tenders-sql.js';
import sendVendorOtp from './api/send-vendor-otp.js';
import sendEtenderEmail from './api/send-etender-email.js';
import handleHelpTickets from './api/help-tickets.js';
import handleLettersOtp from './api/letters-otp.js';

const PORT = Number(process.env.PORT || 3001);

const STATIC_ROUTES = new Map([
  ['/api/bills-workflow-sync', 'bills-workflow-sync'],
  ['/api/discharge-date-audit', 'discharge-date-audit'],
  ['/api/op-registrations', 'op-registrations'],
  ['/api/ward-diet-book-records', 'ward-diet-book-records'],
  ['/api/tenders/audit-history', 'audit-history'],
  ['/api/tenders/workflow/wmo-requisition', 'wmo-requisition'],
  ['/api/tenders/workflow/global-serial', 'global-serial'],
  ['/api/tenders/global-serial', 'global-serial'],
  ['/api/tenders/workflow/wmo-pdf-letters', 'wmo-pdf-letters'],
  ['/api/tenders/workflow/wmo-doctor-name', 'wmo-doctor-name'],
  ['/api/tenders/workflow/wmo-metadata', 'wmo-metadata'],
  ['/api/tenders/workflow/cp-verification', 'cp-verification'],
  ['/api/tenders/workflow/ta-file', 'ta-file'],
  ['/api/tenders/approved-rates', 'approved-rates'],
  ['/api/tenders/resort-approved-rates', 'resort-approved-rates'],
  ['/api/tenders/server-time', 'server-time'],
  ['/api/tenders/workflow/confirm-lapsed', 'confirm-lapsed'],
  ['/api/tenders/quotation-date-settings', 'quotation-date-settings'],
  ['/api/tenders/quotation-companies', 'quotation-companies'],
  ['/api/tenders/quotation-letter-dispatch', 'quotation-letter-dispatch'],
  ['/api/tenders/quotation-email-logs', 'quotation-email-logs'],
  ['/api/tenders/quotation-db-backup', 'quotation-db-backup'],
  ['/api/tenders/reference/reject-delete', 'reject-delete-reference'],
  ['/api/tenders/workflow/reject-delete-reference', 'reject-delete-reference'],
  ['/api/tenders/etender/requirements', 'etender-requirements'],
]);

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 50 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve(raw);
      }
    });
    req.on('error', reject);
  });
}

function enhanceResponse(res) {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (data) => {
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    res.end(JSON.stringify(data));
    return res;
  };
  res.send = (data) => {
    if (typeof data === 'object' && data !== null && !Buffer.isBuffer(data)) {
      return res.json(data);
    }
    res.end(data ?? '');
    return res;
  };
  return res;
}

const server = http.createServer(async (req, res) => {
  enhanceResponse(res);
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    const query = Object.fromEntries(url.searchParams.entries());
    req.query = query;
    req.body = await readJsonBody(req);

    if (pathname === '/api/send-vendor-otp' || pathname === '/api/tenders/etender/send-vendor-otp') {
      return await sendVendorOtp(req, res);
    }
    if (pathname === '/api/send-etender-email') {
      return await sendEtenderEmail(req, res);
    }
    if (pathname === '/api/tenders-sql') {
      return await tendersSql(req, res);
    }

    if (pathname === '/api/help-tickets') {
      return await handleHelpTickets(req, res);
    }
    const ticketMatch = pathname.match(/^\/api\/help-tickets\/([^/]+)(?:\/(status))?$/);
    if (ticketMatch) {
      req.query.id = decodeURIComponent(ticketMatch[1]);
      if (ticketMatch[2]) req.query.action = ticketMatch[2];
      return await handleHelpTickets(req, res);
    }

    const lettersOtpMatch = pathname.match(/^\/api\/letters-otp\/(send|verify|letters|ai-refine|ai-extract)$/);
    if (lettersOtpMatch) {
      req.query.action = lettersOtpMatch[1];
      return await handleLettersOtp(req, res);
    }

    if (STATIC_ROUTES.has(pathname)) {
      req.query.route = STATIC_ROUTES.get(pathname);
      return await tendersSql(req, res);
    }

    if (pathname.startsWith('/api/tenders/quotation-date-settings/')) {
      req.query.route = 'quotation-date-settings';
      return await tendersSql(req, res);
    }
    if (pathname.startsWith('/api/tenders/quotation-companies/')) {
      req.query.route = 'quotation-companies';
      return await tendersSql(req, res);
    }

    const reqMatch = pathname.match(/^\/api\/tenders\/etender\/requirements\/([^/]+)\/(workflow-transition|forward-to-assistant)$/);
    if (reqMatch) {
      req.query.id = decodeURIComponent(reqMatch[1]);
      req.query.route = reqMatch[2];
      return await tendersSql(req, res);
    }

    res.status(404).json({ error: 'Not found', path: pathname });
  } catch (err) {
    console.error('node-api error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: err.message || 'Internal Server Error' });
    }
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`node-api listening on port ${PORT}`);
});

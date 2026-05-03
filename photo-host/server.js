// raydar-backend/photo-host — cloud version of local photo_host_server.js
// Ephemeral photo hosting for n8n image source.
// On Render free tier, /tmp persists during service warm period, lost on cold start.
// For MVP this is acceptable: workflow completes within minutes of upload.

const http = require('http');
const fs   = require('fs');
const path = require('path');
const os   = require('os');

const PORT = process.env.PORT || 3003;
const PHOTO_DIR = process.env.PHOTO_DIR || path.join(os.tmpdir(), 'raydar-photos');
if (!fs.existsSync(PHOTO_DIR)) fs.mkdirSync(PHOTO_DIR, { recursive: true });

const MIME = {
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png':  'image/png',
  '.webp': 'image/webp',
};

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url);

  // Health
  if (req.method === 'GET' && (url === '/' || url === '/health')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, service: 'photo-host', dir: PHOTO_DIR }));
    return;
  }

  // CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin':  '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  // POST /upload — base64 dataUrl → write file → return public URL
  if (req.method === 'POST' && url === '/upload') {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const m = String(body.dataUrl || '').match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/);
        if (!m) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'bad dataUrl' }));
          return;
        }
        const ext = m[1] === 'jpg' ? 'jpg' : m[1];
        const buf = Buffer.from(m[2], 'base64');
        if (buf.length > 10 * 1024 * 1024) {
          res.writeHead(413);
          res.end('too large');
          return;
        }
        const stamp = Date.now();
        const rand  = Math.random().toString(36).slice(2, 8);
        const fname = `upload_${stamp}_${rand}.${ext === 'jpeg' ? 'jpg' : ext}`;
        fs.writeFileSync(path.join(PHOTO_DIR, fname), buf);

        // Public URL — Render injects RENDER_EXTERNAL_URL at runtime
        const base = process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${PORT}`;
        const publicUrl = `${base}/photo/${fname}`;

        res.writeHead(200, {
          'Content-Type':                'application/json',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(JSON.stringify({
          ok:        true,
          filename:  fname,
          local_url: publicUrl,
          public_url: publicUrl,
          size:      buf.length,
        }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: String(e).slice(0, 300) }));
      }
    });
    return;
  }

  // /n8n-latest — disabled in cloud (n8n storage is on different service).
  // ai-9pack-real route should rely on Drive URLs from n8n webhook response.
  if (req.method === 'GET' && url === '/n8n-latest') {
    res.writeHead(501, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      error: 'n8n-latest disabled in cloud deployment',
      hint:  'rely on Google Drive URLs returned by n8n webhook response',
    }));
    return;
  }

  // GET /photo/<filename>
  if (!url.startsWith('/photo/')) {
    res.writeHead(404);
    res.end('not found');
    return;
  }
  const filename = url.replace('/photo/', '');
  if (path.isAbsolute(filename) || filename.includes('..') || filename.includes('\0')) {
    res.writeHead(403);
    res.end('forbidden');
    return;
  }
  const safeDir  = path.resolve(PHOTO_DIR);
  const filepath = path.resolve(safeDir, filename);
  const rel      = path.relative(safeDir, filepath);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    res.writeHead(403);
    res.end('forbidden');
    return;
  }
  if (!fs.existsSync(filepath)) {
    res.writeHead(404);
    res.end('photo not found');
    return;
  }
  const ext = path.extname(filepath).toLowerCase();
  if (!MIME[ext]) {
    res.writeHead(415);
    res.end('unsupported');
    return;
  }
  res.writeHead(200, {
    'Content-Type':                MIME[ext],
    'Access-Control-Allow-Origin': '*',
    'Cache-Control':               'public, max-age=600',
  });
  fs.createReadStream(filepath).pipe(res);
});

server.listen(PORT, () => {
  console.log(`[photo-host] listening on port ${PORT}, storage=${PHOTO_DIR}`);
});

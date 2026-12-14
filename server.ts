import type { IncomingMessage, ServerResponse } from 'node:http';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { handleAdminApiRequest } = require('./server/adminApi');

const PORT = Number(process.env.PORT || 3000);
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function serveStaticFile(filePath: string, req: IncomingMessage, res: ServerResponse) {
  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
  res.setHeader('Content-Length', stat.size);
  res.setHeader(
    'Cache-Control',
    ext === '.html' ? 'no-cache, no-store, must-revalidate' : 'public, max-age=3600'
  );
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.statusCode = 500;
    res.end();
  });
  stream.pipe(res);
}

const server = http.createServer(async (req: IncomingMessage, res: ServerResponse) => {
  const handledApi = await handleAdminApiRequest(req, res);
  if (handledApi) return;

  if ((req.method !== 'GET' && req.method !== 'HEAD') || !req.url) {
    res.statusCode = 404;
    res.end('Not found');
    return;
  }

  let pathname = '/';
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.statusCode = 400;
    res.end('Bad request');
    return;
  }

  const relPath = pathname.replace(/^\/+/, '');
  const candidate = path.resolve(DIST_DIR, relPath || 'index.html');

  if (
    candidate.startsWith(DIST_DIR + path.sep) &&
    fs.existsSync(candidate) &&
    fs.statSync(candidate).isFile()
  ) {
    serveStaticFile(candidate, req, res);
    return;
  }

  const htmlFallback = path.resolve(DIST_DIR, 'index.html');
  if (fs.existsSync(htmlFallback) && fs.statSync(htmlFallback).isFile()) {
    serveStaticFile(htmlFallback, req, res);
    return;
  }

  res.statusCode = 404;
  res.end('Build output not found. Run npm run build first.');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`PicklePro server listening on port ${PORT}`);
});

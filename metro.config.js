const fs = require('fs');
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { handleAdminApiRequest } = require('./server/adminApi');

const config = getDefaultConfig(__dirname);

const MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
};

const publicAssetsDir = path.resolve(__dirname, 'public', 'assets');
const prevEnhanceMiddleware = config.server?.enhanceMiddleware;

config.server = {
  ...config.server,
  enhanceMiddleware: (metroMiddleware, metroServer) => {
    const baseMiddleware = prevEnhanceMiddleware
      ? prevEnhanceMiddleware(metroMiddleware, metroServer)
      : metroMiddleware;

    return (req, res, next) => {
      if (req.url && req.url.startsWith('/api/admin/')) {
        handleAdminApiRequest(req, res)
          .then((handled) => {
            if (!handled) {
              baseMiddleware(req, res, next);
            }
          })
          .catch(() => {
            if (!res.headersSent) {
              res.statusCode = 500;
              res.end('Server error');
            }
          });
        return;
      }

      if ((req.method === 'GET' || req.method === 'HEAD') && req.url) {
        try {
          const parsedUrl = new URL(req.url, 'http://localhost');
          if (parsedUrl.pathname.startsWith('/assets/')) {
            const relAssetPath = decodeURIComponent(
              parsedUrl.pathname.slice('/assets/'.length)
            );
            const resolvedPath = path.resolve(publicAssetsDir, relAssetPath);

            if (
              resolvedPath.startsWith(publicAssetsDir + path.sep) &&
              fs.existsSync(resolvedPath)
            ) {
              const stat = fs.statSync(resolvedPath);
              if (stat.isFile()) {
                const ext = path.extname(resolvedPath).toLowerCase();
                res.statusCode = 200;
                res.setHeader(
                  'Content-Type',
                  MIME_TYPES[ext] || 'application/octet-stream'
                );
                res.setHeader('Content-Length', stat.size);
                res.setHeader('Cache-Control', 'public, max-age=3600');

                if (req.method === 'HEAD') {
                  res.end();
                  return;
                }

                const stream = fs.createReadStream(resolvedPath);
                stream.on('error', () => {
                  if (!res.headersSent) {
                    res.statusCode = 500;
                  }
                  res.end();
                });
                stream.pipe(res);
                return;
              }
            }
          }
        } catch {
          // Malformed URL/path falls through to Metro's default middleware
        }
      }

      return baseMiddleware(req, res, next);
    };
  },
};

module.exports = config;

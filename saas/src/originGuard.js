const crypto = require('crypto');

// Solo acepta peticiones que traigan el header secreto que CloudFront agrega al origen.
module.exports = function originGuard(req, res, next) {
  const secret = process.env.ORIGIN_VERIFY;
  if (!secret) return next(); // desarrollo local
  const got = Buffer.from(String(req.get('x-origin-verify') || ''));
  const want = Buffer.from(secret);
  if (got.length === want.length && crypto.timingSafeEqual(got, want)) return next();
  console.log(JSON.stringify({ ts: new Date().toISOString(), event: 'origin_rejected', method: req.method, path: req.path, ip: req.ip }));
  return res.status(403).json({ error: 'forbidden' });
};
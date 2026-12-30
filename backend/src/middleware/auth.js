const jwt = require('jsonwebtoken');

let devSecretWarned = false;

function getJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16) {
    return process.env.JWT_SECRET.trim();
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET environment variable (min 16 chars) is required in production.');
  }
  if (!devSecretWarned) {
    console.warn('[auth] JWT_SECRET not set; using temporary development secret.');
    devSecretWarned = true;
  }
  return 'nimbuslab-local-dev-secret-change-me';
}

function signToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      email: user.email,
      name: user.name,
      role: user.role,
      tenantId: user.tenantId,
    },
    getJwtSecret(),
    { expiresIn: '24h' }
  );
}

function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Provide a Bearer token.' });
  }
  const token = header.slice(7).trim();
  try {
    const payload = jwt.verify(token, getJwtSecret());
    req.user = {
      id: payload.sub,
      email: payload.email,
      name: payload.name,
      role: payload.role,
      tenantId: payload.tenantId,
    };
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin privileges are required for this action.' });
  }
  return next();
}

module.exports = {
  getJwtSecret,
  signToken,
  authenticate,
  requireAdmin,
};

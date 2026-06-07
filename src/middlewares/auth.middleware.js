const jwt    = require('jsonwebtoken');
const redis  = require('../config/redis');
const config = require('../config/env');

async function requireAuth(req, res, next) {
  const header = req.headers['authorization'];
  if (!header?.startsWith('Bearer ')) return res.status(401).json({ error: 'Token manquant' });

  const token = header.slice(7);
  try {
    const payload = jwt.verify(token, config.jwt.secret);
    if (await redis.get(`blacklist:${token}`)) return res.status(401).json({ error: 'Token révoqué' });
    req.user = payload;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') return res.status(401).json({ error: 'Token expiré' });
    return res.status(401).json({ error: 'Token invalide' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user?.role)) return res.status(403).json({ error: 'Accès interdit' });
    next();
  };
}

module.exports = { requireAuth, requireRole };
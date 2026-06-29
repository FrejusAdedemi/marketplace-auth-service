const jwt    = require('jsonwebtoken');
const crypto = require('crypto');
const redis  = require('../config/redis');
const pool   = require('../config/db');
const config = require('../config/env');

// Access token JWT (1h) — contient id, role, email
function generateAccessToken(user) {
  return jwt.sign(
    { sub: user.id, id: user.id, role: user.role, email: user.email },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn }
  );
}

// Refresh token opaque : valeur aléatoire, seul le hash est stocké en base
async function generateRefreshToken(userId) {
  const rawToken = crypto.randomBytes(40).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7);

  await pool.query(
    'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [userId, tokenHash, expiresAt]
  );
  return rawToken; // on retourne la valeur brute à l'utilisateur
}

// Valide un refresh token reçu du client
async function validateRefreshToken(rawToken) {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const result = await pool.query(
    `SELECT rt.*, u.role, u.email, u.is_active FROM refresh_tokens rt
     JOIN users u ON rt.user_id = u.id
     WHERE rt.token_hash = $1 AND rt.revoked = FALSE AND rt.expires_at > NOW()`,
    [tokenHash]
  );
  return result.rows[0] ?? null;
}

// Révoque un refresh token (au logout)
async function revokeRefreshToken(rawToken) {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  await pool.query('UPDATE refresh_tokens SET revoked = TRUE WHERE token_hash = $1', [tokenHash]);
}

// Blackliste un access token dans Redis avec TTL = durée de vie restante
// → le gateway vérifie cette blacklist à chaque requête
async function blacklistAccessToken(token) {
  const decoded = jwt.decode(token);
  if (!decoded?.exp) return;
  const ttl = decoded.exp - Math.floor(Date.now() / 1000);
  if (ttl > 0) await redis.set(`blacklist:${token}`, '1', 'EX', ttl);
}

module.exports = { generateAccessToken, generateRefreshToken, validateRefreshToken, revokeRefreshToken, blacklistAccessToken };
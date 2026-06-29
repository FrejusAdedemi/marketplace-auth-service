const crypto = require('crypto');
const argon2 = require('argon2');
const axios  = require('axios');
const config = require('../config/env');

// Génère un salt unique par utilisateur (32 octets = 64 caractères hex)
function generateSalt() {
  return crypto.randomBytes(32).toString('hex');
}

// Appelle le pepper-service pour obtenir pepper2
async function getPepper2() {
  const { data } = await axios.get(
    `${config.pepper.serviceUrl}/internal/pepper`,
    { headers: { 'x-internal-secret': config.pepper.internalSecret }, timeout: 3000 }
  );
  return data.pepper2;
}

// HACHAGE EN 3 ÉTAPES :
// 1. h1 = SHA-256(password + salt)
// 2. pepper2 = appel pepper-service
// 3. hash = Argon2id(h1 + pepper1 + pepper2)
async function hashPassword(password, salt) {
  // Étape 1
  const h1 = crypto.createHash('sha256').update(password + salt).digest('hex');
  // Étape 2
  const pepper2 = await getPepper2();
  // Étape 3
  return argon2.hash(h1 + config.pepper.pepper1 + pepper2, {
    type: argon2.argon2id,
    memoryCost: 65536, // 64 Mo — résistant GPU
    timeCost: 3,
  });
}

// VÉRIFICATION : refait exactement les 3 étapes et compare
async function verifyPassword(storedHash, password, salt) {
  const h1 = crypto.createHash('sha256').update(password + salt).digest('hex');
  const pepper2 = await getPepper2();
  return argon2.verify(storedHash, h1 + config.pepper.pepper1 + pepper2);
}

module.exports = { generateSalt, hashPassword, verifyPassword };
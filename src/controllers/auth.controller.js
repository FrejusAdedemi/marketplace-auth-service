'use strict';

const pool         = require('../config/db');
const hashService  = require('../services/hash.service');
const tokenService = require('../services/token.service');

const GENERIC_AUTH_ERROR = 'Identifiants invalides';

// POST /auth/register
async function register(req, res, next) {
  try {
    const { email, password, first_name, last_name } = req.body;

    // Validation des champs obligatoires
    if (!email || !password) {
      return res.status(400).json({ error: 'Email et mot de passe requis' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Le mot de passe doit faire au moins 8 caractères' });
    }

    // Vérifier si l'email existe déjà
    const existing = await pool.query(
      'SELECT id FROM users WHERE email = $1',
      [email.toLowerCase()]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Données invalides' });
    }

    // Hachage en 3 étapes (SHA-256 + pepper-service + Argon2id)
    const salt         = hashService.generateSalt();
    const passwordHash = await hashService.hashPassword(password, salt);

    // Insertion en base
    const result = await pool.query(
      `INSERT INTO users (email, password_hash, salt, first_name, last_name)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, email, role, first_name, last_name, created_at`,
      [email.toLowerCase(), passwordHash, salt, first_name ?? null, last_name ?? null]
    );

    const user = result.rows[0];

    // Générer les tokens directement (pas besoin de se reconnecter après inscription)
    const accessToken  = tokenService.generateAccessToken(user);
    const refreshToken = await tokenService.generateRefreshToken(user.id);

    return res.status(201).json({ message: 'Compte créé avec succès', user });
  } catch (err) {
    if (err.message === 'SERVICE_UNAVAILABLE') {
      return res.status(503).json({ error: 'Service temporairement indisponible' });
    }
    next(err);
  }
}

// POST /auth/login
async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(401).json({ error: GENERIC_AUTH_ERROR });
    }

    // Chercher l'utilisateur actif
    const result = await pool.query(
      'SELECT * FROM users WHERE email = $1 AND is_active = TRUE',
      [email.toLowerCase()]
    );

    const user = result.rows[0];

    // IMPORTANT : si l'utilisateur n'existe pas, on fait quand même un hash fictif.
    // Sans ça, la réponse serait beaucoup plus rapide quand l'email est inconnu
    // → un attaquant pourrait détecter l'existence d'un compte par le temps de réponse.
    if (!user) {
      await hashService.hashPassword('dummy', 'a'.repeat(64)).catch(() => {});
      return res.status(401).json({ error: GENERIC_AUTH_ERROR });
    }

    const isValid = await hashService.verifyPassword(user.password_hash, password, user.salt);

    if (!isValid) {
      return res.status(401).json({ error: GENERIC_AUTH_ERROR });
    }

    const accessToken  = tokenService.generateAccessToken(user);
    const refreshToken = await tokenService.generateRefreshToken(user.id);

    return res.json({
      access_token:  accessToken,
      refresh_token: refreshToken,
      expires_in:    3600,
    });
  } catch (err) {
    if (err.message === 'SERVICE_UNAVAILABLE') {
      return res.status(503).json({ error: 'Service temporairement indisponible' });
    }
    next(err);
  }
}

// POST /auth/logout
async function logout(req, res, next) {
  try {
    const authHeader    = req.headers['authorization'];
    const { refresh_token } = req.body ?? {};

    // 1. Blacklister l'access token dans Redis (TTL = durée de vie restante)
    //    → le gateway vérifie cette blacklist à chaque requête
    if (authHeader?.startsWith('Bearer ')) {
      await tokenService.blacklistAccessToken(authHeader.slice(7));
    }

    // 2. Révoquer le refresh token en base
    if (refresh_token) {
      await tokenService.revokeRefreshToken(refresh_token);
    }

    return res.json({ message: 'Déconnexion réussie' });
  } catch (err) {
    next(err);
  }
}

// POST /auth/refresh
async function refresh(req, res, next) {
  try {
    const { refresh_token } = req.body ?? {};

    if (!refresh_token) {
      return res.status(400).json({ error: 'Refresh token manquant' });
    }

    const tokenData = await tokenService.validateRefreshToken(refresh_token);

    if (!tokenData || !tokenData.is_active) {
      return res.status(401).json({ error: 'Refresh token invalide ou expiré' });
    }

    const newAccessToken = tokenService.generateAccessToken({
      id:    tokenData.user_id,
      role:  tokenData.role,
      email: tokenData.email,
    });

    return res.json({ access_token: newAccessToken });
  } catch (err) {
    next(err);
  }
}

// GET /auth/me
async function getMe(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT id, email, role, first_name, last_name, phone, address, created_at
       FROM users WHERE id = $1 AND is_active = TRUE`,
      [req.user.sub]
    );

    if (!result.rows.length) {
      return res.status(404).json({ error: 'Utilisateur non trouvé' });
    }

    return res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// PATCH /auth/me
async function updateMe(req, res, next) {
  try {
    const { first_name, last_name, phone, address } = req.body;

    // COALESCE : si la valeur envoyée est null/absent, on garde l'ancienne valeur
    const result = await pool.query(
      `UPDATE users
       SET first_name = COALESCE($1, first_name),
           last_name  = COALESCE($2, last_name),
           phone      = COALESCE($3, phone),
           address    = COALESCE($4, address),
           updated_at = NOW()
       WHERE id = $5 AND is_active = TRUE
       RETURNING id, email, role, first_name, last_name, phone, address, updated_at`,
      [first_name ?? null, last_name ?? null, phone ?? null, address ?? null, req.user.sub]
    );

    if (!result.rows.length) {
      return res.status(404).json({ error: 'Utilisateur non trouvé' });
    }

    return res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// DELETE /auth/me
async function deleteMe(req, res, next) {
  try {
    // ON DELETE CASCADE dans la migration supprime aussi les refresh_tokens
    await pool.query('DELETE FROM users WHERE id = $1', [req.user.sub]);

    // Blacklister l'access token courant pour qu'il ne soit plus utilisable
    const authHeader = req.headers['authorization'];
    if (authHeader?.startsWith('Bearer ')) {
      await tokenService.blacklistAccessToken(authHeader.slice(7));
    }

    return res.json({ message: 'Compte supprimé' });
  } catch (err) {
    next(err);
  }
}

// GET /auth/users — admin uniquement
async function getUsers(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT id, email, role, first_name, last_name, is_active, created_at
       FROM users ORDER BY created_at DESC`
    );
    return res.json({ data: result.rows });
  } catch (err) {
    next(err);
  }
}

// PATCH /auth/users/:id/role — admin uniquement
async function updateUserRole(req, res, next) {
  try {
    const { id }   = req.params;
    const { role } = req.body;

    const allowed = ['customer', 'store_manager', 'admin'];
    if (!role || !allowed.includes(role)) {
      return res.status(400).json({ error: 'Rôle invalide' });
    }

    const result = await pool.query(
      `UPDATE users SET role = $1, updated_at = NOW()
       WHERE id = $2 RETURNING id, email, role`,
      [role, id]
    );

    if (!result.rows.length) {
      return res.status(404).json({ error: 'Utilisateur non trouvé' });
    }

    return res.json({ message: 'Rôle mis à jour', user: result.rows[0] });
  } catch (err) {
    next(err);
  }
}

// DELETE /auth/users/:id — admin uniquement
async function deleteUser(req, res, next) {
  try {
    const { id } = req.params;

    // Empêcher l'admin de se supprimer lui-même
    if (id === req.user.sub) {
      return res.status(400).json({ error: 'Impossible de supprimer son propre compte' });
    }

    const result = await pool.query(
      'DELETE FROM users WHERE id = $1 RETURNING id',
      [id]
    );

    if (!result.rows.length) {
      return res.status(404).json({ error: 'Utilisateur non trouvé' });
    }

    return res.json({ message: 'Utilisateur supprimé' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  register, login, logout, refresh,
  getMe, updateMe, deleteMe,
  getUsers, updateUserRole, deleteUser,
};
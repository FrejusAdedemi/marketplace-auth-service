'use strict';

const express     = require('express');
const helmet      = require('helmet');
const cors        = require('cors');
const morgan      = require('morgan');
const swaggerUi   = require('swagger-ui-express');
const swaggerSpec = require('./docs/swagger');
const authRoutes  = require('./routes/auth.routes');

const app = express();

// ─── Sécurité ────────────────────────────────────────────────────────────────
app.use(helmet());
app.use(cors());

// ─── Logging ─────────────────────────────────────────────────────────────────
// On ne log pas les /health pour ne pas polluer les logs
// (Docker fait un healthcheck toutes les 15 secondes)
app.use(morgan('tiny', {
  skip: (req) => req.path === '/health',
}));

// ─── Parsing JSON ────────────────────────────────────────────────────────────
app.use(express.json());

// ─── Health check ─────────────────────────────────────────────────────────────
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// ─── Documentation Swagger ───────────────────────────────────────────────────
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// ─── Routes ──────────────────────────────────────────────────────────────────
// Le gateway supprime le préfixe /api avant de proxifier.
// Ce service reçoit donc /auth/* directement.
app.use('/auth', authRoutes);

// ─── Route inconnue ──────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: 'Route introuvable' });
});

// ─── Gestionnaire d'erreurs global ───────────────────────────────────────────
// Ne jamais exposer le détail de l'erreur en production
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[AuthService] Erreur non gérée :', err.message);
  res.status(500).json({ error: 'Erreur interne du serveur' });
});

module.exports = app;
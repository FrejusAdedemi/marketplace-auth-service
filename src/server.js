'use strict';

require('dotenv').config();

const fs   = require('fs');
const path = require('path');
const app  = require('./app');
const config = require('./config/env');
const pool   = require('./config/db');

// ─── Migration automatique au démarrage ──────────────────────────────────────
// Lit le fichier init.sql et l'exécute dans PostgreSQL.
// Le "IF NOT EXISTS" dans les CREATE TABLE permet de relancer sans erreur.
async function runMigrations() {
  try {
    const sql = fs.readFileSync(
      path.join(__dirname, 'migrations', 'init.sql'),
      'utf8'
    );
    await pool.query(sql);
    console.log('[AuthService] Migrations exécutées');
  } catch (err) {
    // Si les tables existent déjà, pas de problème
    if (!err.message.includes('already exists')) {
      console.error('[AuthService] Erreur migration :', err.message);
    }
  }
}

// ─── Démarrage ───────────────────────────────────────────────────────────────
async function start() {
  await runMigrations();

  const server = app.listen(config.port, () => {
    console.log(`[AuthService] Démarré sur le port ${config.port} (${config.nodeEnv})`);
    console.log(`[AuthService] Swagger : http://localhost:${config.port}/api-docs`);
  });

  // Arrêt propre : Docker envoie SIGTERM avant de tuer le conteneur.
  // On attend que les requêtes en cours soient terminées avant de s'arrêter.
  process.on('SIGTERM', () => {
    console.log('[AuthService] SIGTERM reçu, arrêt propre...');
    server.close(async () => {
      await pool.end(); // fermer le pool PostgreSQL proprement
      process.exit(0);
    });
  });
}

start().catch((err) => {
  console.error('[AuthService] Impossible de démarrer :', err.message);
  process.exit(1);
});
const Redis = require('ioredis');
const config = require('./env');
const redis = new Redis(config.redis.url);
redis.on('error', (err) => console.error('[Redis] Erreur:', err.message));
module.exports = redis;
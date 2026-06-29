require('dotenv').config();
function required(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Variable manquante : ${name}`);
  return v;
}
module.exports = {
  port: parseInt(process.env.PORT || '3001', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  database: { url: required('DATABASE_URL') },
  jwt: {
    secret:           required('JWT_SECRET'),
    expiresIn:        process.env.JWT_EXPIRES_IN || '1h',
    refreshSecret:    required('JWT_REFRESH_SECRET'),
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },
  redis: { url: required('REDIS_URL') },
  pepper: {
    pepper1:        required('PEPPER1'),
    serviceUrl:     required('PEPPER_SERVICE_URL'),
    internalSecret: required('INTERNAL_SECRET'),
  },
};
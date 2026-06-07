// src/docs/swagger.js
const swaggerJsdoc = require('swagger-jsdoc');

module.exports = swaggerJsdoc({
  definition: {
    openapi: '3.0.0',
    info: { title: 'Auth Service API', version: '1.0.0' },
    servers: [{ url: 'http://localhost:3001' }],
  },
  apis: [],
});
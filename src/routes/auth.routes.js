const express = require('express');
const router  = express.Router();
const controller = require('../controllers/auth.controller');
const { requireAuth, requireRole } = require('../middlewares/auth.middleware');

// Publiques
router.post('/register', controller.register);
router.post('/login',    controller.login);
router.post('/refresh',  controller.refresh);

// Authentifiées
router.get   ('/me',     requireAuth, controller.getMe);
router.patch ('/me',     requireAuth, controller.updateMe);
router.delete('/me',     requireAuth, controller.deleteMe);
router.post  ('/logout', requireAuth, controller.logout);

// Admin uniquement
router.get   ('/users',          requireAuth, requireRole('admin'), controller.getUsers);
router.patch ('/users/:id/role', requireAuth, requireRole('admin'), controller.updateUserRole);
router.delete('/users/:id',      requireAuth, requireRole('admin'), controller.deleteUser);

module.exports = router;
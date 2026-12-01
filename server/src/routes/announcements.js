const express = require('express');
const router = express.Router();
const announcementController = require('../controllers/announcementController');
const { authMiddleware } = require('../middleware/auth');
const { requirePermission, requireAdmin, todoElEquipo } = require('../permissions');

router.get('/', authMiddleware, todoElEquipo, announcementController.getAll);
router.post('/', authMiddleware, todoElEquipo, announcementController.create);
router.delete('/:id', authMiddleware, todoElEquipo, announcementController.remove);

module.exports = router;

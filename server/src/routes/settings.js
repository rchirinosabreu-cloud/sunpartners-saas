const express = require('express');
const router = express.Router();
const settingController = require('../controllers/settingController');
const { authMiddleware } = require('../middleware/auth');
const { requirePermission, requireAdmin, todoElEquipo } = require('../permissions');

router.get('/', authMiddleware, todoElEquipo, settingController.getSettings);
router.get('/:key', authMiddleware, todoElEquipo, settingController.getSettingByKey);
router.post('/', authMiddleware, requireAdmin, settingController.updateSetting);

module.exports = router;

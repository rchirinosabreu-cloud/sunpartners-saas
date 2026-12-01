const express = require('express');
const authController = require('../controllers/authController');
const { authMiddleware } = require('../middleware/auth');
const { createLoginLimiter } = require('../security');

const router = express.Router();

// Límite de intentos fallidos por dirección: frena probar contraseñas una tras otra.
const loginLimiter = createLoginLimiter();

router.post('/login', loginLimiter, authController.login);
router.post('/logout', authController.logout);
router.get('/me', authMiddleware, authController.getMe);
router.post('/change-password', authMiddleware, authController.changePassword);

module.exports = router;

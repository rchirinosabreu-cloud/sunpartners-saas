const express = require('express');
const router = express.Router();
const multer = require('multer');
const userController = require('../controllers/userController');
const { authMiddleware } = require('../middleware/auth');
const { requirePermission, requireAdmin, todoElEquipo } = require('../permissions');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Solo se permiten imágenes.'));
    }
  }
});

// La lista del equipo la usa toda la plataforma (responsables de tareas, consultores de una cotización).
router.get('/', authMiddleware, todoElEquipo, userController.getAll);
router.get('/permission-catalog', authMiddleware, todoElEquipo, userController.permissionCatalog);
router.post('/', authMiddleware, requireAdmin, userController.create);
router.put('/:id', authMiddleware, requireAdmin, userController.update);
router.post('/profile-picture', authMiddleware, todoElEquipo, upload.single('foto'), userController.uploadProfilePicture);
router.post('/:id/profile-picture', authMiddleware, todoElEquipo, upload.single('foto'), userController.uploadProfilePicture);

module.exports = router;

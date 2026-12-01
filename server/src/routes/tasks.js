const express = require('express');
const router = express.Router();
const taskController = require('../controllers/taskController');
const { authMiddleware } = require('../middleware/auth');
const { requirePermission, requireAdmin, todoElEquipo } = require('../permissions');

router.get('/', authMiddleware, requirePermission('tareas'), taskController.getAll);
// El inicio muestra el resumen de tareas a todo el equipo.
router.get('/dashboard-stats', authMiddleware, todoElEquipo, taskController.getDashboardStats);
router.get('/history', authMiddleware, requirePermission('tareas'), taskController.getHistory);
router.post('/', authMiddleware, requirePermission('tareas'), taskController.create);
router.put('/:id', authMiddleware, requirePermission('tareas'), taskController.update);
router.delete('/:id', authMiddleware, requirePermission('tareas-borrar'), taskController.remove);

module.exports = router;

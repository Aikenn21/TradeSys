import express from 'express';
import {
  getAllUsers,
  getUserById,
  toggleUserStatus,
  getDashboardStats,
  createUser,
  deleteUser
} from '../controllers/userController.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

// Routes
router.get('/', authenticateToken, requireAdmin, getAllUsers);
router.get('/dashboard-stats', authenticateToken, requireAdmin, getDashboardStats);
router.get('/:id', getUserById);
router.post('/', authenticateToken, requireAdmin, createUser);
router.patch('/:id/toggle-status', authenticateToken, requireAdmin, toggleUserStatus);
router.delete('/:id', authenticateToken, requireAdmin, deleteUser);

export { router as userRoutes };
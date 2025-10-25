import express from 'express';
import { body } from 'express-validator';
import {
  createTrade,
  getTrades,
  getTradeById,
  updateTradeStatus,
  getTradeStats
} from '../controllers/tradeController.js';
import { authenticateToken, requireActiveUser } from '../middleware/auth.js';

const router = express.Router();

// Validation rules
const createTradeValidation = [
  body('itemId')
    .notEmpty()
    .withMessage('Item ID is required')
    .isString()
    .withMessage('Item ID must be a string'),
  body('message')
    .optional()
    .isLength({ max: 500 })
    .withMessage('Message cannot exceed 500 characters')
];

const updateTradeStatusValidation = [
  body('status')
    .isIn(['ACCEPTED', 'REJECTED', 'CANCELLED', 'COMPLETED'])
    .withMessage('Invalid status')
];

// Routes
router.get('/', authenticateToken, requireActiveUser, getTrades);
router.get('/stats', authenticateToken, requireActiveUser, getTradeStats);
router.get('/:id', authenticateToken, requireActiveUser, getTradeById);
router.post('/', authenticateToken, requireActiveUser, createTradeValidation, createTrade);
router.patch('/:id/status', authenticateToken, requireActiveUser, updateTradeStatusValidation, updateTradeStatus);

export { router as tradeRoutes };
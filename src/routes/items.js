import express from 'express';
import { body } from 'express-validator';
import {
  createItem,
  getAllItems,
  getItemById,
  getUserItems,
  updateItem,
  deleteItem,
  toggleItemStatus
} from '../controllers/itemController.js';
import { authenticateToken, requireActiveUser } from '../middleware/auth.js';
import { uploadMultiple } from '../middleware/upload.js';

const router = express.Router();

// Validation rules
const itemValidation = [
  body('title')
    .notEmpty()
    .withMessage('Title is required')
    .isLength({ max: 100 })
    .withMessage('Title cannot exceed 100 characters'),
  body('description')
    .notEmpty()
    .withMessage('Description is required')
    .isLength({ max: 1000 })
    .withMessage('Description cannot exceed 1000 characters'),
  body('condition')
    .isIn(['NEW', 'LIKE_NEW', 'GOOD', 'FAIR', 'POOR'])
    .withMessage('Invalid condition'),
  body('price')
    .isFloat({ min: 0.01 })
    .withMessage('Price must be a positive number'),
];

const updateItemValidation = [
  body('title')
    .optional()
    .isLength({ max: 100 })
    .withMessage('Title cannot exceed 100 characters'),
  body('description')
    .optional()
    .isLength({ max: 1000 })
    .withMessage('Description cannot exceed 1000 characters'),
  body('condition')
    .optional()
    .isIn(['NEW', 'LIKE_NEW', 'GOOD', 'FAIR', 'POOR'])
    .withMessage('Invalid condition'),
  body('price')
    .optional()
    .isFloat({ min: 0.01 })
];

// Routes
router.get('/', getAllItems);
router.get('/my-items', authenticateToken, requireActiveUser, getUserItems);
router.get('/:id', getItemById);
router.post('/', authenticateToken, requireActiveUser, uploadMultiple, itemValidation, createItem);
router.put('/:id', authenticateToken, requireActiveUser, uploadMultiple, updateItemValidation, updateItem);
router.patch('/:id/toggle-status', authenticateToken, requireActiveUser, toggleItemStatus);
router.delete('/:id', authenticateToken, requireActiveUser, deleteItem);

export { router as itemRoutes };
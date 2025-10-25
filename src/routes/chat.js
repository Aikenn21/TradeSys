import express from 'express';
import { body } from 'express-validator';
import {
  getChatSessions,
  getChatMessages,
  sendMessage,
  endChatSession
} from '../controllers/chatController.js';
import { authenticateToken, requireActiveUser } from '../middleware/auth.js';

const router = express.Router();

// Validation rules
const sendMessageValidation = [
  body('content')
    .notEmpty()
    .withMessage('Message content cannot be empty')
    .isLength({ max: 1000 })
    .withMessage('Message cannot exceed 1000 characters').trim(),
  body('receiverId')
    .notEmpty()
    .withMessage('Receiver ID is required')
    .isString()
    .withMessage('Receiver ID must be a string')
];

// Routes
router.get('/sessions', authenticateToken, requireActiveUser, getChatSessions);
router.get('/:chatId/messages', authenticateToken, requireActiveUser, getChatMessages);
router.post('/:chatId/messages', authenticateToken, requireActiveUser, sendMessageValidation, sendMessage);
router.patch('/:chatId/end', authenticateToken, requireActiveUser, endChatSession);

export { router as chatRoutes };
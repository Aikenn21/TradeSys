import { validationResult } from 'express-validator';
import { prisma } from '../config/database.js';
import { io } from '../../server.js';

export const getChatSessions = async (req, res) => {
  try {
    const userId = req.user.id;
    const { page = 1, limit = 10, isActive } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const where = {
      participants: {
        some: { id: userId }
      }
    };

    if (isActive !== undefined) {
      where.isActive = isActive === 'true';
    }

    const [chatSessions, total] = await Promise.all([
      prisma.chatSession.findMany({
        where,
        skip,
        take: parseInt(limit),
        orderBy: { updatedAt: 'desc' },
        include: {
          trade: {
            include: {
              item: {
                select: {
                  id: true,
                  title: true,
                  images: true
                }
              },
              requester: {
                select: {
                  id: true,
                  username: true,
                  firstName: true,
                  lastName: true
                }
              },
              receiver: {
                select: {
                  id: true,
                  username: true,
                  firstName: true,
                  lastName: true
                }
              }
            }
          },
          messages: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            include: {
              sender: {
                select: {
                  id: true,
                  username: true
                }
              }
            }
          },
          _count: {
            select: { messages: true }
          }
        }
      }),
      prisma.chatSession.count({ where })
    ]);

    // Parse images and format response
    const formattedChatSessions = chatSessions.map(session => ({
      ...session,
      trade: {
        ...session.trade,
        item: {
          ...session.trade.item,
          images: typeof session.trade.item.images === 'string' ? JSON.parse(session.trade.item.images) : session.trade.item.images || []
        }
      },
      lastMessage: session.messages[0] || null,
      otherUser: session.trade.requester.id === userId
        ? session.trade.receiver
        : session.trade.requester
    }));

    res.json({
      chatSessions: formattedChatSessions,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    });

  } catch (error) {
    console.error('Get chat sessions error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getChatMessages = async (req, res) => {
  try {
    const { chatId } = req.params;
    const userId = req.user.id;
    const { page = 1, limit = 50 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    // Verify user is part of this chat
    const chatSession = await prisma.chatSession.findUnique({
      where: { id: chatId },
      include: {
        participants: {
          select: { id: true }
        },
        trade: {
          select: {
            id: true,
            status: true,
            item: {
              select: {
                title: true
              }
            }
          }
        }
      }
    });

    if (!chatSession) {
      return res.status(404).json({ error: 'Chat session not found' });
    }

    const isParticipant = chatSession.participants.some(participant => participant.id === userId);
    if (!isParticipant) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const [messages, total] = await Promise.all([
      prisma.message.findMany({
        where: { chatSessionId: chatId },
        skip,
        take: parseInt(limit),
        orderBy: { createdAt: 'desc' },
        include: {
          sender: {
            select: {
              id: true,
              username: true,
              firstName: true,
              lastName: true
            }
          }
        }
      }),
      prisma.message.count({ where: { chatSessionId: chatId } })
    ]);

    // Reverse messages to show oldest first
    const orderedMessages = messages.reverse();

    res.json({
      chatSession: {
        id: chatSession.id,
        isActive: chatSession.isActive,
        trade: chatSession.trade
      },
      messages: orderedMessages,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    });

  } catch (error) {
    console.error('Get chat messages error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const sendMessage = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { chatId } = req.params;
    const { content, receiverId } = req.body; // content and receiverId from FormData
    const senderId = req.user.id;

    // Verify chat session exists and user is participant
    const chatSession = await prisma.chatSession.findUnique({
      where: { id: chatId },
      include: {
        participants: {
          select: { id: true }
        },
        trade: {
          select: {
            status: true,
            requesterId: true,
            receiverId: true
          }
        }
      }
    });

    if (!chatSession) {
      return res.status(404).json({ error: 'Chat session not found' });
    }

    if (!chatSession.isActive) {
      return res.status(400).json({ error: 'Chat session is no longer active' });
    }

    const isParticipant = chatSession.participants.some(participant => participant.id === senderId);
    if (!isParticipant) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Verify receiver is the other participant
    const otherParticipantId = chatSession.trade.requesterId === senderId
      ? chatSession.trade.receiverId
      : chatSession.trade.requesterId;

    if (receiverId !== otherParticipantId) {
      return res.status(400).json({ error: 'Invalid receiver' });
    }

    // Handle image upload
    let imageUrl = null;
    if (req.file) {
      imageUrl = `/uploads/chat/${req.file.filename}`;
    }

    const message = await prisma.$transaction(async (prisma) => {
      // Create message
      const newMessage = await prisma.message.create({
        data: {
          content,
          imageUrl,
          senderId,
          receiverId,
          chatSessionId: chatId
        },
        include: {
          sender: {
            select: {
              id: true,
              username: true,
              firstName: true,
              lastName: true
            }
          },
          receiver: {
            select: {
              id: true,
              username: true
            }
          }
        }
      });

      // Update chat session timestamp
      await prisma.chatSession.update({
        where: { id: chatId },
        data: { updatedAt: new Date() }
      });

      return newMessage;
    });

    // Emit real-time message
    io.to(chatId).emit('new-message', {
      chatId,
      message,
      senderId,
      receiverId
    });

    res.status(201).json({
      message: 'Message sent successfully',
      data: message
    });

  } catch (error) {
    console.error('Send message error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const endChatSession = async (req, res) => {
  try {
    const { chatId } = req.params;
    const userId = req.user.id;

    const chatSession = await prisma.chatSession.findUnique({
      where: { id: chatId },
      include: {
        trade: {
          select: {
            requesterId: true,
            receiverId: true,
            status: true
          }
        }
      }
    });

    if (!chatSession) {
      return res.status(404).json({ error: 'Chat session not found' });
    }

    // Only participants can end the chat
    const isParticipant = chatSession.trade.requesterId === userId || chatSession.trade.receiverId === userId;
    if (!isParticipant) {
      return res.status(403).json({ error: 'Access denied' });
    }

    await prisma.chatSession.update({
      where: { id: chatId },
      data: { isActive: false }
    });

    // Emit chat session ended event
    io.to(chatId).emit('chat-session-ended', {
      chatId,
      endedBy: userId
    });

    res.json({ message: 'Chat session ended successfully' });

  } catch (error) {
    console.error('End chat session error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};
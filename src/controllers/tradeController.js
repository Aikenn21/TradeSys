import { validationResult } from 'express-validator';
import { prisma } from '../config/database.js';
import { io } from '../../server.js';

export const createTrade = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { itemId, message } = req.body;
    const requesterId = req.user.id;

    const item = await prisma.item.findUnique({
      where: { id: itemId },
      include: { user: true }
    });

    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }

    if (!item.isActive) {
      return res.status(400).json({ error: 'This item is no longer available for trading' });
    }

    if (item.userId === requesterId) {
      return res.status(400).json({ error: 'You cannot trade with your own item' });
    }

    // Check if user already has a pending trade for this item
    const existingTrade = await prisma.trade.findFirst({
      where: {
        itemId,
        requesterId,
        status: 'PENDING'
      }
    });

    if (existingTrade) {
      return res.status(400).json({
        error: 'Trade request already exists',
        message: 'You already have a pending trade request for this item'
      });
    }

    const trade = await prisma.trade.create({
      data: {
        itemId,
        requesterId,
        receiverId: item.userId,
        message,
        totalAmount: item.price
      },
      include: {
        item: {
          include: {
            user: {
              select: {
                id: true,
                username: true,
                firstName: true,
                lastName: true
              }
            }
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
    });

    // Emit real-time notification to item owner
    io.emit('new-trade-request', {
      tradeId: trade.id,
      receiverId: item.userId,
      requester: trade.requester,
      item: {
        id: item.id,
        title: item.title
      }
    });

    res.status(201).json({
      message: 'Trade request created successfully',
      trade
    });

  } catch (error) {
    console.error('Create trade error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getTrades = async (req, res) => {
  try {
    const userId = req.user.id;
    const { type = 'all', status, page = 1, limit = 10 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    let where = {};

    // Filter by type (sent, received, or all)
    if (type === 'sent') {
      where.requesterId = userId;
    } else if (type === 'received') {
      where.receiverId = userId;
    } else {
      where.OR = [
        { requesterId: userId },
        { receiverId: userId }
      ];
    }

    // Filter by status
    if (status) {
      if (Array.isArray(status)) {
        where.status = { in: status };
      } else {
        where.status = status;
      }
    }

    const [trades, total] = await Promise.all([
      prisma.trade.findMany({
        where,
        skip,
        take: parseInt(limit),
        orderBy: { createdAt: 'desc' },
        include: {
          item: {
            include: {
              user: {
                select: {
                  id: true,
                  username: true,
                  firstName: true,
                  lastName: true
                }
              }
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
          },
          chatSession: {
            select: {
              id: true,
              isActive: true
            }
          }
        }
      }),
      prisma.trade.count({ where })
    ]);

    // Parse images for each trade's item
    const tradesWithParsedImages = trades.map(trade => ({
      ...trade,
      item: {
        ...trade.item,
        images: JSON.parse(trade.item.images)
      }
    }));

    res.json({
      trades: tradesWithParsedImages,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    });

  } catch (error) {
    console.error('Get trades error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getTradeById = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const userRole = req.user.role;

    const trade = await prisma.trade.findUnique({
      where: { id },
      include: {
        item: {
          include: {
            user: {
              select: {
                id: true,
                username: true,
                firstName: true,
                lastName: true,
                avatar: true
              }
            }
          }
        },
        requester: {
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            avatar: true
          }
        },
        receiver: {
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            avatar: true
          }
        },
        chatSession: {
          select: {
            id: true,
            isActive: true
          }
        }
      }
    });

    if (!trade) {
      return res.status(404).json({ error: 'Trade not found' });
    }

    // Check if user is part of this trade or is an admin
    if (userRole !== 'ADMIN' && trade.requesterId !== userId && trade.receiverId !== userId) {
      return res.status(403).json({ error: 'Access denied' });
    }

    res.json({
      ...trade,
      item: {
        ...trade.item,
        images: JSON.parse(trade.item.images)
      }
    });

  } catch (error) {
    console.error('Get trade by ID error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const updateTradeStatus = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const { status } = req.body;
    const userId = req.user.id;
    const userRole = req.user.role;

    const trade = await prisma.trade.findUnique({
      where: { id },
      include: {
        item: true,
        requester: true,
        receiver: true
      }
    });

    if (!trade) {
      return res.status(404).json({ error: 'Trade not found' });
    }

    // Admins can update any trade, otherwise enforce normal permissions
    if (userRole !== 'ADMIN') {
      // Only the receiver can accept/reject trades, and only the requester can cancel
      if (status === 'ACCEPTED' || status === 'REJECTED') {
        if (trade.receiverId !== userId) {
          return res.status(403).json({ error: 'Only the item owner can accept or reject trade requests' });
        }
      } else if (status === 'CANCELLED' && (trade.requesterId !== userId)) {
        return res.status(403).json({ error: 'Only the requester can cancel trade requests' });
      } else if (status === 'COMPLETED') {
        if (trade.requesterId !== userId && trade.receiverId !== userId) {
          return res.status(403).json({ error: 'Access denied' });
        }
      }
    }

    // Validate status transitions
    if (trade.status === 'COMPLETED' || trade.status === 'CANCELLED') {
      return res.status(400).json({ error: 'Cannot update a completed or cancelled trade' });
    }

    if (status === 'ACCEPTED' && trade.status !== 'PENDING') {
      return res.status(400).json({ error: 'Can only accept pending trades' });
    }

    if (status === 'COMPLETED' && trade.status !== 'ACCEPTED') {
      return res.status(400).json({ error: 'Can only complete accepted trades' });
    }

    const updatedTrade = await prisma.$transaction(async (prisma) => {
      // Update trade status
      const trade = await prisma.trade.update({
        where: { id },
        data: { status },
        include: {
          item: true,
          requester: true,
          receiver: true
        }
      });

      // Create chat session when trade is accepted
      if (status === 'ACCEPTED') {
        await prisma.chatSession.create({
          data: {
            tradeId: id,
            participants: {
              connect: [
                { id: trade.requesterId },
                { id: trade.receiverId }
              ]
            }
          }
        });
      }

      // If trade is accepted, deactivate the item from global offers
      if (status === 'ACCEPTED') {
        await prisma.item.update({ where: { id: trade.itemId }, data: { isActive: false } });
      }

      // If an accepted trade is cancelled or rejected, reactivate the item
      if ((status === 'CANCELLED' || status === 'REJECTED') && trade.status === 'ACCEPTED') {
        await prisma.item.update({ where: { id: trade.itemId }, data: { isActive: true } });
      }

      // End chat session when trade is rejected, cancelled, or completed
      if (status === 'REJECTED' || status === 'CANCELLED' || status === 'COMPLETED') {
        const chatSession = await prisma.chatSession.findUnique({
          where: { tradeId: id }
        });

        if (chatSession) {
          await prisma.chatSession.update({
            where: { id: chatSession.id },
            data: { isActive: false }
          });
        }
      }

      return trade;
    });

    // Emit real-time notification
    const notificationData = {
      tradeId: id,
      status,
      trade: updatedTrade
    };

    if (status === 'ACCEPTED') {
      io.to(trade.requesterId).emit('trade-accepted', notificationData);
    } else if (status === 'REJECTED') {
      io.to(trade.requesterId).emit('trade-rejected', notificationData);
    } else if (status === 'CANCELLED') {
      io.to(trade.receiverId).emit('trade-cancelled', notificationData);
    } else if (status === 'COMPLETED') {
      io.to(trade.requesterId).to(trade.receiverId).emit('trade-completed', notificationData);
    }

    res.json({
      message: `Trade ${status.toLowerCase()} successfully`,
      trade: {
        ...updatedTrade,
        item: {
          ...updatedTrade.item,
          images: JSON.parse(updatedTrade.item.images)
        }
      }
    });

  } catch (error) {
    console.error('Update trade status error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getTradeStats = async (req, res) => {
  try {
    const userId = req.user.id;

    const stats = await prisma.trade.groupBy({
      by: ['status'],
      where: {
        OR: [
          { requesterId: userId },
          { receiverId: userId }
        ]
      },
      _count: {
        status: true
      }
    });

    const formattedStats = {
      pending: 0,
      accepted: 0,
      rejected: 0,
      completed: 0,
      cancelled: 0
    };

    stats.forEach(stat => {
      formattedStats[stat.status.toLowerCase()] = stat._count.status;
    });

    res.json({ stats: formattedStats });

  } catch (error) {
    console.error('Get trade stats error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};
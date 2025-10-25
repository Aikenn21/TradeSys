import { validationResult } from 'express-validator';
import bcrypt from 'bcryptjs';
import { prisma } from '../config/database.js';

export const getAllUsers = async (req, res) => {
  try {
    const { page = 1, limit = 10, search, isActive } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const where = {};

    if (search) {
      where.OR = [
        { username: { contains: search, mode: 'insensitive' } },
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } }
      ];
    }

    if (isActive !== undefined) {
      where.isActive = isActive === 'true';
    }

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take: parseInt(limit),
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          username: true,
          firstName: true,
          lastName: true,
          avatar: true,
          role: true,
          isActive: true,
          createdAt: true,
          _count: {
            select: {
              items: true,
              sentTrades: true,
              receivedTrades: true
            }
          }
        }
      }),
      prisma.user.count({ where })
    ]);

    res.json({
      users,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    });

  } catch (error) {
    console.error('Get all users error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getUserById = async (req, res) => {
  try {
    const { id } = req.params;

    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        username: true,
        firstName: true,
        lastName: true,
        avatar: true,
        role: true,
        isActive: true,
        createdAt: true,
        items: {
          where: { isActive: true },
          select: {
            id: true,
            title: true,
            price: true,
            condition: true,
            images: true,
            createdAt: true
          },
          orderBy: { createdAt: 'desc' },
          take: 5
        },
        _count: {
          select: {
            items: true,
            sentTrades: true,
            receivedTrades: true
          }
        }
      }
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Parse images for user's items
    const userWithParsedImages = {
      ...user,
      items: user.items.map(item => ({
        ...item,
        images: JSON.parse(item.images)
      }))
    };

    res.json({ user: userWithParsedImages });

  } catch (error) {
    console.error('Get user by ID error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const toggleUserStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const adminId = req.user.id;

    if (id === adminId) {
      return res.status(400).json({ error: 'Cannot modify your own account status' });
    }

    const user = await prisma.user.findUnique({
      where: { id }
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (user.role === 'ADMIN') {
      return res.status(400).json({ error: 'Cannot modify admin account status' });
    }

    const updatedUser = await prisma.$transaction(async (prisma) => {
      // Update user status
      const user = await prisma.user.update({
        where: { id },
        data: { isActive: !user.isActive },
        select: {
          id: true,
          email: true,
          username: true,
          firstName: true,
          lastName: true,
          role: true,
          isActive: true
        }
      });

      // If deactivating user, also deactivate their items and cancel active trades
      if (!user.isActive) {
        // Deactivate user's items
        await prisma.item.updateMany({
          where: { userId: id },
          data: { isActive: false }
        });

        // Cancel user's pending trades
        await prisma.trade.updateMany({
          where: {
            OR: [
              { requesterId: id },
              { receiverId: id }
            ],
            status: 'PENDING'
          },
          data: { status: 'CANCELLED' }
        });

        // Deactivate chat sessions
        await prisma.chatSession.updateMany({
          where: {
            participants: {
              some: { id }
            }
          },
          data: { isActive: false }
        });
      }

      return user;
    });

    res.json({
      message: `User ${updatedUser.isActive ? 'activated' : 'deactivated'} successfully`,
      user: updatedUser
    });

  } catch (error) {
    console.error('Toggle user status error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getDashboardStats = async (req, res) => {
  try {
    const [
      totalUsers,
      activeUsers,
      totalItems,
      activeItems,
      tradeStats,
      recentUsers,
      recentTrades
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { isActive: true } }),
      prisma.item.count(),
      prisma.item.count({ where: { isActive: true } }),
      prisma.trade.groupBy({
        by: ['status'],
        _count: {
          status: true
        }
      }),
      prisma.user.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          username: true,
          firstName: true,
          lastName: true,
          createdAt: true
        }
      }),
      prisma.trade.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          item: {
            select: {
              title: true
            }
          },
          requester: {
            select: {
              username: true
            }
          },
          receiver: {
            select: {
              username: true
            }
          }
        }
      })
    ]);

    const formattedTradeStats = {
      pending: 0,
      accepted: 0,
      rejected: 0,
      completed: 0,
      cancelled: 0
    };

    tradeStats.forEach(stat => {
      formattedTradeStats[stat.status.toLowerCase()] = stat._count.status;
    });

    const successfulTrades = formattedTradeStats.completed;
    const failedTrades = formattedTradeStats.rejected + formattedTradeStats.cancelled;

    res.json({
      stats: {
        users: {
          total: totalUsers,
          active: activeUsers,
          inactive: totalUsers - activeUsers
        },
        items: {
          total: totalItems,
          active: activeItems,
          inactive: totalItems - activeItems
        },
        trades: {
          ...formattedTradeStats,
          successful: successfulTrades,
          failed: failedTrades,
          total: Object.values(formattedTradeStats).reduce((sum, count) => sum + count, 0)
        }
      },
      recentActivity: {
        users: recentUsers,
        trades: recentTrades
      }
    });

  } catch (error) {
    console.error('Get dashboard stats error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const createUser = async (req, res) => {
  try {
    const { email, username, password, firstName, lastName, cellphone, role, isActive } = req.body;

    // Validate required fields
    if (!email || !username || !password || !firstName || !lastName) {
      return res.status(400).json({
        error: 'Missing required fields',
        message: 'Email, username, password, first name, and last name are required'
      });
    }

    // Check if user already exists
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          { email },
          { username }
        ]
      }
    });

    if (existingUser) {
      return res.status(400).json({
        error: 'User already exists',
        message: 'Email or username is already taken'
      });
    }

    // Hash password
    const saltRounds = 12;
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    // Create user
    const user = await prisma.user.create({
      data: {
        email,
        username,
        password: hashedPassword,
        firstName,
        lastName,
        cellphone: cellphone || null,
        role: role || 'USER',
        isActive: isActive !== undefined ? isActive : true
      },
      select: {
        id: true,
        email: true,
        username: true,
        firstName: true,
        lastName: true,
        cellphone: true,
        role: true,
        isActive: true,
        createdAt: true
      }
    });

    res.status(201).json({
      message: 'User created successfully',
      user
    });

  } catch (error) {
    console.error('Create user error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const deleteUser = async (req, res) => {
  try {
    const { id } = req.params;
    const adminId = req.user.id;

    // Prevent self-deletion
    if (id === adminId) {
      return res.status(400).json({ error: 'Cannot delete your own account' });
    }

    // Check if user exists
    const user = await prisma.user.findUnique({
      where: { id }
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Delete user and related data in a transaction
    await prisma.$transaction(async (prisma) => {
      // Delete user's messages
      await prisma.message.deleteMany({
        where: { senderId: id }
      });

      // Delete user's trades (both sent and received)
      await prisma.trade.deleteMany({
        where: {
          OR: [
            { requesterId: id },
            { receiverId: id }
          ]
        }
      });

      // Delete user's items
      await prisma.item.deleteMany({
        where: { userId: id }
      });

      // Remove user from chat sessions
      await prisma.chatSession.deleteMany({
        where: {
          OR: [
            { participant1Id: id },
            { participant2Id: id }
          ]
        }
      });

      // Finally, delete the user
      await prisma.user.delete({
        where: { id }
      });
    });

    res.json({
      message: 'User deleted successfully'
    });

  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};
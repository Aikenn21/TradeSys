import express from 'express';
import multer from 'multer';
import { prisma } from '../config/database.js';
import { webLogin, webRegister } from '../middleware/sessionAuth.js';

const router = express.Router();

// Middleware to check if user is authenticated for protected routes
const requireAuth = (req, res, next) => {
  if (!req.session.user) {
    return res.redirect('/login');
  }
  next();
};

// Middleware to check if user is admin
const requireAdmin = (req, res, next) => {
  if (!req.session.user || req.session.user.role !== 'ADMIN') {
    req.flash('error_msg', 'Admin access required');
    return res.redirect('/');
  }
  next();
};

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, 'uploads/items');
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + '-' + Math.round(Math.random() * 1E9) + '.' + file.originalname.split('.').pop());
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB limit
  },
  fileFilter: function (req, file, cb) {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  }
});

// Home page
router.get('/', async (req, res) => {
  try {
    // Get recent items and basic stats
    const [recentItems, stats] = await Promise.all([
      prisma.item.findMany({
        where: { isActive: true },
        take: 8,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: {
              firstName: true,
              lastName: true,
              username: true
            }
          }
        }
      }),
      prisma.$transaction([
        prisma.user.count({ where: { isActive: true } }),
        prisma.item.count({ where: { isActive: true } }),
        prisma.trade.count({ where: { status: 'COMPLETED' } })
      ])
    ]);

    // Parse images for items
    const itemsWithParsedImages = recentItems.map(item => ({
      ...item,
      images: JSON.parse(item.images)
    }));

    res.render('index', {
      recentItems: itemsWithParsedImages,
      stats: {
        totalUsers: stats[0],
        totalItems: stats[1],
        successfulTrades: stats[2]
      }
    });
  } catch (error) {
    console.error('Home page error:', error);
    res.render('index', {
      recentItems: [],
      stats: {}
    });
  }
});

// Authentication pages
router.get('/login', (req, res) => {
  if (req.session.user) {
    return res.redirect('/dashboard');
  }
  res.render('auth/login');
});

router.get('/register', (req, res) => {
  if (req.session.user) {
    return res.redirect('/dashboard');
  }
  res.render('auth/register');
});

// Handle form submissions
router.post('/login', webLogin);
router.post('/register', webRegister);

router.get('/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.error('Logout error:', err);
    }
    res.redirect('/');
  });
});

// User Routes
router.get('/user', requireAuth, async (req, res) => {
  if (req.session.user.role === 'ADMIN') {
    return res.redirect('/admin');
  }

  try {
    const userId = req.session.user.id;

    // Get user stats and recent activity
    const [userStats, recentItems, recentTrades] = await Promise.all([
      prisma.$transaction([
        prisma.item.count({ where: { userId } }),
        prisma.item.count({ where: { userId, isActive: true } }),
        prisma.trade.count({
          where: {
            OR: [{ requesterId: userId }, { receiverId: userId }]
          }
        }),
        prisma.trade.count({
          where: {
            OR: [{ requesterId: userId }, { receiverId: userId }],
            status: 'PENDING'
          }
        }),
        prisma.trade.count({
          where: {
            OR: [{ requesterId: userId }, { receiverId: userId }],
            status: 'COMPLETED'
          }
        })
      ]),
      prisma.item.findMany({
        where: { userId },
        take: 5,
        orderBy: { createdAt: 'desc' }
      }),
      prisma.trade.findMany({
        where: {
          OR: [{ requesterId: userId }, { receiverId: userId }]
        },
        take: 5,
        orderBy: { createdAt: 'desc' },
        include: {
          item: true,
          requester: {
            select: { username: true, firstName: true, lastName: true }
          },
          receiver: {
            select: { username: true, firstName: true, lastName: true }
          }
        }
      })
    ]);

    // Parse images
    const itemsWithParsedImages = recentItems.map(item => ({
      ...item,
      images: JSON.parse(item.images)
    }));

    const tradesWithParsedImages = recentTrades.map(trade => ({
      ...trade,
      item: {
        ...trade.item,
        images: JSON.parse(trade.item.images)
      }
    }));

    res.render('user/index', {
      stats: {
        totalItems: userStats[0],
        activeItems: userStats[1],
        totalTrades: userStats[2],
        pendingTrades: userStats[3],
        completedTrades: userStats[4]
      },
      recentItems: itemsWithParsedImages,
      recentTrades: tradesWithParsedImages
    });
  } catch (error) {
    console.error('User dashboard error:', error);
    req.flash('error_msg', 'Error loading dashboard');
    res.redirect('/');
  }
});

router.get('/user/global-offers', requireAuth, async (req, res) => {
  if (req.session.user.role === 'ADMIN') {
    return res.redirect('/admin');
  }

  try {
    const {
      page = 1,
      limit = 12,
      search,
      condition,
      minPrice,
      maxPrice
    } = req.query;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const where = { isActive: true };

    // Apply filters
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } }
      ];
    }

    if (condition) {
      where.condition = condition;
    }

    if (minPrice || maxPrice) {
      where.price = {};
      if (minPrice) where.price.gte = parseFloat(minPrice);
      if (maxPrice) where.price.lte = parseFloat(maxPrice);
    }

    const [items, total] = await Promise.all([
      prisma.item.findMany({
        where,
        skip,
        take: parseInt(limit),
        orderBy: { createdAt: 'desc' },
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
      }),
      prisma.item.count({ where })
    ]);

    // Parse images
    const itemsWithParsedImages = items.map(item => ({
      ...item,
      images: JSON.parse(item.images)
    }));

    res.render('user/global-offers', {
      items: itemsWithParsedImages,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      },
      filters: { search, condition, minPrice, maxPrice }
    });
  } catch (error) {
    console.error('Global offers error:', error);
    res.render('user/global-offers', {
      items: [],
      pagination: {},
      filters: {}
    });
  }
});

// User dashboard
router.get('/dashboard', requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;

    // Get user stats and recent activity
    const [userStats, recentItems, recentTrades] = await Promise.all([
      prisma.$transaction([
        prisma.item.count({ where: { userId } }),
        prisma.item.count({ where: { userId, isActive: true } }),
        prisma.trade.count({
          where: {
            OR: [{ requesterId: userId }, { receiverId: userId }]
          }
        }),
        prisma.trade.count({
          where: {
            OR: [{ requesterId: userId }, { receiverId: userId }],
            status: 'PENDING'
          }
        }),
        prisma.trade.count({
          where: {
            OR: [{ requesterId: userId }, { receiverId: userId }],
            status: 'COMPLETED'
          }
        })
      ]),
      prisma.item.findMany({
        where: { userId },
        take: 5,
        orderBy: { createdAt: 'desc' }
      }),
      prisma.trade.findMany({
        where: {
          OR: [{ requesterId: userId }, { receiverId: userId }]
        },
        take: 5,
        orderBy: { createdAt: 'desc' },
        include: {
          item: true,
          requester: {
            select: { username: true, firstName: true, lastName: true }
          },
          receiver: {
            select: { username: true, firstName: true, lastName: true }
          }
        }
      })
    ]);

    // Parse images
    const itemsWithParsedImages = recentItems.map(item => ({
      ...item,
      images: JSON.parse(item.images)
    }));

    const tradesWithParsedImages = recentTrades.map(trade => ({
      ...trade,
      item: {
        ...trade.item,
        images: JSON.parse(trade.item.images)
      }
    }));

    res.render('user/index', {
      stats: {
        totalItems: userStats[0],
        activeItems: userStats[1],
        totalTrades: userStats[2],
        pendingTrades: userStats[3],
        completedTrades: userStats[4]
      },
      recentItems: itemsWithParsedImages,
      recentTrades: tradesWithParsedImages
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    req.flash('error_msg', 'Error loading dashboard');
    res.redirect('/');
  }
});

// Items pages
router.get('/items', async (req, res) => {
  try {
    const {
      page = 1,
      limit = 12,
      search,
      condition,
      minPrice,
      maxPrice
    } = req.query;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const where = { isActive: true };

    // Apply filters
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } }
      ];
    }

    if (condition) {
      where.condition = condition;
    }

    if (minPrice || maxPrice) {
      where.price = {};
      if (minPrice) where.price.gte = parseFloat(minPrice);
      if (maxPrice) where.price.lte = parseFloat(maxPrice);
    }

    const [items, total] = await Promise.all([
      prisma.item.findMany({
        where,
        skip,
        take: parseInt(limit),
        orderBy: { createdAt: 'desc' },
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
      }),
      prisma.item.count({ where })
    ]);

    // Parse images
    const itemsWithParsedImages = items.map(item => ({
      ...item,
      images: JSON.parse(item.images)
    }));

    res.render('user/global-offers', {
      items: itemsWithParsedImages,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      },
      filters: { search, condition, minPrice, maxPrice }
    });
  } catch (error) {
    console.error('Browse items error:', error);
    res.render('user/global-offers', {
      items: [],
      pagination: {},
      filters: {}
    });
  }
});

router.get('/items/create', requireAuth, (req, res) => {
  res.render('items/create');
});

// Handle item creation via web form
router.post('/items/create', requireAuth, upload.array('images', 5), async (req, res) => {
  try {
    const { title, description, condition, price } = req.body; // Removed paymentType and tradingFee
    const userId = req.session.user.id;

    // Basic validation
    if (!title || !description || !condition || !price) {
      req.flash('error_msg', 'Please fill in all required fields');
      return res.redirect('/items/create');
    }

    // Process uploaded images
    const imagePaths = req.files ? req.files.map(file => `/uploads/items/${file.filename}`) : [];

    // Create item in database
    const newItem = await prisma.item.create({
      data: {
        title: title.trim(),
        description: description.trim(),
        condition,
        price: parseFloat(price),
        images: JSON.stringify(imagePaths),
        userId
      }
    });

    req.flash('success_msg', 'Item created successfully!');
    res.redirect('/items/my-items');
  } catch (error) {
    console.error('Create item error:', error);
    req.flash('error_msg', 'Error creating item. Please try again.');
    res.redirect('/items/create');
  }
});

router.get('/items/my-items', requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const items = await prisma.item.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: { trades: true }
        }
      }
    });

    const itemsWithParsedImages = items.map(item => ({
      ...item,
      images: JSON.parse(item.images)
    }));

    res.render('items/my-items', {
      items: itemsWithParsedImages
    });
  } catch (error) {
    console.error('My items error:', error);
    req.flash('error_msg', 'Error loading your items');
    res.redirect('/dashboard');
  }
});

router.get('/items/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const item = await prisma.item.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            avatar: true
          }
        },
        trades: {
          where: { status: 'PENDING' },
          include: {
            requester: {
              select: {
                username: true,
                firstName: true,
                lastName: true
              }
            }
          }
        }
      }
    });

    if (!item) {
      req.flash('error_msg', 'Item not found');
      return res.redirect('/items');
    }

    res.render('items/details', {
      item: {
        ...item,
        images: JSON.parse(item.images)
      }
    });
  } catch (error) {
    console.error('Item details error:', error);
    req.flash('error_msg', 'Error loading item details');
    res.redirect('/items');
  }
});

// Trades
router.get('/trades', requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const { status, sortBy = 'createdAt_desc' } = req.query;

    const where = {
      OR: [{ requesterId: userId }, { receiverId: userId }]
    };

    // Filtering logic
    if (status) {
      where.status = status;
    }

    // Sorting logic
    const [sortField, sortOrder] = sortBy.split('_');
    const orderBy = {};
    if (['createdAt', 'status'].includes(sortField) && ['asc', 'desc'].includes(sortOrder)) {
      orderBy[sortField] = sortOrder;
    } else {
      orderBy.createdAt = 'desc'; // Default sort
    }

    const [trades, tradeStats] = await Promise.all([
      prisma.trade.findMany({
      where,
      orderBy,
      include: {
        item: {
          include: {
            user: {
              select: {
                username: true,
                firstName: true,
                lastName: true
              }
            }
          }
        },
        requester: {
          select: {
            username: true,
            firstName: true,
            lastName: true
          }
        },
        receiver: {
          select: {
            username: true,
            firstName: true,
            lastName: true
          }
        }
      }
    }),
      prisma.trade.groupBy({
        by: ['status'],
        where: {
          OR: [{ requesterId: userId }, { receiverId: userId }]
        },
        _count: {
          status: true
        }
      })
    ]);

    let totalUserTrades = 0;
    const formattedStats = {
      pending: 0,
      accepted: 0,
      completed: 0,
      cancelled: 0,
      rejected: 0
    };
    tradeStats.forEach(stat => {
      const statusKey = stat.status.toLowerCase();
      formattedStats[statusKey] = stat._count.status;
      totalUserTrades += stat._count.status;
    });
    formattedStats.all = totalUserTrades;

    const tradesWithParsedImages = trades.map(trade => ({
      ...trade,
      item: {
        ...trade.item,
        images: JSON.parse(trade.item.images)
      }
    }));

    res.render('trades/list', {
      trades: tradesWithParsedImages,
      currentStatus: status || 'all',
      stats: formattedStats,
      sortBy: sortBy
    });
  } catch (error) {
    console.error('Trades list error:', error);
    req.flash('error_msg', 'Error loading trades');
    res.redirect('/dashboard');
  }
});

// Trade Creation Routes
router.get('/trades/create', requireAuth, async (req, res) => {
  try {
    const { itemId } = req.query;
    const userId = req.session.user.id;

    if (!itemId) {
      req.flash('error_msg', 'Item ID is required to create a trade request');
      return res.redirect('/items');
    }

    // Get the item details
    const item = await prisma.item.findUnique({
      where: { id: itemId },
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
    });

    if (!item) {
      req.flash('error_msg', 'Item not found');
      return res.redirect('/items');
    }

    if (item.userId === userId) {
      req.flash('error_msg', 'You cannot create a trade request for your own item');
      return res.redirect(`/items/${itemId}`);
    }

    if (!item.isActive) {
      req.flash('error_msg', 'This item is no longer available for trading');
      return res.redirect(`/items/${itemId}`);
    }

    res.render('trades/create', {
      item
    });
  } catch (error) {
    console.error('Trade create page error:', error);
    req.flash('error_msg', 'Error loading trade creation page');
    res.redirect('/items');
  }
});

router.post('/trades/create', requireAuth, async (req, res) => {
  try {
    const { itemId, message } = req.body;
    const requesterId = req.session.user.id;

    if (!itemId) {
      req.flash('error_msg', 'Item ID is required');
      return res.redirect('/items');
    }

    // Get the item and verify it exists
    const item = await prisma.item.findUnique({
      where: { id: itemId },
      select: {
        id: true,
        userId: true,
        isActive: true, // Keep this for validation
        price: true,
      }
    });

    if (!item) {
      req.flash('error_msg', 'Item not found');
      return res.redirect('/items');
    }

    if (item.userId === requesterId) {
      req.flash('error_msg', 'You cannot create a trade request for your own item');
      return res.redirect(`/items/${itemId}`);
    }

    if (!item.isActive) {
      req.flash('error_msg', 'This item is no longer available for trading');
      return res.redirect(`/items/${itemId}`);
    }

    // Check if a trade request already exists
    const existingTrade = await prisma.trade.findFirst({
      where: {
        itemId,
        requesterId,
        status: { in: ['PENDING', 'ACCEPTED'] }
      }
    });

    if (existingTrade) {
      req.flash('error_msg', 'You already have a pending trade request for this item');
      return res.redirect(`/items/${itemId}`);
    }

    // Set total amount to item's worth
    const totalAmount = item.price;

    // Create the trade request
    const trade = await prisma.trade.create({
      data: {
        itemId,
        requesterId,
        receiverId: item.userId,
        message: message || '',
        totalAmount,
        status: 'PENDING'
      }
    });

    req.flash('success_msg', 'Trade request sent successfully! The seller will be notified.');
    res.redirect('/trades');
  } catch (error) {
    console.error('Create trade error:', error);
    req.flash('error_msg', 'Error creating trade request. Please try again.');
    res.redirect('/items');
  }
});

// Handle Trade Status Update (Accept/Reject/Cancel)
router.post('/trades/:id/status', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const token = req.session.token;

    if (!status) {
      req.flash('error_msg', 'Status is required.');
      return res.redirect('back');
    }

    const response = await fetch(`http://localhost:${process.env.PORT || 3050}/api/trades/${id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ status })
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || `Failed to update trade status to ${status}`);
    }

    req.flash('success_msg', `Trade successfully ${status.toLowerCase()}.`);

    if (status === 'ACCEPTED') {
      // Redirect to the newly created chat session
      return res.redirect(`/chat/${id}`);
    }

    res.redirect('/trades');
  } catch (error) {
    console.error('Update trade status error:', error);
    req.flash('error_msg', error.message || 'Error updating trade status.');
    res.redirect('/trades');
  }
});


// Chat for specific trade
router.get('/chat/:tradeId', requireAuth, async (req, res) => {
  try {
    const { tradeId } = req.params;
    const currentUserId = req.session.user.id;

    // Get the trade to find chat participants
    const trade = await prisma.trade.findUnique({
      where: { id: tradeId },
      include: {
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
        item: {
          select: {
            id: true,
            title: true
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
      req.flash('error_msg', 'Trade not found');
      return res.redirect('/chat');
    }

    // Check if user is part of this trade
    if (trade.requesterId !== currentUserId && trade.receiverId !== currentUserId) {
      req.flash('error_msg', 'You are not authorized to access this chat');
      return res.redirect('/chat');
    }

    // Determine the other user
    const otherUser = trade.requesterId === currentUserId ? trade.receiver : trade.requester;

    res.render('chat/conversation', {
      trade,
      otherUser,
      chatSessionId: trade.chatSession?.id || null,
      authToken: req.session.token || null, // Pass the token to the view
      currentUser: req.session.user || null // Pass the current user object
    });
  } catch (error) {
    console.error('Chat trade error:', error);
    req.flash('error_msg', 'Error loading chat');
    res.redirect('/chat');
  }
});

// Chat list page
router.get('/chat', requireAuth, async (req, res) => {
  try {
    const token = req.session.token;

    const response = await fetch(`http://localhost:${process.env.PORT || 3050}/api/chat/sessions`, {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    if (!response.ok) {
      throw new Error('Failed to fetch chat sessions');
    }

    const data = await response.json();

    res.render('chat/list', {
      chatSessions: data.chatSessions || []
    });
  } catch (error) {
    console.error('Chat list error:', error);
    req.flash('error_msg', 'Error loading your chat sessions.');
    res.render('chat/list', {
      chatSessions: [],
      error: 'Could not load chat sessions.'
    });
  }
});

// Chat with specific user route
router.post('/chat/new', requireAuth, async (req, res) => {
  try {
    const { userId, itemId } = req.query;
    const currentUserId = req.session.user.id;

    if (!userId) {
      req.flash('error_msg', 'User ID is required');
      return res.redirect('/chat');
    }

    if (userId === currentUserId) {
      req.flash('error_msg', 'You cannot chat with yourself');
      return res.redirect('/chat');
    }

    // Get the user to chat with
    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        firstName: true,
        lastName: true,
        avatar: true
      }
    });

    if (!targetUser) {
      req.flash('error_msg', 'User not found');
      return res.redirect('/chat');
    }

    // Get item details if itemId is provided
    let item = null;
    if (itemId) {
      item = await prisma.item.findUnique({
        where: { id: itemId },
        select: {
          id: true,
          title: true,
          price: true
        }
      });
    }

    // Create a notification message for the seller
    let notificationMessage = `${req.session.user.firstName} ${req.session.user.lastName} wants to contact you`;
    if (item) {
      notificationMessage += ` about your item "${item.title}"`;
    }

    // For demonstration, create a simple message record
    try {
      // This is a simplified approach - in a real chat system you'd have proper chat sessions
      await prisma.message.create({
        data: {
          content: notificationMessage,
          senderId: currentUserId,
          receiverId: userId,
          chatSessionId: 'notification' // placeholder for now
        }
      });
    } catch (error) {
      // If the message creation fails (due to schema constraints), just continue
      console.log('Note: Message creation skipped due to schema constraints');
    }

    // Redirect to chat with success message
    let successMessage = `Contact request sent to ${targetUser.firstName} ${targetUser.lastName}!`;
    if (item) {
      successMessage += ` They will be notified about your interest in "${item.title}".`;
    }
    successMessage += ' You can use the chat system to communicate further.';

    req.flash('success_msg', successMessage);
    res.redirect('/user/chat');
  } catch (error) {
    console.error('Chat new error:', error);
    req.flash('error_msg', 'Error sending contact request');
    res.redirect('/chat');
  }
});

// Admin routes
router.get('/admin', requireAdmin, async (req, res) => {
  try {
    const [
      totalUsers,
      activeUsers,
      totalItems,
      activeItems,
      tradeStats
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { isActive: true } }),
      prisma.item.count(),
      prisma.item.count({ where: { isActive: true } }),
      prisma.trade.groupBy({
        by: ['status'],
        _count: { status: true }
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

    res.render('admin/index', {
      stats: {
        totalUsers,
        totalItems,
        totalTrades: (formattedTradeStats.pending || 0) + (formattedTradeStats.completed || 0) + (formattedTradeStats.cancelled || 0),
        totalRevenue: 0, // Can be calculated from completed trades
        newUsersToday: 0,
        newItemsToday: 0,
        pendingTrades: formattedTradeStats.pending || 0,
        revenueToday: 0
      },
      recentActivity: [], // Will add activity logging later
      chartData: {
        activityLabels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        newUsers: [2, 1, 3, 2, 4, 1, 2],
        newItems: [5, 3, 7, 4, 6, 2, 5],
        completedTrades: [1, 2, 1, 3, 2, 1, 2],
        categoryLabels: ['Electronics', 'Clothing', 'Books', 'Others'],
        categoryData: [45, 25, 15, 15]
      }
    });
  } catch (error) {
    console.error('Admin dashboard error:', error);
    req.flash('error_msg', 'Error loading admin dashboard');
    res.redirect('/dashboard');
  }
});

// Admin sub-pages
router.get('/admin/manage-accounts', requireAdmin, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 10;
    const search = req.query.search || '';
    const role = req.query.role || '';
    const status = req.query.status || '';
    const sortBy = req.query.sortBy || 'createdAt';

    // Build where clause
    const where = {};
    if (search) {
      where.OR = [
        { firstName: { contains: search } },
        { lastName: { contains: search } },
        { email: { contains: search } },
        { username: { contains: search } }
      ];
    }
    if (role) where.role = role;
    if (status === 'active') where.isActive = true;
    if (status === 'inactive') where.isActive = false;

    const [users, total, stats] = await Promise.all([
      prisma.user.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { [sortBy]: 'desc' },
        include: {
          _count: {
            select: {
              items: true,
              sentTrades: true,
              receivedTrades: true
            }
          }
        }
      }),
      prisma.user.count({ where }),
      prisma.$transaction([
        prisma.user.count(),
        prisma.user.count({ where: { isActive: true } }),
        prisma.user.count({ where: { isActive: false } }),
        prisma.user.count({ where: { role: 'ADMIN' } })
      ])
    ]);

    res.render('admin/manage-accounts', {
      users,
      stats: {
        totalUsers: stats[0],
        activeUsers: stats[1],
        inactiveUsers: stats[2],
        adminUsers: stats[3]
      },
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      },
      filters: { search, role, status, sortBy },
      currentUser: req.session.user
    });
  } catch (error) {
    console.error('Manage accounts error:', error);
    req.flash('error_msg', 'Error loading user accounts');
    res.redirect('/admin');
  }
});

router.get('/admin/manage-items', requireAdmin, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 15;
    const search = req.query.search || '';
    const condition = req.query.condition || '';
    const status = req.query.status || '';

    // Build where clause
    const where = {};
    if (search) {
      where.OR = [
        { title: { contains: search } },
        { description: { contains: search } }
      ];
    }
    if (condition) where.condition = condition;
    if (status === 'active') where.isActive = true;
    if (status === 'inactive') where.isActive = false;

    const [items, total, stats] = await Promise.all([
      prisma.item.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: {
              firstName: true,
              lastName: true,
              username: true
            }
          },
          _count: {
            select: {
              trades: true
            }
          }
        }
      }),
      prisma.item.count({ where }),
      prisma.$transaction([
        prisma.item.count(),
        prisma.item.count({ where: { isActive: true } }),
        prisma.item.count({ where: { isActive: false } })
      ])
    ]);

    // Parse images for items
    const itemsWithParsedImages = items.map(item => ({
      ...item,
      images: JSON.parse(item.images)
    }));

    res.render('admin/manage-items', {
      items: itemsWithParsedImages,
      stats: {
        totalItems: stats[0],
        activeItems: stats[1],
        inactiveItems: stats[2]
      },
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      },
      filters: { search, condition, status }
    });
  } catch (error) {
    console.error('Manage items error:', error);
    req.flash('error_msg', 'Error loading items');
    res.redirect('/admin');
  }
});

router.get('/admin/manage-trades', requireAdmin, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 15;
    const status = req.query.status || '';

    // Build where clause
    const where = {};
    if (status) where.status = status;

    const [trades, total, stats] = await Promise.all([
      prisma.trade.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          item: {
            select: {
              title: true,
              price: true,
              images: true
            }
          },
          requester: {
            select: {
              firstName: true,
              lastName: true,
              username: true
            }
          },
          receiver: {
            select: {
              firstName: true,
              lastName: true,
              username: true
            }
          }
        }
      }),
      prisma.trade.count({ where }),
      prisma.trade.groupBy({
        by: ['status'],
        _count: {
          status: true
        }
      })
    ]);

    // Format trade stats
    const formattedStats = {};
    stats.forEach(stat => {
      formattedStats[stat.status.toLowerCase()] = stat._count.status;
    });

    // Parse images for items
    const tradesWithParsedImages = trades.map(trade => ({
      ...trade,
      item: {
        ...trade.item,
        images: JSON.parse(trade.item.images)
      }
    }));

    res.render('admin/manage-trades', {
      trades: tradesWithParsedImages,
      stats: {
        totalTrades: total,
        pendingTrades: formattedStats.pending || 0,
        acceptedTrades: formattedStats.accepted || 0,
        completedTrades: formattedStats.completed || 0,
        cancelledTrades: formattedStats.cancelled || 0
      },
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      },
      filters: { status }
    });
  } catch (error) {
    console.error('Manage trades error:', error);
    req.flash('error_msg', 'Error loading trades');
    res.redirect('/admin');
  }
});

router.get('/admin/system-settings', requireAdmin, (req, res) => {
  try {
    res.render('admin/system-settings', {
      settings: {
        systemName: 'Trading System',
        maintenanceMode: false,
        registrationEnabled: true,
        maxImageSize: 5,
        maxImagesPerItem: 5,
        sessionTimeout: 24,
        chatEnabled: true,
        emailNotifications: true
      }
    });
  } catch (error) {
    console.error('System settings error:', error);
    req.flash('error_msg', 'Error loading system settings');
    res.redirect('/admin');
  }
});

// Admin Generate Report
router.get('/admin/generate-report', requireAdmin, (req, res) => {
  try {
    res.render('admin/generate-report');
  } catch (error) {
    console.error('Generate report page error:', error);
    req.flash('error_msg', 'Error loading generate report page');
    res.redirect('/admin');
  }
});

// Admin Send Broadcast Page
router.get('/admin/send-broadcast', requireAdmin, (req, res) => {
  try {
    res.render('admin/send-broadcast');
  } catch (error) {
    console.error('Send broadcast page error:', error);
    req.flash('error_msg', 'Error loading send broadcast page');
    res.redirect('/admin');
  }
});

// Handle Admin Send Broadcast Form
router.post('/admin/send-broadcast', requireAdmin, async (req, res) => {
  try {
    const { subject, message, deliveryMethod } = req.body;
    // In a real application, you would add logic here to send emails or create notifications for all users.
    console.log(`Broadcast Sent: Method=${deliveryMethod}, Subject=${subject}`);
    req.flash('success_msg', `Broadcast has been queued for delivery via ${deliveryMethod}.`);
    res.redirect('/admin/send-broadcast');
  } catch (error) {
    console.error('Send broadcast error:', error);
    req.flash('error_msg', 'Failed to send broadcast.');
    res.redirect('/admin');
  }
});

// Profile
router.get('/profile', requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const [user, stats] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          username: true,
          email: true,
          firstName: true,
          lastName: true,
          cellphone: true,
          avatar: true,
          createdAt: true
        }
      }),
      prisma.$transaction([
        prisma.item.count({ where: { userId } }),
        prisma.item.count({ where: { userId, isActive: true } }),
        prisma.trade.count({
          where: {
            OR: [{ requesterId: userId }, { receiverId: userId }]
          }
        }),
        prisma.trade.count({
          where: {
            OR: [{ requesterId: userId }, { receiverId: userId }],
            status: 'COMPLETED'
          }
        })
      ])
    ]);

    const userStats = {
      totalItems: stats[0],
      activeItems: stats[1],
      totalTrades: stats[2],
      completedTrades: stats[3]
    };

    res.render('user/profile', {
      user: user, // Changed from profileUser to user to match the template
      stats: userStats
    });
  } catch (error) {
    console.error('Profile error:', error);
    req.flash('error_msg', 'Error loading profile');
    res.redirect('/user');
  }
});

// User Chat
router.get('/user/chat', requireAuth, async (req, res) => {
  // This route is now redundant, redirect to the main chat page
  res.redirect('/chat');
});

// User Chat Conversation
router.get('/user/chat/:tradeId', requireAuth, async (req, res) => {
  // Redirect to the corrected chat route
  res.redirect(`/chat/${req.params.tradeId}`);
});

// User Create Offer
router.get('/user/create-offer', requireAuth, (req, res) => {
  res.redirect('/items/create');
});

// User My Offers
router.get('/user/my-offers', requireAuth, (req, res) => {
  res.redirect('/items/my-items');
});

// User Global Offers Item Details
router.get('/user/global-offers/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const item = await prisma.item.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            avatar: true
          }
        },
        _count: {
          select: {
            trades: true
          }
        }
      }
    });

    if (!item) {
      req.flash('error_msg', 'Item not found');
      return res.redirect('/user/global-offers');
    }

    const parsedItem = {
      ...item,
      images: JSON.parse(item.images || '[]')
    };

    res.render('items/details', {
      item: parsedItem
    });
  } catch (error) {
    console.error('Item details error:', error);
    req.flash('error_msg', 'Error loading item details');
    res.redirect('/user/global-offers');
  }
});

// Item Edit Routes
router.get('/items/:id/edit', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.session.user.id;

    const item = await prisma.item.findUnique({
      where: { id }
    });

    if (!item) {
      req.flash('error_msg', 'Item not found');
      return res.redirect('/items/my-items');
    }

    if (item.userId !== userId && req.session.user.role !== 'ADMIN') {
      req.flash('error_msg', 'You can only edit your own items');
      return res.redirect('/items/my-items');
    }

    const parsedItem = {
      ...item,
      images: JSON.parse(item.images || '[]')
    };

    res.render('items/edit', {
      item: parsedItem
    });
  } catch (error) {
    console.error('Item edit page error:', error);
    req.flash('error_msg', 'Error loading item edit page');
    res.redirect('/items/my-items');
  }
});

router.post('/items/:id/edit', requireAuth, upload.array('images', 5), async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.session.user.id;
    const { title, description, condition, price } = req.body;

    // Check if item exists and user owns it
    const item = await prisma.item.findUnique({
      where: { id }
    });

    if (!item) {
      req.flash('error_msg', 'Item not found');
      return res.redirect('/items/my-items');
    }

    if (item.userId !== userId && req.session.user.role !== 'ADMIN') {
      req.flash('error_msg', 'You can only edit your own items');
      return res.redirect('/items/my-items');
    }

    // Basic validation
    if (!title || !description || !condition || !price) {
      req.flash('error_msg', 'Please fill in all required fields');
      return res.redirect(`/items/${id}/edit`);
    }

    // Process uploaded images
    let imagePaths = [];
    try {
      const existingImages = typeof item.images === 'string' ? JSON.parse(item.images) : item.images || [];
      imagePaths = req.files && req.files.length > 0
        ? req.files.map(file => `/uploads/items/${file.filename}`)
        : existingImages;
    } catch (e) {
      imagePaths = req.files ? req.files.map(file => `/uploads/items/${file.filename}`) : [];
    }

    // Update item in database
    const updatedItem = await prisma.item.update({
      where: { id },
      data: {
        title: title.trim(),
        description: description.trim(),
        condition,
        price: parseFloat(price),
        images: JSON.stringify(imagePaths)
      }
    });

    req.flash('success_msg', 'Item updated successfully!');
    res.redirect('/items/my-items');
  } catch (error) {
    console.error('Update item error:', error);
    req.flash('error_msg', 'Error updating item. Please try again.');
    res.redirect(`/items/${req.params.id}/edit`);
  }
});

// Admin User Management Routes
router.put('/admin/users/:id/status', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body;

    await prisma.user.update({
      where: { id },
      data: { isActive: Boolean(isActive) }
    });

    res.json({
      success: true,
      message: `User ${isActive ? 'activated' : 'deactivated'} successfully`
    });
  } catch (error) {
    console.error('Update user status error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update user status'
    });
  }
});

router.delete('/admin/users/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;

    // Check if user has any active items or trades
    const userRelations = await prisma.$transaction([
      prisma.item.count({ where: { userId: id } }),
      prisma.trade.count({
        where: {
          OR: [{ requesterId: id }, { receiverId: id }],
          status: { in: ['PENDING', 'ACCEPTED'] }
        }
      })
    ]);

    if (userRelations[0] > 0 || userRelations[1] > 0) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete user with active items or pending trades'
      });
    }

    await prisma.user.delete({
      where: { id }
    });

    res.json({
      success: true,
      message: 'User deleted successfully'
    });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete user'
    });
  }
});

router.put('/admin/users/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { username, email, firstName, lastName, cellphone, role } = req.body;

    const updatedUser = await prisma.user.update({
      where: { id },
      data: {
        username,
        email,
        firstName,
        lastName,
        cellphone,
        role
      }
    });

    res.json({
      success: true,
      message: 'User updated successfully',
      user: updatedUser
    });
  } catch (error) {
    console.error('Update user error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update user'
    });
  }
});

// Admin Item Management Routes
router.put('/admin/items/:id/status', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body;

    await prisma.item.update({
      where: { id },
      data: { isActive: Boolean(isActive) }
    });

    res.json({
      success: true,
      message: `Item ${isActive ? 'activated' : 'deactivated'} successfully`
    });
  } catch (error) {
    console.error('Update item status error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update item status'
    });
  }
});

export { router as webRoutes };
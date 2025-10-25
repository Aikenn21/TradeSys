import { validationResult } from 'express-validator';
import { prisma } from '../config/database.js';

export const createItem = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { title, description, condition, price } = req.body;
    const userId = req.user.id;

    // Handle image files
    const images = req.files ? req.files.map(file => `/uploads/${file.filename}`) : [];

    if (images.length === 0) {
      return res.status(400).json({
        error: 'At least one image is required',
        message: 'Please upload at least one image for the item.'
      });
    }

    const item = await prisma.item.create({
      data: {
        title,
        description,
        condition,
        price: parseFloat(price),
        images: JSON.stringify(images),
        userId
      },
      include: {
        user: {
          select: {
            username: true,
            firstName: true,
            lastName: true
          }
        }
      }
    });

    res.status(201).json({
      message: 'Item created successfully',
      item: {
        ...item,
        images: JSON.parse(item.images)
      }
    });

  } catch (error) {
    console.error('Create item error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getAllItems = async (req, res) => {
  try {
    const { page = 1, limit = 10, condition, minPrice, maxPrice, search } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const where = {
      isActive: true
    };

    if (condition) {
      where.condition = condition;
    }

    if (minPrice || maxPrice) {
      where.price = {};
      if (minPrice) where.price.gte = parseFloat(minPrice);
      if (maxPrice) where.price.lte = parseFloat(maxPrice);
    }

    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } }
      ];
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
          },
          _count: {
            select: { trades: true }
          }
        }
      }),
      prisma.item.count({ where })
    ]);

    const itemsWithParsedImages = items.map(item => ({
      ...item,
      images: JSON.parse(item.images)
    }));

    res.json({
      items: itemsWithParsedImages,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    });

  } catch (error) {
    console.error('Get all items error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getItemById = async (req, res) => {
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
          include: {
            requester: {
              select: {
                id: true,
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
      return res.status(404).json({ error: 'Item not found' });
    }

    res.json({
      item: {
        ...item,
        images: JSON.parse(item.images)
      }
    });

  } catch (error) {
    console.error('Get item by ID error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getUserItems = async (req, res) => {
  try {
    const userId = req.user.id;
    const { page = 1, limit = 10, isActive } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const where = { userId };
    if (isActive !== undefined) {
      where.isActive = isActive === 'true';
    }

    const [items, total] = await Promise.all([
      prisma.item.findMany({
        where,
        skip,
        take: parseInt(limit),
        orderBy: { createdAt: 'desc' },
        include: {
          _count: {
            select: { trades: true }
          }
        }
      }),
      prisma.item.count({ where })
    ]);

    const itemsWithParsedImages = items.map(item => ({
      ...item,
      images: JSON.parse(item.images)
    }));

    res.json({
      items: itemsWithParsedImages,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    });

  } catch (error) {
    console.error('Get user items error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const updateItem = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const { title, description, condition, price } = req.body;
    const userId = req.user.id;

    const existingItem = await prisma.item.findUnique({
      where: { id }
    });

    if (!existingItem) {
      return res.status(404).json({ error: 'Item not found' });
    }

    if (existingItem.userId !== userId && req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Access denied' });
    }

    const updateData = {};
    if (title) updateData.title = title;
    if (description) updateData.description = description;
    if (condition) updateData.condition = condition;
    if (price) updateData.price = parseFloat(price);

    // Handle new images if uploaded
    if (req.files && req.files.length > 0) {
      const newImages = req.files.map(file => `/uploads/${file.filename}`);
      updateData.images = JSON.stringify(newImages);
    }

    const updatedItem = await prisma.item.update({
      where: { id },
      data: updateData,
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
    });

    res.json({
      message: 'Item updated successfully',
      item: {
        ...updatedItem,
        images: JSON.parse(updatedItem.images)
      }
    });

  } catch (error) {
    console.error('Update item error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const deleteItem = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const item = await prisma.item.findUnique({
      where: { id },
      include: {
        trades: true
      }
    });

    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }

    if (item.userId !== userId && req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Check if item has active trades
    const activeTrades = item.trades.filter(trade =>
      trade.status === 'PENDING' || trade.status === 'ACCEPTED'
    );

    if (activeTrades.length > 0) {
      return res.status(400).json({
        error: 'Cannot delete item with active trades',
        message: 'Please complete or cancel active trades before deleting this item'
      });
    }

    await prisma.item.delete({ where: { id } });
    res.json({ message: 'Item deleted successfully' });
  } catch (error) {
    console.error('Delete item error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const toggleItemStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const item = await prisma.item.findUnique({
      where: { id }
    });

    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }

    if (item.userId !== userId && req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Access denied' });
    }

    const updatedItem = await prisma.item.update({
      where: { id },
      data: { isActive: !item.isActive }
    });

    res.json({
      message: `Item ${updatedItem.isActive ? 'activated' : 'deactivated'} successfully`,
      item: {
        ...updatedItem,
        images: JSON.parse(updatedItem.images)
      }
    });

  } catch (error) {
    console.error('Toggle item status error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};
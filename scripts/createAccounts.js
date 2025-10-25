import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function createAccounts() {
  try {
    console.log('Creating admin and user accounts...');

    // Hash passwords
    const adminPassword = await bcrypt.hash('admin123', 12);
    const userPassword = await bcrypt.hash('user123', 12);

    // Create Admin Account
    const admin = await prisma.user.upsert({
      where: { email: 'admin@trading.com' },
      update: {},
      create: {
        email: 'admin@trading.com',
        username: 'admin',
        password: adminPassword,
        firstName: 'Admin',
        lastName: 'User',
        cellphone: '+63 917 123 4567',
        role: 'ADMIN',
        isActive: true
      }
    });

    // Create Regular User Account
    const user = await prisma.user.upsert({
      where: { email: 'user@trading.com' },
      update: {},
      create: {
        email: 'user@trading.com',
        username: 'testuser',
        password: userPassword,
        firstName: 'Test',
        lastName: 'User',
        cellphone: '+63 917 987 6543',
        role: 'USER',
        isActive: true
      }
    });

    // Create a sample item for the user
    const sampleItem = await prisma.item.create({
      data: {
        title: 'Sample Gaming Laptop',
        description: 'High-performance gaming laptop in excellent condition. Perfect for gaming and professional work.',
        condition: 'LIKE_NEW',
        price: 45000.00,
        images: JSON.stringify(['/public/images/sample-laptop.jpg']),
        paymentType: 'PERSONAL',
        tradingFee: 100.00,
        userId: user.id,
        isActive: true
      }
    });

    console.log('✅ Accounts created successfully!');
    console.log('\n📋 Account Details:');
    console.log('==================');

    console.log('\n👑 ADMIN ACCOUNT:');
    console.log('Email: admin@trading.com');
    console.log('Password: admin123');
    console.log('Role: ADMIN');

    console.log('\n👤 USER ACCOUNT:');
    console.log('Email: user@trading.com');
    console.log('Password: user123');
    console.log('Role: USER');

    console.log('\n🎯 Access URLs:');
    console.log('Website: http://localhost:3050');
    console.log('Login Page: http://localhost:3050/login');
    console.log('Admin Dashboard: http://localhost:3050/admin (admin only)');

    console.log('\n📦 Sample Item Created:');
    console.log(`Item: ${sampleItem.title} - ₱${sampleItem.price.toLocaleString()}`);

  } catch (error) {
    console.error('Error creating accounts:', error);

    if (error.code === 'P2002') {
      console.log('\n⚠️  Accounts may already exist. Try logging in with:');
      console.log('Admin: admin@trading.com / admin123');
      console.log('User: user@trading.com / user123');
    }
  } finally {
    await prisma.$disconnect();
  }
}

createAccounts();
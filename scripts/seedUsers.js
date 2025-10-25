import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  try {
    // Hash passwords
    const adminPassword = await bcrypt.hash('admin123', 10);
    const user1Password = await bcrypt.hash('user123', 10);
    const user2Password = await bcrypt.hash('user456', 10);

    // Create admin account
    const admin = await prisma.user.upsert({
      where: { email: 'admin@tradesys.com' },
      update: {},
      create: {
        email: 'admin@tradesys.com',
        username: 'admin',
        password: adminPassword,
        firstName: 'System',
        lastName: 'Administrator',
        cellphone: '+1234567890',
        role: 'ADMIN',
        isActive: true
      }
    });

    // Create user account 1
    const user1 = await prisma.user.upsert({
      where: { email: 'john.doe@example.com' },
      update: {},
      create: {
        email: 'john.doe@example.com',
        username: 'johndoe',
        password: user1Password,
        firstName: 'John',
        lastName: 'Doe',
        cellphone: '+1987654321',
        role: 'USER',
        isActive: true
      }
    });

    // Create user account 2
    const user2 = await prisma.user.upsert({
      where: { email: 'jane.smith@example.com' },
      update: {},
      create: {
        email: 'jane.smith@example.com',
        username: 'janesmith',
        password: user2Password,
        firstName: 'Jane',
        lastName: 'Smith',
        cellphone: '+1122334455',
        role: 'USER',
        isActive: true
      }
    });

    console.log('✅ Users created successfully:');
    console.log('📁 Admin Account:');
    console.log('   Email: admin@tradesys.com');
    console.log('   Username: admin');
    console.log('   Password: admin123');
    console.log('');
    console.log('👤 User Account 1:');
    console.log('   Email: john.doe@example.com');
    console.log('   Username: johndoe');
    console.log('   Password: user123');
    console.log('');
    console.log('👤 User Account 2:');
    console.log('   Email: jane.smith@example.com');
    console.log('   Username: janesmith');
    console.log('   Password: user456');

  } catch (error) {
    console.error('❌ Error seeding users:', error);
  } finally {
    await prisma.$disconnect();
  }
}

main();
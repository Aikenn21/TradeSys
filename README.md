# Item Trading System

A comprehensive web-based trading platform built with ExpressJS and MySQL, allowing users to create, manage, and trade items with real-time chat functionality.

## Features

### User Features
- **User Authentication**: Secure registration and login system
- **Global Trading Item Offers**: Browse all available items for trade
- **My Inventory Trading Offers**: Manage your own trading offers
- **Create Item Offers**: Upload images (JPEG/PNG), set conditions and prices
- **Profile Management**: Update personal information
- **Real-time Chat**: Chat with other traders when trades are accepted

### Admin Features
- **Account Management**: Activate/deactivate user accounts
- **Content Moderation**: Remove inappropriate item offers
- **Dashboard**: View statistics of successful and failed trades
- **Full Admin Access**: Manage all aspects of the platform

### Technical Features
- **Real-time Communication**: Socket.IO for live chat and notifications
- **File Upload**: Secure image upload with validation
- **Rate Limiting**: Protection against abuse
- **Input Validation**: Comprehensive data validation
- **Error Handling**: Robust error management
- **Database Relations**: Complex relationships between users, items, trades, and chats

## Technology Stack

- **Backend**: Node.js with Express.js (ES6 Modules)
- **Database**: MySQL with Prisma ORM
- **Authentication**: JWT with bcryptjs
- **File Upload**: Multer
- **Real-time**: Socket.IO
- **Security**: Helmet, CORS, Rate Limiting
- **Validation**: Express-validator

## Project Structure

```
Trade_Sys_V2/
├── src/
│   ├── config/
│   │   └── database.js          # Database configuration
│   ├── controllers/
│   │   ├── authController.js    # Authentication logic
│   │   ├── itemController.js    # Item management logic
│   │   ├── tradeController.js   # Trade management logic
│   │   ├── userController.js    # User management logic
│   │   └── chatController.js    # Chat functionality logic
│   ├── middleware/
│   │   ├── auth.js              # Authentication middleware
│   │   ├── errorHandler.js      # Error handling middleware
│   │   └── upload.js            # File upload middleware
│   ├── routes/
│   │   ├── auth.js              # Authentication routes
│   │   ├── items.js             # Item routes
│   │   ├── trades.js            # Trade routes
│   │   ├── users.js             # User routes
│   │   └── chat.js              # Chat routes
│   └── services/                # Business logic services
├── prisma/
│   └── schema.prisma            # Database schema
├── uploads/                     # File uploads directory
├── public/                      # Static files
├── server.js                    # Main server file
├── package.json                 # Dependencies and scripts
└── .env                         # Environment variables
```

## Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd Trade_Sys_V2
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   Edit `.env` file with your configuration:
   ```env
   DATABASE_URL="mysql://username:password@localhost:3306/trading_system"
   JWT_SECRET="your-super-secret-jwt-key"
   PORT=3000
   NODE_ENV="development"
   ```

4. **Set up the database**
   ```bash
   npm run db:generate
   npm run db:push
   ```

5. **Start the development server**
   ```bash
   npm run dev
   ```

## API Endpoints

### Authentication
- `POST /api/auth/register` - User registration
- `POST /api/auth/login` - User login
- `GET /api/auth/profile` - Get user profile
- `PUT /api/auth/profile` - Update user profile

### Items
- `GET /api/items` - Get all items (with pagination and filters)
- `GET /api/items/my-items` - Get user's items
- `GET /api/items/:id` - Get item by ID
- `POST /api/items` - Create new item
- `PUT /api/items/:id` - Update item
- `DELETE /api/items/:id` - Delete item
- `PATCH /api/items/:id/toggle-status` - Toggle item active status

### Trades
- `GET /api/trades` - Get user's trades
- `GET /api/trades/stats` - Get trade statistics
- `GET /api/trades/:id` - Get trade by ID
- `POST /api/trades` - Create trade request
- `PATCH /api/trades/:id/status` - Update trade status

### Users (Admin Only)
- `GET /api/users` - Get all users
- `GET /api/users/dashboard-stats` - Get dashboard statistics
- `GET /api/users/:id` - Get user by ID
- `PATCH /api/users/:id/toggle-status` - Toggle user active status

### Chat
- `GET /api/chat/sessions` - Get chat sessions
- `GET /api/chat/:chatId/messages` - Get chat messages
- `POST /api/chat/:chatId/messages` - Send message
- `PATCH /api/chat/:chatId/end` - End chat session

## Database Schema

The system uses the following main entities:

- **Users**: User accounts with authentication and profile information
- **Items**: Trading items with images, conditions, and pricing
- **Trades**: Trade requests and transactions between users
- **ChatSessions**: Real-time chat sessions for accepted trades
- **Messages**: Individual chat messages

## Real-time Features

The application uses Socket.IO for real-time communication:

- **Trade Notifications**: Instant notifications for new trade requests
- **Trade Status Updates**: Real-time updates when trades are accepted/rejected
- **Live Chat**: Real-time messaging between traders
- **Chat Session Management**: Automatic chat session creation and termination

## Security Features

- **JWT Authentication**: Secure token-based authentication
- **Password Hashing**: bcryptjs for secure password storage
- **Rate Limiting**: Prevents abuse and spam
- **Input Validation**: Comprehensive validation of all inputs
- **File Upload Security**: Secure file handling with type and size restrictions
- **CORS Protection**: Cross-origin request security
- **Helmet**: Additional security headers

## Development

### Available Scripts

- `npm start` - Start production server
- `npm run dev` - Start development server with nodemon
- `npm run db:generate` - Generate Prisma client
- `npm run db:push` - Push schema changes to database
- `npm run db:migrate` - Run database migrations

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `DATABASE_URL` | MySQL connection string | Required |
| `JWT_SECRET` | JWT signing secret | Required |
| `PORT` | Server port | 3000 |
| `NODE_ENV` | Environment mode | development |
| `UPLOAD_PATH` | File upload directory | ./uploads |
| `MAX_FILE_SIZE` | Maximum file size in bytes | 5242880 (5MB) |

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## License

This project is licensed under the ISC License.
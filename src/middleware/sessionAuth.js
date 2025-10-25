import jwt from 'jsonwebtoken';
import { prisma } from '../config/database.js';

// Middleware to sync session with JWT token for web routes
export const syncSession = async (req, res, next) => {
  try {
    // Check if we have a JWT token in localStorage (from API login)
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (token && !req.session.user) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await prisma.user.findUnique({
          where: { id: decoded.userId },
          select: {
            id: true,
            email: true,
            username: true,
            firstName: true,
            lastName: true,
            cellphone: true,
            role: true,
            isActive: true
          }
        });

        if (user && user.isActive) {
          req.session.user = user;
        }
      } catch (error) {
        // Invalid token, continue without session
      }
    }

    next();
  } catch (error) {
    console.error('Session sync error:', error);
    next();
  }
};

// Web authentication for form-based login
export const webLogin = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Use the API login endpoint
    const response = await fetch(`http://localhost:${process.env.PORT}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ email, password })
    });

    const result = await response.json();

    if (result.token && result.user) {
      // Store user in session
      req.session.user = result.user;
      req.session.token = result.token;

      // Render a page that stores token in localStorage and then redirects
      const redirectUrl = result.user.role === 'ADMIN' ? '/admin' : '/user';
      return res.send(`
        <!DOCTYPE html>
        <html>
        <head><title>Logging in...</title></head>
        <body>
          <script>
            localStorage.setItem('token', '${result.token}');
            localStorage.setItem('user', '${JSON.stringify(result.user).replace(/'/g, "\\'")}');
            window.location.href = '${redirectUrl}';
          </script>
        </body>
        </html>
      `);
    } else {
      req.flash('error_msg', result.error || 'Invalid credentials');
      return res.redirect('/login');
    }
  } catch (error) {
    console.error('Web login error:', error);
    req.flash('error_msg', 'Login failed. Please try again.');
    res.redirect('/login');
  }
};

// Web registration
export const webRegister = async (req, res) => {
  try {
    const { email, username, password, firstName, lastName, cellphone } = req.body;

    // Use the API register endpoint
    const response = await fetch(`http://localhost:${process.env.PORT}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        email,
        username,
        password,
        firstName,
        lastName,
        cellphone
      })
    });

    const result = await response.json();

    if (result.token && result.user) {
      // Store user in session
      req.session.user = result.user;
      req.session.token = result.token;

      // Render a page that stores token in localStorage and then redirects
      const redirectUrl = result.user.role === 'ADMIN' ? '/admin' : '/user';
      return res.send(`
        <!DOCTYPE html>
        <html>
        <head><title>Registration successful...</title></head>
        <body>
          <script>
            localStorage.setItem('token', '${result.token}');
            localStorage.setItem('user', '${JSON.stringify(result.user).replace(/'/g, "\\'")}');
            window.location.href = '${redirectUrl}';
          </script>
        </body>
        </html>
      `);
    } else {
      req.flash('error_msg', result.error || result.message || 'Registration failed');
      return res.redirect('/register');
    }
  } catch (error) {
    console.error('Web registration error:', error);
    req.flash('error_msg', 'Registration failed. Please try again.');
    res.redirect('/register');
  }
};
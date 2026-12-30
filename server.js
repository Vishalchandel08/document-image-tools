require('dotenv').config();

const crypto = require('crypto');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const session = require('express-session');

const { apiLimiter } = require('./src/middleware/rate-limit');
const { startCleanupScheduler } = require('./src/services/cleanup.service');

const authRoutes = require('./src/routes/auth.routes');
const imageRoutes = require('./src/routes/image.routes');
const pdfRoutes = require('./src/routes/pdf.routes');
const docsRoutes = require('./src/routes/docs.routes');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Trust Render / reverse proxy headers for secure cookies and rate limiting
if (isProduction) {
  app.set('trust proxy', 1);
}

// Security headers (allowing PDF.js CDN script/worker & Google profile images)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://cdnjs.cloudflare.com'],
        workerSrc: ["'self'", 'blob:', 'https://cdnjs.cloudflare.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://lh3.googleusercontent.com'],
        connectSrc: ["'self'", 'https://cdnjs.cloudflare.com'],
        fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
        objectSrc: ["'none'"],
        upgradeInsecureRequests: isProduction ? [] : null,
      },
    },
  })
);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(cookieParser());

const sessionSecret =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET !== 'replace-with-a-long-random-secret'
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

app.use(
  session({
    name: 'doc_tools_sid',
    secret: sessionSecret,
    resave: false,
    saveUninitialized: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProduction,
      maxAge: 24 * 60 * 60 * 1000,
    },
  })
);

// Rate limiting on API routes
app.use('/api', apiLimiter);

// Health check (for Render)
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/images', imageRoutes);
app.use('/api/pdf', pdfRoutes);
app.use('/api/docs', docsRoutes);

// Static frontend
app.use(express.static(path.join(__dirname, 'public')));

// Fallback to SPA shell for unknown non-API GET routes
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found.' });
  }
  return res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Global error handler (never leak stack traces or server paths)
app.use((err, _req, res, _next) => {
  console.error('[server] Unhandled error:', err.message);
  res.status(err.status || 500).json({
    error: isProduction ? 'An unexpected server error occurred.' : err.message || 'Server error.',
  });
});

// Start temporary file cleanup scheduler
startCleanupScheduler();

app.listen(PORT, () => {
  console.log(`Document & Image Tools running at http://localhost:${PORT}`);
});

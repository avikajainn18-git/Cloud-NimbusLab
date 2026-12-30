require('dotenv').config();

const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const healthRoutes = require('./routes/health');
const authRoutes = require('./routes/auth');
const hostsRoutes = require('./routes/hosts');
const vmsRoutes = require('./routes/vms');
const tenantsRoutes = require('./routes/tenants');
const eventsRoutes = require('./routes/events');
const { seedDatabase } = require('./services/seed');

const app = express();

// Trust proxy headers when deployed behind Render/Vercel load balancers
app.set('trust proxy', 1);

// Strict CORS allowlist via CORS_ORIGIN env (comma-separated)
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // Allow curl/server-to-server requests with no Origin header
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, '');
      if (allowedOrigins.includes('*') || allowedOrigins.includes(normalized)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked origin: ${origin}`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(express.json({ limit: '100kb' }));

// Public health check endpoint (mandatory format)
app.use('/health', healthRoutes);

app.get('/', (req, res) => {
  res.json({
    service: 'NimbusLab API',
    problem: 1,
    status: 'ok',
    health: '/health',
  });
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api', hostsRoutes);
app.use('/api/vms', vmsRoutes);
app.use('/api/tenants', tenantsRoutes);
app.use('/api/events', eventsRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Global error handler
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.message && err.message.startsWith('CORS blocked')) {
    return res.status(403).json({ error: err.message });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }
  console.error('[api error]', err);
  return res.status(500).json({
    error: 'Internal server error.',
  });
});

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    console.error('[startup] ERROR: MONGODB_URI environment variable is required.');
    process.exit(1);
  }

  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 10000,
    });
    console.log('[db] Connected to MongoDB Atlas.');

    await seedDatabase();
    console.log('[db] Seed check complete (4 hosts, placement policy, demo users).');

    app.listen(PORT, () => {
      console.log(`[server] NimbusLab API listening on port ${PORT}`);
      console.log(`[server] Allowed CORS origins: ${allowedOrigins.join(', ')}`);
    });
  } catch (err) {
    console.error('[startup] Failed to start server:', err.message);
    process.exit(1);
  }
}

startServer();

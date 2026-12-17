require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
require('express-async-errors');

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const { globalLimiter } = require('./middlewares/rateLimiter.middleware');

const authRoutes = require('./routes/auth.routes');
const clientRoutes = require('./routes/client.routes');
const structureRoutes = require('./routes/structure.routes');
const { flatRouter: structureFlatRouter } = require('./routes/structure.routes');
const employeeRoutes = require('./routes/employee.routes');
const { flatRouter: employeeFlatRouter } = require('./routes/employee.routes');
const payrollRoutes = require('./routes/payroll.routes');
const importRoutes = require('./routes/import.routes');
const reportRoutes = require('./routes/report.routes');
const adminRoutes = require('./routes/admin.routes');
const leadRoutes = require('./routes/lead.routes');
const hrRoutes = require('./routes/hr.routes');
const razorpayxRoutes = require('./routes/razorpayx.routes');
const essRoutes = require('./routes/ess.routes');
const systemRoutes = require('./routes/system.routes');
const onboardingRoutes = require('./routes/onboarding.routes');
const { verifyToken, requireRole } = require('./middlewares/auth.middleware');
const { getPayrollHubSummary } = require('./controllers/payroll.controller');
const { errorResponse } = require('./utils/response.utils');

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 5000;

// ─── MIDDLEWARE ───────────────────────────────────────────────────────────────

app.use(helmet());

// Strict origin whitelist (no wildcards or suffix matching)
const rawClientUrl = process.env.CLIENT_URL;
const envOrigins = rawClientUrl
  ? rawClientUrl.split(',').map((u) => u.trim().replace(/\/+$/, ''))
  : [];

const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  'https://ploype.vercel.app',
  'https://payroll-os-rose.vercel.app',
  ...envOrigins,
].filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, server-to-server)
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'), false);
    },
    credentials: true,
  })
);

app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(cookieParser());

// ─── GLOBAL RATE LIMITING ──────────────────────────────────────────────────────
app.use('/api/', globalLimiter);

// ─── ROUTES ───────────────────────────────────────────────────────────────────

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/clients', clientRoutes);

// Nested: /api/v1/clients/:clientId/structures
app.use('/api/v1/clients/:clientId/structures', structureRoutes);

// Flat: /api/v1/structures/:id
app.use('/api/v1/structures', structureFlatRouter);

// Nested: /api/v1/clients/:clientId/employees
app.use('/api/v1/clients/:clientId/employees', employeeRoutes);

// Flat: /api/v1/employees/:id
app.use('/api/v1/employees', employeeFlatRouter);

// Payroll: /api/v1/clients/:clientId/payroll
app.use('/api/v1/clients/:clientId/payroll', payrollRoutes);
app.get('/api/v1/payroll-hub', verifyToken, requireRole('SUPER_ADMIN', 'ADMIN', 'VIEWER'), getPayrollHubSummary);

// Bulk Import: /api/v1/clients/:clientId/employees/import
app.use('/api/v1/clients/:clientId/employees/import', importRoutes);

// HR Command Center: /api/v1/clients/:clientId/hr
app.use('/api/v1/clients/:clientId/hr', hrRoutes);

// RazorpayX Parity Operations (Compliance, Reimbursements, Loans, Contractors, F&F): /api/v1/clients/:clientId/ops
app.use('/api/v1/clients/:clientId/ops', razorpayxRoutes);

// Employee Self-Service Portal (strictly user-scoped): /api/v1/ess
app.use('/api/v1/ess', essRoutes);

// Reports: /api/v1/reports
app.use('/api/v1/reports', reportRoutes);

// Admin: /api/v1/admin
app.use('/api/v1/admin', adminRoutes);

// Leads: /api/v1/leads
app.use('/api/v1/leads', leadRoutes);

// System config & feature toggles: /api/system (and /api/v1/system alias)
app.use('/api/system', systemRoutes);
app.use('/api/v1/system', systemRoutes);

// Public Self-Onboarding & KYC Portal: /api/onboarding (and /api/v1/onboarding alias)
app.use('/api/onboarding', onboardingRoutes);
app.use('/api/v1/onboarding', onboardingRoutes);

// Health check
app.get('/api/v1/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// 404 handler
app.use((req, res) => {
  return errorResponse(res, `Route not found: ${req.method} ${req.path}`, 404);
});

// ─── GLOBAL ERROR HANDLER ─────────────────────────────────────────────────────

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (process.env.NODE_ENV !== 'production') {
    console.error('[ERROR]', err);
  }

  if (err.message === 'Not allowed by CORS') {
    return errorResponse(res, 'CORS policy violation.', 403);
  }

  // Multer upload errors
  if (err.code === 'LIMIT_FILE_SIZE') {
    return errorResponse(res, 'File too large. Maximum allowed size is 5 MB.', 413);
  }
  if (err.name === 'MulterError') {
    return errorResponse(res, err.message || 'Invalid file upload.', 400);
  }

  // Prisma known errors
  if (err.code === 'P2002') {
    return errorResponse(res, 'A record with that value already exists.', 409);
  }
  if (err.code === 'P2025') {
    return errorResponse(res, 'Record not found.', 404);
  }

  return errorResponse(res, err.message || 'Internal server error.', err.status || 500);
});

// ─── START ────────────────────────────────────────────────────────────────────

if (process.env.VERCEL !== '1' && process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`\n🚀 Payroll Server running on http://localhost:${PORT}`);
    console.log(`   Environment : ${process.env.NODE_ENV || 'development'}`);
    console.log(`   API Base    : http://localhost:${PORT}/api/v1\n`);
  });
}

module.exports = app;

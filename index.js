
import express from "express";
import cors from 'cors';
import helmet from 'helmet';
import csvRouter from './routes/csv.js';
import { apiLimiter } from './middleware/rateLimiter.js';
import logger from './utils/logger.js';

const app = express();
app.use(helmet());
app.use(cors());

// Body parser middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Rate limiting
app.use('/api', apiLimiter);

// LIVE REQUEST LOGGER
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`${req.method.padEnd(6)} ${req.url} ${res.statusCode} ${duration}ms`);
  });
  next();
});

//Routes
app.use('/api', csvRouter);

// Health check route
app.get('/api/health', (req, res) => {
  res.json({
    message: 'Patient events API is running!',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV
  });
});

// 404 handler
// app.use('*', (req, res) => {
//   res.status(404).json({ message: 'Route not found' });
// });

// app.use('*', (req, res) => {
//   res.status(404).json({ 
//     error: 'Route not found',
//     path: req.originalUrl,
//     method: req.method 
//   });
// });
app.use(/.*/, (req, res) => {
  res.status(404).json({ 
    error: 'Route not found',
    path: req.originalUrl 
  });
});

const PORT = process.env.PORT || 3000;
if (import.meta.url === new URL(import.meta.url).href) {
  const server = app.listen(PORT, () => {
    logger?.info?.(`Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
    console.log(` Server running: http://localhost:${PORT}`);
    console.log(` Environment: ${process.env.NODE_ENV || 'development'}`);
  });

  // Graceful shutdown
  process.on('SIGTERM', () => {
    logger?.info?.('SIGTERM received, shutting down gracefully');
    server.close(() => {
      logger?.info?.('Process terminated');
      process.exit(0);
    });
  });

  // Handle unhandled promise rejections
  process.on('unhandledRejection', (err) => {
    logger?.error?.(`Unhandled Rejection: ${err.message}`, err);
    server.close(() => process.exit(1));
  });

  // Handle uncaught exceptions
  process.on('uncaughtException', (err) => {
    logger?.error?.(`Uncaught Exception: ${err.message}`, err);
    process.exit(1);
  });
}

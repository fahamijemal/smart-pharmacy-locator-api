import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { initSentry } from './config/sentry';
import { supabase } from './config/supabase';

async function bootstrap(): Promise<void> {
  // ─── Sentry ───────────────────────────────────────────────────────────────
  initSentry();

  // ─── Verify Supabase Connection ───────────────────────────────────────────
  try {
    const { error } = await supabase.from('users').select('id').limit(1);
    if (error && error.code !== 'PGRST116') {
      // PGRST116 = no rows — that's fine; anything else is a real connection issue
      throw error;
    }
    logger.info('✅ Supabase connection verified');
  } catch (err) {
    logger.error({ err }, '❌ Supabase connection failed — check SUPABASE_URL and keys');
    process.exit(1);
  }

  // ─── Start HTTP Server ───────────────────────────────────────────────────
  const app = createApp();
  const port = env.PORT;

  const server = app.listen(port, () => {
    logger.info(
      {
        port,
        env: env.NODE_ENV,
        base: `http://localhost:${port}/api/v1`,
        health: `http://localhost:${port}/health`,
        docs: `http://localhost:${port}/api-docs`,
        openapi: `http://localhost:${port}/api-docs.json`,
      },
      `🚀 Smart Pharmacy API listening on port ${port}`
    );
  });

  // ─── Graceful Shutdown ───────────────────────────────────────────────────
  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Shutdown signal received — closing server gracefully');
    server.close(() => {
      logger.info('HTTP server closed');
      process.exit(0);
    });

    // Force exit after 10s if server doesn't close
    setTimeout(() => {
      logger.warn('Forcing process exit after timeout');
      process.exit(1);
    }, 10_000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => {
    logger.error({ reason }, 'Unhandled promise rejection');
  });

  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'Uncaught exception — exiting');
    process.exit(1);
  });
}

bootstrap();

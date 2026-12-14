import { Hono } from 'hono';
import { authRoutes } from './auth/routes';
import { ConfigurationError, requireEnv, type Env } from './env';
import { syncRoutes } from './sync/routes';

const app = new Hono<{ Bindings: Env }>();

app.use('*', async (context, next) => {
  requireEnv(context.env);
  await next();
});

app.route('/', authRoutes());
app.route('/', syncRoutes());

app.get('/health', async (context) => {
  await context.env.DB.prepare('SELECT 1').first();
  return context.json({ status: 'ok' });
});

app.notFound((context) => context.json({ error: 'not found' }, 404));

// The one place a real error message exists. Clients get a category, never a
// message, a stack or a binding name.
app.onError((error, context) => {
  console.error(error);

  if (error instanceof ConfigurationError) {
    return context.json({ error: 'server misconfigured' }, 503);
  }
  return context.json({ error: 'internal error' }, 500);
});

export default app;

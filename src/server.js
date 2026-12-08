import express from 'express';
import { supabase } from './supabase.js';
import { requireAdmin } from './auth.js';
import { listProducts } from './products.js';
import logsRouter from './routes/logs.js';
import webhooksRouter from './routes/webhooks.js';
import productWebhooksRouter from './routes/product-webhooks.js';
import batchRouter from './routes/batch.js';
import downloadsRouter from './routes/downloads.js';
import statsRouter from './routes/stats.js';
import ordersRouter from './routes/orders.js';
import reviewsPublicRouter from './routes/reviews-public.js';
import reviewsAdminRouter from './routes/reviews-admin.js';

const app = express();

// ---------- Publika routes ----------

app.get('/health', (req, res) => {
  res.json({ ok: true, app: '13jel Studio', time: new Date().toISOString() });
});

// Webhooks från Shopify – skyddas med HMAC istället för lösenord
app.use(webhooksRouter);
app.use(productWebhooksRouter);

// Nedladdningar och recensioner för kunder – skyddas av licensnyckeln
// Cron – skyddas av CRON_SECRET
app.use(downloadsRouter);
app.use(reviewsPublicRouter);

// ---------- Allt nedanför kräver inloggning ----------

app.use(requireAdmin);
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.get('/', (req, res) => res.redirect('/batch'));

app.use(batchRouter);
app.use(statsRouter);
app.use(reviewsAdminRouter);
app.use(ordersRouter);
app.use(logsRouter);

// Alla mönster som JSON
app.get('/api/products', async (req, res, next) => {
  try {
    res.json(await listProducts());
  } catch (error) {
    next(error);
  }
});

// Test: kontrollera att Supabase svarar
app.get('/api/db-check', async (req, res, next) => {
  try {
    const { count, error } = await supabase
      .from('logs')
      .select('*', { count: 'exact', head: true });
    if (error) throw error;
    res.json({ ok: true, logs: count });
  } catch (error) {
    next(error);
  }
});

// ---------- Felhantering ----------

app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).json({ ok: false, error: error.message });
});

// Lokalt: starta servern. På Vercel exporteras appen istället.
if (!process.env.VERCEL) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`13jel Studio kör på http://localhost:${port}`));
}

export default app;
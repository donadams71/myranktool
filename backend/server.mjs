// backend/server.mjs
import express from 'express';
import cors from 'cors';
import bodyParser from 'body-parser';
import dotenv from 'dotenv';
import { Pool } from 'pg';
import Stripe from 'stripe';
import fetch from 'node-fetch';

dotenv.config();

const BUILD_TAG = 'build-echo-safe-v3';
const app = express();

app.use(cors());
app.use(bodyParser.json());

// Optional DB (ready for later)
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Stripe (optional — safe if key missing)
const stripeSecret = process.env.STRIPE_SECRET_KEY || '';
const stripe = stripeSecret ? new Stripe(stripeSecret) : null;

/* ------------------------ Basic health & diagnostics ----------------------- */
app.get('/', (_req, res) => res.send('Backend running'));

app.get('/__whoami', (_req, res) => {
  res.json({ build: BUILD_TAG, node: process.version });
});

app.post('/api/echo', (req, res) => {
  return res.json({ received: req.body, build: BUILD_TAG });
});

/* ------------------------ DataForSEO: search volume ------------------------ */
/**
 * Endpoint: /v3/keywords_data/google_ads/search_volume/live
 * Your account’s response shape places keyword rows directly in:
 *   data.tasks[0].result   ← an array of keyword objects
 */
app.post('/api/keywords', async (req, res) => {
  const { keyword } = req.body ?? {};
  if (!keyword || typeof keyword !== 'string') {
    return res.status(400).json({ error: 'Missing or invalid "keyword" in request body' });
  }
  if (!process.env.DATAFORSEO_LOGIN || !process.env.DATAFORSEO_PASS) {
    return res.status(500).json({ error: 'Missing DATAFORSEO_LOGIN or DATAFORSEO_PASS in backend .env' });
  }

  // ✅ Correct payload for search_volume/live
  const payload = [
    { keywords: [keyword], language_code: 'en', location_code: 2840 } // 2840 = United States
  ];

  try {
    console.log('Calling DataForSEO for:', keyword);
    console.log('Payload JSON:', JSON.stringify(payload));

    const response = await fetch('https://api.dataforseo.com/v3/keywords_data/google_ads/search_volume/live', {
      method: 'POST',
      headers: {
        Authorization:
          'Basic ' + Buffer.from(`${process.env.DATAFORSEO_LOGIN}:${process.env.DATAFORSEO_PASS}`).toString('base64'),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const status = response.status;
    const raw = await response.text();

    let data = null;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch {
      console.error('Upstream non-JSON (first 500 chars):', raw.slice(0, 500));
      return res.status(502).json({ error: 'Upstream returned non-JSON', preview: raw.slice(0, 500), status });
    }

    console.log('DataForSEO status:', status);
    console.log('Upstream preview:', JSON.stringify(data).slice(0, 500));

    // Optional debug passthrough: add ?debug=1
    if (req.query.debug === '1') {
      return res.status(status).json({ upstream: data, status });
    }

    // If HTTP not OK, forward the structured upstream error
    if (!response.ok) {
      return res.status(status).json({
        error: data?.status_message || 'Upstream error',
        upstream: data,
        status,
      });
    }

    // ✅ YOUR SHAPE: tasks[0].result is an array of keyword objects
    const task = data?.tasks?.[0] ?? null;
    const resultArray = Array.isArray(task?.result) ? task.result : [];

    // Normalize for the frontend (one object per keyword)
    const mapped = resultArray.map((it) => ({
      keyword: it.keyword ?? keyword,
      search_volume: it.search_volume ?? it.search_volume_global ?? null,
      cpc: it.cpc ?? it.cpc_usd ?? null,
      competition: it.competition ?? it.competition_index ?? null,
      monthly_searches: it.monthly_searches ?? undefined,
      // You can add bids if you want:
      // low_top_of_page_bid: it.low_top_of_page_bid ?? null,
      // high_top_of_page_bid: it.high_top_of_page_bid ?? null,
    }));

    return res.json(mapped);
  } catch (err) {
    console.error('DataForSEO fetch error:', err);
    return res.status(500).json({ error: String(err) });
  }
});

/* ---------------------- Stripe (optional minimal demo) --------------------- */
app.post('/api/checkout', async (req, res) => {
  if (!stripe) {
    return res.status(500).json({ error: 'Stripe not configured. Add STRIPE_SECRET_KEY to backend .env' });
  }
  const { priceId } = req.body ?? {};
  if (!priceId) return res.status(400).json({ error: 'Missing priceId' });

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      payment_method_types: ['card'],
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: 'http://localhost:3000/success',
      cancel_url: 'http://localhost:3000/cancel',
    });
    res.json({ url: session.url });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/* --------------------------------- Start ---------------------------------- */
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`✅ Server running on port ${PORT}`);
  console.log('Node:', process.version, '| fetch type:', typeof fetch);
  console.log('Build:', BUILD_TAG);
  console.log('Routes: GET / | GET /__whoami | POST /api/echo | POST /api/keywords | POST /api/checkout');
});

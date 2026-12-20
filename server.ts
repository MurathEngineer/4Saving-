import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { type AuthRequest, requireAuth } from './src/middleware/auth.ts';
import {
  createBasketForUser,
  createPricePoolEntrySql,
  deleteBasketForUid,
  deletePricePoolEntryForUid,
  listBasketsForUid,
  listPublicPricePoolSql,
  updateUserPreferencesSql,
  upsertUserRecord,
} from './src/db/repository.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

const PORT = Number(process.env.PORT || 3000);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

interface QueryItemInput {
  name: string;
  quantity: number;
  unit: string;
}

interface PriceQueryRequestBody {
  regionCode?: string;
  countryName?: string;
  culturalEdition?: string;
  currency?: string;
  city?: string;
  searchRadiusKm?: number;
  platforms?: string[];
  customQueryNote?: string;
  items?: QueryItemInput[];
}

function extractJsonBlock(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const startObj = candidate.indexOf('{');
    const endObj = candidate.lastIndexOf('}');
    if (startObj !== -1 && endObj > startObj) {
      return JSON.parse(candidate.slice(startObj, endObj + 1));
    }
    throw new Error('Could not parse structured price results from search response.');
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', app: '4Sving' });
});

// --- Cloud SQL (PostgreSQL) Persistence API Routes ---

app.post('/api/sql/profile/sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email || `${uid}@users.4sving.app`;
    const body = (req.body ?? {}) as {
      displayName?: string;
      regionCode?: string;
      defaultBudget?: number;
    };
    const record = await upsertUserRecord({
      uid,
      email,
      displayName: body.displayName || req.user!.name || email.split('@')[0],
      regionCode: body.regionCode || 'TR',
      defaultBudget: Number(body.defaultBudget) || 1200,
    });
    let customPlatforms: string[] = [];
    try {
      const parsed = JSON.parse(record.customPlatformsJson || '[]');
      if (Array.isArray(parsed)) customPlatforms = parsed.map(String);
    } catch {
      customPlatforms = [];
    }
    return res.json({
      uid: record.uid,
      displayName: record.displayName,
      regionCode: record.regionCode,
      defaultBudget: record.defaultBudget,
      customPlatforms,
    });
  } catch (err) {
    console.error('POST /api/sql/profile/sync error:', err);
    return res.status(500).json({ error: 'Profil senkronize edilemedi. Lütfen tekrar deneyin.' });
  }
});

app.put('/api/sql/profile/preferences', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email || `${uid}@users.4sving.app`;
    const body = (req.body ?? {}) as {
      displayName?: string;
      regionCode?: string;
      defaultBudget?: number;
      customPlatforms?: string[];
    };
    await upsertUserRecord({
      uid,
      email,
      displayName: body.displayName || req.user!.name || '4Sving',
      regionCode: body.regionCode || 'TR',
      defaultBudget: Number(body.defaultBudget) || 1200,
    });
    const updated = await updateUserPreferencesSql({
      uid,
      displayName: String(body.displayName || req.user!.name || '4Sving'),
      regionCode: String(body.regionCode || 'TR'),
      defaultBudget: Number(body.defaultBudget) || 0,
      customPlatforms: Array.isArray(body.customPlatforms) ? body.customPlatforms.map(String) : [],
    });
    return res.json({ ok: true, updated: Boolean(updated) });
  } catch (err) {
    console.error('PUT /api/sql/profile/preferences error:', err);
    return res.status(500).json({ error: 'Tercihler güncellenemedi. Lütfen tekrar deneyin.' });
  }
});

app.get('/api/sql/baskets', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await listBasketsForUid(req.user!.uid);
    const baskets = rows.map((row) => {
      let items: unknown[] = [];
      try {
        const parsed = JSON.parse(row.itemsJson || '[]');
        if (Array.isArray(parsed)) items = parsed;
      } catch {
        items = [];
      }
      return {
        id: String(row.id),
        ownerId: req.user!.uid,
        name: row.name,
        regionCode: row.regionCode,
        budget: row.budget,
        currency: row.currency,
        items,
        status: row.status === 'completed' ? 'completed' : 'active',
        createdAt: row.createdAt?.toISOString(),
      };
    });
    return res.json({ baskets });
  } catch (err) {
    console.error('GET /api/sql/baskets error:', err);
    return res.status(500).json({ error: 'Kayıtlı sepetler alınamadı.' });
  }
});

app.post('/api/sql/baskets', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email || `${uid}@users.4sving.app`;
    const body = (req.body ?? {}) as {
      name?: string;
      regionCode?: string;
      budget?: number;
      currency?: string;
      locationLabel?: string;
      items?: Array<{
        id?: string;
        name?: string;
        quantity?: number;
        unit?: string;
        priority?: string;
      }>;
    };

    const allowedUnits = new Set(['kg', 'g', 'L', 'ml', 'adet', 'paket']);
    const cleanItems = (Array.isArray(body.items) ? body.items : [])
      .slice(0, 60)
      .map((item, idx) => ({
        id: String(item.id || `item_${Date.now()}_${idx}`).slice(0, 64),
        name: String(item.name || '').trim().slice(0, 80),
        quantity: Math.max(0.05, Number(item.quantity) || 1),
        unit: allowedUnits.has(String(item.unit)) ? String(item.unit) : 'adet',
        priority: item.priority === 'flexible' ? 'flexible' : 'essential',
      }))
      .filter((item) => item.name.length > 0);

    if (cleanItems.length === 0) {
      return res.status(400).json({ error: 'Kaydetmek için sepette en az bir ürün olmalıdır.' });
    }

    const userRow = await upsertUserRecord({
      uid,
      email,
      displayName: req.user!.name || email.split('@')[0],
      regionCode: body.regionCode || 'TR',
      defaultBudget: Number(body.budget) || 1200,
    });

    const created = await createBasketForUser({
      userId: userRow.id,
      name: String(body.name || 'Haftalık Sepet'),
      regionCode: String(body.regionCode || 'TR'),
      budget: Number(body.budget) || 0,
      currency: String(body.currency || 'TRY'),
      locationLabel: String(body.locationLabel || ''),
      itemsJson: JSON.stringify(cleanItems),
    });

    return res.status(201).json({
      id: String(created.id),
      ownerId: uid,
      name: created.name,
      regionCode: created.regionCode,
      budget: created.budget,
      currency: created.currency,
      items: cleanItems,
      status: 'active',
      createdAt: created.createdAt?.toISOString(),
    });
  } catch (err) {
    console.error('POST /api/sql/baskets error:', err);
    return res.status(500).json({ error: 'Sepet kaydedilemedi. Lütfen tekrar deneyin.' });
  }
});

app.delete('/api/sql/baskets/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const basketId = Number(req.params.id);
    if (!Number.isInteger(basketId) || basketId <= 0) {
      return res.status(400).json({ error: 'Geçersiz sepet kimliği.' });
    }
    const deleted = await deleteBasketForUid(req.user!.uid, basketId);
    if (!deleted) {
      return res.status(404).json({ error: 'Sepet bulunamadı veya silme yetkiniz yok.' });
    }
    return res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/sql/baskets/:id error:', err);
    return res.status(500).json({ error: 'Sepet silinemedi.' });
  }
});

app.get('/api/sql/price-pool', async (req, res) => {
  try {
    const regionCode = String(req.query.regionCode || 'TR');
    const rows = await listPublicPricePoolSql(regionCode);
    const allowedUnits = new Set(['kg', 'g', 'L', 'ml', 'adet', 'paket']);
    const offers = rows.map((row) => ({
      id: String(row.id),
      ownerId: row.ownerUid,
      contributorTag: row.contributorTag,
      productName: row.productName,
      platformName: row.platformName,
      price: row.price,
      packageSize: row.packageSize,
      unit: allowedUnits.has(row.unit) ? row.unit : 'adet',
      currency: row.currency,
      regionCode: row.regionCode,
      sourceUrl: row.sourceUrl || '',
      source: 'community_pool' as const,
      updatedAt: row.createdAt?.toISOString() || new Date().toISOString(),
    }));
    return res.json({ offers });
  } catch (err) {
    console.error('GET /api/sql/price-pool error:', err);
    return res.status(500).json({ error: 'Fiyat havuzu alınamadı.' });
  }
});

app.post('/api/sql/price-pool', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email || `${uid}@users.4sving.app`;
    const body = (req.body ?? {}) as {
      regionCode?: string;
      currency?: string;
      productName?: string;
      platformName?: string;
      unit?: string;
      packageSize?: number;
      price?: number;
      sourceUrl?: string;
    };

    const productName = String(body.productName || '').trim();
    const platformName = String(body.platformName || '').trim();
    const price = Number(body.price);
    const packageSize = Number(body.packageSize);

    if (!productName || !platformName || !Number.isFinite(price) || price <= 0 || !Number.isFinite(packageSize) || packageSize <= 0) {
      return res.status(400).json({ error: 'Ürün adı, market adı, geçerli paket boyutu ve fiyat gereklidir.' });
    }

    const userRow = await upsertUserRecord({
      uid,
      email,
      displayName: req.user!.name || email.split('@')[0],
      regionCode: body.regionCode || 'TR',
    });

    const created = await createPricePoolEntrySql({
      userId: userRow.id,
      contributorTag: req.user!.name || email.split('@')[0] || '4Sving Üyesi',
      regionCode: String(body.regionCode || 'TR'),
      currency: String(body.currency || 'TRY'),
      productName,
      platformName,
      unit: String(body.unit || 'adet'),
      packageSize,
      price,
      sourceUrl: String(body.sourceUrl || ''),
    });

    return res.status(201).json({
      id: String(created.id),
      ownerId: uid,
      contributorTag: created.contributorTag,
      regionCode: created.regionCode,
      currency: created.currency,
      productName: created.productName,
      platformName: created.platformName,
      unit: created.unit,
      packageSize: created.packageSize,
      price: created.price,
      sourceUrl: created.sourceUrl,
      source: 'community_pool' as const,
      updatedAt: created.createdAt?.toISOString() || new Date().toISOString(),
    });
  } catch (err) {
    console.error('POST /api/sql/price-pool error:', err);
    return res.status(500).json({ error: 'Fiyat havuzuna eklenemedi.' });
  }
});

app.delete('/api/sql/price-pool/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const entryId = Number(req.params.id);
    if (!Number.isInteger(entryId) || entryId <= 0) {
      return res.status(400).json({ error: 'Geçersiz kayıt kimliği.' });
    }
    const deleted = await deletePricePoolEntryForUid(req.user!.uid, entryId);
    if (!deleted) {
      return res.status(404).json({ error: 'Kayıt bulunamadı veya silme yetkiniz yok.' });
    }
    return res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/sql/price-pool/:id error:', err);
    return res.status(500).json({ error: 'Fiyat kaydı silinemedi.' });
  }
});

app.post('/api/prices/query', async (req, res) => {
  try {
    const body = req.body as PriceQueryRequestBody;
    const regionCode = String(body.regionCode || 'TR').slice(0, 8).toUpperCase();
    const countryName = String(body.countryName || 'Turkey').slice(0, 60);
    const currency = String(body.currency || 'TRY').slice(0, 6).toUpperCase();
    const city = String(body.city || '').slice(0, 120);
    const searchRadiusKm = Number(body.searchRadiusKm) || 5;
    const customQueryNote = String(body.customQueryNote || '').slice(0, 160);

    const platforms = Array.isArray(body.platforms)
      ? body.platforms.map((p) => String(p).trim()).filter(Boolean).slice(0, 12)
      : [];

    const items = Array.isArray(body.items)
      ? body.items
          .map((i) => ({
            name: String(i?.name || '').trim().slice(0, 80),
            quantity: Number(i?.quantity) || 1,
            unit: String(i?.unit || 'adet').trim().slice(0, 16),
          }))
          .filter((i) => i.name.length > 0)
          .slice(0, 25)
      : [];

    if (items.length === 0) {
      return res.status(400).json({ error: 'En az bir ürün girilmelidir / At least one item is required.' });
    }
    if (platforms.length === 0) {
      return res.status(400).json({ error: 'En az bir market veya platform seçilmelidir.' });
    }

    const ai = getGeminiClient();

    const itemListText = items
      .map((item, idx) => `${idx + 1}. ${item.name} (target: ${item.quantity} ${item.unit})`)
      .join('\n');

    const prompt = [
      `Find the most up-to-date retail grocery prices in ${countryName}${city ? ` near ${city} (within ~${searchRadiusKm} km)` : ''} in ${currency} across these platforms/chains: ${platforms.join(', ')}.`,
      customQueryNote ? `Additional user query context: ${customQueryNote}` : '',
      'Basket items to price-check:',
      itemListText,
      '',
      'For EACH item, search current supermarket/platform listings and provide 2 to 4 concrete price offers across the cheapest available platforms from the list above.',
      'Return ONLY a valid JSON object (no commentary before or after) with this exact shape:',
      '{',
      '  "offers": [',
      '    {',
      '      "productName": "exact item name from basket list above",',
      '      "matchedTitle": "actual product/pack label found",',
      '      "platformName": "store or platform name from the list",',
      '      "price": 129.90,',
      '      "packageSize": 1,',
      '      "unit": "kg | g | L | ml | adet | paket",',
      '      "sourceUrl": "https://... or empty string"',
      '    }',
      '  ],',
      '  "summaryNote": "1 concise sentence summarizing the best deals found today"',
      '}',
      'Rules: price and packageSize must be positive numbers in ' + currency + '. Match productName strictly to the requested basket item name.',
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a precision grocery price research engine for 4Sving. Always use Google Search to verify current real-world retail prices in the specified country and currency. Return strictly valid JSON.',
      input: prompt,
      tools: [{ type: 'google_search' }],
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const rawOutput = interaction.output_text ?? '';
    if (!rawOutput.trim()) {
      return res.status(502).json({ error: 'Fiyat sorgusu boş yanıt döndürdü. Lütfen tekrar deneyin.' });
    }

    const parsed = extractJsonBlock(rawOutput) as {
      offers?: Array<{
        productName?: string;
        matchedTitle?: string;
        platformName?: string;
        price?: number;
        packageSize?: number;
        unit?: string;
        sourceUrl?: string;
      }>;
      summaryNote?: string;
    };

    const allowedUnits = new Set(['kg', 'g', 'L', 'ml', 'adet', 'paket']);
    const validOffers = (Array.isArray(parsed?.offers) ? parsed.offers : [])
      .map((o, idx) => {
        const price = Number(o.price);
        const packageSize = Number(o.packageSize) || 1;
        const unit = allowedUnits.has(String(o.unit)) ? String(o.unit) : 'adet';
        if (!o.productName || !o.platformName || !Number.isFinite(price) || price <= 0 || packageSize <= 0) {
          return null;
        }
        return {
          id: `live_${Date.now()}_${idx}`,
          productName: String(o.productName).trim().slice(0, 80),
          matchedTitle: String(o.matchedTitle || o.productName).trim().slice(0, 100),
          platformName: String(o.platformName).trim().slice(0, 60),
          price: Math.round(price * 100) / 100,
          packageSize,
          unit,
          currency,
          regionCode,
          source: 'live_query' as const,
          sourceUrl: typeof o.sourceUrl === 'string' ? o.sourceUrl.slice(0, 300) : '',
          updatedAt: new Date().toISOString(),
        };
      })
      .filter((o): o is NonNullable<typeof o> => o !== null);

    const sourcesMap = new Map<string, { url: string; title: string }>();
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && !sourcesMap.has(ann.url)) {
                sourcesMap.set(ann.url, {
                  url: ann.url,
                  title: ann.title || ann.url,
                });
              }
            }
          }
        }
      }
    }

    return res.json({
      offers: validOffers,
      sources: Array.from(sourcesMap.values()).slice(0, 12),
      summaryNote: typeof parsed?.summaryNote === 'string' ? parsed.summaryNote : '',
      queriedAt: new Date().toISOString(),
    });
  } catch (err: unknown) {
    console.error('Price query API error:', err);
    const message = err instanceof Error ? err.message : 'Fiyat sorgusu sırasında beklenmeyen bir hata oluştu.';
    const status = message.includes('429') || message.includes('RESOURCE_EXHAUSTED') ? 429 : 500;
    return res.status(status).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`4Sving server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start 4Sving server:', err);
  process.exit(1);
});

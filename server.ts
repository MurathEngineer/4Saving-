import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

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

app.post('/api/prices/query', async (req, res) => {
  try {
    const body = req.body as PriceQueryRequestBody;
    const regionCode = String(body.regionCode || 'TR').slice(0, 8).toUpperCase();
    const countryName = String(body.countryName || 'Turkey').slice(0, 60);
    const currency = String(body.currency || 'TRY').slice(0, 6).toUpperCase();
    const city = String(body.city || '').slice(0, 80);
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
      `Find the most up-to-date retail grocery prices in ${countryName}${city ? ` (${city})` : ''} in ${currency} across these platforms/chains: ${platforms.join(', ')}.`,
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

import { BasketItem, OptimizedBasketResult, RegionConfig, UnitType } from '../types';
import { DriveAuthError } from './driveService';

export interface SpreadsheetListItem {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface SpreadsheetTabInfo {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface SpreadsheetDetails {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  tabs: SpreadsheetTabInfo[];
}

const ALLOWED_UNITS: UnitType[] = ['kg', 'g', 'L', 'ml', 'adet', 'paket'];

async function sheetsFetch(url: string, accessToken: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401 || res.status === 403) {
    throw new DriveAuthError(
      'Google Sheets oturumu sona erdi veya yetki eksik. Lütfen Google hesabınızı yeniden bağlayın.'
    );
  }
  return res;
}

function escapeSheetTitle(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

export async function listGoogleSpreadsheets(
  accessToken: string,
  searchQuery = ''
): Promise<SpreadsheetListItem[]> {
  const clauses = [
    "mimeType = 'application/vnd.google-apps.spreadsheet'",
    'trashed = false',
  ];
  const cleanSearch = searchQuery.trim().replace(/'/g, "\\'");
  if (cleanSearch) {
    clauses.push(`name contains '${cleanSearch}'`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    fields: 'files(id,name,modifiedTime,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '25',
  });

  const res = await sheetsFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Sheets listesi alınamadı (${res.status}): ${errText.slice(0, 140)}`);
  }

  const data = (await res.json()) as { files?: SpreadsheetListItem[] };
  return Array.isArray(data.files) ? data.files : [];
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetDetails> {
  const params = new URLSearchParams({
    fields:
      'spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title,gridProperties)',
  });

  const res = await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?${params.toString()}`,
    accessToken
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Tablo bilgileri okunamadı (${res.status}): ${errText.slice(0, 140)}`);
  }

  const data = (await res.json()) as {
    spreadsheetId?: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  };

  const tabs: SpreadsheetTabInfo[] = (data.sheets ?? []).map((s, idx) => ({
    sheetId: s.properties?.sheetId ?? idx,
    title: s.properties?.title || `Sayfa ${idx + 1}`,
    rowCount: s.properties?.gridProperties?.rowCount ?? 100,
    columnCount: s.properties?.gridProperties?.columnCount ?? 26,
  }));

  return {
    spreadsheetId: data.spreadsheetId || spreadsheetId,
    title: data.properties?.title || 'Google E-Tablo',
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/edit`,
    tabs,
  };
}

export async function readSheetRows(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<string[][]> {
  const range = `${escapeSheetTitle(sheetTitle)}!A1:H60`;
  const res = await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`,
    accessToken
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Sayfa verisi okunamadı (${res.status}): ${errText.slice(0, 140)}`);
  }

  const data = (await res.json()) as { values?: unknown[][] };
  if (!Array.isArray(data.values)) return [];
  return data.values.map((row) =>
    Array.isArray(row) ? row.map((cell) => String(cell ?? '').trim()) : []
  );
}

export function parseRowsIntoBasketItems(rows: string[][]): BasketItem[] {
  if (rows.length === 0) return [];
  const firstRowJoined = rows[0].join(' ').toLowerCase();
  const hasHeader =
    firstRowJoined.includes('ürün') ||
    firstRowJoined.includes('urun') ||
    firstRowJoined.includes('product') ||
    firstRowJoined.includes('miktar') ||
    firstRowJoined.includes('quantity');

  const dataRows = hasHeader ? rows.slice(1) : rows;
  const parsed: BasketItem[] = [];

  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i];
    const name = (row[0] || '').trim().slice(0, 80);
    if (!name || name.toLowerCase().startsWith('toplam')) continue;

    const rawQty = parseFloat((row[1] || '1').replace(',', '.'));
    const quantity = Number.isFinite(rawQty) && rawQty > 0 ? Math.round(rawQty * 100) / 100 : 1;

    const rawUnit = (row[2] || 'adet').trim() as UnitType;
    const unit: UnitType = ALLOWED_UNITS.includes(rawUnit) ? rawUnit : 'adet';

    const rawPriority = (row[3] || '').toLowerCase();
    const priority =
      rawPriority.includes('esnek') || rawPriority.includes('flex') ? 'flexible' : 'essential';

    parsed.push({
      id: `sheet_${Date.now()}_${i}`,
      name,
      quantity,
      unit,
      priority,
    });
  }

  return parsed.slice(0, 60);
}

function buildBasketRows(params: {
  region: RegionConfig;
  budget: number;
  locationLabel: string;
  optimized: OptimizedBasketResult;
}): (string | number)[][] {
  const { region, budget, locationLabel, optimized } = params;
  const header = [
    'Ürün',
    'Miktar',
    'Birim',
    'Öncelik',
    'En Ucuz Market',
    `Tahmini Tutar (${region.currency})`,
    'Konum',
    'Tarih',
  ];
  const dateStr = new Date().toLocaleDateString('tr-TR');
  const itemRows = optimized.allocations.map((alloc) => [
    alloc.item.name,
    alloc.adjustedQuantity,
    alloc.item.unit,
    alloc.item.priority === 'essential' ? 'Zorunlu' : 'Esnek',
    alloc.chosenOffer?.platformName || '-',
    alloc.chosenOffer ? Number(alloc.chosenOffer.estimatedCostForTarget.toFixed(2)) : 0,
    locationLabel,
    dateStr,
  ]);
  const summaryRow = [
    `TOPLAM (Bütçe: ${budget} ${region.currency})`,
    '',
    '',
    '',
    `${optimized.storeGroups.length} Market`,
    Number(optimized.totalCost.toFixed(2)),
    `Tasarruf: +${optimized.totalSavings.toFixed(2)} ${region.currency}`,
    dateStr,
  ];
  return [header, ...itemRows, summaryRow];
}

export async function createBasketSpreadsheet(
  accessToken: string,
  params: {
    title: string;
    region: RegionConfig;
    budget: number;
    locationLabel: string;
    optimized: OptimizedBasketResult;
  }
): Promise<SpreadsheetDetails> {
  const { title, region, budget, locationLabel, optimized } = params;

  const createRes = await sheetsFetch('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      properties: { title },
      sheets: [
        { properties: { title: 'Sepet Listesi' } },
        { properties: { title: 'Market Özeti' } },
      ],
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Yeni Google Sheet oluşturulamadı (${createRes.status}): ${errText.slice(0, 140)}`);
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  };

  const basketValues = buildBasketRows({ region, budget, locationLabel, optimized });
  const storeRows: (string | number)[][] = [
    ['Market / Platform', 'Ürün Sayısı', `Ara Toplam (${region.currency})`, 'Arama Konumu'],
    ...optimized.storeGroups.map((g) => [
      g.platformName,
      g.items.length,
      Number(g.subtotal.toFixed(2)),
      locationLabel,
    ]),
  ];

  const batchRes = await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: "'Sepet Listesi'!A1", values: basketValues },
          { range: "'Market Özeti'!A1", values: storeRows },
        ],
      }),
    }
  );

  if (!batchRes.ok) {
    const errText = await batchRes.text();
    throw new Error(`Tablo oluşturuldu ancak satırlar yazılamadı (${batchRes.status}): ${errText.slice(0, 120)}`);
  }

  return {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title || title,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${encodeURIComponent(created.spreadsheetId)}/edit`,
    tabs: (created.sheets ?? []).map((s, idx) => ({
      sheetId: s.properties?.sheetId ?? idx,
      title: s.properties?.title || `Sayfa ${idx + 1}`,
      rowCount: s.properties?.gridProperties?.rowCount ?? 1000,
      columnCount: s.properties?.gridProperties?.columnCount ?? 26,
    })),
  };
}

export async function overwriteSheetWithBasket(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  params: {
    region: RegionConfig;
    budget: number;
    locationLabel: string;
    optimized: OptimizedBasketResult;
  }
): Promise<void> {
  const clearRange = `${escapeSheetTitle(sheetTitle)}!A1:H200`;
  const clearRes = await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(clearRange)}:clear`,
    accessToken,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }
  );
  if (!clearRes.ok) {
    throw new Error(`Sayfa temizlenemedi (${clearRes.status}).`);
  }

  const values = buildBasketRows(params);
  const writeRange = `${escapeSheetTitle(sheetTitle)}!A1`;
  const writeRes = await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(writeRange)}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ range: writeRange, majorDimension: 'ROWS', values }),
    }
  );
  if (!writeRes.ok) {
    const errText = await writeRes.text();
    throw new Error(`Tablo güncellenemedi (${writeRes.status}): ${errText.slice(0, 140)}`);
  }
}

export async function appendBasketToSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  params: {
    region: RegionConfig;
    budget: number;
    locationLabel: string;
    optimized: OptimizedBasketResult;
  }
): Promise<void> {
  const rows = buildBasketRows(params).slice(1); // Skip header when appending
  const range = `${escapeSheetTitle(sheetTitle)}!A1`;
  const res = await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: rows }),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Satırlar eklenemedi (${res.status}): ${errText.slice(0, 140)}`);
  }
}

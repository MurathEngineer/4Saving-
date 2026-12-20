import { BasketItem, OptimizedBasketResult, RegionConfig } from '../types';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
}

export interface DriveBasketSnapshot {
  app: '4Sving';
  version: 1;
  exportedAt: string;
  regionCode: string;
  culturalEdition: string;
  currency: string;
  budget: number;
  items: BasketItem[];
  summary: {
    totalCost: number;
    totalSavings: number;
    stores: string[];
  };
}

export class DriveAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DriveAuthError';
  }
}

async function driveFetch(url: string, accessToken: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401 || res.status === 403) {
    throw new DriveAuthError('Google Drive oturumu sona erdi veya yetki eksik. Lütfen yeniden bağlanın.');
  }
  return res;
}

export async function listDriveFiles(
  accessToken: string,
  searchQuery = '',
  only4Sving = false
): Promise<DriveFileItem[]> {
  const clauses: string[] = ['trashed = false'];
  if (only4Sving) {
    clauses.push("name contains '4Sving'");
  }
  const cleanSearch = searchQuery.trim().replace(/'/g, "\\'");
  if (cleanSearch) {
    clauses.push(`name contains '${cleanSearch}'`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '25',
  });

  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Drive dosyaları listelenemedi (${res.status}): ${errText.slice(0, 140)}`);
  }

  const data = (await res.json()) as { files?: DriveFileItem[] };
  return Array.isArray(data.files) ? data.files : [];
}

function buildMultipartBody(metadata: Record<string, unknown>, content: string, mimeType: string) {
  const boundary = '4sving_drive_boundary_' + Date.now();
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    `Content-Type: ${mimeType}; charset=UTF-8`,
    '',
    content,
    `--${boundary}--`,
  ].join('\r\n');

  return { boundary, body };
}

export async function uploadBasketToDrive(
  accessToken: string,
  params: {
    fileName: string;
    format: 'json' | 'csv';
    region: RegionConfig;
    budget: number;
    items: BasketItem[];
    optimized: OptimizedBasketResult;
  }
): Promise<DriveFileItem> {
  const { fileName, format, region, budget, items, optimized } = params;

  let content = '';
  let mimeType = 'application/json';

  if (format === 'json') {
    const snapshot: DriveBasketSnapshot = {
      app: '4Sving',
      version: 1,
      exportedAt: new Date().toISOString(),
      regionCode: region.code,
      culturalEdition: region.culturalEdition,
      currency: region.currency,
      budget,
      items,
      summary: {
        totalCost: optimized.totalCost,
        totalSavings: optimized.totalSavings,
        stores: optimized.storeGroups.map((g) => g.platformName),
      },
    };
    content = JSON.stringify(snapshot, null, 2);
    mimeType = 'application/json';
  } else {
    const header = ['Ürün', 'Miktar', 'Birim', 'Öncelik', 'En Ucuz Market', `Tutar (${region.currency})`];
    const rows = optimized.allocations.map((alloc) => [
      `"${alloc.item.name.replace(/"/g, '""')}"`,
      String(alloc.adjustedQuantity),
      alloc.item.unit,
      alloc.item.priority,
      `"${(alloc.chosenOffer?.platformName || '-').replace(/"/g, '""')}"`,
      alloc.chosenOffer ? alloc.chosenOffer.estimatedCostForTarget.toFixed(2) : '0.00',
    ]);
    content = '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    mimeType = 'text/csv';
  }

  const finalName = fileName.endsWith(`.${format}`) ? fileName : `${fileName}.${format}`;
  const { boundary, body } = buildMultipartBody({ name: finalName, mimeType }, content, mimeType);

  const res = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink',
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Drive yükleme başarısız (${res.status}): ${errText.slice(0, 140)}`);
  }

  return (await res.json()) as DriveFileItem;
}

export async function updateDriveBasketFile(
  accessToken: string,
  fileId: string,
  snapshot: DriveBasketSnapshot
): Promise<DriveFileItem> {
  const res = await driveFetch(
    `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name,mimeType,modifiedTime,size,webViewLink`,
    accessToken,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify(snapshot, null, 2),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Drive dosyası güncellenemedi (${res.status}): ${errText.slice(0, 140)}`);
  }

  return (await res.json()) as DriveFileItem;
}

export async function downloadDriveBasketJson(
  accessToken: string,
  fileId: string
): Promise<DriveBasketSnapshot> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken
  );

  if (!res.ok) {
    throw new Error(`Dosya indirilemedi (${res.status}).`);
  }

  const parsed = (await res.json()) as Partial<DriveBasketSnapshot>;
  if (!parsed || !Array.isArray(parsed.items)) {
    throw new Error('Seçilen dosya geçerli bir 4Sving JSON sepet yedeği değil.');
  }

  return {
    app: '4Sving',
    version: 1,
    exportedAt: parsed.exportedAt || new Date().toISOString(),
    regionCode: parsed.regionCode || 'TR',
    culturalEdition: parsed.culturalEdition || 'Arı Fakirsen',
    currency: parsed.currency || 'TRY',
    budget: Number(parsed.budget) || 1200,
    items: parsed.items,
    summary: parsed.summary || { totalCost: 0, totalSavings: 0, stores: [] },
  };
}

export async function deleteDriveFile(accessToken: string, fileId: string): Promise<void> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    accessToken,
    { method: 'DELETE' }
  );

  if (!res.ok && res.status !== 204) {
    throw new Error(`Dosya silinemedi (${res.status}).`);
  }
}

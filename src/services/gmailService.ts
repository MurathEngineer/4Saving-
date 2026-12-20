import { OptimizedBasketResult, RegionConfig } from '../types';
import { DriveAuthError } from './driveService';

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

export interface GmailMessageDetail extends GmailMessageSummary {
  bodyText: string;
}

async function gmailFetch(url: string, accessToken: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401 || res.status === 403) {
    throw new DriveAuthError(
      'Gmail oturumu sona erdi veya izin eksik. Lütfen Google hesabınızı yeniden bağlayın.'
    );
  }
  return res;
}

function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeMimeHeaderUtf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function decodeBase64UrlUtf8(data: string): string {
  try {
    const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return '';
  }
}

interface GmailPayloadPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPayloadPart[];
  headers?: Array<{ name?: string; value?: string }>;
}

function extractHeader(headers: Array<{ name?: string; value?: string }> | undefined, name: string): string {
  if (!Array.isArray(headers)) return '';
  const target = name.toLowerCase();
  const found = headers.find((h) => (h.name || '').toLowerCase() === target);
  return found?.value || '';
}

function extractPlainTextFromPayload(payload?: GmailPayloadPart): string {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64UrlUtf8(payload.body.data);
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      const plain = extractPlainTextFromPayload(part);
      if (plain.trim()) return plain;
    }
  }
  if (payload.body?.data) {
    const raw = decodeBase64UrlUtf8(payload.body.data);
    return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return '';
}

export async function listGmailMessages(
  accessToken: string,
  query = '',
  maxResults = 12
): Promise<GmailMessageSummary[]> {
  const params = new URLSearchParams({
    maxResults: String(maxResults),
  });
  if (query.trim()) {
    params.set('q', query.trim());
  }

  const listRes = await gmailFetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    accessToken
  );

  if (!listRes.ok) {
    const errText = await listRes.text();
    throw new Error(`Gmail mesajları alınamadı (${listRes.status}): ${errText.slice(0, 140)}`);
  }

  const listData = (await listRes.json()) as {
    messages?: Array<{ id: string; threadId: string }>;
  };
  const messageRefs = Array.isArray(listData.messages) ? listData.messages.slice(0, maxResults) : [];
  if (messageRefs.length === 0) return [];

  const details = await Promise.all(
    messageRefs.map(async (ref): Promise<GmailMessageSummary | null> => {
      const msgRes = await gmailFetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        accessToken
      );
      if (!msgRes.ok) return null;
      const msg = (await msgRes.json()) as {
        id: string;
        threadId: string;
        snippet?: string;
        payload?: GmailPayloadPart;
      };
      const headers = msg.payload?.headers;
      return {
        id: msg.id,
        threadId: msg.threadId,
        subject: extractHeader(headers, 'Subject') || '(Konusuz)',
        from: extractHeader(headers, 'From') || 'Bilinmeyen Gönderen',
        date: extractHeader(headers, 'Date') || '',
        snippet: msg.snippet || '',
      };
    })
  );

  return details.filter((m): m is GmailMessageSummary => m !== null);
}

export async function getGmailMessageDetail(
  accessToken: string,
  messageId: string
): Promise<GmailMessageDetail> {
  const res = await gmailFetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`,
    accessToken
  );
  if (!res.ok) {
    throw new Error(`Mesaj içeriği okunamadı (${res.status}).`);
  }

  const msg = (await res.json()) as {
    id: string;
    threadId: string;
    snippet?: string;
    payload?: GmailPayloadPart;
  };
  const headers = msg.payload?.headers;
  const bodyText = extractPlainTextFromPayload(msg.payload) || msg.snippet || '';

  return {
    id: msg.id,
    threadId: msg.threadId,
    subject: extractHeader(headers, 'Subject') || '(Konusuz)',
    from: extractHeader(headers, 'From') || 'Bilinmeyen Gönderen',
    date: extractHeader(headers, 'Date') || '',
    snippet: msg.snippet || '',
    bodyText,
  };
}

export function formatBasketEmailBody(params: {
  region: RegionConfig;
  budget: number;
  locationLabel: string;
  optimized: OptimizedBasketResult;
  customNote?: string;
}): string {
  const { region, budget, locationLabel, optimized, customNote } = params;
  const lines: string[] = [
    `4Sving — ${region.culturalEdition} (${region.nativeCountryName}) Alışveriş Listesi`,
    `Arama Konumu: ${locationLabel}`,
    `Hedef Bütçe: ${region.currencySymbol}${budget.toFixed(2)} (${region.currency})`,
    `Optimize Toplam: ${region.currencySymbol}${optimized.totalCost.toFixed(2)} | Tasarruf: +${region.currencySymbol}${optimized.totalSavings.toFixed(2)}`,
    '',
  ];

  if (customNote?.trim()) {
    lines.push(`Not: ${customNote.trim()}`, '');
  }

  if (optimized.storeGroups.length > 0) {
    lines.push('--- MARKET BAZLI DAĞILIM ---');
    for (const group of optimized.storeGroups) {
      lines.push(
        `\n${group.platformName} (${group.items.length} ürün · ${region.currencySymbol}${group.subtotal.toFixed(2)})`
      );
      for (const alloc of group.items) {
        const cost = alloc.chosenOffer
          ? `${region.currencySymbol}${alloc.chosenOffer.estimatedCostForTarget.toFixed(2)}`
          : '-';
        lines.push(`  • ${alloc.item.name} (${alloc.adjustedQuantity} ${alloc.item.unit}) — ${cost}`);
      }
    }
  } else {
    lines.push('--- ÜRÜN LİSTESİ ---');
    for (const alloc of optimized.allocations) {
      lines.push(`  • ${alloc.item.name} (${alloc.item.quantity} ${alloc.item.unit})`);
    }
  }

  lines.push('', '4Sving ile oluşturuldu.');
  return lines.join('\n');
}

function buildRawMimeMessage(to: string, subject: string, bodyText: string): string {
  const cleanTo = to.replace(/[\r\n]/g, '').trim();
  const mime = [
    `To: ${cleanTo}`,
    `Subject: ${encodeMimeHeaderUtf8(subject.replace(/[\r\n]/g, ' ').trim())}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    bodyText,
  ].join('\r\n');

  return encodeBase64UrlUtf8(mime);
}

export async function sendBasketEmail(
  accessToken: string,
  params: { to: string; subject: string; bodyText: string }
): Promise<{ id: string }> {
  const raw = buildRawMimeMessage(params.to, params.subject, params.bodyText);
  const res = await gmailFetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw }),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`E-posta gönderilemedi (${res.status}): ${errText.slice(0, 140)}`);
  }
  return (await res.json()) as { id: string };
}

export async function createBasketEmailDraft(
  accessToken: string,
  params: { to: string; subject: string; bodyText: string }
): Promise<{ id: string }> {
  const raw = buildRawMimeMessage(params.to, params.subject, params.bodyText);
  const res = await gmailFetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/drafts',
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { raw } }),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Taslak kaydedilemedi (${res.status}): ${errText.slice(0, 140)}`);
  }
  return (await res.json()) as { id: string };
}

export async function trashGmailMessage(accessToken: string, messageId: string): Promise<void> {
  const res = await gmailFetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/trash`,
    accessToken,
    { method: 'POST' }
  );
  if (!res.ok) {
    throw new Error(`E-posta çöp kutusuna taşınamadı (${res.status}).`);
  }
}

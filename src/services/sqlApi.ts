import { authFetch } from '../firebase';
import { BasketItem, PriceOffer, SavedBasketRecord, UnitType, UserProfileData } from '../types';

export async function syncSqlProfile(defaults: {
  displayName?: string;
  regionCode: string;
  defaultBudget: number;
}): Promise<UserProfileData> {
  const res = await authFetch('/api/sql/profile/sync', {
    method: 'POST',
    body: JSON.stringify(defaults),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Profil senkronize edilemedi.');
  }
  return data as UserProfileData;
}

export async function updateSqlPreferences(updates: {
  displayName: string;
  regionCode: string;
  defaultBudget: number;
  customPlatforms: string[];
}): Promise<void> {
  const res = await authFetch('/api/sql/profile/preferences', {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || 'Tercihler güncellenemedi.');
  }
}

export async function listSqlBaskets(): Promise<SavedBasketRecord[]> {
  const res = await authFetch('/api/sql/baskets');
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Kayıtlı sepetler alınamadı.');
  }
  return Array.isArray(data.baskets) ? (data.baskets as SavedBasketRecord[]) : [];
}

export async function saveSqlBasket(basket: {
  name: string;
  regionCode: string;
  budget: number;
  currency: string;
  locationLabel?: string;
  items: BasketItem[];
}): Promise<SavedBasketRecord> {
  const res = await authFetch('/api/sql/baskets', {
    method: 'POST',
    body: JSON.stringify(basket),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Sepet kaydedilemedi.');
  }
  return data as SavedBasketRecord;
}

export async function deleteSqlBasket(basketId: string): Promise<void> {
  const res = await authFetch(`/api/sql/baskets/${encodeURIComponent(basketId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || 'Sepet silinemedi.');
  }
}

export async function listSqlPricePool(regionCode: string): Promise<PriceOffer[]> {
  const res = await fetch(
    `/api/sql/price-pool?regionCode=${encodeURIComponent(regionCode)}`
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Fiyat havuzu alınamadı.');
  }
  return Array.isArray(data.offers) ? (data.offers as PriceOffer[]) : [];
}

export async function contributeSqlPriceOffer(entry: {
  regionCode: string;
  currency: string;
  productName: string;
  platformName: string;
  unit: UnitType;
  packageSize: number;
  price: number;
  sourceUrl?: string;
}): Promise<PriceOffer> {
  const res = await authFetch('/api/sql/price-pool', {
    method: 'POST',
    body: JSON.stringify(entry),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Fiyat kaydı eklenemedi.');
  }
  return data as PriceOffer;
}

export async function deleteSqlPriceOffer(entryId: string): Promise<void> {
  const res = await authFetch(`/api/sql/price-pool/${encodeURIComponent(entryId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || 'Fiyat kaydı silinemedi.');
  }
}

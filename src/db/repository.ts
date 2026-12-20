import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { pricePoolEntries, savedBaskets, users } from './schema.ts';

export async function upsertUserRecord(params: {
  uid: string;
  email: string;
  displayName?: string;
  regionCode?: string;
  defaultBudget?: number;
}) {
  try {
    const cleanName = (params.displayName || params.email.split('@')[0] || '4Sving')
      .trim()
      .slice(0, 80);
    const cleanRegion = (params.regionCode || 'TR').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8) || 'TR';
    const cleanBudget = Math.max(0, Math.min(100000000, Number(params.defaultBudget) || 1200));

    const result = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email,
        displayName: cleanName,
        regionCode: cleanRegion,
        defaultBudget: cleanBudget,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: params.email,
          displayName: cleanName,
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Kullanıcı profili kaydedilemedi. Lütfen tekrar deneyin.', { cause: error });
  }
}

export async function updateUserPreferencesSql(params: {
  uid: string;
  displayName: string;
  regionCode: string;
  defaultBudget: number;
  customPlatforms: string[];
}) {
  try {
    const cleanPlatforms = params.customPlatforms
      .map((p) => p.trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 15);
    const result = await db
      .update(users)
      .set({
        displayName: params.displayName.trim().slice(0, 80) || '4Sving',
        regionCode: params.regionCode.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8) || 'TR',
        defaultBudget: Math.max(0, Math.min(100000000, Number(params.defaultBudget) || 0)),
        customPlatformsJson: JSON.stringify(cleanPlatforms),
        updatedAt: new Date(),
      })
      .where(eq(users.uid, params.uid))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Database user preference update failed:', error);
    throw new Error('Tercihler güncellenemedi. Lütfen tekrar deneyin.', { cause: error });
  }
}

export async function listBasketsForUid(uid: string) {
  try {
    return await db
      .select({
        id: savedBaskets.id,
        name: savedBaskets.name,
        regionCode: savedBaskets.regionCode,
        budget: savedBaskets.budget,
        currency: savedBaskets.currency,
        locationLabel: savedBaskets.locationLabel,
        itemsJson: savedBaskets.itemsJson,
        status: savedBaskets.status,
        createdAt: savedBaskets.createdAt,
      })
      .from(savedBaskets)
      .innerJoin(users, eq(savedBaskets.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(savedBaskets.createdAt))
      .limit(25);
  } catch (error) {
    console.error('Database listBaskets failed:', error);
    throw new Error('Kayıtlı sepetler alınamadı. Lütfen tekrar deneyin.', { cause: error });
  }
}

export async function createBasketForUser(params: {
  userId: number;
  name: string;
  regionCode: string;
  budget: number;
  currency: string;
  locationLabel?: string;
  itemsJson: string;
}) {
  try {
    const result = await db
      .insert(savedBaskets)
      .values({
        userId: params.userId,
        name: params.name.trim().slice(0, 80) || 'Haftalık Sepet',
        regionCode: params.regionCode.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8) || 'TR',
        budget: Math.max(0, Math.min(100000000, Number(params.budget) || 0)),
        currency: params.currency.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) || 'TRY',
        locationLabel: (params.locationLabel || '').trim().slice(0, 120),
        itemsJson: params.itemsJson,
        status: 'active',
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database createBasket failed:', error);
    throw new Error('Sepet kaydedilemedi. Lütfen tekrar deneyin.', { cause: error });
  }
}

export async function deleteBasketForUid(uid: string, basketId: number) {
  try {
    const owner = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    if (!owner[0]) return false;

    const deleted = await db
      .delete(savedBaskets)
      .where(and(eq(savedBaskets.id, basketId), eq(savedBaskets.userId, owner[0].id)))
      .returning({ id: savedBaskets.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database deleteBasket failed:', error);
    throw new Error('Sepet silinemedi. Lütfen tekrar deneyin.', { cause: error });
  }
}

export async function listPublicPricePoolSql(regionCode: string) {
  try {
    const cleanRegion = regionCode.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8) || 'TR';
    return await db
      .select({
        id: pricePoolEntries.id,
        ownerUid: users.uid,
        contributorTag: pricePoolEntries.contributorTag,
        regionCode: pricePoolEntries.regionCode,
        currency: pricePoolEntries.currency,
        productName: pricePoolEntries.productName,
        platformName: pricePoolEntries.platformName,
        unit: pricePoolEntries.unit,
        packageSize: pricePoolEntries.packageSize,
        price: pricePoolEntries.price,
        sourceUrl: pricePoolEntries.sourceUrl,
        createdAt: pricePoolEntries.createdAt,
      })
      .from(pricePoolEntries)
      .innerJoin(users, eq(pricePoolEntries.userId, users.id))
      .where(and(eq(pricePoolEntries.isPublic, true), eq(pricePoolEntries.regionCode, cleanRegion)))
      .orderBy(desc(pricePoolEntries.createdAt))
      .limit(60);
  } catch (error) {
    console.error('Database listPublicPricePool failed:', error);
    throw new Error('Fiyat havuzu verileri alınamadı. Lütfen tekrar deneyin.', { cause: error });
  }
}

export async function createPricePoolEntrySql(params: {
  userId: number;
  contributorTag: string;
  regionCode: string;
  currency: string;
  productName: string;
  platformName: string;
  unit: string;
  packageSize: number;
  price: number;
  sourceUrl?: string;
}) {
  try {
    const result = await db
      .insert(pricePoolEntries)
      .values({
        userId: params.userId,
        contributorTag: params.contributorTag.trim().slice(0, 40) || '4Sving Üyesi',
        regionCode: params.regionCode.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8) || 'TR',
        currency: params.currency.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) || 'TRY',
        productName: params.productName.trim().slice(0, 80),
        platformName: params.platformName.trim().slice(0, 60),
        unit: params.unit.trim().slice(0, 16) || 'adet',
        packageSize: Math.max(0.01, Math.min(100000, Number(params.packageSize) || 1)),
        price: Math.max(0.01, Math.min(10000000, Number(params.price) || 1)),
        sourceUrl: (params.sourceUrl || '').trim().slice(0, 300),
        isPublic: true,
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database createPricePoolEntry failed:', error);
    throw new Error('Fiyat kaydı eklenemedi. Lütfen tekrar deneyin.', { cause: error });
  }
}

export async function deletePricePoolEntryForUid(uid: string, entryId: number) {
  try {
    const owner = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    if (!owner[0]) return false;

    const deleted = await db
      .delete(pricePoolEntries)
      .where(and(eq(pricePoolEntries.id, entryId), eq(pricePoolEntries.userId, owner[0].id)))
      .returning({ id: pricePoolEntries.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database deletePricePoolEntry failed:', error);
    throw new Error('Fiyat kaydı silinemedi. Lütfen tekrar deneyin.', { cause: error });
  }
}

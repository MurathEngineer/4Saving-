import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { BasketItem, PriceOffer, SavedBasketRecord, UnitType, UserProfileData } from './types';

const app = initializeApp(firebaseConfig);
const configuredDbId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
const firestoreDatabaseId: string =
  typeof configuredDbId === 'string' && configuredDbId.length > 0
    ? configuredDbId
    : 'ai-studio-1e60d03a-ba77-4a8d-820c-888c5a3e6536';
export const db = getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/meetings.space.created',
  'https://www.googleapis.com/auth/meetings.space.readonly',
  'https://www.googleapis.com/auth/forms.body',
  'https://www.googleapis.com/auth/forms.responses.readonly',
  'https://www.googleapis.com/auth/classroom.courses.readonly',
  'https://www.googleapis.com/auth/classroom.announcements',
  'https://www.googleapis.com/auth/contacts.readonly',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/presentations',
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/chat.spaces.readonly',
  'https://www.googleapis.com/auth/chat.messages.readonly',
  'https://www.googleapis.com/auth/chat.messages.create',
] as const;

const googleProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({ prompt: 'consent select_account' });

// In-memory OAuth access token cache only (never persisted to localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let isSigningIn = false;

export function getDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
}

export function isAuthSignInInProgress(): boolean {
  return isSigningIn;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Bu işlem için Google hesabınızla giriş yapmanız gerekiyor.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGoogle(): Promise<{ user: User; accessToken: string | null }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedDriveAccessToken = credential?.accessToken ?? null;
    return { user: result.user, accessToken: cachedDriveAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutAccount(): Promise<void> {
  cachedDriveAccessToken = null;
  await signOut(auth);
}

// Defensive sanitizers matching firebase-blueprint.json verbatim
const SAFE_ID_REGEX = /[^a-zA-Z0-9_\-]/g;
const ALLOWED_UNITS: UnitType[] = ['kg', 'g', 'L', 'ml', 'adet', 'paket'];

function sanitizeId(raw: string): string {
  const clean = raw.replace(SAFE_ID_REGEX, '_').slice(0, 128);
  return clean.length > 0 ? clean : `id_${Date.now()}`;
}

function sanitizeRegionCode(code: string): string {
  const clean = code.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8);
  return clean.length >= 2 ? clean : 'TR';
}

function sanitizeCurrency(curr: string): string {
  const clean = curr.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);
  return clean.length >= 3 ? clean : 'TRY';
}

export async function ensureUserProfile(
  user: User,
  defaults: { regionCode: string; defaultBudget: number }
): Promise<UserProfileData> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: user.uid,
        displayName: String(data.displayName || user.displayName || '4Sving Kullanıcısı'),
        regionCode: String(data.regionCode || defaults.regionCode),
        defaultBudget: Number(data.defaultBudget ?? defaults.defaultBudget),
        customPlatforms: Array.isArray(data.customPlatforms) ? data.customPlatforms.map(String) : [],
      };
    }

    const displayName = (user.displayName || user.email?.split('@')[0] || '4Sving Kullanıcısı')
      .trim()
      .slice(0, 80);
    const regionCode = sanitizeRegionCode(defaults.regionCode);
    const defaultBudget = Math.max(0, Math.min(100000000, Number(defaults.defaultBudget) || 1200));

    await setDoc(ref, {
      uid: user.uid,
      displayName,
      regionCode,
      defaultBudget,
      customPlatforms: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      uid: user.uid,
      displayName,
      regionCode,
      defaultBudget,
      customPlatforms: [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: { displayName: string; regionCode: string; defaultBudget: number; customPlatforms: string[] }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const cleanPlatforms = updates.customPlatforms
      .map((p) => p.trim().slice(0, 60))
      .filter((p) => p.length > 0)
      .slice(0, 15);
    await updateDoc(doc(db, 'users', uid), {
      displayName: updates.displayName.trim().slice(0, 80) || '4Sving',
      regionCode: sanitizeRegionCode(updates.regionCode),
      defaultBudget: Math.max(0, Math.min(100000000, Number(updates.defaultBudget) || 0)),
      customPlatforms: cleanPlatforms,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadUserBaskets(uid: string): Promise<SavedBasketRecord[]> {
  const path = `users/${uid}/baskets`;
  try {
    const q = query(
      collection(db, 'users', uid, 'baskets'),
      where('ownerId', '==', uid),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        name: String(data.name),
        regionCode: String(data.regionCode),
        budget: Number(data.budget) || 0,
        currency: String(data.currency || 'TRY'),
        items: Array.isArray(data.items) ? (data.items as BasketItem[]) : [],
        status: data.status === 'completed' ? 'completed' : 'active',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserBasket(
  uid: string,
  basket: { name: string; regionCode: string; budget: number; currency: string; items: BasketItem[] }
): Promise<SavedBasketRecord> {
  const basketId = sanitizeId(`basket_${Date.now()}`);
  const path = `users/${uid}/baskets/${basketId}`;
  try {
    const cleanItems = basket.items.slice(0, 60).map((item) => ({
      id: sanitizeId(item.id),
      name: item.name.trim().slice(0, 80),
      quantity: Math.max(0.05, Number(item.quantity) || 1),
      unit: ALLOWED_UNITS.includes(item.unit) ? item.unit : 'adet',
      priority: item.priority === 'flexible' ? 'flexible' : 'essential',
    }));

    const payload = {
      ownerId: uid,
      name: basket.name.trim().slice(0, 80) || 'Haftalık Sepet',
      regionCode: sanitizeRegionCode(basket.regionCode),
      budget: Math.max(0, Math.min(100000000, Number(basket.budget) || 0)),
      currency: sanitizeCurrency(basket.currency),
      items: cleanItems,
      status: 'active' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'users', uid, 'baskets', basketId), payload);

    return {
      id: basketId,
      ownerId: uid,
      name: payload.name,
      regionCode: payload.regionCode,
      budget: payload.budget,
      currency: payload.currency,
      items: cleanItems as BasketItem[],
      status: 'active',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteUserBasket(uid: string, basketId: string): Promise<void> {
  const cleanId = sanitizeId(basketId);
  const path = `users/${uid}/baskets/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'baskets', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadCommunityPricePool(regionCode: string): Promise<PriceOffer[]> {
  const path = 'pricePool';
  try {
    const q = query(
      collection(db, 'pricePool'),
      where('isPublic', '==', true),
      where('regionCode', '==', sanitizeRegionCode(regionCode)),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const rawUnit = String(data.unit) as UnitType;
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        contributorTag: String(data.contributorTag || 'Topluluk'),
        productName: String(data.productName || ''),
        platformName: String(data.platformName || ''),
        price: Number(data.price) || 0,
        packageSize: Number(data.packageSize) || 1,
        unit: ALLOWED_UNITS.includes(rawUnit) ? rawUnit : 'adet',
        currency: String(data.currency || 'TRY'),
        regionCode: String(data.regionCode || regionCode),
        sourceUrl: typeof data.sourceUrl === 'string' ? data.sourceUrl : '',
        source: 'community_pool' as const,
        updatedAt:
          data.updatedAt && typeof data.updatedAt.toDate === 'function'
            ? data.updatedAt.toDate().toISOString()
            : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function contributePriceToPool(
  user: User,
  entry: {
    regionCode: string;
    currency: string;
    productName: string;
    platformName: string;
    unit: UnitType;
    packageSize: number;
    price: number;
    sourceUrl?: string;
  }
): Promise<PriceOffer> {
  const entryId = sanitizeId(`pool_${user.uid.slice(0, 8)}_${Date.now()}`);
  const path = `pricePool/${entryId}`;
  try {
    const contributorTag = (user.displayName || '4Sving Üyesi').trim().slice(0, 40) || '4Sving Üyesi';
    const unit: UnitType = ALLOWED_UNITS.includes(entry.unit) ? entry.unit : 'adet';
    const packageSize = Math.max(0.01, Math.min(100000, Number(entry.packageSize) || 1));
    const price = Math.max(0.01, Math.min(10000000, Number(entry.price) || 1));
    const productName = entry.productName.trim().slice(0, 80);
    const platformName = entry.platformName.trim().slice(0, 60);
    const regionCode = sanitizeRegionCode(entry.regionCode);
    const currency = sanitizeCurrency(entry.currency);
    const sourceUrl = (entry.sourceUrl || '').trim().slice(0, 300);

    const payload: Record<string, unknown> = {
      ownerId: user.uid,
      contributorTag,
      regionCode,
      currency,
      productName,
      platformName,
      unit,
      packageSize,
      price,
      isPublic: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (sourceUrl) {
      payload.sourceUrl = sourceUrl;
    }

    await setDoc(doc(db, 'pricePool', entryId), payload);

    return {
      id: entryId,
      ownerId: user.uid,
      contributorTag,
      regionCode,
      currency,
      productName,
      platformName,
      unit,
      packageSize,
      price,
      sourceUrl,
      source: 'community_pool',
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCommunityPriceEntry(entryId: string): Promise<void> {
  const cleanId = sanitizeId(entryId);
  const path = `pricePool/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'pricePool', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export type KeepNoteColor = 'amber' | 'emerald' | 'sky' | 'rose' | 'slate';

export interface KeepNoteRecord {
  id: string;
  ownerId: string;
  title: string;
  body: string;
  color: KeepNoteColor;
  pinned: boolean;
  updatedAt: string;
}

const ALLOWED_NOTE_COLORS: KeepNoteColor[] = ['amber', 'emerald', 'sky', 'rose', 'slate'];

export async function loadUserKeepNotes(uid: string): Promise<KeepNoteRecord[]> {
  const path = `users/${uid}/keepNotes`;
  try {
    const q = query(
      collection(db, 'users', uid, 'keepNotes'),
      where('ownerId', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const rawColor = String(data.color || 'amber') as KeepNoteColor;
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          title: String(data.title || 'Adsız Not'),
          body: String(data.body || ''),
          color: ALLOWED_NOTE_COLORS.includes(rawColor) ? rawColor : 'amber',
          pinned: Boolean(data.pinned),
          updatedAt:
            data.updatedAt && typeof data.updatedAt.toDate === 'function'
              ? data.updatedAt.toDate().toISOString()
              : new Date().toISOString(),
        };
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createUserKeepNote(
  user: User,
  input: { title: string; body: string; color: KeepNoteColor; regionCode: string; budget: number }
): Promise<KeepNoteRecord> {
  await ensureUserProfile(user, { regionCode: input.regionCode, defaultBudget: input.budget });
  const noteId = sanitizeId(`note_${Date.now()}`);
  const path = `users/${user.uid}/keepNotes/${noteId}`;
  try {
    const title = input.title.trim().slice(0, 120) || '4Sving Alışveriş Notu';
    const body = input.body.trim().slice(0, 2000);
    const color: KeepNoteColor = ALLOWED_NOTE_COLORS.includes(input.color) ? input.color : 'amber';

    await setDoc(doc(db, 'users', user.uid, 'keepNotes', noteId), {
      ownerId: user.uid,
      title,
      body,
      color,
      pinned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id: noteId,
      ownerId: user.uid,
      title,
      body,
      color,
      pinned: false,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleUserKeepNotePin(
  uid: string,
  noteId: string,
  pinned: boolean
): Promise<void> {
  const cleanId = sanitizeId(noteId);
  const path = `users/${uid}/keepNotes/${cleanId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'keepNotes', cleanId), {
      pinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserKeepNote(uid: string, noteId: string): Promise<void> {
  const cleanId = sanitizeId(noteId);
  const path = `users/${uid}/keepNotes/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'keepNotes', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  Database,
  FolderOpen,
  Globe2,
  LogIn,
  LogOut,
  MapPin,
  ShoppingBasket,
  Smartphone,
} from 'lucide-react';
import { GLOBAL_REGIONS, getRegionByCode } from './data/regions';
import {
  auth,
  clearDriveAccessToken,
  getDriveAccessToken,
  isAuthSignInInProgress,
  signInWithGoogle,
  signOutAccount,
} from './firebase';
import {
  contributeSqlPriceOffer,
  deleteSqlBasket,
  deleteSqlPriceOffer,
  listSqlBaskets,
  listSqlPricePool,
  saveSqlBasket,
  syncSqlProfile,
  updateSqlPreferences,
} from './services/sqlApi';
import {
  BasketItem,
  GroundedSource,
  OptimizationMode,
  PriceOffer,
  SavedBasketRecord,
  UnitType,
} from './types';
import { optimizeBasket } from './utils/optimizer';
import { BasketBuilder } from './components/BasketBuilder';
import { PricePoolPanel } from './components/PricePoolPanel';
import { RouteMapPanel } from './components/RouteMapPanel';
import { DrivePanel } from './components/DrivePanel';
import { LocationPickerModal } from './components/LocationPickerModal';
import { OfflineIndicator, PlayStoreModal, PWAInstallButton } from './components/PWAControls';

type ActiveTab = 'basket' | 'pool' | 'route' | 'drive';

const STORAGE_KEY_PREFIX = '4sving_state_v1_';
const LOCATION_STORAGE_KEY = '4sving_location_v1';

interface SavedLocationPreference {
  regionCode: string;
  lat: number;
  lng: number;
  label: string;
  radiusKm: number;
}

function readSavedLocation(): SavedLocationPreference | null {
  try {
    const raw = localStorage.getItem(LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedLocationPreference>;
    if (
      typeof parsed.lat === 'number' &&
      typeof parsed.lng === 'number' &&
      typeof parsed.label === 'string' &&
      parsed.label.trim().length > 0
    ) {
      return {
        regionCode: typeof parsed.regionCode === 'string' ? parsed.regionCode : 'TR',
        lat: parsed.lat,
        lng: parsed.lng,
        label: parsed.label,
        radiusKm: typeof parsed.radiusKm === 'number' ? parsed.radiusKm : 5,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export default function App() {
  const [regionCode, setRegionCode] = useState<string>(() => {
    return localStorage.getItem('4sving_region') || 'TR';
  });
  const region = useMemo(() => getRegionByCode(regionCode), [regionCode]);

  const [activeTab, setActiveTab] = useState<ActiveTab>('basket');
  const [playStoreModalOpen, setPlayStoreModalOpen] = useState(false);

  // Google Maps Demo Key Quota Banner State
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  // Firebase Auth & Cloud State
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [driveAccessToken, setDriveAccessToken] = useState<string | null>(() =>
    getDriveAccessToken()
  );
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [savedBaskets, setSavedBaskets] = useState<SavedBasketRecord[]>([]);
  const [savingBasket, setSavingBasket] = useState(false);
  const [communityOffers, setCommunityOffers] = useState<PriceOffer[]>([]);
  const [submittingOffer, setSubmittingOffer] = useState(false);

  // Basket & Platform State (per region)
  const [items, setItems] = useState<BasketItem[]>(() => region.starterBasket);
  const [budget, setBudget] = useState<number>(() => region.defaultBudget);
  const [mode, setMode] = useState<OptimizationMode>('multi_store');
  const [maxStores, setMaxStores] = useState<number>(3);
  const [customPlatforms, setCustomPlatforms] = useState<string[]>([]);
  const [activePlatforms, setActivePlatforms] = useState<string[]>(() => region.platforms);
  const [customQueryNote, setCustomQueryNote] = useState<string>('');

  // Live Multi-Platform Query State
  const [liveOffers, setLiveOffers] = useState<PriceOffer[]>([]);
  const [groundedSources, setGroundedSources] = useState<GroundedSource[]>([]);
  const [queryLoading, setQueryLoading] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [querySummaryNote, setQuerySummaryNote] = useState('');
  const [lastQueriedAt, setLastQueriedAt] = useState<string | null>(null);

  // User Location State for Price Search & Google Maps Routing (prompts on first launch)
  const initialSavedLoc = useMemo(() => readSavedLocation(), []);
  const [locationConfirmed, setLocationConfirmed] = useState<boolean>(() => Boolean(initialSavedLoc));
  const [locationModalOpen, setLocationModalOpen] = useState<boolean>(() => !initialSavedLoc);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number }>(
    () =>
      initialSavedLoc && initialSavedLoc.regionCode === region.code
        ? { lat: initialSavedLoc.lat, lng: initialSavedLoc.lng }
        : region.defaultCenter
  );
  const [locationLabel, setLocationLabel] = useState<string>(
    () =>
      initialSavedLoc && initialSavedLoc.regionCode === region.code
        ? initialSavedLoc.label
        : region.defaultCity
  );
  const [searchRadiusKm, setSearchRadiusKm] = useState<number>(
    () => initialSavedLoc?.radiusKm ?? 5
  );

  // Listen for Google Maps Demo Key quota events
  useEffect(() => {
    const handler = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Subscribe to Firebase Auth state & clear in-memory Drive token on sign-out
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (!u) {
        clearDriveAccessToken();
        setDriveAccessToken(null);
      } else if (!isAuthSignInInProgress()) {
        setDriveAccessToken(getDriveAccessToken());
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Hydrate region-specific basket & location when country changes
  useEffect(() => {
    localStorage.setItem('4sving_region', region.code);
    const cachedRaw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${region.code}`);
    if (cachedRaw) {
      try {
        const parsed = JSON.parse(cachedRaw) as {
          items?: BasketItem[];
          budget?: number;
          customPlatforms?: string[];
        };
        setItems(Array.isArray(parsed.items) && parsed.items.length > 0 ? parsed.items : region.starterBasket);
        setBudget(typeof parsed.budget === 'number' ? parsed.budget : region.defaultBudget);
        const restoredCustom = Array.isArray(parsed.customPlatforms) ? parsed.customPlatforms : [];
        setCustomPlatforms(restoredCustom);
        setActivePlatforms([...region.platforms, ...restoredCustom]);
      } catch {
        setItems(region.starterBasket);
        setBudget(region.defaultBudget);
        setCustomPlatforms([]);
        setActivePlatforms(region.platforms);
      }
    } else {
      setItems(region.starterBasket);
      setBudget(region.defaultBudget);
      setCustomPlatforms([]);
      setActivePlatforms(region.platforms);
    }
    const savedLoc = readSavedLocation();
    if (savedLoc && savedLoc.regionCode === region.code) {
      setUserLocation({ lat: savedLoc.lat, lng: savedLoc.lng });
      setLocationLabel(savedLoc.label);
      setSearchRadiusKm(savedLoc.radiusKm);
    } else {
      setUserLocation(region.defaultCenter);
      setLocationLabel(region.defaultCity);
    }
    setLiveOffers([]);
    setGroundedSources([]);
    setQuerySummaryNote('');
    setQueryError(null);
  }, [region]);

  // Persist local draft for offline PWA resilience
  useEffect(() => {
    try {
      localStorage.setItem(
        `${STORAGE_KEY_PREFIX}${region.code}`,
        JSON.stringify({ items, budget, customPlatforms })
      );
    } catch {
      // Ignore quota errors in private browsing
    }
  }, [region.code, items, budget, customPlatforms]);

  // Load public regional community price pool from Cloud SQL
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const pool = await listSqlPricePool(region.code);
        if (!cancelled) {
          setCommunityOffers(pool);
        }
      } catch (err) {
        console.error('Failed to load community price pool:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [region.code]);

  // Load authenticated user profile & saved baskets from Cloud SQL
  const userId = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !userId || !user) {
      setSavedBaskets([]);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const profile = await syncSqlProfile({
          displayName: user.displayName || user.email?.split('@')[0] || '4Sving Kullanıcısı',
          regionCode: region.code,
          defaultBudget: region.defaultBudget,
        });
        if (cancelled) return;
        if (profile.customPlatforms.length > 0) {
          setCustomPlatforms((prev) =>
            Array.from(new Set([...prev, ...profile.customPlatforms]))
          );
          setActivePlatforms((prev) =>
            Array.from(new Set([...prev, ...profile.customPlatforms]))
          );
        }

        const baskets = await listSqlBaskets();
        if (cancelled) return;
        setSavedBaskets(baskets);
      } catch (err) {
        console.error('Failed to sync account data:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, userId, region.code, region.defaultBudget]);

  // Combine General Baseline Pool + Firestore Community Pool + Live Multi-Platform Query Results
  const allPlatforms = useMemo(
    () => Array.from(new Set([...region.platforms, ...customPlatforms])),
    [region.platforms, customPlatforms]
  );

  const combinedOffers = useMemo<PriceOffer[]>(() => {
    const baseline: PriceOffer[] = region.baselinePool.map((o, idx) => ({
      ...o,
      id: `base_${region.code}_${idx}`,
      updatedAt: '2026-12-19T00:00:00.000Z',
    }));
    // Order: live queries first, then community pool, then general baseline pool
    return [...liveOffers, ...communityOffers, ...baseline];
  }, [liveOffers, communityOffers, region.baselinePool, region.code]);

  const optimized = useMemo(
    () =>
      optimizeBasket({
        items,
        offers: combinedOffers,
        budget,
        mode,
        maxStores,
        activePlatforms,
      }),
    [items, combinedOffers, budget, mode, maxStores, activePlatforms]
  );

  const handleSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const result = await signInWithGoogle();
      setUser(result.user);
      setDriveAccessToken(result.accessToken);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google hesabı ile giriş yapılamadı.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutAccount();
    setDriveAccessToken(null);
    setSavedBaskets([]);
  };

  const handleAddCustomPlatform = (platform: string) => {
    if (allPlatforms.some((p) => p.toLowerCase() === platform.toLowerCase())) return;
    const nextCustom = [...customPlatforms, platform].slice(0, 15);
    setCustomPlatforms(nextCustom);
    setActivePlatforms((prev) => Array.from(new Set([...prev, platform])));

    if (user) {
      void updateSqlPreferences({
        displayName: user.displayName || '4Sving',
        regionCode: region.code,
        defaultBudget: budget,
        customPlatforms: nextCustom,
      }).catch((err) => console.error('Could not save custom platform:', err));
    }
  };

  const handleTogglePlatform = (platform: string) => {
    setActivePlatforms((prev) =>
      prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform]
    );
  };

  const handleRunLiveQuery = async () => {
    if (items.length === 0 || activePlatforms.length === 0) return;
    setQueryLoading(true);
    setQueryError(null);
    try {
      const response = await fetch('/api/prices/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          regionCode: region.code,
          countryName: region.countryName,
          culturalEdition: region.culturalEdition,
          currency: region.currency,
          city: locationLabel,
          searchRadiusKm,
          platforms: activePlatforms,
          customQueryNote,
          items: items.map((i) => ({
            name: i.name,
            quantity: i.quantity,
            unit: i.unit,
          })),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Fiyat sorgusu başarısız oldu.');
      }

      if (Array.isArray(data.offers)) {
        setLiveOffers(data.offers as PriceOffer[]);
      }
      if (Array.isArray(data.sources)) {
        setGroundedSources(data.sources as GroundedSource[]);
      }
      setQuerySummaryNote(data.summaryNote || `${data.offers?.length || 0} güncel fiyat bulundu.`);
      setLastQueriedAt(data.queriedAt || new Date().toISOString());
    } catch (err) {
      setQueryError(
        err instanceof Error ? err.message : 'Canlı fiyat sorgusu sırasında hata oluştu.'
      );
    } finally {
      setQueryLoading(false);
    }
  };

  const handleSaveBasket = async (name: string) => {
    if (!user) return;
    setSavingBasket(true);
    try {
      const created = await saveSqlBasket({
        name,
        regionCode: region.code,
        budget,
        currency: region.currency,
        locationLabel,
        items,
      });
      setSavedBaskets((prev) => [created, ...prev]);
    } catch (err) {
      console.error('Failed to save basket:', err);
    } finally {
      setSavingBasket(false);
    }
  };

  const handleDeleteBasket = async (basketId: string) => {
    if (!user) return;
    try {
      await deleteSqlBasket(basketId);
      setSavedBaskets((prev) => prev.filter((b) => b.id !== basketId));
    } catch (err) {
      console.error('Failed to delete basket:', err);
    }
  };

  const handleContributeOffer = async (entry: {
    productName: string;
    platformName: string;
    price: number;
    packageSize: number;
    unit: UnitType;
    sourceUrl?: string;
  }) => {
    if (!user) return;
    setSubmittingOffer(true);
    try {
      const created = await contributeSqlPriceOffer({
        regionCode: region.code,
        currency: region.currency,
        ...entry,
      });
      setCommunityOffers((prev) => [created, ...prev]);
      if (!allPlatforms.some((p) => p.toLowerCase() === entry.platformName.toLowerCase())) {
        handleAddCustomPlatform(entry.platformName);
      }
    } finally {
      setSubmittingOffer(false);
    }
  };

  const handleDeleteOffer = async (entryId: string) => {
    try {
      await deleteSqlPriceOffer(entryId);
      setCommunityOffers((prev) => prev.filter((o) => o.id !== entryId));
    } catch (err) {
      console.error('Failed to delete pool entry:', err);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#141619] pb-20 md:pb-0">
      {/* Demo Key Quota Banner (Google Maps Platform Compliance) */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Top Bar: Clean 3-Zone Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('basket')}
            className="text-xl font-extrabold font-display tracking-tight text-[#141619] whitespace-nowrap shrink-0 flex items-center gap-2.5"
          >
            <img
              src="/src/assets/images/app_icon_4sving_1797752753893.jpg"
              alt="4Sving"
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-lg object-cover"
            />
            <span>4Sving</span>
          </button>

          {/* Zone 2: 4 Clean Single-Line Navigation Links (Desktop) */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setActiveTab('basket')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                activeTab === 'basket'
                  ? 'text-[#141619] border-[#141619] font-semibold'
                  : 'border-transparent hover:text-[#141619]'
              }`}
            >
              Sepet
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pool')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                activeTab === 'pool'
                  ? 'text-[#141619] border-[#141619] font-semibold'
                  : 'border-transparent hover:text-[#141619]'
              }`}
            >
              Fiyat Havuzu
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('route')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                activeTab === 'route'
                  ? 'text-[#141619] border-[#141619] font-semibold'
                  : 'border-transparent hover:text-[#141619]'
              }`}
            >
              Harita Rotası
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('drive')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                activeTab === 'drive'
                  ? 'text-[#141619] border-[#141619] font-semibold'
                  : 'border-transparent hover:text-[#141619]'
              }`}
            >
              Workspace
            </button>
            <button
              type="button"
              onClick={() => setPlayStoreModalOpen(true)}
              className="whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:text-[#141619] transition-colors"
            >
              Mağazalar
            </button>
          </nav>

          {/* Zone 3: Single Primary Account Action */}
          <div className="shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#141619] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <span className="max-w-[110px] truncate">{user.displayName || 'Hesabım'}</span>
                <LogOut className="w-3.5 h-3.5 text-slate-500" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#141619] text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <LogIn className="w-3.5 h-3.5 text-amber-400" />
                Giriş Yap
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {authError && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {authError}
          </div>
        )}

        {/* Regional Cultural Edition Hero Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 font-medium">
                <span>4Sving Yerel Sürüm</span>
                <span aria-hidden="true">·</span>
                <span>{region.nativeCountryName} ({region.currency})</span>
                <span aria-hidden="true">·</span>
                <span>{allPlatforms.length} Platform</span>
              </div>

              <h1 className="text-3xl sm:text-4xl font-extrabold font-display tracking-tight text-[#141619] leading-tight">
                {region.culturalEdition}
              </h1>

              <p className="text-sm sm:text-base text-slate-600 max-w-2xl leading-relaxed">
                {region.culturalSubtitle}
              </p>
            </div>

            {/* Cultural Region Switcher, Active Search Location & Install Action */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Globe2 className="w-4 h-4 text-amber-600 shrink-0" />
                  <label htmlFor="region-switcher" className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                    Ülke:
                  </label>
                  <select
                    id="region-switcher"
                    value={region.code}
                    onChange={(e) => setRegionCode(e.target.value)}
                    className="h-10 px-3 text-xs font-bold text-[#141619] bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
                  >
                    {GLOBAL_REGIONS.map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.nativeCountryName} — {r.culturalEdition} ({r.currencySymbol})
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => setLocationModalOpen(true)}
                  className="inline-flex items-center gap-2 h-10 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-semibold text-emerald-950 transition-colors max-w-full"
                  title="Arama konumunu haritadan değiştir"
                >
                  <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span className="truncate max-w-[170px] sm:max-w-[230px]">{locationLabel}</span>
                  <span className="text-emerald-700 font-mono-num shrink-0">· {searchRadiusKm} km</span>
                </button>
              </div>

              <PWAInstallButton onOpenPlayStoreGuide={() => setPlayStoreModalOpen(true)} />
            </div>
          </div>

          {/* Editorial Grocery Visual Anchor */}
          <div className="lg:col-span-4 relative rounded-2xl overflow-hidden border border-slate-200 min-h-[210px] bg-slate-100">
            <img
              src="/src/assets/images/hero_market_basket_1797752756196.jpg"
              alt="4Sving taze market sepeti"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover lg:h-full"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent flex flex-col justify-end p-5">
              <p className="text-xs font-medium text-amber-300">
                {region.nativeCountryName} · {region.culturalEdition}
              </p>
              <p className="text-base font-bold text-white mt-0.5 leading-snug">
                Kg, litre ve adet bazlı en uygun sepet + Google Haritalar rotası
              </p>
            </div>
          </div>
        </section>

        {/* Full-Width 4-Column KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <div className="text-xs text-slate-500">Hedef Bütçe</div>
            <div className="text-2xl font-bold font-mono-num text-[#141619] mt-1">
              {region.currencySymbol}
              {budget.toFixed(0)}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">{region.currency} limiti</div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <div className="text-xs text-slate-500">Optimize Sepet</div>
            <div
              className={`text-2xl font-bold font-mono-num mt-1 ${
                optimized.isWithinBudget ? 'text-[#141619]' : 'text-rose-700'
              }`}
            >
              {region.currencySymbol}
              {optimized.totalCost.toFixed(2)}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {optimized.isWithinBudget ? 'Bütçe içinde' : 'Bütçe sınırını aşıyor'}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <div className="text-xs text-slate-500">Net Tasarruf</div>
            <div className="text-2xl font-bold font-mono-num text-emerald-700 mt-1">
              +{region.currencySymbol}
              {optimized.totalSavings.toFixed(2)}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">Piyasa ortalamasına göre</div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <div className="text-xs text-slate-500">Planlanan Durak</div>
            <div className="text-2xl font-bold font-mono-num text-[#141619] mt-1">
              {optimized.storeGroups.length} Market
            </div>
            <div className="text-xs text-slate-500 mt-0.5 truncate">
              {optimized.storeGroups.map((g) => g.platformName).join(', ') || 'Seçim bekleniyor'}
            </div>
          </div>
        </section>

        {/* Active Workspace View */}
        {activeTab === 'basket' && (
          <BasketBuilder
            region={region}
            locationLabel={locationLabel}
            searchRadiusKm={searchRadiusKm}
            items={items}
            budget={budget}
            mode={mode}
            maxStores={maxStores}
            allPlatforms={allPlatforms}
            activePlatforms={activePlatforms}
            customQueryNote={customQueryNote}
            optimized={optimized}
            queryLoading={queryLoading}
            queryError={queryError}
            querySummaryNote={querySummaryNote}
            lastQueriedAt={lastQueriedAt}
            isSignedIn={!!user}
            savedBaskets={savedBaskets}
            savingBasket={savingBasket}
            onBudgetChange={setBudget}
            onModeChange={setMode}
            onMaxStoresChange={setMaxStores}
            onTogglePlatform={handleTogglePlatform}
            onAddCustomPlatform={handleAddCustomPlatform}
            onCustomQueryNoteChange={setCustomQueryNote}
            onAddItem={(newItem) =>
              setItems((prev) => [...prev, { ...newItem, id: `item_${Date.now()}` }])
            }
            onUpdateItem={(id, patch) =>
              setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)))
            }
            onRemoveItem={(id) => setItems((prev) => prev.filter((it) => it.id !== id))}
            onRunLiveQuery={() => void handleRunLiveQuery()}
            onSaveBasket={(name) => void handleSaveBasket(name)}
            onLoadBasket={(b) => {
              if (b.regionCode !== region.code) {
                setRegionCode(b.regionCode);
              }
              setItems(b.items);
              setBudget(b.budget);
            }}
            onDeleteBasket={(id) => void handleDeleteBasket(id)}
            onGoToRoute={() => setActiveTab('route')}
            onOpenLocationPicker={() => setLocationModalOpen(true)}
          />
        )}

        {activeTab === 'pool' && (
          <PricePoolPanel
            region={region}
            allPlatforms={allPlatforms}
            optimized={optimized}
            poolOffers={combinedOffers}
            groundedSources={groundedSources}
            currentUserId={userId}
            submittingOffer={submittingOffer}
            onContributeOffer={handleContributeOffer}
            onDeleteOffer={handleDeleteOffer}
            onSignInRequest={() => void handleSignIn()}
          />
        )}

        {activeTab === 'route' && (
          <RouteMapPanel
            region={region}
            storeGroups={optimized.storeGroups}
            userLocation={userLocation}
            locationLabel={locationLabel}
            searchRadiusKm={searchRadiusKm}
            onUserLocationChange={(loc, label) => {
              setUserLocation(loc);
              setLocationLabel(label);
              setLocationConfirmed(true);
              try {
                localStorage.setItem(
                  LOCATION_STORAGE_KEY,
                  JSON.stringify({
                    regionCode: region.code,
                    lat: loc.lat,
                    lng: loc.lng,
                    label,
                    radiusKm: searchRadiusKm,
                  })
                );
              } catch {
                // Ignore storage quota errors
              }
            }}
            onOpenLocationPicker={() => setLocationModalOpen(true)}
          />
        )}

        {activeTab === 'drive' && (
          <DrivePanel
            accessToken={driveAccessToken}
            userEmail={user?.email || ''}
            isSigningIn={isSigningIn}
            region={region}
            budget={budget}
            locationLabel={locationLabel}
            items={items}
            optimized={optimized}
            onConnectDrive={handleSignIn}
            onTokenExpired={() => {
              clearDriveAccessToken();
              setDriveAccessToken(null);
            }}
            onImportSnapshot={(snapshot) => {
              if (snapshot.regionCode && snapshot.regionCode !== region.code) {
                setRegionCode(snapshot.regionCode);
              }
              setItems(snapshot.items);
              setBudget(snapshot.budget);
              setActiveTab('basket');
            }}
            onImportBasketItems={(importedItems) => {
              setItems(importedItems);
              setActiveTab('basket');
            }}
          />
        )}
      </main>

      {/* Clean Quiet Footer */}
      <footer className="hidden md:block border-t border-slate-200 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            4Sving · {region.nativeCountryName} ({region.culturalEdition}) · Çoklu Platform Fiyat ve Rota Planlayıcı
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setPlayStoreModalOpen(true)}
              className="hover:text-[#141619] transition-colors"
            >
              Google Play · App Store · AppGallery
            </button>
            <a
              href="https://cloud.google.com/maps-platform/terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#141619] transition-colors"
            >
              Google Maps Hizmet Şartları
            </a>
          </div>
        </div>
      </footer>

      {/* Mobile Thumb-Zone Bottom Tab Bar (<= 15% aggregate sticky height with compact 56px top bar) */}
      <nav
        aria-label="Mobil navigasyon"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-5 h-16">
          <button
            type="button"
            onClick={() => setActiveTab('basket')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] ${
              activeTab === 'basket' ? 'text-[#141619] font-bold' : 'text-slate-500'
            }`}
          >
            <ShoppingBasket className={`w-5 h-5 ${activeTab === 'basket' ? 'text-amber-600' : ''}`} />
            <span className="text-[10px] leading-none">Sepet</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('pool')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] ${
              activeTab === 'pool' ? 'text-[#141619] font-bold' : 'text-slate-500'
            }`}
          >
            <Database className={`w-5 h-5 ${activeTab === 'pool' ? 'text-amber-600' : ''}`} />
            <span className="text-[10px] leading-none">Havuz</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('route')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] ${
              activeTab === 'route' ? 'text-[#141619] font-bold' : 'text-slate-500'
            }`}
          >
            <MapPin className={`w-5 h-5 ${activeTab === 'route' ? 'text-emerald-600' : ''}`} />
            <span className="text-[10px] leading-none">Rota</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('drive')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] ${
              activeTab === 'drive' ? 'text-[#141619] font-bold' : 'text-slate-500'
            }`}
          >
            <FolderOpen className={`w-5 h-5 ${activeTab === 'drive' ? 'text-emerald-600' : ''}`} />
            <span className="text-[10px] leading-none">Google</span>
          </button>
          <button
            type="button"
            onClick={() => setPlayStoreModalOpen(true)}
            className="flex flex-col items-center justify-center gap-1 min-h-[44px] text-slate-500"
          >
            <Smartphone className="w-5 h-5" />
            <span className="text-[10px] leading-none">Mağaza</span>
          </button>
        </div>
      </nav>

      <OfflineIndicator />
      <PlayStoreModal open={playStoreModalOpen} onClose={() => setPlayStoreModalOpen(false)} />
      <LocationPickerModal
        open={locationModalOpen}
        isFirstRun={!locationConfirmed}
        region={region}
        initialLocation={userLocation}
        initialLabel={locationLabel}
        initialRadiusKm={searchRadiusKm}
        onRegionChange={(nextRegionCode) => setRegionCode(nextRegionCode)}
        onConfirm={({ location, label, radiusKm }) => {
          setUserLocation(location);
          setLocationLabel(label);
          setSearchRadiusKm(radiusKm);
          setLocationConfirmed(true);
          setLocationModalOpen(false);
          try {
            localStorage.setItem(
              LOCATION_STORAGE_KEY,
              JSON.stringify({
                regionCode: region.code,
                lat: location.lat,
                lng: location.lng,
                label,
                radiusKm,
              })
            );
          } catch {
            // Ignore storage errors
          }
        }}
        onClose={() => {
          setLocationConfirmed(true);
          setLocationModalOpen(false);
          try {
            localStorage.setItem(
              LOCATION_STORAGE_KEY,
              JSON.stringify({
                regionCode: region.code,
                lat: userLocation.lat,
                lng: userLocation.lng,
                label: locationLabel,
                radiusKm: searchRadiusKm,
              })
            );
          } catch {
            // Ignore storage errors
          }
        }}
      />
    </div>
  );
}

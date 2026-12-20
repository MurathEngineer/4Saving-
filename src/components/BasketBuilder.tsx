import React, { useState } from 'react';
import {
  BookmarkPlus,
  Check,
  FolderOpen,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  BasketItem,
  ItemPriority,
  OptimizationMode,
  OptimizedBasketResult,
  RegionConfig,
  SavedBasketRecord,
  UnitType,
} from '../types';

const UNITS: UnitType[] = ['kg', 'g', 'L', 'ml', 'adet', 'paket'];

interface BasketBuilderProps {
  region: RegionConfig;
  locationLabel: string;
  searchRadiusKm: number;
  items: BasketItem[];
  budget: number;
  mode: OptimizationMode;
  maxStores: number;
  allPlatforms: string[];
  activePlatforms: string[];
  customQueryNote: string;
  optimized: OptimizedBasketResult;
  queryLoading: boolean;
  queryError: string | null;
  querySummaryNote: string;
  lastQueriedAt: string | null;
  isSignedIn: boolean;
  savedBaskets: SavedBasketRecord[];
  savingBasket: boolean;
  onBudgetChange: (budget: number) => void;
  onModeChange: (mode: OptimizationMode) => void;
  onMaxStoresChange: (maxStores: number) => void;
  onTogglePlatform: (platform: string) => void;
  onAddCustomPlatform: (platform: string) => void;
  onCustomQueryNoteChange: (note: string) => void;
  onAddItem: (item: Omit<BasketItem, 'id'>) => void;
  onUpdateItem: (id: string, patch: Partial<BasketItem>) => void;
  onRemoveItem: (id: string) => void;
  onRunLiveQuery: () => void;
  onSaveBasket: (name: string) => void;
  onLoadBasket: (basket: SavedBasketRecord) => void;
  onDeleteBasket: (basketId: string) => void;
  onGoToRoute: () => void;
  onOpenLocationPicker: () => void;
}

export const BasketBuilder: React.FC<BasketBuilderProps> = ({
  region,
  locationLabel,
  searchRadiusKm,
  items,
  budget,
  mode,
  maxStores,
  allPlatforms,
  activePlatforms,
  customQueryNote,
  optimized,
  queryLoading,
  queryError,
  querySummaryNote,
  lastQueriedAt,
  isSignedIn,
  savedBaskets,
  savingBasket,
  onBudgetChange,
  onModeChange,
  onMaxStoresChange,
  onTogglePlatform,
  onAddCustomPlatform,
  onCustomQueryNoteChange,
  onAddItem,
  onUpdateItem,
  onRemoveItem,
  onRunLiveQuery,
  onSaveBasket,
  onLoadBasket,
  onDeleteBasket,
  onGoToRoute,
  onOpenLocationPicker,
}) => {
  const [newName, setNewName] = useState('');
  const [newQty, setNewQty] = useState('1');
  const [newUnit, setNewUnit] = useState<UnitType>('kg');
  const [newPriority, setNewPriority] = useState<ItemPriority>('essential');
  const [customPlatformInput, setCustomPlatformInput] = useState('');
  const [basketTitle, setBasketTitle] = useState('');
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newName.trim();
    const qty = parseFloat(newQty);
    if (!cleaned || !Number.isFinite(qty) || qty <= 0) return;
    onAddItem({
      name: cleaned.slice(0, 80),
      quantity: Math.round(qty * 100) / 100,
      unit: newUnit,
      priority: newPriority,
    });
    setNewName('');
    setNewQty('1');
  };

  const handleAddPlatformSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customPlatformInput.trim().slice(0, 60);
    if (!clean) return;
    onAddCustomPlatform(clean);
    setCustomPlatformInput('');
  };

  const handleSaveBasketSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const title = basketTitle.trim() || `${region.culturalEdition} Sepeti`;
    onSaveBasket(title);
    setBasketTitle('');
  };

  const budgetUsagePct = budget > 0 ? Math.min(100, Math.round((optimized.totalCost / budget) * 100)) : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 7 Columns: Budget Controls, Platforms & Basket Items */}
      <div className="lg:col-span-7 space-y-5">
        {/* Budget & Optimization Strategy Card */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#141619]">Bütçe & Sıralama Motoru</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Hedef bütçeni ve maksimum market durağını belirle, 4Sving en ucuz sepeti hesaplasın.
              </p>
            </div>
            <button
              type="button"
              onClick={onRunLiveQuery}
              disabled={queryLoading || items.length === 0}
              className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#141619] text-sm font-bold transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {queryLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              {queryLoading ? 'Fiyatlar Sorgulanıyor...' : 'Canlı Fiyat Sorgula'}
            </button>
          </div>

          {/* Active Search Location Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#F7F8FA] border border-slate-200">
            <div className="flex items-center gap-2 min-w-0 text-xs">
              <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="text-slate-500 shrink-0">Arama Konumu:</span>
              <span className="font-bold text-[#141619] truncate">{locationLabel}</span>
              <span className="text-slate-400 font-mono-num shrink-0">({searchRadiusKm} km)</span>
            </div>
            <button
              type="button"
              onClick={onOpenLocationPicker}
              className="text-xs font-semibold text-amber-800 hover:text-[#141619] underline decoration-dotted whitespace-nowrap shrink-0"
            >
              Haritadan Seç / Değiştir
            </button>
          </div>

          {/* Budget Input + Progress Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div>
              <label
                htmlFor="budget-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Toplam Bütçe Limiti ({region.currency})
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-mono-num font-bold text-slate-500">
                  {region.currencySymbol}
                </span>
                <input
                  id="budget-input"
                  type="number"
                  min={0}
                  step="any"
                  value={budget}
                  onChange={(e) => onBudgetChange(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-11 pl-9 pr-3 text-base font-mono-num font-bold text-[#141619] bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="max-stores-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Maksimum Market Durağı
              </label>
              <select
                id="max-stores-select"
                value={maxStores}
                onChange={(e) => onMaxStoresChange(Number(e.target.value))}
                disabled={mode === 'single_store'}
                className="w-full h-11 px-3 text-sm font-semibold text-[#141619] bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619] disabled:opacity-50"
              >
                <option value={1}>1 Market (Tek Durak)</option>
                <option value={2}>En fazla 2 Market</option>
                <option value={3}>En fazla 3 Market (Önerilen)</option>
                <option value={4}>En fazla 4 Market</option>
                <option value={0}>Sınırsız (En Ucuz Her Ürün)</option>
              </select>
            </div>
          </div>

          {/* Budget Utilization Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600">
                Bütçe Kullanımı:{' '}
                <strong className="font-mono-num text-[#141619]">{budgetUsagePct}%</strong>
              </span>
              <span
                className={`font-mono-num font-semibold ${
                  optimized.isWithinBudget ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {optimized.isWithinBudget
                  ? `Kalan: ${region.currencySymbol}${optimized.remainingBudget.toFixed(2)}`
                  : `Aşım: ${region.currencySymbol}${Math.abs(optimized.remainingBudget).toFixed(2)}`}
              </span>
            </div>
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  optimized.isWithinBudget ? 'bg-emerald-600' : 'bg-rose-600'
                }`}
                style={{ width: `${budgetUsagePct}%` }}
              />
            </div>
          </div>

          {/* Optimization Mode Segmented Control */}
          <div className="pt-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
              <span>Optimizasyon Modu</span>
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
              {(
                [
                  { id: 'multi_store', label: 'Çoklu Market' },
                  { id: 'strict_budget', label: 'Bütçe Kilidi' },
                  { id: 'single_store', label: 'Tek Market' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onModeChange(opt.id)}
                  className={`py-2 px-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap truncate ${
                    mode === opt.id
                      ? 'bg-white text-[#141619] shadow-xs'
                      : 'text-slate-600 hover:text-[#141619]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {mode === 'strict_budget' && optimized.trimmedCount > 0 && (
              <p className="text-xs text-amber-800 mt-2">
                Bütçe kilidi aktif: {optimized.trimmedCount} esnek ürün bütçeye sığacak şekilde
                otomatik ölçeklendi veya beklemeye alındı.
              </p>
            )}
          </div>

          {/* Live Query Status / Error */}
          {queryError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {queryError}
            </div>
          )}
          {querySummaryNote && !queryError && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              {querySummaryNote}
              {lastQueriedAt && (
                <span className="text-emerald-700 ml-2 font-mono-num">
                  · {new Date(lastQueriedAt).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </div>
          )}
        </section>

        {/* Platforms & Custom Query Sources */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#141619]">Sorgulanacak Platformlar</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {region.nativeCountryName} genel havuzu + kendi eklediğin yerel market veya online platformlar
              </p>
            </div>
            <span className="text-xs font-mono-num text-slate-500 whitespace-nowrap">
              {activePlatforms.length}/{allPlatforms.length} aktif
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {allPlatforms.map((platform) => {
              const active = activePlatforms.includes(platform);
              return (
                <button
                  key={platform}
                  type="button"
                  onClick={() => onTogglePlatform(platform)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap min-h-[38px] ${
                    active
                      ? 'bg-[#141619] text-white border-[#141619]'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  {active && <Check className="w-3.5 h-3.5 text-amber-400" />}
                  {platform}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <form onSubmit={handleAddPlatformSubmit} className="flex gap-2">
              <input
                type="text"
                value={customPlatformInput}
                onChange={(e) => setCustomPlatformInput(e.target.value)}
                placeholder="Özel market/platform ekle (örn: Çağrı, Getir)"
                className="flex-1 min-w-0 h-10 px-3 text-xs bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
              />
              <button
                type="submit"
                className="h-10 px-3.5 rounded-xl border border-slate-300 text-xs font-semibold text-[#141619] hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                Ekle
              </button>
            </form>

            <input
              type="text"
              value={customQueryNote}
              onChange={(e) => onCustomQueryNoteChange(e.target.value)}
              placeholder="Özel sorgu filtresi (örn: sadece aktüel indirim / organik)"
              className="h-10 px-3 text-xs bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
            />
          </div>
        </section>

        {/* Basket Items Manager */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#141619]">Sepet Listesi (Kg / Litre / Adet)</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {items.length} kalem ürün · Miktar ve öncelikleri anlık değiştir
              </p>
            </div>

            {isSignedIn && (
              <button
                type="button"
                onClick={() => setShowSavedDrawer((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-[#141619] px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Kayıtlı Sepetler ({savedBaskets.length})
              </button>
            )}
          </div>

          {/* Saved Baskets Drawer */}
          {isSignedIn && showSavedDrawer && (
            <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-slate-200 space-y-3">
              <form onSubmit={handleSaveBasketSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={basketTitle}
                  onChange={(e) => setBasketTitle(e.target.value)}
                  placeholder="Bu sepete isim ver (örn: Haftalık Mutfak)"
                  className="flex-1 min-w-0 h-10 px-3 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#141619]"
                />
                <button
                  type="submit"
                  disabled={savingBasket || items.length === 0}
                  className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-[#141619] text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap disabled:opacity-50"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  {savingBasket ? 'Kaydediliyor...' : 'Buluta Kaydet'}
                </button>
              </form>

              {savedBaskets.length === 0 ? (
                <p className="text-xs text-slate-500">Henüz kayıtlı sepetiniz yok.</p>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {savedBaskets.map((b) => (
                    <li key={b.id} className="py-2 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          onLoadBasket(b);
                          setShowSavedDrawer(false);
                        }}
                        className="text-left min-w-0 flex-1 hover:underline"
                      >
                        <div className="text-xs font-semibold text-[#141619] truncate">{b.name}</div>
                        <div className="text-[11px] text-slate-500 font-mono-num">
                          {b.items.length} ürün · Bütçe: {b.budget} {b.currency} · {b.regionCode}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteBasket(b.id)}
                        className="p-2 text-slate-400 hover:text-rose-600 transition-colors"
                        aria-label="Sepeti Sil"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Add New Basket Item Form */}
          <form onSubmit={handleAddSubmit} className="grid grid-cols-12 gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ürün adı (örn: Zeytinyağı, Nohut, Pirinç)"
              className="col-span-12 sm:col-span-5 h-11 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
            />
            <input
              type="number"
              step="any"
              min="0.05"
              value={newQty}
              onChange={(e) => setNewQty(e.target.value)}
              className="col-span-4 sm:col-span-2 h-11 px-2.5 text-sm font-mono-num bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
              aria-label="Miktar"
            />
            <select
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value as UnitType)}
              className="col-span-4 sm:col-span-2 h-11 px-2 text-xs font-semibold bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
              aria-label="Birim"
            >
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
            <select
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value as ItemPriority)}
              className="col-span-4 sm:col-span-2 h-11 px-2 text-xs font-semibold bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
              aria-label="Öncelik"
            >
              <option value="essential">Zorunlu</option>
              <option value="flexible">Esnek</option>
            </select>
            <button
              type="submit"
              className="col-span-12 sm:col-span-1 h-11 rounded-xl bg-[#141619] hover:bg-slate-800 text-white flex items-center justify-center transition-colors"
              aria-label="Ürün Ekle"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          {/* Basket Items List */}
          {items.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Sepetiniz boş. Yukarıdan kg, litre veya adet belirterek ürün ekleyin.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {optimized.allocations.map((alloc) => {
                const { item, chosenOffer, included, adjustedQuantity, trimmedReason } = alloc;
                return (
                  <div
                    key={item.id}
                    className={`py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      !included ? 'opacity-55' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-[#141619] truncate">
                          {item.name}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateItem(item.id, {
                              priority: item.priority === 'essential' ? 'flexible' : 'essential',
                            })
                          }
                          className="text-[11px] text-slate-500 hover:text-[#141619] underline decoration-dotted whitespace-nowrap shrink-0"
                        >
                          {item.priority === 'essential' ? 'Zorunlu' : 'Esnek'}
                        </button>
                      </div>

                      <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {chosenOffer ? (
                          <>
                            <span className="font-semibold text-emerald-700">
                              {chosenOffer.platformName}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num">
                              {region.currencySymbol}
                              {chosenOffer.comparableUnitPrice.toFixed(2)}/{chosenOffer.comparableUnitLabel}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {chosenOffer.source === 'live_query'
                                ? 'Canlı Sorgu'
                                : chosenOffer.source === 'community_pool'
                                  ? 'Topluluk Havuzu'
                                  : 'Genel Havuz'}
                            </span>
                          </>
                        ) : (
                          <span className="text-amber-700">
                            Fiyat eşleşmedi — &ldquo;Canlı Fiyat Sorgula&rdquo;ya basın veya havuza ekleyin
                          </span>
                        )}
                      </div>

                      {trimmedReason && (
                        <p className="text-[11px] text-amber-800 mt-1">{trimmedReason}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="number"
                        step="any"
                        min="0.05"
                        value={item.quantity}
                        onChange={(e) =>
                          onUpdateItem(item.id, {
                            quantity: Math.max(0.05, Number(e.target.value) || 0.05),
                          })
                        }
                        className="w-16 h-9 px-2 text-xs font-mono-num text-center bg-[#F7F8FA] border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-[#141619]"
                        aria-label={`${item.name} miktar`}
                      />
                      <select
                        value={item.unit}
                        onChange={(e) => onUpdateItem(item.id, { unit: e.target.value as UnitType })}
                        className="h-9 px-1.5 text-xs font-semibold bg-[#F7F8FA] border border-slate-200 rounded-lg focus:bg-white focus:outline-none"
                        aria-label={`${item.name} birim`}
                      >
                        {UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>

                      <div className="w-24 text-right font-mono-num">
                        {included && chosenOffer ? (
                          <div className="text-sm font-bold text-[#141619]">
                            {region.currencySymbol}
                            {chosenOffer.estimatedCostForTarget.toFixed(2)}
                          </div>
                        ) : (
                          <div className="text-xs text-slate-400">—</div>
                        )}
                        {adjustedQuantity !== item.quantity && included && (
                          <div className="text-[10px] text-amber-700">
                            {adjustedQuantity} {item.unit}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.id)}
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                        aria-label={`${item.name} sil`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Right 5 Columns: Store-by-Store Split & Route Launch */}
      <aside className="lg:col-span-5 space-y-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#141619]">Market Bazlı Dağılım</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Hangi marketten ne alınacak, kuruş kuruş net liste
              </p>
            </div>
            <span className="text-xs font-mono-num text-emerald-700 font-semibold whitespace-nowrap">
              {optimized.storeGroups.length} durak
            </span>
          </div>

          {optimized.storeGroups.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              Henüz eşleşen market yok. Ürün ekleyin veya canlı fiyat sorgulayın.
            </div>
          ) : (
            <div className="space-y-4">
              {optimized.storeGroups.map((group) => (
                <div
                  key={group.platformName}
                  className="pt-3.5 border-t border-slate-100 first:border-t-0 first:pt-0"
                >
                  <div className="flex items-baseline justify-between gap-2 mb-2">
                    <span className="text-sm font-bold text-[#141619]">{group.platformName}</span>
                    <span className="text-sm font-mono-num font-bold text-emerald-700">
                      {region.currencySymbol}
                      {group.subtotal.toFixed(2)}
                    </span>
                  </div>
                  <ul className="space-y-1.5">
                    {group.items.map((alloc) => (
                      <li
                        key={alloc.item.id}
                        className="flex items-baseline justify-between gap-2 text-xs text-slate-600"
                      >
                        <span className="truncate">
                          {alloc.item.name}{' '}
                          <span className="font-mono-num text-slate-400">
                            ({alloc.adjustedQuantity} {alloc.item.unit})
                          </span>
                        </span>
                        <span className="font-mono-num text-[#141619] shrink-0">
                          {region.currencySymbol}
                          {alloc.chosenOffer?.estimatedCostForTarget.toFixed(2)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 space-y-2">
            <div className="flex items-baseline justify-between text-xs text-slate-500">
              <span>Ortalama Piyasa Tutarı</span>
              <span className="font-mono-num line-through">
                {region.currencySymbol}
                {optimized.averageMarketCost.toFixed(2)}
              </span>
            </div>
            <div className="flex items-baseline justify-between text-base font-bold text-[#141619]">
              <span>4Sving Optimize Toplam</span>
              <span className="font-mono-num">
                {region.currencySymbol}
                {optimized.totalCost.toFixed(2)}
              </span>
            </div>
            {optimized.totalSavings > 0 && (
              <div className="flex items-baseline justify-between text-xs font-semibold text-emerald-700">
                <span>Net Cep Tasarrufu</span>
                <span className="font-mono-num">
                  +{region.currencySymbol}
                  {optimized.totalSavings.toFixed(2)}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onGoToRoute}
            disabled={optimized.storeGroups.length === 0}
            className="w-full h-12 rounded-xl bg-[#141619] hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <MapPin className="w-4 h-4 text-amber-400" />
            Google Haritalar&apos;da Rotayı Çiz ({optimized.storeGroups.length} Durak)
          </button>
        </div>
      </aside>
    </div>
  );
};

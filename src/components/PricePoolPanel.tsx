import React, { useState } from 'react';
import { ExternalLink, PlusCircle, Trash2, Search } from 'lucide-react';
import {
  GroundedSource,
  OptimizedBasketResult,
  PriceOffer,
  RegionConfig,
  UnitType,
} from '../types';

const UNITS: UnitType[] = ['kg', 'g', 'L', 'ml', 'adet', 'paket'];

interface PricePoolPanelProps {
  region: RegionConfig;
  allPlatforms: string[];
  optimized: OptimizedBasketResult;
  poolOffers: PriceOffer[];
  groundedSources: GroundedSource[];
  currentUserId: string | null;
  submittingOffer: boolean;
  onContributeOffer: (entry: {
    productName: string;
    platformName: string;
    price: number;
    packageSize: number;
    unit: UnitType;
    sourceUrl?: string;
  }) => Promise<void>;
  onDeleteOffer: (entryId: string) => Promise<void>;
  onSignInRequest: () => void;
}

export const PricePoolPanel: React.FC<PricePoolPanelProps> = ({
  region,
  allPlatforms,
  optimized,
  poolOffers,
  groundedSources,
  currentUserId,
  submittingOffer,
  onContributeOffer,
  onDeleteOffer,
  onSignInRequest,
}) => {
  const [filterText, setFilterText] = useState('');
  const [productName, setProductName] = useState('');
  const [platformName, setPlatformName] = useState(allPlatforms[0] || 'BİM');
  const [price, setPrice] = useState('');
  const [packageSize, setPackageSize] = useState('1');
  const [unit, setUnit] = useState<UnitType>('kg');
  const [sourceUrl, setSourceUrl] = useState('');
  const [formFeedback, setFormFeedback] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormFeedback(null);
    const numPrice = parseFloat(price);
    const numSize = parseFloat(packageSize);
    if (!productName.trim() || !Number.isFinite(numPrice) || numPrice <= 0 || !Number.isFinite(numSize) || numSize <= 0) {
      setFormFeedback('Geçerli ürün adı, fiyat ve gramaj/miktar girin.');
      return;
    }
    try {
      await onContributeOffer({
        productName: productName.trim(),
        platformName: platformName.trim() || allPlatforms[0] || 'Market',
        price: numPrice,
        packageSize: numSize,
        unit,
        sourceUrl: sourceUrl.trim(),
      });
      setProductName('');
      setPrice('');
      setSourceUrl('');
      setFormFeedback('Fiyat ortak 4Sving havuzuna eklendi ve sepet sıralamasına yansıtıldı.');
    } catch (err) {
      setFormFeedback(err instanceof Error ? err.message : 'Fiyat kaydedilemedi.');
    }
  };

  const filteredPool = poolOffers
    .filter((o) => {
      if (!filterText.trim()) return true;
      const q = filterText.toLowerCase();
      return (
        o.productName.toLowerCase().includes(q) ||
        o.platformName.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => a.price / (a.packageSize || 1) - b.price / (b.packageSize || 1));

  return (
    <div className="space-y-6">
      {/* Section 1: Basket Product-by-Product Ranked Price Matrix */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="text-lg font-bold text-[#141619]">
            Sepet Ürünleri · Güncel Platform Sıralaması
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Her ürün için kg / litre / adet birim fiyatına göre en ucuzdan pahalıya sıralı karşılaştırma
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {optimized.allocations.map((alloc) => (
            <div key={alloc.item.id} className="py-4 first:pt-1 last:pb-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
                <h3 className="text-sm font-bold text-[#141619]">
                  {alloc.item.name}{' '}
                  <span className="font-mono-num font-normal text-xs text-slate-500">
                    ({alloc.item.quantity} {alloc.item.unit})
                  </span>
                </h3>
                {alloc.itemSavings > 0 && (
                  <span className="text-xs font-mono-num font-semibold text-emerald-700">
                    Ortalama farkı: -{region.currencySymbol}
                    {alloc.itemSavings.toFixed(2)}
                  </span>
                )}
              </div>

              {alloc.allOffers.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Bu ürün için henüz kayıtlı teklif yok. Canlı fiyat sorgulayın veya aşağıdan ekleyin.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                        <th className="py-1.5 pr-3 font-medium">Sıra / Platform</th>
                        <th className="py-1.5 px-3 font-medium">Paket</th>
                        <th className="py-1.5 px-3 font-medium text-right">Birim Fiyat</th>
                        <th className="py-1.5 pl-3 font-medium text-right">Sepet Maliyeti</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {alloc.allOffers.map((offer, idx) => (
                        <tr
                          key={offer.id}
                          className={idx === 0 ? 'bg-emerald-50/50 font-semibold' : ''}
                        >
                          <td className="py-2 pr-3 text-[#141619] whitespace-nowrap">
                            <span className="font-mono-num text-slate-400 mr-2">#{idx + 1}</span>
                            {offer.platformName}
                            <span className="text-[11px] font-normal text-slate-500 ml-2">
                              {offer.source === 'live_query'
                                ? 'Canlı'
                                : offer.source === 'community_pool'
                                  ? 'Topluluk'
                                  : 'Havuz'}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-mono-num text-slate-600 whitespace-nowrap">
                            {offer.packageSize} {offer.unit} ({region.currencySymbol}
                            {offer.price.toFixed(2)})
                          </td>
                          <td className="py-2 px-3 font-mono-num text-right text-slate-700 whitespace-nowrap">
                            {region.currencySymbol}
                            {offer.comparableUnitPrice.toFixed(2)}/{offer.comparableUnitLabel}
                          </td>
                          <td
                            className={`py-2 pl-3 font-mono-num text-right whitespace-nowrap ${
                              idx === 0 ? 'text-emerald-700 font-bold' : 'text-[#141619]'
                            }`}
                          >
                            {region.currencySymbol}
                            {offer.estimatedCostForTarget.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: Grounded Search Citations (if live query was run) */}
      {groundedSources.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#141619]">Canlı Sorgu Web Kaynakları</h3>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {groundedSources.map((src) => (
              <li key={src.url}>
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 hover:border-slate-400 text-xs text-slate-700 hover:text-[#141619] transition-colors"
                >
                  <span className="truncate">{src.title}</span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Section 3: Community & Personal Price Pool Contribution + Explorer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-base font-bold text-[#141619]">Havuza Güncel Raf Fiyatı Ekle</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Markette gördüğün güncel fiyatı kendi hesabınla 4Sving {region.culturalEdition} havuzuna ekle.
            </p>
          </div>

          {!currentUserId ? (
            <div className="p-4 rounded-xl bg-[#F7F8FA] border border-slate-200 space-y-3">
              <p className="text-xs text-slate-600 leading-relaxed">
                Ortak fiyat havuzuna katkıda bulunmak ve kişisel sepetlerini tüm cihazlarda
                senkronize etmek için Google hesabınla giriş yap.
              </p>
              <button
                type="button"
                onClick={onSignInRequest}
                className="w-full h-11 rounded-xl bg-[#141619] text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
              >
                Google ile Giriş Yap
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ürün Adı</label>
                <input
                  type="text"
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="Örn: Tam Yağlı Süt"
                  required
                  className="w-full h-10 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Market / Platform
                </label>
                <input
                  type="text"
                  list="region-platforms-list"
                  value={platformName}
                  onChange={(e) => setPlatformName(e.target.value)}
                  required
                  className="w-full h-10 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
                />
                <datalist id="region-platforms-list">
                  {allPlatforms.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Fiyat ({region.currencySymbol})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    required
                    className="w-full h-10 px-2.5 text-sm font-mono-num bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Miktar</label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    value={packageSize}
                    onChange={(e) => setPackageSize(e.target.value)}
                    required
                    className="w-full h-10 px-2.5 text-sm font-mono-num bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Birim</label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as UnitType)}
                    className="w-full h-10 px-2 text-xs font-semibold bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ürün Linki (İsteğe Bağlı)
                </label>
                <input
                  type="url"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full h-10 px-3 text-xs bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
                />
              </div>

              {formFeedback && (
                <p className="text-xs text-emerald-700 font-medium">{formFeedback}</p>
              )}

              <button
                type="submit"
                disabled={submittingOffer}
                className="w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#141619] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                <PlusCircle className="w-4 h-4" />
                {submittingOffer ? 'Ekleniyor...' : 'Havuza Kaydet'}
              </button>
            </form>
          )}
        </section>

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#141619]">
                {region.nativeCountryName} Aktif Fiyat Havuzu
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {filteredPool.length} kayıtlı fiyat (Genel + Topluluk + Canlı Sorgu)
              </p>
            </div>
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Ürün veya market filtrele..."
                className="w-full h-9 pl-8 pr-3 text-xs bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
              />
            </div>
          </div>

          <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100">
            {filteredPool.map((offer) => (
              <div key={offer.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#141619] truncate">
                    {offer.productName}
                  </div>
                  <div className="text-xs text-slate-500 flex items-center gap-1.5">
                    <span className="font-medium text-slate-700">{offer.platformName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">
                      {offer.packageSize} {offer.unit}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {offer.source === 'live_query'
                        ? 'Canlı Sorgu'
                        : offer.source === 'community_pool'
                          ? offer.contributorTag || 'Topluluk'
                          : 'Genel Havuz'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-mono-num font-bold text-[#141619]">
                    {region.currencySymbol}
                    {offer.price.toFixed(2)}
                  </span>
                  {offer.source === 'community_pool' &&
                    currentUserId &&
                    offer.ownerId === currentUserId && (
                      <button
                        type="button"
                        onClick={() => void onDeleteOffer(offer.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors"
                        aria-label="Fiyat kaydını sil"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

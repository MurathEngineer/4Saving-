import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  FilePlus2,
  FileSpreadsheet,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Table2,
} from 'lucide-react';
import { DriveAuthError } from '../services/driveService';
import {
  appendBasketToSheet,
  createBasketSpreadsheet,
  getSpreadsheetMetadata,
  listGoogleSpreadsheets,
  overwriteSheetWithBasket,
  parseRowsIntoBasketItems,
  readSheetRows,
  SpreadsheetDetails,
  SpreadsheetListItem,
} from '../services/sheetsService';
import { BasketItem, OptimizedBasketResult, RegionConfig } from '../types';

interface SheetsSectionProps {
  accessToken: string;
  region: RegionConfig;
  budget: number;
  locationLabel: string;
  items: BasketItem[];
  optimized: OptimizedBasketResult;
  onTokenExpired: () => void;
  onImportBasketItems: (items: BasketItem[]) => void;
}

type PendingSheetMutation =
  | { type: 'overwrite'; spreadsheetId: string; spreadsheetTitle: string; sheetTitle: string }
  | { type: 'append'; spreadsheetId: string; spreadsheetTitle: string; sheetTitle: string }
  | null;

export const SheetsSection: React.FC<SheetsSectionProps> = ({
  accessToken,
  region,
  budget,
  locationLabel,
  items,
  optimized,
  onTokenExpired,
  onImportBasketItems,
}) => {
  const [sheets, setSheets] = useState<SpreadsheetListItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [newSheetTitle, setNewSheetTitle] = useState(
    () => `4Sving ${region.culturalEdition} (${new Date().toISOString().slice(0, 10)})`
  );
  const [creating, setCreating] = useState(false);

  const [selectedDetails, setSelectedDetails] = useState<SpreadsheetDetails | null>(null);
  const [activeTabTitle, setActiveTabTitle] = useState<string>('');
  const [previewRows, setPreviewRows] = useState<string[][]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const [pendingMutation, setPendingMutation] = useState<PendingSheetMutation>(null);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchSpreadsheets = useCallback(async () => {
    setLoadingList(true);
    setError(null);
    try {
      const list = await listGoogleSpreadsheets(accessToken, searchQuery);
      setSheets(list);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onTokenExpired();
      }
      setError(err instanceof Error ? err.message : 'Google Sheets dosyaları alınamadı.');
    } finally {
      setLoadingList(false);
    }
  }, [accessToken, searchQuery, onTokenExpired]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchSpreadsheets();
    }, 220);
    return () => window.clearTimeout(timer);
  }, [fetchSpreadsheets]);

  const loadTabRows = useCallback(
    async (spreadsheetId: string, tabTitle: string) => {
      setLoadingPreview(true);
      setError(null);
      try {
        const rows = await readSheetRows(accessToken, spreadsheetId, tabTitle);
        setPreviewRows(rows);
      } catch (err) {
        if (err instanceof DriveAuthError) {
          onTokenExpired();
        }
        setError(err instanceof Error ? err.message : 'Sekme verileri okunamadı.');
        setPreviewRows([]);
      } finally {
        setLoadingPreview(false);
      }
    },
    [accessToken, onTokenExpired]
  );

  const handleOpenSpreadsheet = async (item: SpreadsheetListItem) => {
    setLoadingPreview(true);
    setError(null);
    setNotice(null);
    try {
      const details = await getSpreadsheetMetadata(accessToken, item.id);
      setSelectedDetails(details);
      const firstTab = details.tabs[0]?.title || '';
      setActiveTabTitle(firstTab);
      if (firstTab) {
        await loadTabRows(details.spreadsheetId, firstTab);
      } else {
        setPreviewRows([]);
        setLoadingPreview(false);
      }
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onTokenExpired();
      }
      setError(err instanceof Error ? err.message : 'E-Tablo açılamadı.');
      setLoadingPreview(false);
    }
  };

  const handleCreateSpreadsheet = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createBasketSpreadsheet(accessToken, {
        title: newSheetTitle.trim() || `4Sving-${region.code}`,
        region,
        budget,
        locationLabel,
        optimized,
      });
      setSelectedDetails(created);
      const firstTab = created.tabs[0]?.title || '';
      setActiveTabTitle(firstTab);
      setSheets((prev) => [
        {
          id: created.spreadsheetId,
          name: created.title,
          modifiedTime: new Date().toISOString(),
          webViewLink: created.spreadsheetUrl,
        },
        ...prev.filter((s) => s.id !== created.spreadsheetId),
      ]);
      setNotice(`"${created.title}" Google Sheets olarak oluşturuldu ve aktif sepet yazıldı.`);
      if (firstTab) {
        await loadTabRows(created.spreadsheetId, firstTab);
      }
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onTokenExpired();
      }
      setError(err instanceof Error ? err.message : 'Google Sheet oluşturulamadı.');
    } finally {
      setCreating(false);
    }
  };

  const handleImportFromPreview = () => {
    const parsed = parseRowsIntoBasketItems(previewRows);
    if (parsed.length === 0) {
      setError('Bu sekmede içe aktarılabilecek ürün satırı bulunamadı (ilk sütun ürün adı olmalıdır).');
      return;
    }
    onImportBasketItems(parsed);
    setNotice(`"${activeTabTitle}" sekmesinden ${parsed.length} ürün aktif 4Sving sepetine aktarıldı.`);
  };

  const handleConfirmMutation = async () => {
    if (!pendingMutation) return;
    setMutating(true);
    setError(null);
    setNotice(null);
    try {
      if (pendingMutation.type === 'overwrite') {
        await overwriteSheetWithBasket(
          accessToken,
          pendingMutation.spreadsheetId,
          pendingMutation.sheetTitle,
          { region, budget, locationLabel, optimized }
        );
        setNotice(
          `"${pendingMutation.spreadsheetTitle}" / "${pendingMutation.sheetTitle}" sekmesi güncel sepetle güncellendi.`
        );
      } else {
        await appendBasketToSheet(
          accessToken,
          pendingMutation.spreadsheetId,
          pendingMutation.sheetTitle,
          { region, budget, locationLabel, optimized }
        );
        setNotice(
          `${items.length} ürün "${pendingMutation.spreadsheetTitle}" / "${pendingMutation.sheetTitle}" sekmesine eklendi.`
        );
      }
      const targetId = pendingMutation.spreadsheetId;
      const targetTab = pendingMutation.sheetTitle;
      setPendingMutation(null);
      await loadTabRows(targetId, targetTab);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onTokenExpired();
      }
      setError(err instanceof Error ? err.message : 'Google Sheet güncellenemedi.');
    } finally {
      setMutating(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 5 Columns: Create New Sheet + Spreadsheet List */}
      <div className="lg:col-span-5 space-y-5">
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-[#141619]">Yeni Google Sheet Oluştur</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Aktif sepeti ({items.length} ürün · {locationLabel}) iki sekmeli hazır e-tablo olarak
              aktar.
            </p>
          </div>

          <form onSubmit={handleCreateSpreadsheet} className="space-y-3">
            <div>
              <label htmlFor="new-sheet-title" className="block text-xs font-semibold text-slate-700 mb-1">
                E-Tablo Başlığı
              </label>
              <input
                id="new-sheet-title"
                type="text"
                value={newSheetTitle}
                onChange={(e) => setNewSheetTitle(e.target.value)}
                required
                className="w-full h-10 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
              />
            </div>

            <button
              type="submit"
              disabled={creating || items.length === 0}
              className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              {creating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FilePlus2 className="w-4 h-4" />
              )}
              {creating ? 'Oluşturuluyor...' : 'Google Sheets Oluştur ve Aktar'}
            </button>
          </form>

          {notice && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              {notice}
            </div>
          )}
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1.5">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => void fetchSpreadsheets()}
                className="underline font-semibold"
              >
                Tekrar Dene
              </button>
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#141619]">Google E-Tablolarınız</h3>
              <p className="text-xs text-slate-500 mt-0.5">İncelemek veya senkronize etmek için seçin</p>
            </div>
            <button
              type="button"
              onClick={() => void fetchSpreadsheets()}
              disabled={loadingList}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
              Yenile
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="E-tablo ara..."
              className="w-full h-10 pl-8 pr-3 text-xs bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
            />
          </div>

          {loadingList ? (
            <div className="space-y-2.5 py-2" aria-label="E-tablolar yükleniyor">
              {[1, 2, 3].map((row) => (
                <div key={row} className="h-11 rounded-xl bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : sheets.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              {searchQuery
                ? 'Aramanızla eşleşen Google E-Tablo bulunamadı.'
                : 'Google Drive hesabınızda henüz bir Google E-Tablo bulunmuyor.'}
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
              {sheets.map((s) => {
                const isSelected = selectedDetails?.spreadsheetId === s.id;
                return (
                  <li key={s.id} className="py-2">
                    <button
                      type="button"
                      onClick={() => void handleOpenSpreadsheet(s)}
                      className={`w-full text-left px-3 py-2 rounded-xl transition-colors flex items-center justify-between gap-2 ${
                        isSelected ? 'bg-[#141619] text-white' : 'hover:bg-slate-50 text-[#141619]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileSpreadsheet
                          className={`w-4 h-4 shrink-0 ${isSelected ? 'text-emerald-400' : 'text-emerald-600'}`}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{s.name}</div>
                          <div
                            className={`text-[11px] font-mono-num ${isSelected ? 'text-slate-300' : 'text-slate-500'}`}
                          >
                            {s.modifiedTime
                              ? new Date(s.modifiedTime).toLocaleDateString('tr-TR')
                              : '—'}
                          </div>
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Right 7 Columns: Live Sheet Tab Inspector, Import & Confirmed Sync */}
      <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        {!selectedDetails ? (
          <div className="py-16 text-center space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-[#F7F8FA] border border-slate-200 flex items-center justify-center mx-auto">
              <Table2 className="w-5 h-5 text-slate-500" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-[#141619]">Canlı Tablo Önizleme ve Aktarım</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Soldan mevcut bir Google E-Tablonuzu seçin veya yeni bir 4Sving tablosu oluşturun.
                Sayfa sekmeleri dinamik olarak yüklenir.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#141619] truncate">
                  {selectedDetails.title}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedDetails.tabs.length} sekme · Aktif sekme: {activeTabTitle}
                </p>
              </div>
              <a
                href={selectedDetails.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-[#141619] hover:bg-slate-50 whitespace-nowrap"
              >
                Sheets&apos;te Aç
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            {/* Dynamic Sheet Tabs */}
            <div className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-slate-100">
              {selectedDetails.tabs.map((tab) => (
                <button
                  key={tab.sheetId}
                  type="button"
                  onClick={() => {
                    setActiveTabTitle(tab.title);
                    void loadTabRows(selectedDetails.spreadsheetId, tab.title);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeTabTitle === tab.title
                      ? 'bg-[#141619] text-white'
                      : 'bg-slate-100 text-slate-600 hover:text-[#141619]'
                  }`}
                >
                  {tab.title}
                </button>
              ))}
            </div>

            {/* Sheet Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleImportFromPreview}
                disabled={loadingPreview || previewRows.length === 0}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-[#141619] hover:bg-slate-50 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                Sepete İçe Aktar
              </button>
              <button
                type="button"
                onClick={() =>
                  setPendingMutation({
                    type: 'append',
                    spreadsheetId: selectedDetails.spreadsheetId,
                    spreadsheetTitle: selectedDetails.title,
                    sheetTitle: activeTabTitle,
                  })
                }
                disabled={!activeTabTitle || items.length === 0}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Sepeti Alta Ekle
              </button>
              <button
                type="button"
                onClick={() =>
                  setPendingMutation({
                    type: 'overwrite',
                    spreadsheetId: selectedDetails.spreadsheetId,
                    spreadsheetTitle: selectedDetails.title,
                    sheetTitle: activeTabTitle,
                  })
                }
                disabled={!activeTabTitle || items.length === 0}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#141619] text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
              >
                Sekmeyi Güncelle (Üzerine Yaz)
              </button>
            </div>

            {/* Live Table Preview */}
            {loadingPreview ? (
              <div className="space-y-2 py-4">
                {[1, 2, 3, 4].map((r) => (
                  <div key={r} className="h-9 rounded-lg bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : previewRows.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Bu sekme boş görünüyor. Yukarıdaki butonlarla aktif 4Sving sepetinizi buraya
                yazabilirsiniz.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#F7F8FA] text-slate-600 border-b border-slate-200">
                    <tr>
                      {previewRows[0].map((cell, idx) => (
                        <th key={idx} className="px-3 py-2 font-semibold whitespace-nowrap">
                          {cell || `Sütun ${idx + 1}`}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewRows.slice(1, 30).map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50/70">
                        {previewRows[0].map((_, cIdx) => (
                          <td
                            key={cIdx}
                            className="px-3 py-2 text-[#141619] whitespace-nowrap max-w-[200px] truncate"
                          >
                            {row[cIdx] || ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>

      {/* Mandatory Confirmation Dialog before Mutating Google Sheets Data */}
      {pendingMutation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-700" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#141619]">
                  {pendingMutation.type === 'overwrite'
                    ? 'Google Sheet Sekmesini Güncelle'
                    : 'Google Sheet Sekmesine Satır Ekle'}
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {pendingMutation.type === 'overwrite'
                    ? `"${pendingMutation.spreadsheetTitle}" dosyasındaki "${pendingMutation.sheetTitle}" sekmesinin içeriği temizlenip aktif 4Sving sepetinizdeki ${items.length} ürünle üzerine yazılacak.`
                    : `"${pendingMutation.spreadsheetTitle}" dosyasındaki "${pendingMutation.sheetTitle}" sekmesinin sonuna ${items.length} ürün satırı eklenecek.`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingMutation(null)}
                disabled={mutating}
                className="h-10 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                İptal
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmMutation()}
                disabled={mutating}
                className="h-10 px-4 rounded-xl bg-[#141619] hover:bg-slate-800 text-white text-xs font-semibold transition-colors disabled:opacity-60"
              >
                {mutating
                  ? 'İşleniyor...'
                  : pendingMutation.type === 'overwrite'
                    ? 'Evet, Üzerine Yaz'
                    : 'Evet, Satırları Ekle'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

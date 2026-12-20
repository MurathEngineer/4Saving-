import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  FileEdit,
  Inbox,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { DriveAuthError } from '../services/driveService';
import {
  createBasketEmailDraft,
  formatBasketEmailBody,
  getGmailMessageDetail,
  GmailMessageDetail,
  GmailMessageSummary,
  listGmailMessages,
  sendBasketEmail,
  trashGmailMessage,
} from '../services/gmailService';
import { BasketItem, OptimizedBasketResult, RegionConfig } from '../types';

interface GmailSectionProps {
  accessToken: string;
  userEmail: string;
  region: RegionConfig;
  budget: number;
  locationLabel: string;
  items: BasketItem[];
  optimized: OptimizedBasketResult;
  onTokenExpired: () => void;
}

const RECEIPT_FILTER_QUERY =
  'market OR fatura OR fiş OR sipariş OR indirim OR Migros OR A101 OR BİM OR Carrefour OR Getir OR 4Sving';

type PendingGmailMutation =
  | { type: 'send'; to: string; subject: string; bodyText: string }
  | { type: 'draft'; to: string; subject: string; bodyText: string }
  | { type: 'trash'; message: GmailMessageSummary }
  | null;

export const GmailSection: React.FC<GmailSectionProps> = ({
  accessToken,
  userEmail,
  region,
  budget,
  locationLabel,
  items,
  optimized,
  onTokenExpired,
}) => {
  const [recipient, setRecipient] = useState(userEmail);
  const [subject, setSubject] = useState(
    () => `4Sving ${region.culturalEdition} Sepet Listesi (${locationLabel})`
  );
  const [customNote, setCustomNote] = useState('');

  const [filterMode, setFilterMode] = useState<'receipts' | 'inbox'>('receipts');
  const [searchInput, setSearchInput] = useState('');
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const [selectedDetail, setSelectedDetail] = useState<GmailMessageDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [pendingMutation, setPendingMutation] = useState<PendingGmailMutation>(null);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (userEmail && !recipient) {
      setRecipient(userEmail);
    }
  }, [userEmail, recipient]);

  const emailBodyPreview = useMemo(
    () =>
      formatBasketEmailBody({
        region,
        budget,
        locationLabel,
        optimized,
        customNote,
      }),
    [region, budget, locationLabel, optimized, customNote]
  );

  const fetchMessages = useCallback(async () => {
    setLoadingList(true);
    setError(null);
    try {
      const trimmed = searchInput.trim();
      const effectiveQuery = trimmed
        ? trimmed
        : filterMode === 'receipts'
          ? RECEIPT_FILTER_QUERY
          : '';
      const list = await listGmailMessages(accessToken, effectiveQuery, 12);
      setMessages(list);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onTokenExpired();
      }
      setError(err instanceof Error ? err.message : 'Gmail mesajları yüklenemedi.');
    } finally {
      setLoadingList(false);
    }
  }, [accessToken, filterMode, searchInput, onTokenExpired]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchMessages();
    }, 240);
    return () => window.clearTimeout(timer);
  }, [fetchMessages]);

  const handleOpenMessage = async (msg: GmailMessageSummary) => {
    setLoadingDetail(true);
    setError(null);
    try {
      const detail = await getGmailMessageDetail(accessToken, msg.id);
      setSelectedDetail(detail);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onTokenExpired();
      }
      setError(err instanceof Error ? err.message : 'E-posta içeriği açılamadı.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleRequestSend = (mode: 'send' | 'draft') => {
    const cleanTo = recipient.trim();
    if (!cleanTo || !cleanTo.includes('@')) {
      setError('Lütfen geçerli bir alıcı e-posta adresi girin.');
      return;
    }
    setError(null);
    setPendingMutation({
      type: mode,
      to: cleanTo,
      subject: subject.trim() || `4Sving ${region.culturalEdition} Sepeti`,
      bodyText: emailBodyPreview,
    });
  };

  const handleConfirmMutation = async () => {
    if (!pendingMutation) return;
    setMutating(true);
    setError(null);
    setNotice(null);
    try {
      if (pendingMutation.type === 'send') {
        await sendBasketEmail(accessToken, {
          to: pendingMutation.to,
          subject: pendingMutation.subject,
          bodyText: pendingMutation.bodyText,
        });
        setNotice(`Alışveriş listesi "${pendingMutation.to}" adresine Gmail üzerinden gönderildi.`);
      } else if (pendingMutation.type === 'draft') {
        await createBasketEmailDraft(accessToken, {
          to: pendingMutation.to,
          subject: pendingMutation.subject,
          bodyText: pendingMutation.bodyText,
        });
        setNotice(`"${pendingMutation.subject}" Gmail Taslaklar klasörüne kaydedildi.`);
      } else if (pendingMutation.type === 'trash') {
        await trashGmailMessage(accessToken, pendingMutation.message.id);
        setMessages((prev) => prev.filter((m) => m.id !== pendingMutation.message.id));
        if (selectedDetail?.id === pendingMutation.message.id) {
          setSelectedDetail(null);
        }
        setNotice(`"${pendingMutation.message.subject}" çöp kutusuna taşındı.`);
      }
      setPendingMutation(null);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onTokenExpired();
      }
      setError(err instanceof Error ? err.message : 'Gmail işlemi tamamlanamadı.');
    } finally {
      setMutating(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 5 Columns: Send or Draft Active 4Sving Basket via Gmail */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-[#141619]">Sepeti Gmail ile Paylaş</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {items.length} ürünlük optimize listeyi ve market dağılımını kendinize veya ailenize
            e-posta olarak gönderin.
          </p>
        </div>

        <div className="space-y-3">
          <div>
            <label htmlFor="gmail-to" className="block text-xs font-semibold text-slate-700 mb-1">
              Alıcı E-Posta
            </label>
            <input
              id="gmail-to"
              type="email"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="ornek@gmail.com"
              className="w-full h-10 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
            />
          </div>

          <div>
            <label htmlFor="gmail-subject" className="block text-xs font-semibold text-slate-700 mb-1">
              Konu
            </label>
            <input
              id="gmail-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
            />
          </div>

          <div>
            <label htmlFor="gmail-note" className="block text-xs font-semibold text-slate-700 mb-1">
              Kısa Not (İsteğe bağlı)
            </label>
            <input
              id="gmail-note"
              type="text"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="Örn: Akşam 18:00'den önce alınacak"
              className="w-full h-10 px-3 text-xs bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1">E-Posta Önizleme</span>
            <pre className="p-3 rounded-xl bg-[#F7F8FA] border border-slate-200 text-[11px] text-slate-700 whitespace-pre-wrap font-sans max-h-44 overflow-y-auto">
              {emailBodyPreview}
            </pre>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => handleRequestSend('draft')}
              disabled={items.length === 0}
              className="h-11 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-[#141619] hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <FileEdit className="w-4 h-4 text-slate-600" />
              Taslak Kaydet
            </button>
            <button
              type="button"
              onClick={() => handleRequestSend('send')}
              disabled={items.length === 0}
              className="h-11 px-3 rounded-xl bg-[#141619] hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Send className="w-4 h-4 text-amber-400" />
              Gmail ile Gönder
            </button>
          </div>
        </div>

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
              onClick={() => void fetchMessages()}
              className="underline font-semibold"
            >
              Tekrar Dene
            </button>
          </div>
        )}
      </section>

      {/* Right 7 Columns: Live Gmail Market Receipts & Inbox Reader */}
      <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#141619]">Gmail Market Fişleri &amp; Gelen Kutusu</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Market faturalarınızı, kampanya maillerinizi veya gelen kutunuzu canlı görüntüleyin
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchMessages()}
            disabled={loadingList}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            Yenile
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Gmail'de ara (örn: Migros, fatura, indirim)..."
              className="w-full h-10 pl-8 pr-3 text-xs bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => setFilterMode('receipts')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                filterMode === 'receipts' ? 'bg-white text-[#141619] shadow-xs' : 'text-slate-600'
              }`}
            >
              Market &amp; Fatura
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('inbox')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                filterMode === 'inbox' ? 'bg-white text-[#141619] shadow-xs' : 'text-slate-600'
              }`}
            >
              Tüm Mailler
            </button>
          </div>
        </div>

        {loadingList ? (
          <div className="space-y-2.5 py-2" aria-label="E-postalar yükleniyor">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-14 rounded-xl bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : messages.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Inbox className="w-7 h-7 text-slate-300 mx-auto" />
            <p className="text-sm text-slate-500">
              {searchInput || filterMode === 'receipts'
                ? 'Bu filtreyle eşleşen e-posta bulunamadı. "Tüm Mailler" sekmesine geçebilirsiniz.'
                : 'Gmail gelen kutunuzda görüntülenecek mesaj bulunamadı.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 max-h-[300px] overflow-y-auto">
            {messages.map((msg) => {
              const isSelected = selectedDetail?.id === msg.id;
              return (
                <li key={msg.id} className="py-2.5 flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => void handleOpenMessage(msg)}
                    className={`min-w-0 flex-1 text-left rounded-xl px-2.5 py-1.5 transition-colors ${
                      isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                      <span className="text-sm font-semibold text-[#141619] truncate">
                        {msg.subject}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">{msg.from}</div>
                    <p className="text-xs text-slate-600 line-clamp-1 mt-0.5">{msg.snippet}</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingMutation({ type: 'trash', message: msg })}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0 mt-1"
                    aria-label={`${msg.subject} çöp kutusuna taşı`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {/* Selected Message Body Reader */}
        {loadingDetail && (
          <div className="p-4 rounded-xl bg-[#F7F8FA] border border-slate-200 flex items-center gap-2 text-xs text-slate-600">
            <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
            Mesaj içeriği yükleniyor...
          </div>
        )}
        {selectedDetail && !loadingDetail && (
          <div className="p-4 rounded-xl bg-[#F7F8FA] border border-slate-200 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#141619]">{selectedDetail.subject}</h3>
                <p className="text-[11px] text-slate-500 truncate">
                  {selectedDetail.from} {selectedDetail.date ? `· ${selectedDetail.date}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="text-xs font-semibold text-slate-500 hover:text-[#141619] shrink-0"
              >
                Kapat
              </button>
            </div>
            <div className="text-xs text-slate-700 whitespace-pre-wrap max-h-52 overflow-y-auto pt-2 border-t border-slate-200 leading-relaxed">
              {selectedDetail.bodyText || selectedDetail.snippet}
            </div>
          </div>
        )}
      </section>

      {/* Mandatory Confirmation Dialog for Sending, Drafting, or Trashing Gmail Messages */}
      {pendingMutation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-700" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#141619]">
                  {pendingMutation.type === 'send'
                    ? 'Gmail ile E-Posta Gönder'
                    : pendingMutation.type === 'draft'
                      ? 'Gmail Taslağı Oluştur'
                      : 'E-Postayı Çöp Kutusuna Taşı'}
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {pendingMutation.type === 'send'
                    ? `"${pendingMutation.subject}" başlıklı 4Sving alışveriş listesi (${items.length} ürün) Gmail hesabınızdan "${pendingMutation.to}" adresine gönderilecek.`
                    : pendingMutation.type === 'draft'
                      ? `"${pendingMutation.subject}" e-postası Gmail Taslaklar klasörünüze kaydedilecek.`
                      : `"${pendingMutation.message.subject}" e-postası Gmail çöp kutusuna taşınacak.`}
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
                className={`h-10 px-4 rounded-xl text-xs font-semibold text-white transition-colors disabled:opacity-60 ${
                  pendingMutation.type === 'trash'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#141619] hover:bg-slate-800'
                }`}
              >
                {mutating
                  ? 'İşleniyor...'
                  : pendingMutation.type === 'send'
                    ? 'Evet, Gönder'
                    : pendingMutation.type === 'draft'
                      ? 'Evet, Taslak Kaydet'
                      : 'Evet, Çöpe Taşı'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

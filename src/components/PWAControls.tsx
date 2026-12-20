import React, { useState } from 'react';
import { Download, Smartphone, CheckCircle2, X, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ onOpenPlayStoreGuide?: () => void }> = ({
  onOpenPlayStoreGuide,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-[#141619] hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
      >
        <Download className="w-4 h-4" />
        Uygulamayı Yükle
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#141619] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
        >
          <Smartphone className="w-4 h-4" />
          Ana Ekrana Ekle
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 border border-slate-200">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-[#141619]">iOS Ana Ekrana Ekle</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-2 text-slate-500 hover:text-[#141619]"
                  aria-label="Kapat"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                1. Safari alt çubuğundaki <strong>Paylaş</strong> simgesine dokunun.
                <br />
                2. Aşağı kaydırıp <strong>Ana Ekrana Ekle</strong> seçeneğine basın.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-xl bg-[#141619] py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
              >
                Anladım
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (onOpenPlayStoreGuide) {
    return (
      <button
        type="button"
        onClick={onOpenPlayStoreGuide}
        className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#141619] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
      >
        <Smartphone className="w-4 h-4" />
        Play Store / PWA
      </button>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 md:bottom-5 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-md">
      <WifiOff className="w-4 h-4" />
      <span>Çevrimdışı Mod — Önbellekteki sepet ve havuz verileri aktif.</span>
    </div>
  );
};

export const PlayStoreModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const { isInstallable, install } = usePWAInstall();
  if (!open) return null;

  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://4sving.app';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src="/src/assets/images/app_icon_4sving_1797752753893.jpg"
              alt="4Sving Play Store uygulama ikonu"
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-2xl object-cover border border-slate-200"
            />
            <div>
              <h2 className="text-xl font-bold text-[#141619]">4Sving · Google Play Store Hazırlığı</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Trusted Web Activity (TWA) & PWA Uyumluluk Kontrolü
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-[#141619]"
            aria-label="Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 divide-y divide-slate-100 border-y border-slate-200">
          <div className="py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-[#141619]">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Web App Manifest (standalone, id, start_url)</span>
            </div>
            <span className="text-xs font-mono-num text-emerald-700 font-medium">Hazır</span>
          </div>
          <div className="py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-[#141619]">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Play Store Maskable & Adaptive İkonlar (192px, 512px)</span>
            </div>
            <span className="text-xs font-mono-num text-emerald-700 font-medium">Hazır</span>
          </div>
          <div className="py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-[#141619]">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Workbox Service Worker & Çevrimdışı Önbellek</span>
            </div>
            <span className="text-xs font-mono-num text-emerald-700 font-medium">Aktif</span>
          </div>
        </div>

        <div className="mt-5 space-y-3 text-sm text-slate-700 leading-relaxed">
          <h3 className="font-semibold text-[#141619]">Google Play Console (.aab) Paketleme Adımları</h3>
          <p className="text-xs text-slate-600">
            4Sving tam uyumlu bir PWA olarak yapılandırıldı. Google Play Store&apos;da yayınlamak için
            uygulamanızı yayına aldıktan sonra Bubblewrap CLI ile saniyeler içinde imzalı Android App
            Bundle (.aab) paketi oluşturabilirsiniz:
          </p>
          <pre className="bg-[#141619] text-slate-100 text-xs font-mono-num p-3.5 rounded-xl overflow-x-auto">
{`npm i -g @bubblewrap/cli
bubblewrap init --manifest="${originUrl}/manifest.webmanifest"
bubblewrap build`}
          </pre>
          <p className="text-xs text-slate-500">
            Not: Dijital Varlık Bağlantıları için <code>assetlinks.json</code> dosyasını alan adınızın{' '}
            <code>/.well-known/assetlinks.json</code> yoluna ekleyerek adres çubuğunu tamamen gizleyin.
          </p>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          {isInstallable && (
            <button
              type="button"
              onClick={() => void install()}
              className="px-4 py-2.5 text-sm font-semibold rounded-xl bg-amber-500 text-[#141619] hover:bg-amber-400 transition-colors"
            >
              Cihaza Şimdi Kur
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-sm font-semibold rounded-xl bg-[#141619] text-white hover:bg-slate-800 transition-colors"
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
};

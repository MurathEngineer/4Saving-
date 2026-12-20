import React, { useState } from 'react';
import { Download, Smartphone, CheckCircle2, X, WifiOff, Copy, Check } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

type StoreTab = 'google' | 'apple' | 'huawei';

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
        Mağaza Paketleri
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
  const [storeTab, setStoreTab] = useState<StoreTab>('google');
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://4sving.app';

  const storeConfigs: Record<
    StoreTab,
    {
      label: string;
      consoleName: string;
      format: string;
      requirement: string;
      steps: string[];
      commands: string;
    }
  > = {
    google: {
      label: 'Google Play',
      consoleName: 'Google Play Console',
      format: 'Android App Bundle (.aab) — TWA veya Capacitor',
      requirement: 'Google Play Developer hesabı (tek seferlik 25 USD)',
      steps: [
        'Uygulamayı canlı HTTPS alan adına yayınlayın (Publish).',
        'Aşağıdaki Bubblewrap veya Capacitor komutlarıyla imzalı .aab dosyasını üretin.',
        'SHA-256 parmak izini public/.well-known/assetlinks.json içine yazın.',
        'Google Play Console üzerinden .aab dosyasını yükleyip incelemeye gönderin.',
      ],
      commands: `# Seçenek A — Hızlı TWA (Bubblewrap)
npm i -g @bubblewrap/cli
bubblewrap init --manifest="${originUrl}/manifest.webmanifest"
bubblewrap build

# Seçenek B — Native Capacitor Android (.aab)
npm i @capacitor/core @capacitor/cli @capacitor/android
npm run build && npx cap add android && npx cap sync android
npx cap open android`,
    },
    apple: {
      label: 'Apple App Store',
      consoleName: 'App Store Connect',
      format: 'iOS Uygulama Paketi (.ipa) — Capacitor + Xcode',
      requirement: 'Apple Developer Program (99 USD/yıl) + macOS Xcode',
      steps: [
        'Projeyi GitHub üzerinden Mac bilgisayarınıza aktarın.',
        'Aşağıdaki Capacitor iOS komutlarıyla hazır capacitor.config.ts üzerinden Xcode projesini oluşturun.',
        'Xcode içinde Signing & Capabilities sekmesinden geliştirici takımınızı seçin (com.foursving.app).',
        'Product > Archive adımıyla App Store Connect\'e yükleyip TestFlight / App Store incelemesine gönderin.',
      ],
      commands: `npm i @capacitor/core @capacitor/cli @capacitor/ios
npm run build
npx cap add ios
npx cap sync ios
npx cap open ios`,
    },
    huawei: {
      label: 'Huawei AppGallery',
      consoleName: 'AppGallery Connect',
      format: 'Android APK / AAB — Capacitor Android',
      requirement: 'Huawei Developer hesabı (Ücretsiz kurumsal/bireysel doğrulama)',
      steps: [
        'Projeyi dışa aktarıp Capacitor Android derlemesi ile imzalı .aab veya .apk üretin.',
        'Google Play Services bağımlılığı olmadan çalıştığı için web tabanlı 4Sving doğrudan HMS cihazlarda çalışır.',
        'AppGallery Connect > My Apps > New App adımıyla com.foursving.app paketini yükleyin.',
        'Gizlilik politikası ve ekran görüntülerini ekleyip yayına gönderin.',
      ],
      commands: `npm i @capacitor/core @capacitor/cli @capacitor/android
npm run build
npx cap add android && npx cap sync android
cd android && ./gradlew bundleRelease`,
    },
  };

  const activeStore = storeConfigs[storeTab];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeStore.commands);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API blocked
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white border border-slate-200 p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src="/src/assets/images/app_icon_4sving_1797752753893.jpg"
              alt="4Sving uygulama ikonu"
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-2xl object-cover border border-slate-200"
            />
            <div>
              <h2 className="text-xl font-bold text-[#141619]">
                4Sving · Çoklu Mağaza Yayın Merkezi
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Google Play Store · Apple App Store · Huawei AppGallery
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

        {/* Readiness Checklist */}
        <div className="mt-5 divide-y divide-slate-100 border-y border-slate-200">
          <div className="py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs sm:text-sm text-[#141619]">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>PWA Manifest, Service Worker & 192px/512px İkonlar</span>
            </div>
            <span className="text-xs font-mono-num text-emerald-700 font-semibold">Hazır</span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs sm:text-sm text-[#141619]">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Capacitor Paket Yapılandırması (com.foursving.app)</span>
            </div>
            <span className="text-xs font-mono-num text-emerald-700 font-semibold">Hazır</span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs sm:text-sm text-[#141619]">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Android / Huawei Asset Links Şablonu</span>
            </div>
            <span className="text-xs font-mono-num text-emerald-700 font-semibold">Hazır</span>
          </div>
        </div>

        {/* Store Selector Segmented Tabs */}
        <div className="mt-5 grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
          {(
            [
              { id: 'google', label: 'Google Play' },
              { id: 'apple', label: 'Apple App Store' },
              { id: 'huawei', label: 'Huawei AppGallery' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setStoreTab(t.id)}
              className={`py-2 px-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap truncate ${
                storeTab === t.id
                  ? 'bg-white text-[#141619] shadow-xs'
                  : 'text-slate-600 hover:text-[#141619]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Selected Store Details */}
        <div className="mt-4 space-y-3.5">
          <div className="text-xs text-slate-600 space-y-1">
            <div>
              <span className="font-semibold text-[#141619]">Paket Formatı:</span> {activeStore.format}
            </div>
            <div>
              <span className="font-semibold text-[#141619]">Gereksinim:</span> {activeStore.requirement}
            </div>
          </div>

          <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-700 leading-relaxed">
            {activeStore.steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>

          <div className="relative">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Kopyalandı' : 'Kopyala'}
            </button>
            <pre className="bg-[#141619] text-slate-100 text-xs font-mono-num p-4 pr-24 rounded-xl overflow-x-auto leading-relaxed">
              {activeStore.commands}
            </pre>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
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

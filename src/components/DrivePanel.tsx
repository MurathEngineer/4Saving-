import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckSquare,
  ClipboardList,
  CloudUpload,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GraduationCap,
  Loader2,
  Mail,
  MessageSquare,
  Presentation,
  RefreshCw,
  Search,
  StickyNote,
  Trash2,
  Users,
  Video,
} from 'lucide-react';
import {
  deleteDriveFile,
  downloadDriveBasketJson,
  DriveAuthError,
  DriveBasketSnapshot,
  DriveFileItem,
  listDriveFiles,
  updateDriveBasketFile,
  uploadBasketToDrive,
} from '../services/driveService';
import { BasketItem, OptimizedBasketResult, RegionConfig } from '../types';
import { SheetsSection } from './SheetsSection';
import { GmailSection } from './GmailSection';
import { WorkspaceSuiteSections, WorkspaceToolTab } from './WorkspaceSuiteSections';

interface DrivePanelProps {
  accessToken: string | null;
  userEmail: string;
  isSigningIn: boolean;
  region: RegionConfig;
  budget: number;
  locationLabel: string;
  items: BasketItem[];
  optimized: OptimizedBasketResult;
  onConnectDrive: () => Promise<void>;
  onTokenExpired: () => void;
  onImportSnapshot: (snapshot: DriveBasketSnapshot) => void;
  onImportBasketItems: (items: BasketItem[]) => void;
}

type PendingAction =
  | { type: 'delete'; file: DriveFileItem }
  | { type: 'overwrite'; file: DriveFileItem }
  | null;

export const GoogleSignInButton: React.FC<{
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}> = ({ onClick, disabled, label = 'Google ile Giriş Yap' }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="inline-flex items-center justify-center gap-3 h-11 px-5 rounded-xl bg-white border border-slate-300 text-sm font-semibold text-[#1f1f1f] shadow-xs hover:bg-slate-50 active:scale-[0.99] transition-all whitespace-nowrap disabled:opacity-60"
  >
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
    <span>{label}</span>
  </button>
);

export const DrivePanel: React.FC<DrivePanelProps> = ({
  accessToken,
  userEmail,
  isSigningIn,
  region,
  budget,
  locationLabel,
  items,
  optimized,
  onConnectDrive,
  onTokenExpired,
  onImportSnapshot,
  onImportBasketItems,
}) => {
  const [workspaceView, setWorkspaceView] = useState<WorkspaceToolTab>('gmail');
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [only4Sving, setOnly4Sving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [exportName, setExportName] = useState(
    () => `4Sving-${region.code}-${new Date().toISOString().slice(0, 10)}`
  );
  const [exportFormat, setExportFormat] = useState<'json' | 'csv'>('json');
  const [uploading, setUploading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);

  const fetchFiles = useCallback(async () => {
    if (!accessToken) return;
    setLoadingFiles(true);
    setError(null);
    try {
      const list = await listDriveFiles(accessToken, searchQuery, only4Sving);
      setFiles(list);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onTokenExpired();
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Google Drive dosyaları alınamadı.');
      }
    } finally {
      setLoadingFiles(false);
    }
  }, [accessToken, searchQuery, only4Sving, onTokenExpired]);

  useEffect(() => {
    if (!accessToken) {
      setFiles([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void fetchFiles();
    }, 220);
    return () => window.clearTimeout(timer);
  }, [accessToken, fetchFiles]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const created = await uploadBasketToDrive(accessToken, {
        fileName: exportName.trim() || `4Sving-${region.code}`,
        format: exportFormat,
        region,
        budget,
        items,
        optimized,
      });
      setFiles((prev) => [created, ...prev.filter((f) => f.id !== created.id)]);
      setNotice(`"${created.name}" Google Drive hesabınıza kaydedildi.`);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onTokenExpired();
      }
      setError(err instanceof Error ? err.message : 'Drive yüklemesi başarısız oldu.');
    } finally {
      setUploading(false);
    }
  };

  const handleImport = async (file: DriveFileItem) => {
    if (!accessToken) return;
    setError(null);
    setNotice(null);
    try {
      const snapshot = await downloadDriveBasketJson(accessToken, file.id);
      onImportSnapshot(snapshot);
      setNotice(`"${file.name}" içindeki ${snapshot.items.length} ürün aktif sepete yüklendi.`);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onTokenExpired();
      }
      setError(err instanceof Error ? err.message : 'Dosya içe aktarılamadı.');
    }
  };

  const handleConfirmMutation = async () => {
    if (!accessToken || !pendingAction) return;
    setMutating(true);
    setError(null);
    setNotice(null);
    try {
      if (pendingAction.type === 'delete') {
        await deleteDriveFile(accessToken, pendingAction.file.id);
        setFiles((prev) => prev.filter((f) => f.id !== pendingAction.file.id));
        setNotice(`"${pendingAction.file.name}" Google Drive'dan silindi.`);
      } else if (pendingAction.type === 'overwrite') {
        const snapshot: DriveBasketSnapshot = {
          app: '4Sving',
          version: 1,
          exportedAt: new Date().toISOString(),
          regionCode: region.code,
          culturalEdition: region.culturalEdition,
          currency: region.currency,
          budget,
          items,
          summary: {
            totalCost: optimized.totalCost,
            totalSavings: optimized.totalSavings,
            stores: optimized.storeGroups.map((g) => g.platformName),
          },
        };
        const updated = await updateDriveBasketFile(accessToken, pendingAction.file.id, snapshot);
        setFiles((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
        setNotice(`"${updated.name}" güncel sepet verinizle üzerine yazıldı.`);
      }
      setPendingAction(null);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onTokenExpired();
      }
      setError(err instanceof Error ? err.message : 'İşlem tamamlanamadı.');
    } finally {
      setMutating(false);
    }
  };

  // Signed-out / Disconnected Google Workspace Gate (Never show fake/mock Gmail, Drive, or Sheets data)
  if (!accessToken) {
    return (
      <section className="bg-white border border-slate-200 rounded-2xl p-8 max-w-2xl mx-auto text-center space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-[#F7F8FA] border border-slate-200 flex items-center justify-center mx-auto">
          <Mail className="w-6 h-6 text-[#141619]" />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-[#141619]">Google Workspace Bağlantısı</h2>
          <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
            Google hesabınızı tek tıkla bağlayarak 4Sving sepetlerinizi <strong>Gmail</strong>,{' '}
            <strong>Sheets</strong>, <strong>Drive</strong>, <strong>Takvim</strong>,{' '}
            <strong>Tasks</strong>, <strong>Docs</strong>, <strong>Slides</strong>,{' '}
            <strong>Forms</strong>, <strong>Meet</strong>, <strong>Kişiler</strong>,{' '}
            <strong>Classroom</strong> ve <strong>Chat</strong> ile doğrudan senkronize edebilirsiniz.
          </p>
        </div>

        <div className="text-xs text-slate-500 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <span>Tam Google Workspace Paketi</span>
          <span aria-hidden="true">·</span>
          <span>Oturum içi güvenli bellek belirteci</span>
          <span aria-hidden="true">·</span>
          <span>Onaysız gönderim, silme veya değişiklik yapılmaz</span>
        </div>

        <div className="pt-2 flex justify-center">
          <GoogleSignInButton
            onClick={() => void onConnectDrive()}
            disabled={isSigningIn}
            label={isSigningIn ? 'Bağlanıyor...' : 'Google Workspace Hesabını Bağla'}
          />
        </div>

        {error && <p className="text-xs text-rose-700">{error}</p>}
      </section>
    );
  }

  const workspaceTabs: Array<{
    id: WorkspaceToolTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'gmail', label: 'Gmail', icon: <Mail className="w-3.5 h-3.5 text-rose-600" /> },
    { id: 'sheets', label: 'Sheets', icon: <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> },
    { id: 'drive', label: 'Drive', icon: <FolderOpen className="w-3.5 h-3.5 text-amber-600" /> },
    { id: 'calendar', label: 'Takvim', icon: <Calendar className="w-3.5 h-3.5 text-blue-600" /> },
    { id: 'tasks', label: 'Tasks', icon: <CheckSquare className="w-3.5 h-3.5 text-sky-600" /> },
    { id: 'docs', label: 'Docs', icon: <FileText className="w-3.5 h-3.5 text-blue-700" /> },
    { id: 'slides', label: 'Slides', icon: <Presentation className="w-3.5 h-3.5 text-amber-500" /> },
    { id: 'forms', label: 'Forms', icon: <ClipboardList className="w-3.5 h-3.5 text-violet-600" /> },
    { id: 'meet', label: 'Meet', icon: <Video className="w-3.5 h-3.5 text-emerald-700" /> },
    { id: 'contacts', label: 'Kişiler', icon: <Users className="w-3.5 h-3.5 text-indigo-600" /> },
    { id: 'classroom', label: 'Classroom', icon: <GraduationCap className="w-3.5 h-3.5 text-green-700" /> },
    { id: 'chat', label: 'Chat', icon: <MessageSquare className="w-3.5 h-3.5 text-teal-600" /> },
    { id: 'keep', label: 'Keep', icon: <StickyNote className="w-3.5 h-3.5 text-amber-600" /> },
  ];

  return (
    <div className="space-y-5">
      {/* Scrollable Segmented Workspace Suite Navigation */}
      <div className="bg-white border border-slate-200 rounded-2xl p-2.5 flex flex-col gap-2">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
          {workspaceTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setWorkspaceView(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                workspaceView === tab.id
                  ? 'bg-white text-[#141619] shadow-xs'
                  : 'text-slate-600 hover:text-[#141619]'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>
        <div className="px-1 text-xs text-slate-500 flex items-center justify-between gap-2">
          <span>
            Aktif sepet: <strong className="text-[#141619]">{items.length} ürün</strong> · {locationLabel}
          </span>
          <span className="font-mono-num text-[#141619] font-semibold">
            {region.currencySymbol}
            {optimized.totalCost.toFixed(2)}
          </span>
        </div>
      </div>

      {workspaceView === 'gmail' ? (
        <GmailSection
          accessToken={accessToken}
          userEmail={userEmail}
          region={region}
          budget={budget}
          locationLabel={locationLabel}
          items={items}
          optimized={optimized}
          onTokenExpired={onTokenExpired}
        />
      ) : workspaceView === 'sheets' ? (
        <SheetsSection
          accessToken={accessToken}
          region={region}
          budget={budget}
          locationLabel={locationLabel}
          items={items}
          optimized={optimized}
          onTokenExpired={onTokenExpired}
          onImportBasketItems={onImportBasketItems}
        />
      ) : workspaceView !== 'drive' ? (
        <WorkspaceSuiteSections
          tool={workspaceView}
          accessToken={accessToken}
          region={region}
          budget={budget}
          locationLabel={locationLabel}
          items={items}
          optimized={optimized}
          onTokenExpired={onTokenExpired}
          onSwitchTab={setWorkspaceView}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 5 Columns: Export Current 4Sving Basket to Google Drive */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-[#141619]">Sepeti Google Drive&apos;a Yedekle</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Aktif {region.culturalEdition} sepetini ({items.length} ürün · {region.currencySymbol}
            {optimized.totalCost.toFixed(2)}) doğrudan Drive&apos;a kaydet.
          </p>
        </div>

        <form onSubmit={handleUpload} className="space-y-3.5">
          <div>
            <label htmlFor="drive-filename" className="block text-xs font-semibold text-slate-700 mb-1">
              Dosya Adı
            </label>
            <input
              id="drive-filename"
              type="text"
              value={exportName}
              onChange={(e) => setExportName(e.target.value)}
              required
              className="w-full h-10 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">Dosya Formatı</span>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setExportFormat('json')}
                className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                  exportFormat === 'json'
                    ? 'bg-white text-[#141619] shadow-xs'
                    : 'text-slate-600 hover:text-[#141619]'
                }`}
              >
                <FileJson className="w-3.5 h-3.5" />
                JSON (Geri Yüklenebilir)
              </button>
              <button
                type="button"
                onClick={() => setExportFormat('csv')}
                className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                  exportFormat === 'csv'
                    ? 'bg-white text-[#141619] shadow-xs'
                    : 'text-slate-600 hover:text-[#141619]'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                CSV (Tablo)
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={uploading || items.length === 0}
            className="w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#141619] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
          >
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CloudUpload className="w-4 h-4" />
            )}
            {uploading ? 'Drive\'a Yükleniyor...' : 'Google Drive\'a Kaydet'}
          </button>
        </form>

        {notice && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
            {notice}
          </div>
        )}
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => void fetchFiles()}
              className="underline font-semibold"
            >
              Tekrar Dene
            </button>
          </div>
        )}
      </section>

      {/* Right 7 Columns: Live Google Drive Files Explorer */}
      <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#141619]">Google Drive Dosyalarınız</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Gerçek zamanlı Drive listesi · JSON yedeklerini tek tıkla 4Sving sepetine aktarın
            </p>
          </div>

          <button
            type="button"
            onClick={() => void fetchFiles()}
            disabled={loadingFiles}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
            Yenile
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Google Drive'da dosya ara..."
              className="w-full h-10 pl-8 pr-3 text-xs bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => setOnly4Sving(false)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                !only4Sving ? 'bg-white text-[#141619] shadow-xs' : 'text-slate-600'
              }`}
            >
              Tüm Dosyalar
            </button>
            <button
              type="button"
              onClick={() => setOnly4Sving(true)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                only4Sving ? 'bg-white text-[#141619] shadow-xs' : 'text-slate-600'
              }`}
            >
              Sadece 4Sving
            </button>
          </div>
        </div>

        {loadingFiles ? (
          <div className="space-y-3 py-2" aria-label="Dosyalar yükleniyor">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-12 rounded-xl bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : files.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            {only4Sving || searchQuery
              ? 'Aramanızla eşleşen Google Drive dosyası bulunamadı.'
              : 'Google Drive hesabınızda görüntülenecek dosya bulunamadı.'}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
            {files.map((file) => {
              const isJson =
                file.mimeType === 'application/json' || file.name.toLowerCase().endsWith('.json');
              return (
                <li key={file.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {isJson ? (
                      <FileJson className="w-4 h-4 text-amber-600 shrink-0" />
                    ) : file.mimeType.includes('csv') || file.mimeType.includes('spreadsheet') ? (
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#141619] truncate">
                        {file.name}
                      </div>
                      <div className="text-xs text-slate-500 font-mono-num">
                        {file.modifiedTime
                          ? new Date(file.modifiedTime).toLocaleDateString('tr-TR')
                          : '—'}
                        {file.size ? ` · ${Math.max(1, Math.round(Number(file.size) / 1024))} KB` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isJson && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleImport(file)}
                          className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg border border-slate-200 text-xs font-semibold text-[#141619] hover:bg-slate-50 whitespace-nowrap"
                          title="Bu yedeği aktif sepete yükle"
                        >
                          <Download className="w-3.5 h-3.5" />
                          İçe Aktar
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingAction({ type: 'overwrite', file })}
                          className="px-2.5 h-8 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                          title="Aktif sepetle üzerine yaz"
                        >
                          Güncelle
                        </button>
                      </>
                    )}
                    {file.webViewLink && (
                      <a
                        href={file.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-[#141619]"
                        aria-label="Drive'da Aç"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setPendingAction({ type: 'delete', file })}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                      aria-label={`${file.name} dosyasını sil`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Explicit Confirmation Dialog for Destructive / Mutating Drive Actions */}
      {pendingAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-700" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#141619]">
                  {pendingAction.type === 'delete'
                    ? 'Google Drive Dosyasını Sil'
                    : 'Drive Dosyasını Güncelle'}
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {pendingAction.type === 'delete'
                    ? `"${pendingAction.file.name}" dosyası Google Drive hesabınızdan kalıcı olarak silinecek. Bu işlem geri alınamaz.`
                    : `"${pendingAction.file.name}" dosyasının içeriği aktif 4Sving sepetinizdeki ${items.length} ürünle üzerine yazılacak.`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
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
                  pendingAction.type === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#141619] hover:bg-slate-800'
                }`}
              >
                {mutating
                  ? 'İşleniyor...'
                  : pendingAction.type === 'delete'
                    ? 'Evet, Sil'
                    : 'Evet, Güncelle'}
              </button>
            </div>
          </div>
        </div>
      )}
        </div>
      )}
    </div>
  );
};

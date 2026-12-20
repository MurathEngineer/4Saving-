import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  Copy,
  ExternalLink,
  FileText,
  GraduationCap,
  Loader2,
  MessageSquare,
  Pin,
  Presentation,
  RefreshCw,
  Send,
  StickyNote,
  Trash2,
  Users,
  Video,
} from 'lucide-react';
import {
  auth,
  createUserKeepNote,
  deleteUserKeepNote,
  KeepNoteColor,
  KeepNoteRecord,
  loadUserKeepNotes,
  toggleUserKeepNotePin,
} from '../firebase';
import { DriveAuthError } from '../services/driveService';
import {
  buildBasketPlainText,
  CalendarEventItem,
  ChatMessageItem,
  ChatSpaceItem,
  ClassroomAnnouncement,
  ClassroomCourse,
  createBasketGoogleDoc,
  createBasketGoogleSlides,
  createCourseAnnouncement,
  createGoogleMeetSpace,
  createGroupGroceryForm,
  createShoppingCalendarEvent,
  createTaskInList,
  deleteCalendarEvent,
  deleteTaskFromList,
  DriveMimeFile,
  FormSummaryInfo,
  getFormDetailsAndResponses,
  GoogleContactItem,
  GoogleKeepApiNote,
  GoogleTaskItem,
  GoogleTaskList,
  listChatMessages,
  listChatSpaces,
  listClassroomCourses,
  listCourseAnnouncements,
  listGoogleContacts,
  listGoogleKeepApiNotes,
  listTaskLists,
  listTasksInList,
  listUpcomingCalendarEvents,
  listWorkspaceFilesByMime,
  MeetSpaceInfo,
  postChatMessage,
  toggleTaskStatus,
  WorkspaceServiceNoticeError,
} from '../services/workspaceSuiteService';
import { BasketItem, OptimizedBasketResult, RegionConfig } from '../types';

export type WorkspaceToolTab =
  | 'gmail'
  | 'sheets'
  | 'drive'
  | 'calendar'
  | 'tasks'
  | 'docs'
  | 'slides'
  | 'forms'
  | 'meet'
  | 'contacts'
  | 'classroom'
  | 'chat'
  | 'keep';

interface SuiteProps {
  tool: Exclude<WorkspaceToolTab, 'gmail' | 'sheets' | 'drive'>;
  accessToken: string;
  region: RegionConfig;
  budget: number;
  locationLabel: string;
  items: BasketItem[];
  optimized: OptimizedBasketResult;
  onTokenExpired: () => void;
  onSwitchTab: (tab: WorkspaceToolTab) => void;
}

interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

const CHAT_CONSOLE_URL =
  'https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=chromatic-grin-wm2sj';

export const WorkspaceSuiteSections: React.FC<SuiteProps> = ({
  tool,
  accessToken,
  region,
  budget,
  locationLabel,
  items,
  optimized,
  onTokenExpired,
  onSwitchTab,
}) => {
  const [loading, setLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chatSetupNotice, setChatSetupNotice] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);

  // Calendar state
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [eventTitle, setEventTitle] = useState(
    () => `4Sving Market Alışverişi (${region.culturalEdition})`
  );
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [eventTime, setEventTime] = useState('18:00');

  // Tasks state
  const [taskLists, setTaskLists] = useState<GoogleTaskList[]>([]);
  const [selectedTaskListId, setSelectedTaskListId] = useState<string>('');
  const [tasks, setTasks] = useState<GoogleTaskItem[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState('');

  // Docs & Slides & Forms Drive files
  const [docsFiles, setDocsFiles] = useState<DriveMimeFile[]>([]);
  const [docTitle, setDocTitle] = useState(
    () => `4Sving Alışveriş Raporu - ${new Date().toISOString().slice(0, 10)}`
  );
  const [slidesFiles, setSlidesFiles] = useState<DriveMimeFile[]>([]);
  const [slideTitle, setSlideTitle] = useState(
    () => `4Sving Bütçe Sunumu - ${new Date().toISOString().slice(0, 10)}`
  );
  const [formsFiles, setFormsFiles] = useState<DriveMimeFile[]>([]);
  const [formTitle, setFormTitle] = useState(
    () => `4Sving Ortak Market Talepleri - ${new Date().toISOString().slice(0, 10)}`
  );
  const [inspectedForm, setInspectedForm] = useState<FormSummaryInfo | null>(null);

  // Meet state
  const [meetSpaces, setMeetSpaces] = useState<MeetSpaceInfo[]>([]);

  // Contacts state
  const [contacts, setContacts] = useState<GoogleContactItem[]>([]);
  const [contactFilter, setContactFilter] = useState('');

  // Classroom state
  const [courses, setCourses] = useState<ClassroomCourse[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [announcements, setAnnouncements] = useState<ClassroomAnnouncement[]>([]);
  const [announcementText, setAnnouncementText] = useState('');

  // Chat state
  const [chatSpaces, setChatSpaces] = useState<ChatSpaceItem[]>([]);
  const [selectedChatSpace, setSelectedChatSpace] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [chatDraft, setChatDraft] = useState('');

  // Keep state (Firebase Firestore Notes + Enterprise Google Keep API sync)
  const [keepNotes, setKeepNotes] = useState<KeepNoteRecord[]>([]);
  const [keepTitle, setKeepTitle] = useState('');
  const [keepBody, setKeepBody] = useState('');
  const [keepColor, setKeepColor] = useState<KeepNoteColor>('amber');
  const [keepApiNotes, setKeepApiNotes] = useState<GoogleKeepApiNote[]>([]);
  const [keepApiLoading, setKeepApiLoading] = useState(false);

  const handleApiError = useCallback(
    (err: unknown) => {
      if (err instanceof DriveAuthError) {
        onTokenExpired();
        setError(err.message);
      } else if (err instanceof WorkspaceServiceNoticeError) {
        if (err.code === 'CHAT_SETUP_REQUIRED' || err.code === 'WORKSPACE_DOMAIN_REQUIRED') {
          setChatSetupNotice(err.message);
        } else {
          setError(err.message);
        }
      } else {
        setError(err instanceof Error ? err.message : 'İşlem sırasında beklenmeyen bir hata oluştu.');
      }
    },
    [onTokenExpired]
  );

  const loadCurrentTool = useCallback(async () => {
    setError(null);
    setChatSetupNotice(null);
    if (tool === 'meet') return;

    setLoading(true);
    try {
      if (tool === 'keep') {
        const uid = auth.currentUser?.uid;
        if (uid) {
          const notes = await loadUserKeepNotes(uid);
          setKeepNotes(notes);
        }
      } else if (tool === 'calendar') {
        const list = await listUpcomingCalendarEvents(accessToken);
        setEvents(list);
      } else if (tool === 'tasks') {
        const lists = await listTaskLists(accessToken);
        setTaskLists(lists);
        const targetId = selectedTaskListId || lists[0]?.id || '';
        if (targetId) {
          setSelectedTaskListId(targetId);
          const listTasks = await listTasksInList(accessToken, targetId);
          setTasks(listTasks);
        }
      } else if (tool === 'docs') {
        const list = await listWorkspaceFilesByMime(
          accessToken,
          'application/vnd.google-apps.document'
        );
        setDocsFiles(list);
      } else if (tool === 'slides') {
        const list = await listWorkspaceFilesByMime(
          accessToken,
          'application/vnd.google-apps.presentation'
        );
        setSlidesFiles(list);
      } else if (tool === 'forms') {
        const list = await listWorkspaceFilesByMime(
          accessToken,
          'application/vnd.google-apps.form'
        );
        setFormsFiles(list);
      } else if (tool === 'contacts') {
        const list = await listGoogleContacts(accessToken);
        setContacts(list);
      } else if (tool === 'classroom') {
        const list = await listClassroomCourses(accessToken);
        setCourses(list);
        const cid = selectedCourseId || list[0]?.id || '';
        if (cid) {
          setSelectedCourseId(cid);
          const ann = await listCourseAnnouncements(accessToken, cid);
          setAnnouncements(ann);
        }
      } else if (tool === 'chat') {
        const spaces = await listChatSpaces(accessToken);
        setChatSpaces(spaces);
        const firstSpace = selectedChatSpace || spaces[0]?.name || '';
        if (firstSpace) {
          setSelectedChatSpace(firstSpace);
          const msgs = await listChatMessages(accessToken, firstSpace);
          setChatMessages(msgs);
        }
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoading(false);
    }
  }, [accessToken, tool, selectedTaskListId, selectedCourseId, selectedChatSpace, handleApiError]);

  useEffect(() => {
    setNotice(null);
    setError(null);
    setChatSetupNotice(null);
    void loadCurrentTool();
  }, [tool, accessToken]); // eslint-disable-line react-hooks/exhaustive-deps

  const executeConfirmed = async () => {
    if (!confirmState) return;
    setMutating(true);
    setError(null);
    setNotice(null);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
    } catch (err) {
      handleApiError(err);
      setConfirmState(null);
    } finally {
      setMutating(false);
    }
  };

  const basketSummaryText = buildBasketPlainText({
    region,
    budget,
    locationLabel,
    items,
    optimized,
  });

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(`${label} panoya kopyalandı.`);
    } catch {
      setNotice('Kopyalama desteklenmiyor, bağlantıyı doğrudan seçebilirsiniz.');
    }
  };

  return (
    <div className="space-y-4">
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadCurrentTool()}
            className="underline font-semibold shrink-0"
          >
            Tekrar Dene
          </button>
        </div>
      )}

      {/* ===================== GOOGLE CALENDAR ===================== */}
      {tool === 'calendar' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <Calendar className="w-5 h-5 text-blue-600" />
              <div>
                <h2 className="text-base font-bold text-[#141619]">Alışveriş Rotasını Takvime Ekle</h2>
                <p className="text-xs text-slate-500">
                  {items.length} ürün · {optimized.storeGroups.length} market durağı
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Etkinlik Başlığı</label>
                <input
                  type="text"
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tarih</label>
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Saat</label>
                  <input
                    type="time"
                    value={eventTime}
                    onChange={(e) => setEventTime(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const start = new Date(`${eventDate}T${eventTime}:00`);
                  const end = new Date(start.getTime() + 60 * 60 * 1000);
                  setConfirmState({
                    title: 'Google Takvim Etkinliği Oluştur',
                    description: `"${eventTitle}" etkinliği ${eventDate} ${eventTime} için birincil Google Takviminize eklenecek.`,
                    confirmLabel: 'Evet, Takvime Ekle',
                    onConfirm: async () => {
                      const created = await createShoppingCalendarEvent(accessToken, {
                        summary: eventTitle.trim() || '4Sving Alışverişi',
                        startIso: start.toISOString(),
                        endIso: end.toISOString(),
                        location: locationLabel,
                        description: basketSummaryText,
                      });
                      setEvents((prev) => [created, ...prev]);
                      setNotice(`"${created.summary}" Google Takvim'e eklendi.`);
                    },
                  });
                }}
                className="w-full h-11 rounded-xl bg-[#141619] hover:bg-slate-800 text-white text-sm font-semibold transition-colors"
              >
                Takvime Planla
              </button>
            </div>
          </section>

          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-[#141619]">Yaklaşan Takvim Etkinlikleriniz</h2>
              <button
                type="button"
                onClick={() => void loadCurrentTool()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Yenile
              </button>
            </div>

            {loading ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((k) => (
                  <div key={k} className="h-14 rounded-xl bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : events.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                Yaklaşan Google Takvim etkinliği bulunamadı.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                {events.map((ev) => (
                  <li key={ev.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#141619] truncate">
                        {ev.summary || '(Başlıksız Etkinlik)'}
                      </div>
                      <div className="text-xs text-slate-500">
                        {ev.start?.dateTime
                          ? new Date(ev.start.dateTime).toLocaleString('tr-TR')
                          : ev.start?.date || '—'}
                        {ev.location ? ` · ${ev.location}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {ev.htmlLink && (
                        <a
                          href={ev.htmlLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"
                          aria-label="Takvimde Aç"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            title: 'Takvim Etkinliğini Sil',
                            description: `"${ev.summary || 'Bu etkinlik'}" Google Takvim hesabınızdan silinecek.`,
                            confirmLabel: 'Evet, Sil',
                            destructive: true,
                            onConfirm: async () => {
                              await deleteCalendarEvent(accessToken, ev.id);
                              setEvents((prev) => prev.filter((item) => item.id !== ev.id));
                              setNotice('Etkinlik Google Takvim\'den silindi.');
                            },
                          })
                        }
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        aria-label="Sil"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* ===================== GOOGLE TASKS ===================== */}
      {tool === 'tasks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <CheckSquare className="w-5 h-5 text-blue-600" />
              <div>
                <h2 className="text-base font-bold text-[#141619]">Google Tasks Alışveriş Listesi</h2>
                <p className="text-xs text-slate-500">
                  Sepet ürünlerini telefonunuzdaki Google Tasks&apos;a tek tıkla aktarın.
                </p>
              </div>
            </div>

            {taskLists.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Görev Listesi</label>
                <select
                  value={selectedTaskListId}
                  onChange={async (e) => {
                    const nextId = e.target.value;
                    setSelectedTaskListId(nextId);
                    setLoading(true);
                    try {
                      setTasks(await listTasksInList(accessToken, nextId));
                    } catch (err) {
                      handleApiError(err);
                    } finally {
                      setLoading(false);
                    }
                  }}
                  className="w-full h-10 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl"
                >
                  {taskLists.map((tl) => (
                    <option key={tl.id} value={tl.id}>
                      {tl.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              disabled={!selectedTaskListId || items.length === 0}
              onClick={() =>
                setConfirmState({
                  title: 'Sepeti Google Tasks\'a Aktar',
                  description: `Aktif sepetinizdeki ${items.length} ürün seçili Google Tasks listesine tek tek görev olarak eklenecek.`,
                  confirmLabel: 'Evet, Görevleri Oluştur',
                  onConfirm: async () => {
                    const created: GoogleTaskItem[] = [];
                    for (const item of items.slice(0, 15)) {
                      const t = await createTaskInList(accessToken, selectedTaskListId, {
                        title: `${item.name} (${item.quantity} ${item.unit})`,
                        notes: `4Sving · ${locationLabel}`,
                      });
                      created.push(t);
                    }
                    setTasks((prev) => [...created, ...prev]);
                    setNotice(`${created.length} sepet ürünü Google Tasks'a eklendi.`);
                  },
                })
              }
              className="w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#141619] text-sm font-bold transition-colors disabled:opacity-50"
            >
              Aktif Sepeti Görevlere Aktar ({items.length} ürün)
            </button>

            <div className="pt-3 border-t border-slate-100 flex gap-2">
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Tekil görev ekle..."
                className="flex-1 h-10 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
              />
              <button
                type="button"
                disabled={!selectedTaskListId || !newTaskTitle.trim()}
                onClick={() =>
                  setConfirmState({
                    title: 'Yeni Görev Ekle',
                    description: `"${newTaskTitle.trim()}" görevi seçili Google Tasks listenize eklenecek.`,
                    confirmLabel: 'Ekle',
                    onConfirm: async () => {
                      const created = await createTaskInList(accessToken, selectedTaskListId, {
                        title: newTaskTitle.trim(),
                      });
                      setTasks((prev) => [created, ...prev]);
                      setNewTaskTitle('');
                      setNotice('Yeni görev eklendi.');
                    },
                  })
                }
                className="h-10 px-4 rounded-xl bg-[#141619] text-white text-xs font-semibold disabled:opacity-50"
              >
                Ekle
              </button>
            </div>
          </section>

          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#141619]">Görevleriniz</h2>
              <button
                type="button"
                onClick={() => void loadCurrentTool()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Yenile
              </button>
            </div>

            {loading ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((k) => (
                  <div key={k} className="h-12 rounded-xl bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : tasks.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                Bu Google Tasks listesinde henüz görev yok.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                {tasks.map((t) => (
                  <li key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const updated = await toggleTaskStatus(accessToken, selectedTaskListId, t);
                          setTasks((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
                        } catch (err) {
                          handleApiError(err);
                        }
                      }}
                      className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                    >
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${
                          t.status === 'completed' ? 'text-emerald-600' : 'text-slate-300'
                        }`}
                      />
                      <span
                        className={`text-sm truncate ${
                          t.status === 'completed'
                            ? 'line-through text-slate-400'
                            : 'font-medium text-[#141619]'
                        }`}
                      >
                        {t.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: 'Görevi Sil',
                          description: `"${t.title}" görevi Google Tasks listenizden silinecek.`,
                          confirmLabel: 'Evet, Sil',
                          destructive: true,
                          onConfirm: async () => {
                            await deleteTaskFromList(accessToken, selectedTaskListId, t.id);
                            setTasks((prev) => prev.filter((x) => x.id !== t.id));
                            setNotice('Görev silindi.');
                          },
                        })
                      }
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      aria-label="Sil"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* ===================== GOOGLE DOCS ===================== */}
      {tool === 'docs' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <FileText className="w-5 h-5 text-blue-600" />
              <div>
                <h2 className="text-base font-bold text-[#141619]">Google Docs Raporu Oluştur</h2>
                <p className="text-xs text-slate-500">
                  Sepet analizi, market dağılımı ve tasarruf özetini Google Doküman olarak kaydet.
                </p>
              </div>
            </div>
            <input
              type="text"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
            />
            <button
              type="button"
              onClick={() =>
                setConfirmState({
                  title: 'Yeni Google Docs Belgesi Oluştur',
                  description: `"${docTitle.trim() || '4Sving Raporu'}" başlığıyla Google Drive hesabınızda yeni bir Google Docs belgesi oluşturulacak.`,
                  confirmLabel: 'Evet, Belgeyi Oluştur',
                  onConfirm: async () => {
                    const created = await createBasketGoogleDoc(
                      accessToken,
                      docTitle.trim() || '4Sving Alışveriş Raporu',
                      basketSummaryText
                    );
                    setDocsFiles((prev) => [
                      {
                        id: created.documentId,
                        name: created.title,
                        modifiedTime: new Date().toISOString(),
                        webViewLink: created.url,
                      },
                      ...prev,
                    ]);
                    setNotice(`"${created.title}" Google Docs belgesi oluşturuldu.`);
                  },
                })
              }
              className="w-full h-11 rounded-xl bg-[#141619] hover:bg-slate-800 text-white text-sm font-semibold"
            >
              Google Docs&apos;ta Oluştur
            </button>
          </section>

          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#141619]">Son Google Docs Belgeleriniz</h2>
              <button
                type="button"
                onClick={() => void loadCurrentTool()}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Yenile
              </button>
            </div>
            {loading ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((k) => (
                  <div key={k} className="h-12 rounded-xl bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : docsFiles.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">Google Docs belgesi bulunamadı.</p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-[400px] overflow-y-auto">
                {docsFiles.map((f) => (
                  <li key={f.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#141619] truncate">{f.name}</div>
                      <div className="text-xs text-slate-500">
                        {f.modifiedTime ? new Date(f.modifiedTime).toLocaleDateString('tr-TR') : '—'}
                      </div>
                    </div>
                    <a
                      href={f.webViewLink || `https://docs.google.com/document/d/${encodeURIComponent(f.id)}/edit`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border border-slate-200 text-xs font-semibold text-[#141619] hover:bg-slate-50 shrink-0"
                    >
                      Aç <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* ===================== GOOGLE SLIDES ===================== */}
      {tool === 'slides' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <Presentation className="w-5 h-5 text-amber-600" />
              <div>
                <h2 className="text-base font-bold text-[#141619]">Google Slides Bütçe Sunumu</h2>
                <p className="text-xs text-slate-500">
                  Aile veya ekip bütçe toplantıları için otomatik 4Sving tasarruf sunumu üret.
                </p>
              </div>
            </div>
            <input
              type="text"
              value={slideTitle}
              onChange={(e) => setSlideTitle(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
            />
            <button
              type="button"
              onClick={() =>
                setConfirmState({
                  title: 'Yeni Google Slides Sunumu Oluştur',
                  description: `"${slideTitle.trim() || '4Sving Sunumu'}" başlığıyla Google Slides sunumu oluşturulacak.`,
                  confirmLabel: 'Evet, Sunumu Oluştur',
                  onConfirm: async () => {
                    const created = await createBasketGoogleSlides(accessToken, {
                      title: slideTitle.trim() || '4Sving Bütçe Sunumu',
                      subtitle: `${region.culturalEdition} · ${locationLabel}`,
                      summaryBody: basketSummaryText,
                    });
                    setSlidesFiles((prev) => [
                      {
                        id: created.presentationId,
                        name: created.title,
                        modifiedTime: new Date().toISOString(),
                        webViewLink: created.url,
                      },
                      ...prev,
                    ]);
                    setNotice(`"${created.title}" Google Slides sunumu oluşturuldu.`);
                  },
                })
              }
              className="w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#141619] text-sm font-bold"
            >
              Google Slides&apos;ta Oluştur
            </button>
          </section>

          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#141619]">Son Google Slides Sunumlarınız</h2>
              <button
                type="button"
                onClick={() => void loadCurrentTool()}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Yenile
              </button>
            </div>
            {loading ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((k) => (
                  <div key={k} className="h-12 rounded-xl bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : slidesFiles.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">Google Slides sunumu bulunamadı.</p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-[400px] overflow-y-auto">
                {slidesFiles.map((f) => (
                  <li key={f.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#141619] truncate">{f.name}</div>
                      <div className="text-xs text-slate-500">
                        {f.modifiedTime ? new Date(f.modifiedTime).toLocaleDateString('tr-TR') : '—'}
                      </div>
                    </div>
                    <a
                      href={f.webViewLink || `https://docs.google.com/presentation/d/${encodeURIComponent(f.id)}/edit`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border border-slate-200 text-xs font-semibold text-[#141619] hover:bg-slate-50 shrink-0"
                    >
                      Aç <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* ===================== GOOGLE FORMS ===================== */}
      {tool === 'forms' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <ClipboardList className="w-5 h-5 text-violet-600" />
              <div>
                <h2 className="text-base font-bold text-[#141619]">Ortak Alışveriş Talep Formu</h2>
                <p className="text-xs text-slate-500">
                  Ev arkadaşlarınızdan veya ailenizden ürün taleplerini Google Forms ile toplayın.
                </p>
              </div>
            </div>
            <input
              type="text"
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
            />
            <button
              type="button"
              onClick={() =>
                setConfirmState({
                  title: 'Yeni Google Form Oluştur',
                  description: `"${formTitle.trim() || '4Sving Talep Formu'}" başlığıyla ürün ve bütçe soruları içeren bir Google Form oluşturulacak.`,
                  confirmLabel: 'Evet, Formu Oluştur',
                  onConfirm: async () => {
                    const created = await createGroupGroceryForm(accessToken, {
                      title: formTitle.trim() || '4Sving Ortak Market Talepleri',
                      locationLabel,
                      currencySymbol: region.currencySymbol,
                    });
                    setFormsFiles((prev) => [
                      {
                        id: created.formId,
                        name: created.title,
                        modifiedTime: new Date().toISOString(),
                        webViewLink: created.editUrl,
                      },
                      ...prev,
                    ]);
                    setNotice(`"${created.title}" Google Form oluşturuldu.`);
                  },
                })
              }
              className="w-full h-11 rounded-xl bg-[#141619] hover:bg-slate-800 text-white text-sm font-semibold"
            >
              Google Form Oluştur
            </button>

            {inspectedForm && (
              <div className="p-3.5 rounded-xl bg-[#F7F8FA] border border-slate-200 space-y-2 text-xs">
                <div className="font-bold text-[#141619]">{inspectedForm.title}</div>
                <div className="text-slate-600">
                  {inspectedForm.questionCount} soru · <strong>{inspectedForm.responseCount} yanıt</strong>
                </div>
                {inspectedForm.responderUri && (
                  <a
                    href={inspectedForm.responderUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-violet-700 font-semibold underline"
                  >
                    Yanıt Linkini Aç <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}
          </section>

          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#141619]">Google Formlarınız</h2>
              <button
                type="button"
                onClick={() => void loadCurrentTool()}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Yenile
              </button>
            </div>
            {loading ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((k) => (
                  <div key={k} className="h-12 rounded-xl bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : formsFiles.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">Google Form bulunamadı.</p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-[400px] overflow-y-auto">
                {formsFiles.map((f) => (
                  <li key={f.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#141619] truncate">{f.name}</div>
                      <div className="text-xs text-slate-500">
                        {f.modifiedTime ? new Date(f.modifiedTime).toLocaleDateString('tr-TR') : '—'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const info = await getFormDetailsAndResponses(accessToken, f.id);
                            setInspectedForm(info);
                          } catch (err) {
                            handleApiError(err);
                          }
                        }}
                        className="px-2.5 h-8 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Yanıtları Gör
                      </button>
                      <a
                        href={f.webViewLink || `https://docs.google.com/forms/d/${encodeURIComponent(f.id)}/edit`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"
                        aria-label="Formu Aç"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* ===================== GOOGLE MEET ===================== */}
      {tool === 'meet' && (
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                <Video className="w-5 h-5 text-emerald-700" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#141619]">Google Meet Alışveriş Görüşmesi</h2>
                <p className="text-xs text-slate-500">
                  Aileniz veya ekip arkadaşlarınızla anında canlı görüntülü alışveriş toplantısı başlatın.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                setConfirmState({
                  title: 'Yeni Google Meet Odası Oluştur',
                  description: 'Google hesabınızda yeni ve paylaşılabilir bir Google Meet toplantı bağlantısı oluşturulacak.',
                  confirmLabel: 'Evet, Meet Odası Oluştur',
                  onConfirm: async () => {
                    const space = await createGoogleMeetSpace(accessToken);
                    setMeetSpaces((prev) => [space, ...prev]);
                    setNotice(`Google Meet bağlantısı hazır: ${space.meetingCode}`);
                  },
                })
              }
              className="h-11 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
            >
              Anında Meet Odası Oluştur
            </button>
          </div>

          {meetSpaces.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Henüz bu oturumda oluşturulmuş bir Google Meet odası yok.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {meetSpaces.map((s) => (
                <li key={s.name} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-[#141619] font-mono-num">{s.meetingCode}</div>
                    <div className="text-xs text-slate-500">{s.meetingUri}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyToClipboard(s.meetingUri, 'Meet bağlantısı')}
                      className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Copy className="w-3.5 h-3.5" /> Kopyala
                    </button>
                    <a
                      href={s.meetingUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl bg-[#141619] text-white text-xs font-semibold hover:bg-slate-800"
                    >
                      Toplantıya Katıl <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* ===================== GOOGLE CONTACTS ===================== */}
      {tool === 'contacts' && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Users className="w-5 h-5 text-blue-600" />
              <div>
                <h2 className="text-base font-bold text-[#141619]">Google Kişileriniz</h2>
                <p className="text-xs text-slate-500">
                  Sepet paylaşımı için aile ve arkadaşlarınızın e-posta adreslerine hızlıca erişin.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={contactFilter}
                onChange={(e) => setContactFilter(e.target.value)}
                placeholder="Kişi ara..."
                className="h-9 px-3 text-xs bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
              />
              <button
                type="button"
                onClick={() => void loadCurrentTool()}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Yenile
              </button>
            </div>
          </div>

          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3, 4].map((k) => (
                <div key={k} className="h-12 rounded-xl bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : contacts.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              Google Kişiler hesabınızda görüntülenecek kişi bulunamadı.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-[440px] overflow-y-auto">
              {contacts
                .filter(
                  (c) =>
                    !contactFilter.trim() ||
                    c.displayName.toLowerCase().includes(contactFilter.toLowerCase()) ||
                    c.email.toLowerCase().includes(contactFilter.toLowerCase())
                )
                .map((c) => (
                  <li key={c.resourceName} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#141619] truncate">{c.displayName}</div>
                      <div className="text-xs text-slate-500 truncate">
                        {[c.email, c.phone].filter(Boolean).join(' · ') || 'İletişim bilgisi yok'}
                      </div>
                    </div>
                    {c.email && (
                      <button
                        type="button"
                        onClick={() => void copyToClipboard(c.email, `${c.displayName} e-posta adresi`)}
                        className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
                      >
                        <Copy className="w-3.5 h-3.5" /> E-postayı Kopyala
                      </button>
                    )}
                  </li>
                ))}
            </ul>
          )}
        </section>
      )}

      {/* ===================== GOOGLE CLASSROOM ===================== */}
      {tool === 'classroom' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <GraduationCap className="w-5 h-5 text-emerald-700" />
              <div>
                <h2 className="text-base font-bold text-[#141619]">Google Classroom Duyuru Paylaş</h2>
                <p className="text-xs text-slate-500">
                  Sınıf etkinlik veya malzeme bütçesi listesini ders akışında paylaşın.
                </p>
              </div>
            </div>

            {chatSetupNotice && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                {chatSetupNotice}
              </div>
            )}

            {courses.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Sınıf / Ders</label>
                <select
                  value={selectedCourseId}
                  onChange={async (e) => {
                    const cid = e.target.value;
                    setSelectedCourseId(cid);
                    setLoading(true);
                    try {
                      setAnnouncements(await listCourseAnnouncements(accessToken, cid));
                    } catch (err) {
                      handleApiError(err);
                    } finally {
                      setLoading(false);
                    }
                  }}
                  className="w-full h-10 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.section ? `(${c.section})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <textarea
              rows={4}
              value={announcementText}
              onChange={(e) => setAnnouncementText(e.target.value)}
              placeholder="Sınıf duyurusu yazın veya alttaki düğmeyle 4Sving sepetini doldurun..."
              className="w-full p-3 text-xs bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
            />

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAnnouncementText(basketSummaryText)}
                className="flex-1 h-10 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Sepeti Metne Ekle
              </button>
              <button
                type="button"
                disabled={!selectedCourseId || !announcementText.trim()}
                onClick={() =>
                  setConfirmState({
                    title: 'Classroom Duyurusu Yayınla',
                    description: 'Yazdığınız duyuru seçili Google Classroom sınıfındaki tüm üyelerle paylaşılacak.',
                    confirmLabel: 'Evet, Yayınla',
                    onConfirm: async () => {
                      const created = await createCourseAnnouncement(
                        accessToken,
                        selectedCourseId,
                        announcementText.trim()
                      );
                      setAnnouncements((prev) => [created, ...prev]);
                      setAnnouncementText('');
                      setNotice('Duyuru Google Classroom sınıfında yayınlandı.');
                    },
                  })
                }
                className="flex-1 h-10 rounded-xl bg-[#141619] text-white text-xs font-semibold disabled:opacity-50"
              >
                Duyuru Yayınla
              </button>
            </div>
          </section>

          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#141619]">Aktif Sınıflar & Duyurular</h2>
              <button
                type="button"
                onClick={() => void loadCurrentTool()}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Yenile
              </button>
            </div>
            {loading ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((k) => (
                  <div key={k} className="h-12 rounded-xl bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : courses.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                Bu hesapta aktif Google Classroom sınıfı bulunamadı.
              </p>
            ) : announcements.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                Seçili sınıfta henüz duyuru bulunmuyor.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-[400px] overflow-y-auto">
                {announcements.map((a) => (
                  <li key={a.id} className="py-3 space-y-1">
                    <p className="text-sm text-[#141619] whitespace-pre-line">{a.text}</p>
                    <div className="text-xs text-slate-500">
                      {a.creationTime ? new Date(a.creationTime).toLocaleString('tr-TR') : ''}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* ===================== GOOGLE CHAT ===================== */}
      {tool === 'chat' && (
        <div className="space-y-4">
          {chatSetupNotice && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2 text-xs text-amber-950">
              <div className="font-bold">Google Chat API Ön Koşulları</div>
              <p className="leading-relaxed">{chatSetupNotice}</p>
              <p className="leading-relaxed text-amber-900">
                Google Chat API yalnızca <strong>Google Workspace (Business / Enterprise)</strong>{' '}
                hesaplarında çalışır (bireysel <code>@gmail.com</code> hesapları desteklenmez) ve
                Google Cloud Console üzerinde Chat uygulamasının bir kez yapılandırılması gerekir:
              </p>
              <a
                href={CHAT_CONSOLE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold underline text-amber-950"
              >
                Google Cloud Console · Chat API Yapılandırması <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <MessageSquare className="w-5 h-5 text-emerald-600" />
                <div>
                  <h2 className="text-base font-bold text-[#141619]">Google Chat Alanına Gönder</h2>
                  <p className="text-xs text-slate-500">
                    Workspace ekibinizle güncel 4Sving sepetini doğrudan Chat alanında paylaşın.
                  </p>
                </div>
              </div>

              {chatSpaces.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Chat Alanı</label>
                  <select
                    value={selectedChatSpace}
                    onChange={async (e) => {
                      const nextSpace = e.target.value;
                      setSelectedChatSpace(nextSpace);
                      setLoading(true);
                      try {
                        setChatMessages(await listChatMessages(accessToken, nextSpace));
                      } catch (err) {
                        handleApiError(err);
                      } finally {
                        setLoading(false);
                      }
                    }}
                    className="w-full h-10 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl"
                  >
                    {chatSpaces.map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.displayName || s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <textarea
                rows={4}
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                placeholder="Chat mesajı yazın..."
                className="w-full p-3 text-xs bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setChatDraft(basketSummaryText)}
                  className="flex-1 h-10 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Sepeti Doldur
                </button>
                <button
                  type="button"
                  disabled={!selectedChatSpace || !chatDraft.trim()}
                  onClick={() =>
                    setConfirmState({
                      title: 'Google Chat Mesajı Gönder',
                      description: 'Mesajınız seçili Google Chat alanındaki üyelere gönderilecek.',
                      confirmLabel: 'Evet, Gönder',
                      onConfirm: async () => {
                        const sent = await postChatMessage(
                          accessToken,
                          selectedChatSpace,
                          chatDraft.trim()
                        );
                        setChatMessages((prev) => [sent, ...prev]);
                        setChatDraft('');
                        setNotice('Mesaj Google Chat alanına gönderildi.');
                      },
                    })
                  }
                  className="flex-1 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" /> Gönder
                </button>
              </div>
            </section>

            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#141619]">Son Chat Mesajları</h2>
                <button
                  type="button"
                  onClick={() => void loadCurrentTool()}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Yenile
                </button>
              </div>
              {loading ? (
                <div className="space-y-2.5">
                  {[1, 2, 3].map((k) => (
                    <div key={k} className="h-12 rounded-xl bg-slate-100 animate-pulse" />
                  ))}
                </div>
              ) : chatSpaces.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  Görüntülenecek Google Chat alanı bulunamadı.
                </p>
              ) : chatMessages.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">Bu alanda henüz mesaj yok.</p>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
                  {chatMessages.map((m) => (
                    <li key={m.name} className="py-3 space-y-1">
                      <div className="text-xs font-semibold text-slate-700">
                        {m.sender?.displayName || m.sender?.name || 'Üye'}
                      </div>
                      <p className="text-sm text-[#141619] whitespace-pre-line">{m.text || ''}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      {/* ===================== GOOGLE KEEP (FIRESTORE KEEP NOTES + ENTERPRISE KEEP API) ===================== */}
      {tool === 'keep' && (
        <div className="space-y-4">
          {chatSetupNotice && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-1.5 text-xs text-amber-950">
              <div className="font-bold">Google Keep API (Kurumsal Workspace) Bilgisi</div>
              <p className="leading-relaxed">{chatSetupNotice}</p>
              <p className="leading-relaxed text-amber-900">
                Google Keep API (<code>keep.googleapis.com</code>) yalnızca Enterprise Google Workspace
                alan adı delegasyonuyla çalışır. Notlarınız aşağıda Firebase hesabınızla güvenle
                senkronize edilmeye devam eder.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 5 Columns: Create Keep Note (Firebase Firestore Synced) */}
            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <StickyNote className="w-5 h-5 text-amber-600" />
                <div>
                  <h2 className="text-base font-bold text-[#141619]">4Sving Keep Notları</h2>
                  <p className="text-xs text-slate-500">
                    Alışveriş notlarınızı ve sepet özetlerinizi bulutta saklayın.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <input
                  type="text"
                  value={keepTitle}
                  onChange={(e) => setKeepTitle(e.target.value)}
                  placeholder="Not başlığı (örn. Hafta sonu pazar listesi)"
                  maxLength={120}
                  className="w-full h-10 px-3 text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
                />
                <textarea
                  rows={5}
                  value={keepBody}
                  onChange={(e) => setKeepBody(e.target.value)}
                  placeholder="Not içeriği veya ürün listesi..."
                  maxLength={2000}
                  className="w-full p-3 text-xs bg-[#F7F8FA] border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#141619]"
                />

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Not rengi">
                    {(
                      [
                        { id: 'amber', cls: 'bg-amber-300 border-amber-500' },
                        { id: 'emerald', cls: 'bg-emerald-300 border-emerald-500' },
                        { id: 'sky', cls: 'bg-sky-300 border-sky-500' },
                        { id: 'rose', cls: 'bg-rose-300 border-rose-500' },
                        { id: 'slate', cls: 'bg-slate-200 border-slate-500' },
                      ] as const
                    ).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setKeepColor(c.id)}
                        className={`w-6 h-6 rounded-full border-2 transition-transform ${c.cls} ${
                          keepColor === c.id ? 'scale-110 ring-2 ring-[#141619]/30' : 'opacity-70'
                        }`}
                        aria-label={`Renk ${c.id}`}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setKeepTitle(`4Sving Sepet (${region.culturalEdition})`);
                      setKeepBody(basketSummaryText);
                    }}
                    className="px-3 h-8 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Sepeti Doldur
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!auth.currentUser || (!keepTitle.trim() && !keepBody.trim())}
                  onClick={async () => {
                    const currentUser = auth.currentUser;
                    if (!currentUser) return;
                    setMutating(true);
                    setError(null);
                    try {
                      const created = await createUserKeepNote(currentUser, {
                        title: keepTitle.trim() || '4Sving Alışveriş Notu',
                        body: keepBody.trim(),
                        color: keepColor,
                        regionCode: region.code,
                        budget,
                      });
                      setKeepNotes((prev) => [created, ...prev]);
                      setKeepTitle('');
                      setKeepBody('');
                      setNotice(`"${created.title}" Keep notlarınıza kaydedildi.`);
                    } catch (err) {
                      handleApiError(err);
                    } finally {
                      setMutating(false);
                    }
                  }}
                  className="w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#141619] text-sm font-bold disabled:opacity-50"
                >
                  Notu Kaydet
                </button>
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={keepApiLoading}
                  onClick={async () => {
                    setKeepApiLoading(true);
                    setChatSetupNotice(null);
                    setError(null);
                    try {
                      const notes = await listGoogleKeepApiNotes(accessToken);
                      setKeepApiNotes(notes);
                      setNotice(`Google Keep API'den ${notes.length} not senkronize edildi.`);
                    } catch (err) {
                      handleApiError(err);
                    } finally {
                      setKeepApiLoading(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-[#141619] hover:bg-slate-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${keepApiLoading ? 'animate-spin' : ''}`} />
                  Google Keep API Eşitle
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchTab('tasks')}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <CheckSquare className="w-3.5 h-3.5" /> Google Tasks
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchTab('docs')}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FileText className="w-3.5 h-3.5" /> Google Docs
                </button>
              </div>
            </section>

            {/* Right 7 Columns: Saved Keep Notes Grid */}
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#141619]">Kayıtlı Notlarınız</h2>
                <button
                  type="button"
                  onClick={() => void loadCurrentTool()}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Yenile
                </button>
              </div>

              {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[1, 2, 3, 4].map((k) => (
                    <div key={k} className="h-32 rounded-xl bg-slate-100 animate-pulse" />
                  ))}
                </div>
              ) : keepNotes.length === 0 && keepApiNotes.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  Henüz kayıtlı Keep notunuz yok. Sol taraftan yeni bir alışveriş notu oluşturabilirsiniz.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {keepNotes.map((note) => {
                    const toneMap: Record<KeepNoteColor, string> = {
                      amber: 'bg-amber-50/80 border-amber-200',
                      emerald: 'bg-emerald-50/80 border-emerald-200',
                      sky: 'bg-sky-50/80 border-sky-200',
                      rose: 'bg-rose-50/80 border-rose-200',
                      slate: 'bg-slate-50 border-slate-200',
                    };
                    return (
                      <article
                        key={note.id}
                        className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${toneMap[note.color]}`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm font-bold text-[#141619] leading-snug">
                              {note.title}
                            </h3>
                            <button
                              type="button"
                              onClick={async () => {
                                const uid = auth.currentUser?.uid;
                                if (!uid) return;
                                try {
                                  const nextPinned = !note.pinned;
                                  await toggleUserKeepNotePin(uid, note.id, nextPinned);
                                  setKeepNotes((prev) =>
                                    prev
                                      .map((n) =>
                                        n.id === note.id ? { ...n, pinned: nextPinned } : n
                                      )
                                      .sort(
                                        (a, b) =>
                                          Number(b.pinned) - Number(a.pinned) ||
                                          b.updatedAt.localeCompare(a.updatedAt)
                                      )
                                  );
                                } catch (err) {
                                  handleApiError(err);
                                }
                              }}
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                note.pinned
                                  ? 'bg-[#141619] text-white'
                                  : 'text-slate-500 hover:bg-white/80'
                              }`}
                              aria-label="Sabitle"
                            >
                              <Pin className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {note.body && (
                            <p className="text-xs text-slate-700 whitespace-pre-line line-clamp-6">
                              {note.body}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-black/5">
                          <span className="text-[11px] text-slate-500">
                            {new Date(note.updatedAt).toLocaleDateString('tr-TR')}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                void copyToClipboard(
                                  `${note.title}\n${note.body}`,
                                  'Not içeriği'
                                )
                              }
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:bg-white/80"
                              aria-label="Kopyala"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmState({
                                  title: 'Keep Notunu Sil',
                                  description: `"${note.title}" notu hesabınızdan kalıcı olarak silinecek.`,
                                  confirmLabel: 'Evet, Sil',
                                  destructive: true,
                                  onConfirm: async () => {
                                    const uid = auth.currentUser?.uid;
                                    if (!uid) return;
                                    await deleteUserKeepNote(uid, note.id);
                                    setKeepNotes((prev) => prev.filter((n) => n.id !== note.id));
                                    setNotice('Not silindi.');
                                  },
                                })
                              }
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                              aria-label="Sil"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}

                  {keepApiNotes.map((kn) => (
                    <article
                      key={kn.name}
                      className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-1.5"
                    >
                      <h3 className="text-sm font-bold text-[#141619]">
                        {kn.title || 'Google Keep Notu'}
                      </h3>
                      <p className="text-xs text-slate-700 whitespace-pre-line">
                        {kn.body?.text?.text ||
                          kn.body?.list?.listItems
                            ?.map((li) => `${li.checked ? '☑' : '☐'} ${li.text?.text || ''}`)
                            .join('\n') ||
                          ''}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* ===================== EXPLICIT CONFIRMATION MODAL ===================== */}
      {confirmState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-700" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#141619]">{confirmState.title}</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {confirmState.description}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                disabled={mutating}
                className="h-10 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                İptal
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmed()}
                disabled={mutating}
                className={`h-10 px-4 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-60 ${
                  confirmState.destructive
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#141619] hover:bg-slate-800'
                }`}
              >
                {mutating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {mutating ? 'İşleniyor...' : confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

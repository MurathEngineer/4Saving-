import { DriveAuthError } from './driveService';
import { BasketItem, OptimizedBasketResult, RegionConfig } from '../types';

export class WorkspaceServiceNoticeError extends Error {
  readonly code: 'CHAT_SETUP_REQUIRED' | 'WORKSPACE_DOMAIN_REQUIRED' | 'API_ERROR';
  constructor(
    message: string,
    code: 'CHAT_SETUP_REQUIRED' | 'WORKSPACE_DOMAIN_REQUIRED' | 'API_ERROR' = 'API_ERROR'
  ) {
    super(message);
    this.name = 'WorkspaceServiceNoticeError';
    this.code = code;
  }
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: { message?: string } };
    return data?.error?.message || fallback;
  } catch {
    return fallback;
  }
}

async function workspaceFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {},
  options?: { allow403AsServiceError?: boolean; serviceLabel?: string }
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });

  if (res.status === 401) {
    throw new DriveAuthError(
      'Google oturumunuzun süresi doldu. Lütfen Google hesabınızı yeniden bağlayın.'
    );
  }

  if (!res.ok) {
    const msg = await parseErrorMessage(res, `HTTP ${res.status} hatası oluştu.`);
    if (res.status === 403 && !options?.allow403AsServiceError) {
      throw new DriveAuthError(
        `${options?.serviceLabel || 'Google Workspace'} erişim izni eksik veya süresi doldu. Lütfen tekrar bağlanın. (${msg})`
      );
    }
    if (res.status === 404 && msg.toLowerCase().includes('chat app not found')) {
      throw new WorkspaceServiceNoticeError(msg, 'CHAT_SETUP_REQUIRED');
    }
    if (res.status === 403 && options?.allow403AsServiceError) {
      throw new WorkspaceServiceNoticeError(msg, 'WORKSPACE_DOMAIN_REQUIRED');
    }
    throw new Error(msg);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export function buildBasketPlainText(params: {
  region: RegionConfig;
  budget: number;
  locationLabel: string;
  items: BasketItem[];
  optimized: OptimizedBasketResult;
}): string {
  const { region, budget, locationLabel, items, optimized } = params;
  const lines: string[] = [
    `4Sving Alışveriş Planı — ${region.culturalEdition} (${region.nativeCountryName})`,
    `Konum: ${locationLabel}`,
    `Hedef Bütçe: ${region.currencySymbol}${budget.toFixed(2)} | Optimize Toplam: ${region.currencySymbol}${optimized.totalCost.toFixed(2)} | Tahmini Tasarruf: +${region.currencySymbol}${optimized.totalSavings.toFixed(2)}`,
    '',
    `Ürün Listesi (${items.length} kalem):`,
  ];

  for (const group of optimized.storeGroups) {
    lines.push(`\n• ${group.platformName} (${region.currencySymbol}${group.subtotal.toFixed(2)}):`);
    for (const entry of group.items) {
      const cost = entry.chosenOffer?.estimatedCostForTarget ?? entry.averageCost;
      lines.push(
        `  - ${entry.item.name} (${entry.adjustedQuantity} ${entry.item.unit}) — ${region.currencySymbol}${cost.toFixed(2)}`
      );
    }
  }

  if (optimized.storeGroups.length === 0) {
    for (const item of items) {
      lines.push(`- ${item.name} (${item.quantity} ${item.unit})`);
    }
  }

  return lines.join('\n');
}

// ======================= 1. GOOGLE CALENDAR =======================
export interface CalendarEventItem {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

export async function listUpcomingCalendarEvents(
  accessToken: string
): Promise<CalendarEventItem[]> {
  const timeMin = encodeURIComponent(new Date().toISOString());
  const data = await workspaceFetch<{ items?: CalendarEventItem[] }>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${timeMin}&maxResults=15&singleEvents=true&orderBy=startTime`,
    accessToken,
    {},
    { serviceLabel: 'Google Takvim' }
  );
  return data.items ?? [];
}

export async function createShoppingCalendarEvent(
  accessToken: string,
  params: {
    summary: string;
    startIso: string;
    endIso: string;
    location: string;
    description: string;
  }
): Promise<CalendarEventItem> {
  return workspaceFetch<CalendarEventItem>(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        summary: params.summary,
        location: params.location,
        description: params.description,
        start: { dateTime: params.startIso },
        end: { dateTime: params.endIso },
      }),
    },
    { serviceLabel: 'Google Takvim' }
  );
}

export async function deleteCalendarEvent(accessToken: string, eventId: string): Promise<void> {
  await workspaceFetch<void>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    accessToken,
    { method: 'DELETE' },
    { serviceLabel: 'Google Takvim' }
  );
}

// ======================= 2. GOOGLE TASKS =======================
export interface GoogleTaskList {
  id: string;
  title: string;
}

export interface GoogleTaskItem {
  id: string;
  title: string;
  notes?: string;
  status: 'needsAction' | 'completed';
  due?: string;
}

export async function listTaskLists(accessToken: string): Promise<GoogleTaskList[]> {
  const data = await workspaceFetch<{ items?: GoogleTaskList[] }>(
    'https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=20',
    accessToken,
    {},
    { serviceLabel: 'Google Tasks' }
  );
  return data.items ?? [];
}

export async function listTasksInList(
  accessToken: string,
  taskListId: string
): Promise<GoogleTaskItem[]> {
  const data = await workspaceFetch<{ items?: GoogleTaskItem[] }>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks?showCompleted=true&maxResults=40`,
    accessToken,
    {},
    { serviceLabel: 'Google Tasks' }
  );
  return data.items ?? [];
}

export async function createTaskInList(
  accessToken: string,
  taskListId: string,
  payload: { title: string; notes?: string }
): Promise<GoogleTaskItem> {
  return workspaceFetch<GoogleTaskItem>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    { serviceLabel: 'Google Tasks' }
  );
}

export async function toggleTaskStatus(
  accessToken: string,
  taskListId: string,
  task: GoogleTaskItem
): Promise<GoogleTaskItem> {
  const nextStatus = task.status === 'completed' ? 'needsAction' : 'completed';
  return workspaceFetch<GoogleTaskItem>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(task.id)}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify({
        status: nextStatus,
        completed: nextStatus === 'completed' ? new Date().toISOString() : null,
      }),
    },
    { serviceLabel: 'Google Tasks' }
  );
}

export async function deleteTaskFromList(
  accessToken: string,
  taskListId: string,
  taskId: string
): Promise<void> {
  await workspaceFetch<void>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    { method: 'DELETE' },
    { serviceLabel: 'Google Tasks' }
  );
}

// ======================= 3. GOOGLE DOCS =======================
export interface DriveMimeFile {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export async function listWorkspaceFilesByMime(
  accessToken: string,
  mimeType: string
): Promise<DriveMimeFile[]> {
  const q = encodeURIComponent(`mimeType='${mimeType}' and trashed=false`);
  const data = await workspaceFetch<{ files?: DriveMimeFile[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=15&orderBy=modifiedTime%20desc&fields=files(id,name,modifiedTime,webViewLink)`,
    accessToken,
    {},
    { serviceLabel: 'Google Drive' }
  );
  return data.files ?? [];
}

export async function createBasketGoogleDoc(
  accessToken: string,
  title: string,
  bodyText: string
): Promise<{ documentId: string; title: string; url: string }> {
  const created = await workspaceFetch<{ documentId: string; title: string }>(
    'https://docs.googleapis.com/v1/documents',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ title }),
    },
    { serviceLabel: 'Google Docs' }
  );

  await workspaceFetch<unknown>(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(created.documentId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: 1 },
              text: `${bodyText}\n`,
            },
          },
        ],
      }),
    },
    { serviceLabel: 'Google Docs' }
  );

  return {
    documentId: created.documentId,
    title: created.title,
    url: `https://docs.google.com/document/d/${encodeURIComponent(created.documentId)}/edit`,
  };
}

// ======================= 4. GOOGLE SLIDES =======================
export async function createBasketGoogleSlides(
  accessToken: string,
  params: {
    title: string;
    subtitle: string;
    summaryBody: string;
  }
): Promise<{ presentationId: string; title: string; url: string }> {
  const created = await workspaceFetch<{
    presentationId: string;
    title: string;
    slides?: Array<{ objectId: string }>;
  }>(
    'https://slides.googleapis.com/v1/presentations',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ title: params.title }),
    },
    { serviceLabel: 'Google Slides' }
  );

  const summarySlideId = `slide_summary_${Date.now()}`;
  const titleBoxId = `box_title_${Date.now()}`;
  const bodyBoxId = `box_body_${Date.now()}`;

  await workspaceFetch<unknown>(
    `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(created.presentationId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            createSlide: {
              objectId: summarySlideId,
              insertionIndex: 1,
              slideLayoutReference: { predefinedLayout: 'BLANK' },
            },
          },
          {
            createShape: {
              objectId: titleBoxId,
              shapeType: 'TEXT_BOX',
              elementProperties: {
                pageObjectId: summarySlideId,
                size: {
                  width: { magnitude: 640, unit: 'PT' },
                  height: { magnitude: 60, unit: 'PT' },
                },
                transform: {
                  scaleX: 1,
                  scaleY: 1,
                  translateX: 40,
                  translateY: 32,
                  unit: 'PT',
                },
              },
            },
          },
          {
            insertText: {
              objectId: titleBoxId,
              text: `${params.title} — ${params.subtitle}`,
            },
          },
          {
            createShape: {
              objectId: bodyBoxId,
              shapeType: 'TEXT_BOX',
              elementProperties: {
                pageObjectId: summarySlideId,
                size: {
                  width: { magnitude: 640, unit: 'PT' },
                  height: { magnitude: 300, unit: 'PT' },
                },
                transform: {
                  scaleX: 1,
                  scaleY: 1,
                  translateX: 40,
                  translateY: 100,
                  unit: 'PT',
                },
              },
            },
          },
          {
            insertText: {
              objectId: bodyBoxId,
              text: params.summaryBody.slice(0, 1400),
            },
          },
        ],
      }),
    },
    { serviceLabel: 'Google Slides' }
  );

  return {
    presentationId: created.presentationId,
    title: created.title,
    url: `https://docs.google.com/presentation/d/${encodeURIComponent(created.presentationId)}/edit`,
  };
}

// ======================= 5. GOOGLE FORMS =======================
export interface FormSummaryInfo {
  formId: string;
  title: string;
  responderUri?: string;
  questionCount: number;
  responseCount: number;
}

export async function createGroupGroceryForm(
  accessToken: string,
  params: { title: string; locationLabel: string; currencySymbol: string }
): Promise<{ formId: string; title: string; editUrl: string; responderUri?: string }> {
  const created = await workspaceFetch<{
    formId: string;
    responderUri?: string;
    info?: { title?: string };
  }>(
    'https://forms.googleapis.com/v1/forms',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        info: {
          title: params.title,
          documentTitle: params.title,
        },
      }),
    },
    { serviceLabel: 'Google Forms' }
  );

  await workspaceFetch<unknown>(
    `https://forms.googleapis.com/v1/forms/${encodeURIComponent(created.formId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            updateFormInfo: {
              info: {
                description: `4Sving ortak market alışverişi talep formu (${params.locationLabel}). İhtiyaçlarınızı yazın, en uygun market rotasında birleştirelim.`,
              },
              updateMask: 'description',
            },
          },
          {
            createItem: {
              item: {
                title: 'Sepete eklenmesini istediğiniz ürün ve miktarı nedir?',
                questionItem: {
                  question: {
                    required: true,
                    textQuestion: { paragraph: true },
                  },
                },
              },
              location: { index: 0 },
            },
          },
          {
            createItem: {
              item: {
                title: `Tercih ettiğiniz maksimum bütçe (${params.currencySymbol})?`,
                questionItem: {
                  question: {
                    required: false,
                    textQuestion: { paragraph: false },
                  },
                },
              },
              location: { index: 1 },
            },
          },
        ],
      }),
    },
    { serviceLabel: 'Google Forms' }
  );

  return {
    formId: created.formId,
    title: created.info?.title || params.title,
    editUrl: `https://docs.google.com/forms/d/${encodeURIComponent(created.formId)}/edit`,
    responderUri: created.responderUri,
  };
}

export async function getFormDetailsAndResponses(
  accessToken: string,
  formId: string
): Promise<FormSummaryInfo> {
  const safeId = encodeURIComponent(formId);
  const [formData, responsesData] = await Promise.all([
    workspaceFetch<{
      formId: string;
      responderUri?: string;
      info?: { title?: string };
      items?: unknown[];
    }>(`https://forms.googleapis.com/v1/forms/${safeId}`, accessToken, {}, { serviceLabel: 'Google Forms' }),
    workspaceFetch<{ responses?: unknown[] }>(
      `https://forms.googleapis.com/v1/forms/${safeId}/responses`,
      accessToken,
      {},
      { serviceLabel: 'Google Forms' }
    ),
  ]);

  return {
    formId: formData.formId,
    title: formData.info?.title || 'Adsız Form',
    responderUri: formData.responderUri,
    questionCount: Array.isArray(formData.items) ? formData.items.length : 0,
    responseCount: Array.isArray(responsesData.responses) ? responsesData.responses.length : 0,
  };
}

// ======================= 6. GOOGLE MEET =======================
export interface MeetSpaceInfo {
  name: string;
  meetingUri: string;
  meetingCode: string;
}

export async function createGoogleMeetSpace(accessToken: string): Promise<MeetSpaceInfo> {
  return workspaceFetch<MeetSpaceInfo>(
    'https://meet.googleapis.com/v2/spaces',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({}),
    },
    { serviceLabel: 'Google Meet' }
  );
}

// ======================= 7. GOOGLE CONTACTS (PEOPLE API) =======================
export interface GoogleContactItem {
  resourceName: string;
  displayName: string;
  email: string;
  phone: string;
}

export async function listGoogleContacts(accessToken: string): Promise<GoogleContactItem[]> {
  const data = await workspaceFetch<{
    connections?: Array<{
      resourceName: string;
      names?: Array<{ displayName?: string }>;
      emailAddresses?: Array<{ value?: string }>;
      phoneNumbers?: Array<{ value?: string }>;
    }>;
  }>(
    'https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses,phoneNumbers&pageSize=30&sortOrder=FIRST_NAME_ASCENDING',
    accessToken,
    {},
    { serviceLabel: 'Google Kişiler' }
  );

  return (data.connections ?? []).map((c) => ({
    resourceName: c.resourceName,
    displayName: c.names?.[0]?.displayName || c.emailAddresses?.[0]?.value || 'İsimsiz Kişi',
    email: c.emailAddresses?.[0]?.value || '',
    phone: c.phoneNumbers?.[0]?.value || '',
  }));
}

// ======================= 8. GOOGLE CLASSROOM =======================
export interface ClassroomCourse {
  id: string;
  name: string;
  section?: string;
  courseState?: string;
  alternateLink?: string;
}

export interface ClassroomAnnouncement {
  id: string;
  text: string;
  creationTime?: string;
  alternateLink?: string;
}

export async function listClassroomCourses(accessToken: string): Promise<ClassroomCourse[]> {
  const data = await workspaceFetch<{ courses?: ClassroomCourse[] }>(
    'https://classroom.googleapis.com/v1/courses?courseStates=ACTIVE&pageSize=20',
    accessToken,
    {},
    { allow403AsServiceError: true, serviceLabel: 'Google Classroom' }
  );
  return data.courses ?? [];
}

export async function listCourseAnnouncements(
  accessToken: string,
  courseId: string
): Promise<ClassroomAnnouncement[]> {
  const data = await workspaceFetch<{ announcements?: ClassroomAnnouncement[] }>(
    `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(courseId)}/announcements?pageSize=10`,
    accessToken,
    {},
    { allow403AsServiceError: true, serviceLabel: 'Google Classroom' }
  );
  return data.announcements ?? [];
}

export async function createCourseAnnouncement(
  accessToken: string,
  courseId: string,
  text: string
): Promise<ClassroomAnnouncement> {
  return workspaceFetch<ClassroomAnnouncement>(
    `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(courseId)}/announcements`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ text, state: 'PUBLISHED' }),
    },
    { allow403AsServiceError: true, serviceLabel: 'Google Classroom' }
  );
}

// ======================= 9. GOOGLE CHAT =======================
export interface ChatSpaceItem {
  name: string;
  displayName?: string;
  spaceType?: string;
}

export interface ChatMessageItem {
  name: string;
  text?: string;
  createTime?: string;
  sender?: { displayName?: string; name?: string };
}

export async function listChatSpaces(accessToken: string): Promise<ChatSpaceItem[]> {
  const data = await workspaceFetch<{ spaces?: ChatSpaceItem[] }>(
    'https://chat.googleapis.com/v1/spaces?pageSize=20',
    accessToken,
    {},
    { allow403AsServiceError: true, serviceLabel: 'Google Chat' }
  );
  return data.spaces ?? [];
}

export async function listChatMessages(
  accessToken: string,
  spaceName: string
): Promise<ChatMessageItem[]> {
  const safeSpace = spaceName.startsWith('spaces/')
    ? `spaces/${encodeURIComponent(spaceName.slice('spaces/'.length))}`
    : `spaces/${encodeURIComponent(spaceName)}`;
  const data = await workspaceFetch<{ messages?: ChatMessageItem[] }>(
    `https://chat.googleapis.com/v1/${safeSpace}/messages?pageSize=15`,
    accessToken,
    {},
    { allow403AsServiceError: true, serviceLabel: 'Google Chat' }
  );
  return data.messages ?? [];
}

export async function postChatMessage(
  accessToken: string,
  spaceName: string,
  text: string
): Promise<ChatMessageItem> {
  const safeSpace = spaceName.startsWith('spaces/')
    ? `spaces/${encodeURIComponent(spaceName.slice('spaces/'.length))}`
    : `spaces/${encodeURIComponent(spaceName)}`;
  return workspaceFetch<ChatMessageItem>(
    `https://chat.googleapis.com/v1/${safeSpace}/messages`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ text }),
    },
    { allow403AsServiceError: true, serviceLabel: 'Google Chat' }
  );
}

// ======================= 10. GOOGLE KEEP API (ENTERPRISE WORKSPACE) =======================
export interface GoogleKeepApiNote {
  name: string;
  title?: string;
  updateTime?: string;
  body?: {
    text?: { text?: string };
    list?: { listItems?: Array<{ text?: { text?: string }; checked?: boolean }> };
  };
}

export async function listGoogleKeepApiNotes(accessToken: string): Promise<GoogleKeepApiNote[]> {
  const data = await workspaceFetch<{ notes?: GoogleKeepApiNote[] }>(
    'https://keep.googleapis.com/v1/notes?pageSize=20',
    accessToken,
    {},
    { allow403AsServiceError: true, serviceLabel: 'Google Keep' }
  );
  return data.notes ?? [];
}

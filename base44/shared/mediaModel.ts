// Pure rules for Photos & Documentation: upload validation, gallery filters,
// storage routing, folder and file naming, and permissions. No I/O, so every
// rule here can be tested on its own.
import { sanitizeFolderName } from './fileBridgeModel.ts';

const MB = 1024 * 1024;

export const MEDIA_LIMITS = {
  photo_bytes: 50 * MB,
  video_bytes: 100 * MB,
  derivative_bytes: 8 * MB,
  report_bytes: 50 * MB,
  batch: 20,
  page: 80,
  tiles: 24,
  bulk: 500,
  ids: 2000,
  tags: 20,
  tag_length: 40,
  description: 4000,
};

export const MEDIA_PARTS = ['original', 'preview', 'thumb', 'edited_preview', 'edited_thumb'];
export const EDITED_PARTS = ['edited_preview', 'edited_thumb'];

export const STAGES = ['estimating', 'sales', 'permitting', 'design', 'production', 'fabrication', 'installation', 'completed'];

export const DEFAULT_TAGS = [
  'Site Survey', 'Existing Signage', 'Before', 'In Progress', 'After', 'Installation', 'Service', 'Damage', 'Measurements',
  'Electrical', 'Mounting', 'Production', 'Quality Control', 'Punch List', 'Proof of Completion', 'Customer Sign-Off',
];

const text = (value: unknown, max: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const finite = (value: unknown) => (value === null || value === undefined || value === '' ? NaN : Number(value));

export const mediaError = (message: string, status = 400) => Object.assign(new Error(message), { status });

// ---------- file types ----------

const TYPES: Record<string, { kind: 'photo' | 'video'; exts: string[] }> = {
  'image/jpeg': { kind: 'photo', exts: ['jpg', 'jpeg'] },
  'image/png': { kind: 'photo', exts: ['png'] },
  'image/webp': { kind: 'photo', exts: ['webp'] },
  'image/heic': { kind: 'photo', exts: ['heic', 'heif'] },
  'video/mp4': { kind: 'video', exts: ['mp4', 'm4v'] },
  'video/quicktime': { kind: 'video', exts: ['mov', 'qt'] },
};
const MIME_ALIASES: Record<string, string> = { 'image/jpg': 'image/jpeg', 'image/heif': 'image/heic', 'video/x-m4v': 'video/mp4' };

export function mediaTypeOf(name: string, mime: unknown) {
  const declared = String(mime || '').toLowerCase().split(';')[0].trim();
  const type = MIME_ALIASES[declared] || declared;
  if (TYPES[type]) return { mime: type, kind: TYPES[type].kind, ext: TYPES[type].exts[0] };
  const ext = String(name || '').split('.').pop()?.toLowerCase() || '';
  const match = Object.entries(TYPES).find(([, rule]) => rule.exts.includes(ext));
  return match ? { mime: match[0], kind: match[1].kind, ext: match[1].exts[0] } : null;
}

// Reads the real format from the file's first bytes, whatever it claims to be.
export function sniffMediaType(bytes: Uint8Array): string {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12).toLowerCase();
    if (/^(hei|hev|mif|msf)/.test(brand)) return 'image/heic';
    if (brand.startsWith('avif')) return '';
    return brand.startsWith('qt') ? 'video/quicktime' : 'video/mp4';
  }
  return ['moov', 'mdat', 'wide', 'free', 'skip'].includes(ascii(4, 8)) ? 'video/quicktime' : '';
}

export const isPdf = (bytes: Uint8Array) => String.fromCharCode(...bytes.subarray(0, 5)) === '%PDF-';

// ---------- uploads ----------

export function cleanTags(values: unknown): string[] {
  const seen = new Map<string, string>();
  for (const raw of Array.isArray(values) ? values : []) {
    const tag = text(raw, MEDIA_LIMITS.tag_length);
    if (tag && !seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag);
  }
  return [...seen.values()].slice(0, MEDIA_LIMITS.tags);
}

export const cleanDescription = (value: unknown) => String(value ?? '').replace(/\r\n/g, '\n').trim().slice(0, MEDIA_LIMITS.description);

export const isDay = (value: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

// Turns one client-described file into the fields a MediaAsset stores. Throws a
// plain-language error when the file cannot be accepted.
export function cleanUpload(raw: any, now = Date.now()) {
  const operation_id = String(raw?.operation_id || '');
  if (!/^[\w-]{12,80}$/.test(operation_id)) throw mediaError('This upload is missing its id.');
  const file_name = text(raw?.name, 180).replace(/[\\/]/g, '_') || 'photo';
  const type = mediaTypeOf(file_name, raw?.mime);
  if (!type) throw mediaError(`${file_name} is not a supported photo or video.`, 415);
  const size_bytes = Math.floor(finite(raw?.size));
  if (!(size_bytes > 0)) throw mediaError(`${file_name} is empty.`);
  const cap = type.kind === 'video' ? MEDIA_LIMITS.video_bytes : MEDIA_LIMITS.photo_bytes;
  if (size_bytes > cap) throw mediaError(`${file_name} is ${Math.ceil(size_bytes / MB)} MB. The limit is ${cap / MB} MB.`, 413);
  const checksum = String(raw?.checksum || '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(checksum)) throw mediaError(`${file_name} could not be checked before upload.`);

  // A capture time from the future or an unreadable one is not trusted.
  const parsed = Date.parse(String(raw?.captured_at || ''));
  const trusted = Number.isFinite(parsed) && parsed > 0 && parsed < now + 86_400_000;
  const captured_at = new Date(trusted ? parsed : now).toISOString();
  const captured_day = trusted && isDay(raw?.captured_day) ? String(raw.captured_day) : captured_at.slice(0, 10);
  const captured_time = trusted && /^([01]\d|2[0-3]):[0-5]\d$/.test(String(raw?.captured_time || '')) ? String(raw.captured_time) : '';
  const captured_source = trusted && ['camera', 'exif', 'file_date'].includes(raw?.captured_source) ? raw.captured_source : 'upload';

  const lat = finite(raw?.gps?.lat);
  const lng = finite(raw?.gps?.lng);
  const located = Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
  const positive = (value: unknown, max: number) => (finite(value) > 0 && finite(value) <= max ? finite(value) : undefined);

  return {
    operation_id,
    kind: type.kind,
    file_name,
    file_ext: type.ext,
    mime_type: type.mime,
    size_bytes,
    checksum,
    captured_at,
    captured_day,
    captured_time,
    captured_source,
    width: positive(raw?.width, 60_000),
    height: positive(raw?.height, 60_000),
    duration_seconds: positive(raw?.duration, 86_400),
    orientation: positive(raw?.orientation, 8),
    ...(located ? {
      gps_lat: lat,
      gps_lng: lng,
      gps_accuracy_m: positive(raw?.gps?.accuracy, 100_000),
      gps_source: raw?.gps?.source === 'device' ? 'device' : 'exif',
    } : {}),
    tags: cleanTags(raw?.tags),
    description: cleanDescription(raw?.description),
  };
}

// ---------- gallery filters ----------

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const stringList = (value: unknown, max = 50) =>
  [...new Set((Array.isArray(value) ? value : []).map((item) => text(item, 200)).filter(Boolean))].slice(0, max);
const SEARCH_FIELDS = ['client_name', 'job_title', 'job_ref', 'file_name', 'description', 'uploaded_by_name', 'tags'];

export function buildMediaQuery(companyId: string, filters: any = {}) {
  const query: any = { company_id: companyId, status: filters.deleted === true ? 'deleted' : 'ready' };
  if (filters.work_order_id) query.work_order_id = String(filters.work_order_id);
  if (filters.customer_id) query.customer_id = String(filters.customer_id);
  if (['photo', 'video'].includes(filters.kind)) query.kind = filters.kind;
  if (filters.annotated === true) query.annotated = true;
  if (filters.located === true) query.gps_lat = { $gte: -90 };
  const tags = stringList(filters.tags);
  if (tags.length) query.tags = { $in: tags };
  const people = stringList(filters.people).map((email) => email.toLowerCase());
  if (people.length) query.uploaded_by_email = { $in: people };
  const stages = stringList(filters.stages).filter((stage) => STAGES.includes(stage));
  if (stages.length) query.stage = { $in: stages };
  const day: any = {};
  if (isDay(filters.from)) day.$gte = filters.from;
  if (isDay(filters.to)) day.$lte = filters.to;
  if (Object.keys(day).length) query.captured_day = day;
  const words = text(filters.q, 120).split(' ').filter(Boolean).slice(0, 5);
  if (words.length) {
    query.$and = words.map((word) => ({
      $or: SEARCH_FIELDS.map((field) => ({ [field]: { $regex: escapeRegex(word), $options: 'i' } })),
    }));
  }
  return query;
}

// ---------- jobs ----------

const PLACEHOLDER_TITLE = /^(smartsheet row \d+|\d{4}-\d{2}-\d{2})$/i;

export function describeJob(job: any) {
  const title = text(job?.title, 200);
  const client = text(job?.client_name, 200);
  const realTitle = PLACEHOLDER_TITLE.test(title) || title.toLowerCase() === client.toLowerCase() ? '' : title;
  const address = text(job?.install_location, 300);
  return {
    client_name: client || title || 'Unnamed job',
    job_title: realTitle,
    job_ref: text(job?.est_inv_at || job?.corbridge_invoice_number, 60),
    address: isDay(address) ? '' : address,
    stage: STAGES.includes(job?.current_stage) ? job.current_stage : '',
  };
}

// ---------- permissions ----------

export function mediaPermissions(user: any) {
  const admin = user?.role === 'admin' || ['owner', 'admin'].includes(user?.company_role);
  const manager = admin || user?.company_role === 'manager';
  return { upload: true, edit: true, annotate: true, download: true, delete_any: manager, move_any: manager, manage_tags: manager, manage_templates: manager, override_tasks: manager, manage_storage: admin };
}

// ---------- storage routing ----------

export const STORAGE_PROVIDERS: Record<string, { label: string; primary: boolean; copy: boolean }> = {
  app: { label: 'App storage (private)', primary: true, copy: false },
  google_drive: { label: 'Google Drive', primary: true, copy: true },
  shop_server: { label: 'Shop server (NAS)', primary: false, copy: true },
};

export const STORAGE_CATEGORIES: Record<string, string> = {
  photo_original: 'Original photos',
  video_original: 'Original videos',
  preview: 'Previews and marked-up copies',
  report: 'Report PDFs',
};

const KIND_CATEGORY: Record<string, string> = { video: 'video_original', report: 'report' };
export const categoryOf = (kind: string) => KIND_CATEGORY[kind] || 'photo_original';

const CATEGORY_FOLDER: Record<string, string> = { photo_original: 'Photos', video_original: 'Videos', preview: 'Previews', report: 'Reports' };
export const categoryFolder = (category: string) => CATEGORY_FOLDER[category] || 'Photos';

export function cleanStorageRules(values: unknown) {
  const rules = (Array.isArray(values) ? values : []).slice(0, 200).map((rule: any) => {
    const scope = ['job', 'customer', 'company'].includes(rule?.scope) ? rule.scope : '';
    const scope_id = scope === 'company' ? '' : text(rule?.scope_id, 60);
    const category = STORAGE_CATEGORIES[rule?.category] ? rule.category : '*';
    const provider = STORAGE_PROVIDERS[rule?.provider]?.primary ? rule.provider : 'app';
    const copy_to = STORAGE_PROVIDERS[rule?.copy_to]?.copy && rule.copy_to !== provider ? rule.copy_to : '';
    if (!scope || (scope !== 'company' && !scope_id)) return null;
    return { scope, scope_id, scope_label: text(rule?.scope_label, 200), category, provider, copy_to };
  }).filter(Boolean) as any[];
  const byTarget = new Map(rules.map((rule) => [`${rule.scope}|${rule.scope_id}|${rule.category}`, rule]));
  return [...byTarget.values()];
}

type StorageRoute = { provider: string; copy_to: string; policy: string };

// Most specific match wins: job, then customer, then company — and within each,
// a rule for this kind of file beats a rule for everything.
export function resolveStorageRoute(rules: any[], target: { work_order_id?: string; customer_id?: string; category: string }): StorageRoute {
  const levels: Array<[string, string, string]> = [
    ['job', target.work_order_id || '', 'Job'],
    ['customer', target.customer_id || '', 'Customer'],
    ['company', '', 'Company'],
  ];
  for (const [scope, id, label] of levels) {
    if (scope !== 'company' && !id) continue;
    for (const category of [target.category, '*']) {
      const rule = rules.find((item) => item.scope === scope && item.scope_id === id && item.category === category);
      if (!rule) continue;
      const what = category === '*' ? 'everything' : STORAGE_CATEGORIES[category].toLowerCase();
      return { provider: rule.provider, copy_to: rule.copy_to, policy: `${label} rule for ${what}` };
    }
  }
  // Reports go where the photos go until someone chooses a place for them.
  if (target.category === 'report') return resolveStorageRoute(rules, { ...target, category: 'photo_original' });
  return { provider: 'app', copy_to: '', policy: 'Built-in default' };
}

// ---------- folders and file names ----------

export const FOLDER_TOKENS = [
  'CompanyName', 'CustomerName', 'CustomerID', 'ProjectName', 'ProjectID', 'ProjectNumber', 'JobNumber',
  'Department', 'Year', 'Month', 'Day', 'MediaCategory',
];
export const FILE_TOKENS = [...FOLDER_TOKENS, 'OriginalName', 'Time', 'Employee'];
export const DEFAULT_FOLDER_TEMPLATE = 'Customers/{CustomerName}/{JobNumber}/{MediaCategory}';
export const DEFAULT_FILE_TEMPLATE = '{Year}-{Month}-{Day} {Time} {CustomerName}';
// People look for a report by its title, so photo naming doesn't apply to it.
export const REPORT_FILE_TEMPLATE = '{Year}-{Month}-{Day} {OriginalName}';

export function templateProblem(template: unknown, tokens: string[], isFile = false): string {
  const value = String(template || '').trim();
  if (!value) return 'Enter a template.';
  if (value.length > 300) return 'Keep the template under 300 characters.';
  const unknown = [...value.matchAll(/\{([^}]*)\}/g)].map((match) => match[1]).filter((name) => !tokens.includes(name));
  if (unknown.length) return `{${unknown[0]}} is not an available field.`;
  if (/[{}]/.test(value.replace(/\{[^{}]*\}/g, ''))) return 'A { or } is missing its partner.';
  if (isFile && /[\\/]/.test(value)) return 'File names cannot contain slashes.';
  if (value.replace(/\\/g, '/').split('/').some((part) => part.trim() === '..' || part.trim() === '.')) return 'Folders cannot step outside the storage location.';
  return '';
}

export function namingValues(input: { company: string; job: any; asset: any; category: string }) {
  const job = describeJob(input.job);
  const jobId = String(input.job?.id || '');
  const number = job.job_ref || `Job ${jobId.slice(-6)}`;
  const [year, month, day] = String(input.asset?.captured_day || '').split('-');
  return {
    CompanyName: input.company,
    CustomerName: job.client_name,
    CustomerID: String(input.job?.customer_id || ''),
    ProjectName: job.job_title || job.client_name,
    ProjectID: jobId,
    ProjectNumber: number,
    JobNumber: number,
    Department: job.stage ? job.stage[0].toUpperCase() + job.stage.slice(1) : '',
    Year: year || '',
    Month: month || '',
    Day: day || '',
    MediaCategory: categoryFolder(input.category),
    OriginalName: String(input.asset?.file_name || '').replace(/\.[^.]+$/, ''),
    Time: text(input.asset?.captured_time, 5).replace(':', ''),
    Employee: text(input.asset?.uploaded_by_name, 80),
  } as Record<string, string>;
}

// Values are cleaned before they are placed, so a slash inside a customer name
// can never create an extra folder level.
const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{([^}]*)\}/g, (_, name) => (values[name] ? sanitizeFolderName(values[name]) : ''));

export function renderFolder(template: string, values: Record<string, string>): string {
  return String(template).replace(/\\/g, '/').split('/')
    .map((segment) => fill(segment, values).trim())
    .filter(Boolean)
    .map(sanitizeFolderName)
    .join('/');
}

export function renderFileName(template: string, values: Record<string, string>, uniqueId: string, ext: string): string {
  const base = sanitizeFolderName(fill(template, values).trim() || values.OriginalName || 'photo');
  return `${base.slice(0, 110).trim()} ${uniqueId}.${ext}`;
}

// A saved report PDF is stored by the same code as a photo, so it is described
// the way a photo is.
export const reportAsFile = (row: any) => ({
  ...row, kind: 'report', file_name: `${row.title}.pdf`, file_ext: 'pdf', mime_type: 'application/pdf', captured_day: row.made_day, uploaded_by_name: row.made_by_name,
});

// ---------- settings ----------

export function normalizeMediaSettings(row: any) {
  const storage = row?.storage && typeof row.storage === 'object' ? row.storage : {};
  const tags = Array.isArray(row?.tags) && row.tags.length ? row.tags : DEFAULT_TAGS.map((name) => ({ name }));
  return {
    id: row?.id || '',
    revision: Number(row?.revision) || 0,
    storage: {
      rules: cleanStorageRules(storage.rules),
      folder_template: templateProblem(storage.folder_template, FOLDER_TOKENS) ? DEFAULT_FOLDER_TEMPLATE : String(storage.folder_template).trim(),
      file_template: templateProblem(storage.file_template, FILE_TOKENS, true) ? DEFAULT_FILE_TEMPLATE : String(storage.file_template).trim(),
      server_root_key: text(storage.server_root_key, 60),
      drive_root_id: text(storage.drive_root_id, 120),
      drive_root_name: text(storage.drive_root_name, 200),
    },
    tags: tags.map((tag: any) => ({ name: text(tag?.name, MEDIA_LIMITS.tag_length), archived: tag?.archived === true })).filter((tag: any) => tag.name),
    capture: { location: row?.capture?.location !== false },
  };
}

// ---------- what the browser may see ----------

const PRIVATE_FIELDS = ['objects', 'company_id', 'operation_id', 'checksum', 'created_by', 'created_by_id'];

export function publicAsset(asset: any, links: Record<string, any> = {}) {
  const row = { ...asset };
  for (const field of PRIVATE_FIELDS) delete row[field];
  const parts: Record<string, any> = {};
  for (const part of MEDIA_PARTS) {
    const object = asset?.objects?.[part];
    if (object?.status === 'stored') parts[part] = { provider: object.provider, size: object.size || 0, width: object.width, height: object.height };
  }
  return { ...row, tags: asset?.tags || [], parts, links };
}
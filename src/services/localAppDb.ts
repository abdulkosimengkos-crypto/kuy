import {
  createDefaultLifeData,
  createDefaultNotificationPrefs,
} from '../constants/defaults';
import {
  AdminAnalyticsResponse,
  AdminAnnouncement,
  AdminAnnouncementCategory,
  AdminStaffSummary,
  AdminUserSummary,
  AuthUser,
  CareerEmotionalNote,
  CommunityEvent,
  CommunityMessage,
  CommunityMonthlyArchiveMeta,
  CommunityRoom,
  LifeManagementData,
  MembershipTier,
  PasswordResetRequestSummary,
  UserRole,
} from '../types';

const DB_STORAGE_KEY = 'mk_local_serverless_db_v1';
const BROADCAST_CHANNEL_NAME = 'mk_local_db_events';

const THREE_MONTHS_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_PHOTO_BASE64_LEN = 5_600_000;
const ADMIN_EVALUATION_SAMPLE_LIMIT = 10;

// Salted SHA-256 hex digest for Manager 2nd Passcode verification (zero plaintext literal in client bundle)
const MANAGER_SECOND_SALT = 'mk-mgr-2026:';
const MANAGER_SECOND_SHA256_HEX =
  'af96fb74b8e65abd0792251a95cfa4e1a29eb9ce348bcb32b3c6dbc5ab3fa974';

interface StoredUser {
  username: string;
  email: string;
  photoDataUrl?: string | null;
  birthDate?: string | null;
  passwordHash: string;
  pinHash?: string;
  hasCustomPasscode?: boolean;
  createdAt: string;
  trialEndsAt?: string;
  isPremiumLifetime?: boolean;
  premiumActivatedAt?: string | null;
  premiumCode?: string;
  weeklyEditCount?: number;
  weeklyEditWindowStart?: string;
  lastActiveAt?: string;
  loginCount?: number;
  activityCount?: number;
  lastPasswordChangedAt?: string;
  lastCommunityChatAt?: string;
}

interface StoredAdminAccount {
  email: string;
  username: string;
  passwordHash: string;
  createdAt: string;
  lastActiveAt?: string;
}

interface StoredCommunityMessage {
  id: string;
  roomId: string;
  senderKey: string;
  senderRole: UserRole;
  senderUsername: string;
  senderEmail?: string | null;
  senderPhotoDataUrl?: string | null;
  content: string;
  youtubeUrl?: string | null;
  createdAt: string;
}

interface StoredCommunityArchive {
  month: string;
  archivedAt: string;
  messages: StoredCommunityMessage[];
}

interface StoredPasswordResetRequest {
  userKey: string;
  username: string;
  email?: string;
  status: 'pending' | 'approved';
  requestedAt: string;
  resetCodeHash?: string | null;
  issuedAt?: string | null;
  expiresAt?: string | null;
}

interface UsageDayBucket {
  date: string;
  activeUserKeys: string[];
  totalActions: number;
  newUsers: number;
}

interface LocalDbSchema {
  users: Record<string, StoredUser>;
  lifeData: Record<string, LifeManagementData>;
  adminAccounts: Record<string, StoredAdminAccount>;
  announcements: AdminAnnouncement[];
  communityRooms: CommunityRoom[];
  communityMessages: StoredCommunityMessage[];
  communityArchives: StoredCommunityArchive[];
  communityEvents: CommunityEvent[];
  passwordResetRequests: Record<string, StoredPasswordResetRequest>;
  usageDaily: Record<string, UsageDayBucket>;
  careerJournalPasscodes: Record<string, string>;
  careerJournals: Record<string, CareerEmotionalNote[]>;
}

// Pure synchronous SHA-256 implementation so hashing works identically in any browser context
const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotr(n: number, x: number): number {
  return (x >>> n) | (x << (32 - n));
}

function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
    0x1f83d9ab, 0x5be0cd19,
  ];
  const W = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let t = 0; t < 16; t++) {
      W[t] = view.getUint32(offset + t * 4, false);
    }
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(7, W[t - 15]) ^ rotr(18, W[t - 15]) ^ (W[t - 15] >>> 3);
      const s1 = rotr(17, W[t - 2]) ^ rotr(19, W[t - 2]) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[t] + W[t]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return H.map((x) => x.toString(16).padStart(8, '0')).join('');
}

function randomHex(byteCount = 8): string {
  const buf = new Uint8Array(byteCount);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < byteCount; i++) {
      buf[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(buf)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hashLocalPassword(password: string): string {
  const salt = randomHex(12);
  return `${salt}:${sha256Hex(`${salt}:${password}`)}`;
}

function verifyLocalPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  return sha256Hex(`${salt}:${password}`) === expectedHex;
}

function verifyManagerSecondPasscodeLocal(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed) return false;
  return sha256Hex(`${MANAGER_SECOND_SALT}${trimmed}`) === MANAGER_SECOND_SHA256_HEX;
}

function getDefaultCommunityRooms(): CommunityRoom[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'room-curhat-emosional',
      name: 'Ruang Curhat Emosional (Gratis Tanpa Limit)',
      description:
        'Ruang aman khusus untuk curhat emosional, berbagi rasa, dan saling menguatkan tanpa batas pesan. Admin tidak dapat membaca isi curhat Anda.',
      allowUserChat: true,
      createdAt: now,
      createdBy: 'Sistem',
    },
  ];
}

function createEmptyDb(): LocalDbSchema {
  return {
    users: {},
    lifeData: {},
    adminAccounts: {},
    announcements: [],
    communityRooms: getDefaultCommunityRooms(),
    communityMessages: [],
    communityArchives: [],
    communityEvents: [],
    passwordResetRequests: {},
    usageDaily: {},
    careerJournalPasscodes: {},
    careerJournals: {},
  };
}

function runMonthlyCommunityPurgeIfNeeded(db: LocalDbSchema): boolean {
  const currentMonth = new Date().toISOString().slice(0, 7);
  const keepMessages: StoredCommunityMessage[] = [];
  const groupedOld = new Map<string, StoredCommunityMessage[]>();

  for (const m of db.communityMessages) {
    const mMonth = (m.createdAt || '').slice(0, 7);
    if (mMonth && mMonth < currentMonth) {
      const bucket = groupedOld.get(mMonth) || [];
      bucket.push(m);
      groupedOld.set(mMonth, bucket);
    } else {
      keepMessages.push(m);
    }
  }

  if (groupedOld.size === 0) return false;

  const archiveMap = new Map<string, StoredCommunityArchive>();
  for (const arc of db.communityArchives) {
    archiveMap.set(arc.month, arc);
  }

  const nowIso = new Date().toISOString();
  for (const [month, msgs] of groupedOld.entries()) {
    const existing = archiveMap.get(month);
    if (existing) {
      const knownIds = new Set(existing.messages.map((x) => x.id));
      for (const msg of msgs) {
        if (!knownIds.has(msg.id)) existing.messages.push(msg);
      }
      existing.archivedAt = nowIso;
    } else {
      archiveMap.set(month, { month, archivedAt: nowIso, messages: msgs });
    }
  }

  db.communityArchives = Array.from(archiveMap.values())
    .sort((a, b) => b.month.localeCompare(a.month))
    .slice(0, 5);
  db.communityMessages = keepMessages;
  return true;
}

function loadDb(): LocalDbSchema {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (!raw) {
      const fresh = createEmptyDb();
      saveDb(fresh);
      return fresh;
    }
    const parsed = JSON.parse(raw) as Partial<LocalDbSchema>;
    const rooms =
      Array.isArray(parsed.communityRooms) && parsed.communityRooms.length > 0
        ? parsed.communityRooms
        : getDefaultCommunityRooms();
    const db: LocalDbSchema = {
      users: parsed.users || {},
      lifeData: parsed.lifeData || {},
      adminAccounts: parsed.adminAccounts || {},
      announcements: Array.isArray(parsed.announcements) ? parsed.announcements : [],
      communityRooms: rooms,
      communityMessages: Array.isArray(parsed.communityMessages)
        ? parsed.communityMessages
        : [],
      communityArchives: Array.isArray(parsed.communityArchives)
        ? parsed.communityArchives
        : [],
      communityEvents: Array.isArray(parsed.communityEvents)
        ? parsed.communityEvents
        : [],
      passwordResetRequests: parsed.passwordResetRequests || {},
      usageDaily: parsed.usageDaily || {},
      careerJournalPasscodes: parsed.careerJournalPasscodes || {},
      careerJournals: parsed.careerJournals || {},
    };
    if (runMonthlyCommunityPurgeIfNeeded(db)) {
      saveDb(db);
    }
    return db;
  } catch {
    const fresh = createEmptyDb();
    saveDb(fresh);
    return fresh;
  }
}

function notifyBroadcast(event: { type: string; payload?: unknown }): void {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      ch.postMessage(event);
      ch.close();
    }
  } catch {
    // ignore unsupported BroadcastChannel
  }
}

function saveDb(db: LocalDbSchema): void {
  localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
}

export function subscribeLocalDbEvents(
  handler: (ev: { type: string; payload?: unknown }) => void
): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
  ch.onmessage = (msg) => {
    if (msg.data && typeof msg.data.type === 'string') {
      handler(msg.data as { type: string; payload?: unknown });
    }
  };
  return () => ch.close();
}

export function encodeSessionToken(emailKey: string, role: UserRole): string {
  return btoa(
    unescape(encodeURIComponent(JSON.stringify({ key: emailKey.toLowerCase(), role })))
  );
}

export function decodeSessionToken(
  token: string | null
): { key: string; role: UserRole } | null {
  if (!token) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(escape(atob(token)))) as {
      key?: string;
      role?: UserRole;
    };
    if (!parsed.key) return null;
    return {
      key: parsed.key.toLowerCase(),
      role: parsed.role === 'admin' ? 'admin' : 'user',
    };
  } catch {
    return null;
  }
}

function findUserByEmail(
  db: LocalDbSchema,
  rawEmail: string
): { key: string; user: StoredUser } | null {
  const cleanEmail = rawEmail.trim().toLowerCase();
  if (!cleanEmail) return null;
  if (db.users[cleanEmail]) {
    return { key: cleanEmail, user: db.users[cleanEmail] };
  }
  for (const [k, u] of Object.entries(db.users)) {
    if ((u.email || '').trim().toLowerCase() === cleanEmail) {
      return { key: k, user: u };
    }
  }
  return null;
}

function findAdminByEmail(
  db: LocalDbSchema,
  rawEmail: string
): { key: string; admin: StoredAdminAccount } | null {
  const cleanEmail = rawEmail.trim().toLowerCase();
  if (!cleanEmail) return null;
  if (db.adminAccounts[cleanEmail]) {
    return { key: cleanEmail, admin: db.adminAccounts[cleanEmail] };
  }
  for (const [k, adm] of Object.entries(db.adminAccounts)) {
    if (adm.email.trim().toLowerCase() === cleanEmail) {
      return { key: k, admin: adm };
    }
  }
  return null;
}

function isValidFourDigitPin(pin: string): boolean {
  return /^\d{4}$/.test(pin.trim());
}

function toAuthUser(user: StoredUser): AuthUser {
  return {
    username: user.username,
    email: user.email,
    photoDataUrl: user.photoDataUrl || null,
    birthDate: user.birthDate || null,
    createdAt: user.createdAt,
    role: 'user',
    hasPin: Boolean(user.pinHash),
    membershipTier: 'member',
    isPremiumLifetime: false,
    weeklyEditsRemaining: null,
    nextWeeklyResetAt: null,
    activatedPremiumCode: null,
    lastPasswordChangedAt: user.lastPasswordChangedAt || null,
  };
}

function toAdminAuthUser(username: string, email: string, createdAt: string): AuthUser {
  return {
    username,
    email,
    photoDataUrl: null,
    birthDate: null,
    createdAt,
    role: 'admin',
    hasPin: false,
    membershipTier: 'member',
    isPremiumLifetime: false,
    weeklyEditsRemaining: null,
  };
}

function recordUserActivity(
  db: LocalDbSchema,
  userKey: string,
  kind: 'login' | 'register' | 'action'
): void {
  const today = new Date().toISOString().slice(0, 10);
  if (!db.usageDaily[today]) {
    db.usageDaily[today] = {
      date: today,
      activeUserKeys: [],
      totalActions: 0,
      newUsers: 0,
    };
  }
  const bucket = db.usageDaily[today];
  if (!bucket.activeUserKeys.includes(userKey)) {
    bucket.activeUserKeys.push(userKey);
  }
  bucket.totalActions += 1;
  if (kind === 'register') bucket.newUsers += 1;

  const user = db.users[userKey];
  if (user) {
    user.lastActiveAt = new Date().toISOString();
    user.activityCount = (user.activityCount || 0) + 1;
    if (kind === 'login' || kind === 'register') {
      user.loginCount = (user.loginCount || 0) + 1;
    }
  }
}

function buildResetSummary(): PasswordResetRequestSummary {
  return { status: 'none', cooldownUntil: null };
}

function isValidYouTubeUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    return (
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtu.be' ||
      host === 'www.youtu.be'
    );
  } catch {
    return false;
  }
}

function censorMiddleName(rawName: string): string {
  const clean = (rawName || 'Member').trim();
  if (clean.length <= 2) return `${clean[0] || 'M'}*`;
  if (clean.length <= 5) return `${clean[0]}***${clean[clean.length - 1]}`;
  return `${clean.slice(0, 2)}***${clean.slice(-2)}`;
}

function maskEmailAddress(rawEmail?: string): string {
  const clean = (rawEmail || '').trim();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return '-';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  return `${censorMiddleName(local)}@${domain}`;
}

function toClientCommunityMessage(msg: StoredCommunityMessage): CommunityMessage {
  return {
    id: msg.id,
    roomId: msg.roomId,
    senderRole: 'user',
    senderDisplayName: censorMiddleName(msg.senderUsername),
    senderEmail: null,
    senderPhotoDataUrl: null,
    content: msg.content,
    youtubeUrl: null,
    createdAt: msg.createdAt,
  };
}

function resolveStorageKey(session: { key: string; role: UserRole }): string {
  return session.role === 'admin' ? `__admin__:${session.key}` : session.key;
}

function purgeExpiredCareerNotes(rawNotes: CareerEmotionalNote[] | undefined): {
  kept: CareerEmotionalNote[];
  changed: boolean;
} {
  if (!Array.isArray(rawNotes) || rawNotes.length === 0) {
    return { kept: [], changed: false };
  }
  const nowMs = Date.now();
  const kept: CareerEmotionalNote[] = [];
  let changed = false;

  for (const item of rawNotes) {
    if (!item || typeof item !== 'object') {
      changed = true;
      continue;
    }
    const createdMs = Date.parse(item.createdAt || '');
    const baseCreatedMs = Number.isNaN(createdMs) ? nowMs : createdMs;
    const rawExpMs = Date.parse(item.expiresAt || '');
    const expiresAtMs = Number.isNaN(rawExpMs)
      ? baseCreatedMs + THREE_MONTHS_MS
      : rawExpMs;
    if (nowMs >= expiresAtMs) {
      changed = true;
      continue;
    }
    kept.push({
      id: String(item.id || `cj-${nowMs}`),
      title: String(item.title || '').slice(0, 160),
      mood: String(item.mood || 'Tenang / Refleksi').slice(0, 80),
      content: String(item.content || '').slice(0, 12000),
      createdAt: new Date(baseCreatedMs).toISOString(),
      updatedAt: item.updatedAt || new Date(baseCreatedMs).toISOString(),
      expiresAt: new Date(expiresAtMs).toISOString(),
    });
  }
  return { kept, changed };
}

// ==========================================
// PUBLIC CLIENT-SIDE API (ZERO SERVER CALLS)
// ==========================================

export function checkUserEmailExistsLocal(email: string): boolean {
  const clean = email.trim().toLowerCase();
  if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return false;
  const db = loadDb();
  return Boolean(findUserByEmail(db, clean));
}

export function registerUserLocal(params: {
  email: string;
  username?: string;
  password: string;
  pin: string;
}): {
  ok: boolean;
  token?: string;
  user?: AuthUser;
  alreadyRegistered?: boolean;
  error?: string;
} {
  const cleanEmail = params.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'Format email tidak valid / Invalid email format.' };
  }
  if (!params.password) {
    return { ok: false, error: 'Kata Sandi wajib diisi / Password is required.' };
  }

  const cleanName =
    (params.username || '').trim() || cleanEmail.split('@')[0] || 'Pengguna';

  const db = loadDb();
  const existing = findUserByEmail(db, cleanEmail);
  if (existing) {
    const cleanPin = (params.pin || '').trim();
    const passMatches = verifyLocalPassword(params.password, existing.user.passwordHash);
    const pinMatches =
      Boolean(existing.user.pinHash) &&
      isValidFourDigitPin(cleanPin) &&
      verifyLocalPassword(cleanPin, existing.user.pinHash!);

    if (passMatches || pinMatches) {
      if (!existing.user.pinHash && isValidFourDigitPin(cleanPin)) {
        existing.user.pinHash = hashLocalPassword(cleanPin);
      }
      if (!db.lifeData[existing.key]) {
        db.lifeData[existing.key] = createDefaultLifeData();
      }
      recordUserActivity(db, existing.key, 'login');
      saveDb(db);
      return {
        ok: true,
        token: encodeSessionToken(existing.key, 'user'),
        user: toAuthUser(existing.user),
      };
    }
    return {
      ok: false,
      alreadyRegistered: true,
      error:
        'Email ini sudah pernah terdaftar! Gunakan tab Masuk atau Lupa Kata Sandi (masukkan Email + PIN 4 digit).',
    };
  }

  const cleanPin = (params.pin || '').trim();
  if (!isValidFourDigitPin(cleanPin)) {
    return {
      ok: false,
      error: 'Setiap akun wajib membuat PIN keamanan 4 digit angka (0–9).',
    };
  }

  const createdAt = new Date().toISOString();
  const newUser: StoredUser = {
    username: cleanName.slice(0, 80),
    email: cleanEmail,
    passwordHash: hashLocalPassword(params.password),
    pinHash: hashLocalPassword(cleanPin),
    hasCustomPasscode: true,
    createdAt,
  };
  db.users[cleanEmail] = newUser;
  db.lifeData[cleanEmail] = createDefaultLifeData();
  recordUserActivity(db, cleanEmail, 'register');
  saveDb(db);

  return {
    ok: true,
    token: encodeSessionToken(cleanEmail, 'user'),
    user: toAuthUser(newUser),
  };
}

export function loginUserLocal(params: {
  email: string;
  password: string;
}): { ok: boolean; token?: string; user?: AuthUser; error?: string } {
  const cleanEmail = params.email.trim().toLowerCase();
  if (!cleanEmail || !params.password) {
    return { ok: false, error: 'Email dan Kata Sandi wajib diisi.' };
  }

  const db = loadDb();
  const match = findUserByEmail(db, cleanEmail);
  if (!match || !verifyLocalPassword(params.password, match.user.passwordHash)) {
    return {
      ok: false,
      error:
        'Email atau Kata Sandi salah. Jika lupa sandi, pilih "Lupa Kata Sandi" lalu masuk menggunakan Email + PIN 4 digit Anda.',
    };
  }

  const { key, user } = match;
  if (!db.lifeData[key]) {
    db.lifeData[key] = createDefaultLifeData();
  }
  recordUserActivity(db, key, 'login');
  saveDb(db);

  return {
    ok: true,
    token: encodeSessionToken(key, 'user'),
    user: toAuthUser(user),
  };
}

export function loginWithEmailAndPinLocal(params: {
  email: string;
  pin: string;
  newPassword?: string;
}): {
  ok: boolean;
  token?: string;
  user?: AuthUser;
  message?: string;
  error?: string;
} {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanPin = params.pin.trim();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'Masukkan alamat email akun yang valid.' };
  }
  if (!isValidFourDigitPin(cleanPin)) {
    return { ok: false, error: 'PIN wajib berupa tepat 4 digit angka.' };
  }

  const db = loadDb();
  const match = findUserByEmail(db, cleanEmail);
  if (!match) {
    return { ok: false, error: 'Email akun ini belum terdaftar di perangkat ini.' };
  }
  const { key, user } = match;
  if (!user.pinHash) {
    return {
      ok: false,
      error:
        'Akun lama ini belum memiliki PIN 4 digit. Silakan masuk dengan kata sandi terlebih dahulu lalu buat PIN di halaman Profil Saya.',
    };
  }
  if (!verifyLocalPassword(cleanPin, user.pinHash)) {
    return {
      ok: false,
      error: 'PIN 4 digit tidak cocok untuk email akun tersebut.',
    };
  }

  const cleanNewPass = (params.newPassword || '').trim();
  if (cleanNewPass) {
    user.passwordHash = hashLocalPassword(cleanNewPass);
    user.hasCustomPasscode = true;
    user.lastPasswordChangedAt = new Date().toISOString();
  }

  if (!db.lifeData[key]) {
    db.lifeData[key] = createDefaultLifeData();
  }
  recordUserActivity(db, key, 'login');
  saveDb(db);

  return {
    ok: true,
    token: encodeSessionToken(key, 'user'),
    user: toAuthUser(user),
    message: cleanNewPass
      ? 'Kata Sandi diperbarui dan Anda berhasil masuk dengan PIN 4 digit!'
      : 'Berhasil masuk menggunakan Email dan PIN 4 digit!',
  };
}

export function updateUserPinLocal(
  token: string,
  params: { currentPasswordOrPin: string; newPin: string }
): { ok: boolean; user?: AuthUser; message?: string; error?: string } {
  const session = decodeSessionToken(token);
  if (!session || session.role === 'admin') {
    return { ok: false, error: 'Sesi pengguna tidak valid.' };
  }
  const cleanNewPin = params.newPin.trim();
  if (!isValidFourDigitPin(cleanNewPin)) {
    return { ok: false, error: 'PIN baru wajib tepat 4 digit angka (0–9).' };
  }
  const db = loadDb();
  const user = db.users[session.key];
  if (!user) return { ok: false, error: 'Akun tidak ditemukan.' };

  const verifier = params.currentPasswordOrPin;
  const passOk = verifyLocalPassword(verifier, user.passwordHash);
  const pinOk = Boolean(user.pinHash) && verifyLocalPassword(verifier.trim(), user.pinHash!);

  if (user.pinHash) {
    if (!passOk && !pinOk) {
      return {
        ok: false,
        error: 'Kata Sandi atau PIN lama tidak cocok.',
      };
    }
  } else if (!passOk) {
    return {
      ok: false,
      error: 'Masukkan Kata Sandi akun Anda saat ini untuk membuat PIN 4 digit pertama.',
    };
  }

  user.pinHash = hashLocalPassword(cleanNewPin);
  saveDb(db);

  return {
    ok: true,
    user: toAuthUser(user),
    message: 'PIN keamanan 4 digit berhasil disimpan!',
  };
}

export function changeUserPasscodeLocal(
  token: string,
  currentPasswordOrPin: string,
  newPasscode: string
): { ok: boolean; user?: AuthUser; message?: string; error?: string } {
  const session = decodeSessionToken(token);
  if (!session || session.role === 'admin') {
    return { ok: false, error: 'Sesi pengguna tidak valid.' };
  }
  const db = loadDb();
  const user = db.users[session.key];
  if (!user) return { ok: false, error: 'Akun tidak ditemukan.' };

  const passOk = verifyLocalPassword(currentPasswordOrPin, user.passwordHash);
  const pinOk =
    Boolean(user.pinHash) &&
    verifyLocalPassword(currentPasswordOrPin.trim(), user.pinHash!);

  if (!passOk && !pinOk) {
    return { ok: false, error: 'Kata Sandi saat ini atau PIN 4 digit salah.' };
  }
  if (!newPasscode.trim()) {
    return { ok: false, error: 'Kata Sandi baru wajib diisi.' };
  }
  user.passwordHash = hashLocalPassword(newPasscode);
  user.hasCustomPasscode = true;
  user.lastPasswordChangedAt = new Date().toISOString();
  saveDb(db);
  return {
    ok: true,
    user: toAuthUser(user),
    message: 'Kata Sandi berhasil diperbarui secara gratis.',
  };
}

export function checkAdminEmailExistsLocal(email: string): boolean {
  const clean = email.trim().toLowerCase();
  if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return false;
  const db = loadDb();
  return Boolean(findAdminByEmail(db, clean));
}

export function registerAdminLocal(params: {
  email: string;
  username?: string;
  password: string;
  secondPasscode: string;
}): {
  ok: boolean;
  token?: string;
  user?: AuthUser;
  alreadyRegistered?: boolean;
  error?: string;
} {
  const cleanEmail = params.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'Format email pegawai tidak valid.' };
  }
  if (!params.password) {
    return { ok: false, error: 'Kata Sandi pegawai wajib diisi.' };
  }
  if (!verifyManagerSecondPasscodeLocal(params.secondPasscode)) {
    return {
      ok: false,
      error:
        'Kode Sandi Ke-2 Pengelola salah. Pendaftaran otomatis ke database Admin hanya untuk pegawai dengan sandi ke-2 pengelola yang benar.',
    };
  }

  const db = loadDb();
  const existing = findAdminByEmail(db, cleanEmail);
  if (existing) {
    if (verifyLocalPassword(params.password, existing.admin.passwordHash)) {
      existing.admin.lastActiveAt = new Date().toISOString();
      const lifeKey = `__admin__:${existing.key}`;
      if (!db.lifeData[lifeKey]) {
        db.lifeData[lifeKey] = createDefaultLifeData();
      }
      saveDb(db);
      return {
        ok: true,
        token: encodeSessionToken(existing.key, 'admin'),
        user: toAdminAuthUser(
          existing.admin.username,
          existing.admin.email,
          existing.admin.createdAt
        ),
      };
    }
    return {
      ok: false,
      alreadyRegistered: true,
      error:
        'Email pegawai/admin ini sudah terdaftar di database. Silakan masuk dengan kata sandi akun pegawai Anda.',
    };
  }

  const cleanName =
    (params.username || '').trim() || cleanEmail.split('@')[0] || 'Pegawai Admin';
  const nowIso = new Date().toISOString();
  const createdAdmin: StoredAdminAccount = {
    email: cleanEmail,
    username: cleanName.slice(0, 80),
    passwordHash: hashLocalPassword(params.password),
    createdAt: nowIso,
    lastActiveAt: nowIso,
  };
  db.adminAccounts[cleanEmail] = createdAdmin;
  const lifeKey = `__admin__:${cleanEmail}`;
  if (!db.lifeData[lifeKey]) {
    db.lifeData[lifeKey] = createDefaultLifeData();
  }
  saveDb(db);

  return {
    ok: true,
    token: encodeSessionToken(cleanEmail, 'admin'),
    user: toAdminAuthUser(createdAdmin.username, createdAdmin.email, createdAdmin.createdAt),
  };
}

export function loginAdminLocal(params: {
  email: string;
  password: string;
  secondPasscode: string;
}): { ok: boolean; token?: string; user?: AuthUser; error?: string } {
  const cleanEmail = params.email.trim().toLowerCase();
  if (!cleanEmail || !params.password || !params.secondPasscode.trim()) {
    return {
      ok: false,
      error: 'Lengkapi Email, Kata Sandi, dan Kode Sandi Ke-2 Pengelola.',
    };
  }
  if (!verifyManagerSecondPasscodeLocal(params.secondPasscode)) {
    return { ok: false, error: 'Kode Sandi Ke-2 Pengelola tidak cocok.' };
  }

  const db = loadDb();
  const match = findAdminByEmail(db, cleanEmail);
  if (!match || !verifyLocalPassword(params.password, match.admin.passwordHash)) {
    return {
      ok: false,
      error:
        'Email atau Kata Sandi Pegawai/Admin salah. Jika belum pernah daftar, pilih Daftar Pegawai Baru.',
    };
  }

  match.admin.lastActiveAt = new Date().toISOString();
  const lifeKey = `__admin__:${match.key}`;
  if (!db.lifeData[lifeKey]) {
    db.lifeData[lifeKey] = createDefaultLifeData();
  }
  saveDb(db);

  return {
    ok: true,
    token: encodeSessionToken(match.key, 'admin'),
    user: toAdminAuthUser(match.admin.username, match.admin.email, match.admin.createdAt),
  };
}

export function getLifeDataLocal(token: string): {
  ok: boolean;
  data?: LifeManagementData;
  user?: AuthUser;
} {
  const session = decodeSessionToken(token);
  if (!session) return { ok: false };
  const db = loadDb();
  const storageKey = resolveStorageKey(session);
  let mutated = false;
  if (!db.lifeData[storageKey]) {
    db.lifeData[storageKey] = createDefaultLifeData();
    mutated = true;
  } else if (!db.lifeData[storageKey].schedule?.notificationPrefs) {
    db.lifeData[storageKey] = {
      ...db.lifeData[storageKey],
      schedule: {
        ...db.lifeData[storageKey].schedule,
        notificationPrefs: createDefaultNotificationPrefs(),
      },
    };
    mutated = true;
  } else if (
    (db.lifeData[storageKey].schedule.notificationPrefs?.nonIslamSoundMode as string) ===
    'adzan'
  ) {
    db.lifeData[storageKey] = {
      ...db.lifeData[storageKey],
      schedule: {
        ...db.lifeData[storageKey].schedule,
        notificationPrefs: {
          ...db.lifeData[storageKey].schedule.notificationPrefs!,
          nonIslamSoundMode: 'alarm',
        },
      },
    };
    mutated = true;
  }

  let user: AuthUser | undefined;
  if (session.role === 'admin') {
    const adm = db.adminAccounts[session.key];
    if (!adm) return { ok: false };
    user = toAdminAuthUser(adm.username, adm.email, adm.createdAt);
  } else {
    const u = db.users[session.key];
    if (!u) return { ok: false };
    user = toAuthUser(u);
  }
  if (mutated) saveDb(db);
  return { ok: true, data: db.lifeData[storageKey], user };
}

export function saveLifeDataLocal(
  token: string,
  payload: LifeManagementData,
  _options?: { skipBasicEditCount?: boolean }
): {
  ok: boolean;
  code?: string;
  error?: string;
  user?: AuthUser;
} {
  const session = decodeSessionToken(token);
  if (!session) return { ok: false, error: 'Sesi tidak valid' };
  const db = loadDb();
  const storageKey = resolveStorageKey(session);

  if (session.role === 'admin') {
    const adm = db.adminAccounts[session.key];
    if (!adm) return { ok: false, error: 'Akun admin tidak ditemukan' };
    db.lifeData[storageKey] = payload;
    saveDb(db);
    return {
      ok: true,
      user: toAdminAuthUser(adm.username, adm.email, adm.createdAt),
    };
  }

  const user = db.users[session.key];
  if (!user) return { ok: false, error: 'Akun tidak ditemukan' };

  db.lifeData[storageKey] = payload;
  recordUserActivity(db, session.key, 'action');
  saveDb(db);
  return {
    ok: true,
    user: toAuthUser(user),
  };
}

export function updateProfileLocal(
  token: string,
  updates: {
    username?: string;
    photoDataUrl?: string | null;
    birthDate?: string | null;
  }
): { ok: boolean; code?: string; error?: string; user?: AuthUser } {
  const session = decodeSessionToken(token);
  if (!session) return { ok: false, error: 'Sesi tidak valid.' };
  const db = loadDb();

  if (session.role === 'admin') {
    const adm = db.adminAccounts[session.key];
    if (!adm) return { ok: false, error: 'Akun pegawai tidak ditemukan.' };
    if (updates.username !== undefined) {
      const cleanName = updates.username.trim();
      if (cleanName.length < 2 || cleanName.length > 80) {
        return { ok: false, error: 'Nama harus 2–80 karakter.' };
      }
      adm.username = cleanName;
    }
    saveDb(db);
    return {
      ok: true,
      user: toAdminAuthUser(adm.username, adm.email, adm.createdAt),
    };
  }

  const user = db.users[session.key];
  if (!user) return { ok: false, error: 'Akun tidak ditemukan.' };

  if (updates.username !== undefined) {
    const cleanName = updates.username.trim();
    if (cleanName.length < 2 || cleanName.length > 80) {
      return { ok: false, error: 'Nama harus 2–80 karakter.' };
    }
    user.username = cleanName;
  }
  if (updates.photoDataUrl !== undefined) {
    user.photoDataUrl = updates.photoDataUrl || null;
  }
  if (updates.birthDate !== undefined) {
    user.birthDate = updates.birthDate || null;
  }

  recordUserActivity(db, session.key, 'action');
  saveDb(db);

  return { ok: true, user: toAuthUser(user) };
}

// Announcements & Admin Endpoints
export function getAnnouncementsLocal(): AdminAnnouncement[] {
  const db = loadDb();
  return [...db.announcements].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
}

export function publishAnnouncementLocal(
  token: string,
  payload: {
    title: string;
    category: AdminAnnouncementCategory;
    content: string;
    photoDataUrl?: string | null;
    photoWidth?: number | null;
    photoHeight?: number | null;
    youtubeUrl?: string | null;
  }
): { ok: boolean; announcement?: AdminAnnouncement; error?: string } {
  const session = decodeSessionToken(token);
  if (!session || session.role !== 'admin') {
    return { ok: false, error: 'Hanya Pegawai/Admin yang dapat mengunggah pengumuman.' };
  }
  const cleanTitle = payload.title.trim();
  const cleanContent = payload.content.trim();
  if (cleanTitle.length < 2 || cleanTitle.length > 160) {
    return { ok: false, error: 'Judul informasi harus 2–160 karakter.' };
  }
  if (cleanContent.length < 2 || cleanContent.length > 4000) {
    return { ok: false, error: 'Isi informasi harus 2–4000 karakter.' };
  }
  if (
    payload.photoDataUrl &&
    payload.photoDataUrl.length > MAX_PHOTO_BASE64_LEN
  ) {
    return { ok: false, error: 'Ukuran foto postingan terlalu besar (maks 4MB).' };
  }
  if (payload.youtubeUrl && !isValidYouTubeUrl(payload.youtubeUrl)) {
    return {
      ok: false,
      error: 'Link video harus berasal dari YouTube (youtube.com atau youtu.be).',
    };
  }

  const db = loadDb();
  const adm = db.adminAccounts[session.key];
  const post: AdminAnnouncement = {
    id: `ann-${Date.now()}-${randomHex(3)}`,
    title: cleanTitle,
    category: payload.category,
    content: cleanContent,
    photoDataUrl: payload.photoDataUrl || null,
    photoWidth: payload.photoWidth ?? null,
    photoHeight: payload.photoHeight ?? null,
    youtubeUrl: payload.youtubeUrl ? payload.youtubeUrl.trim() : null,
    authorName: adm ? `${adm.username} (Admin)` : 'Admin Pengelola',
    createdAt: new Date().toISOString(),
  };
  db.announcements.unshift(post);
  saveDb(db);
  notifyBroadcast({ type: 'announcement:new', payload: post });
  return { ok: true, announcement: post };
}

export function deleteAnnouncementLocal(token: string, id: string): boolean {
  const session = decodeSessionToken(token);
  if (!session || session.role !== 'admin') return false;
  const db = loadDb();
  const before = db.announcements.length;
  db.announcements = db.announcements.filter((a) => a.id !== id);
  if (db.announcements.length === before) return false;
  saveDb(db);
  notifyBroadcast({ type: 'announcement:deleted', payload: { id } });
  return true;
}

export function getAdminUsersLocal(token: string): AdminUserSummary[] {
  const session = decodeSessionToken(token);
  if (!session || session.role !== 'admin') return [];
  const db = loadDb();

  const sorted = Object.entries(db.users)
    .sort(([, a], [, b]) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, ADMIN_EVALUATION_SAMPLE_LIMIT);

  return sorted.map(([key, u]) => ({
    key,
    username: censorMiddleName(u.username),
    email: maskEmailAddress(u.email),
    photoDataUrl: null,
    createdAt: u.createdAt,
    membershipTier: 'member' as MembershipTier,
    trialEndsAt: u.createdAt,
    isPremiumLifetime: false,
    premiumActivatedAt: null,
    premiumCode: '-',
    weeklyEditCount: 0,
    weeklyEditsRemaining: null,
    lastActiveAt: u.lastActiveAt || null,
    loginCount: u.loginCount || 0,
    activityCount: u.activityCount || 0,
    lastPasswordChangedAt: null,
    resetRequest: buildResetSummary(),
  }));
}

export function getAdminStaffLocal(token: string): AdminStaffSummary[] {
  const session = decodeSessionToken(token);
  if (!session || session.role !== 'admin') return [];
  const db = loadDb();
  return Object.entries(db.adminAccounts)
    .map(([key, adm]) => ({
      key,
      email: adm.email,
      username: adm.username,
      createdAt: adm.createdAt,
      lastActiveAt: adm.lastActiveAt || null,
    }))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function getAdminAnalyticsLocal(token: string): AdminAnalyticsResponse | null {
  const session = decodeSessionToken(token);
  if (!session || session.role !== 'admin') return null;
  const db = loadDb();
  const dailyPoints: AdminAnalyticsResponse['dailyPoints'] = [];
  for (let offset = 13; offset >= 0; offset--) {
    const d = new Date(Date.now() - offset * 24 * 60 * 60 * 1000);
    const dateKey = d.toISOString().slice(0, 10);
    const bucket = db.usageDaily[dateKey];
    dailyPoints.push({
      date: dateKey,
      activeUsers: bucket ? bucket.activeUserKeys.length : 0,
      totalActions: bucket ? bucket.totalActions : 0,
      newUsers: bucket ? bucket.newUsers : 0,
    });
  }

  const allUsers = Object.values(db.users);
  const activeUsers = allUsers
    .map((u) => ({
      username: censorMiddleName(u.username),
      membershipTier: 'member' as MembershipTier,
      lastActiveAt: u.lastActiveAt || u.createdAt || null,
      loginCount: u.loginCount || 0,
      activityCount: u.activityCount || 0,
    }))
    .sort(
      (a, b) =>
        Date.parse(b.lastActiveAt || '1970-01-01') -
        Date.parse(a.lastActiveAt || '1970-01-01')
    )
    .slice(0, ADMIN_EVALUATION_SAMPLE_LIMIT);

  return {
    dailyPoints,
    totalRegisteredUsers: allUsers.length,
    totalPremiumUsers: 0,
    onlineCount: 1,
    activeUsers,
  };
}

// Community Local Methods (100% Free Emotional Curhat Without Limit · Private from Admin)
export function getCommunityStateLocal(token: string): {
  ok: boolean;
  rooms: CommunityRoom[];
  messages: CommunityMessage[];
  events: CommunityEvent[];
  archiveMonth: string;
  nextUserChatAllowedAt: string | null;
  error?: string;
} {
  const session = decodeSessionToken(token);
  if (!session) {
    return {
      ok: false,
      rooms: [],
      messages: [],
      events: [],
      archiveMonth: '',
      nextUserChatAllowedAt: null,
    };
  }
  const db = loadDb();

  // Admin CANNOT read member emotional curhat messages or community rooms
  if (session.role === 'admin') {
    return {
      ok: true,
      rooms: [],
      messages: [],
      events: [],
      archiveMonth: new Date().toISOString().slice(0, 7),
      nextUserChatAllowedAt: null,
    };
  }

  const u = db.users[session.key];
  if (!u) {
    return {
      ok: false,
      rooms: [],
      messages: [],
      events: [],
      archiveMonth: '',
      nextUserChatAllowedAt: null,
      error: 'Akun tidak ditemukan.',
    };
  }

  return {
    ok: true,
    rooms:
      db.communityRooms.length > 0 ? db.communityRooms : getDefaultCommunityRooms(),
    messages: db.communityMessages
      .slice(-300)
      .map((m) => toClientCommunityMessage(m)),
    events: [...db.communityEvents].sort(
      (a, b) => Date.parse(a.eventDateTime) - Date.parse(b.eventDateTime)
    ),
    archiveMonth: new Date().toISOString().slice(0, 7),
    nextUserChatAllowedAt: null,
  };
}

export function sendCommunityMessageLocal(
  token: string,
  payload: { roomId: string; content: string; youtubeUrl?: string }
): {
  ok: boolean;
  message?: CommunityMessage;
  nextUserChatAllowedAt?: string | null;
  error?: string;
} {
  const session = decodeSessionToken(token);
  if (!session) return { ok: false, error: 'Sesi tidak valid.' };

  if (session.role === 'admin') {
    return {
      ok: false,
      error:
        'Komunitas khusus untuk curhat emosional anggota. Admin hanya mengirim postingan pengumuman melalui Panel Admin.',
    };
  }

  const cleanContent = payload.content.trim();
  if (!cleanContent || cleanContent.length > 2000) {
    return { ok: false, error: 'Curhat harus antara 1–2000 karakter.' };
  }

  const db = loadDb();
  const rooms =
    db.communityRooms.length > 0 ? db.communityRooms : getDefaultCommunityRooms();
  const room = rooms.find((r) => r.id === payload.roomId) || rooms[0];
  if (!room) return { ok: false, error: 'Ruang curhat tidak ditemukan.' };

  const user = db.users[session.key];
  if (!user) {
    return { ok: false, error: 'Akun tidak ditemukan.' };
  }

  const nowIso = new Date().toISOString();
  user.lastCommunityChatAt = nowIso;
  recordUserActivity(db, session.key, 'action');

  const storedMsg: StoredCommunityMessage = {
    id: `cmsg-${Date.now()}-${randomHex(3)}`,
    roomId: room.id,
    senderKey: session.key,
    senderRole: 'user',
    senderUsername: user.username,
    senderEmail: null,
    senderPhotoDataUrl: null,
    content: cleanContent,
    youtubeUrl: null,
    createdAt: nowIso,
  };

  db.communityMessages.push(storedMsg);
  saveDb(db);
  const clientMsg = toClientCommunityMessage(storedMsg);
  notifyBroadcast({
    type: 'community:message:new',
    payload: clientMsg,
  });
  return {
    ok: true,
    message: clientMsg,
    nextUserChatAllowedAt: null,
  };
}

export function deleteCommunityMessageLocal(_token: string, _id: string): boolean {
  // Admin tidak dapat melihat atau memoderasi isi curhat pribadi anggota
  return false;
}

export function createCommunityRoomLocal(
  _token: string,
  _payload: { name: string; description: string; allowUserChat: boolean }
): { ok: boolean; room?: CommunityRoom; rooms?: CommunityRoom[]; error?: string } {
  return {
    ok: false,
    error: 'Admin hanya mengirim postingan pengumuman melalui Panel Admin.',
  };
}

export function toggleCommunityRoomLocal(
  _token: string,
  _roomId: string,
  _allowUserChat: boolean
): { ok: boolean; rooms?: CommunityRoom[] } {
  return { ok: false };
}

export function deleteCommunityRoomLocal(
  _token: string,
  _roomId: string
): { ok: boolean; rooms?: CommunityRoom[]; error?: string } {
  return {
    ok: false,
    error: 'Ruang curhat emosional bersifat pribadi untuk anggota.',
  };
}

export function createCommunityEventLocal(
  _token: string,
  _payload: {
    title: string;
    topic: string;
    description: string;
    eventDateTime: string;
    zoomLink: string;
    youtubeUrl?: string;
  }
): { ok: boolean; event?: CommunityEvent; error?: string } {
  return {
    ok: false,
    error: 'Admin hanya mengirim postingan pengumuman melalui Panel Admin.',
  };
}

export function deleteCommunityEventLocal(_token: string, _eventId: string): boolean {
  return false;
}

export function getCommunityArchivesMetaLocal(_token: string): CommunityMonthlyArchiveMeta[] {
  // Admin tidak dapat membaca atau mengunduh arsip curhat emosional anggota
  return [];
}

export function downloadCommunityArchiveLocal(
  _token: string,
  _targetMonth: string
): {
  ok: boolean;
  archive?: {
    month: string;
    archivedAt: string;
    messages: Array<{
      id: string;
      roomId: string;
      senderName: string;
      senderEmail: string | null;
      senderRole: string;
      content: string;
      youtubeUrl: string | null;
      createdAt: string;
    }>;
  };
  error?: string;
} {
  return {
    ok: false,
    error: 'Curhat emosional anggota bersifat pribadi dan tidak dapat dibuka oleh Admin.',
  };
}

// Career Emotional Journal Local Methods
export function getCareerJournalStatusLocal(token: string): boolean {
  const session = decodeSessionToken(token);
  if (!session) return false;
  const db = loadDb();
  const key = resolveStorageKey(session);
  return Boolean(db.careerJournalPasscodes[key]);
}

export function setupCareerJournalPasscodeLocal(
  token: string,
  passcode: string
): { ok: boolean; vaultToken?: string; entries?: CareerEmotionalNote[]; error?: string } {
  const session = decodeSessionToken(token);
  if (!session) return { ok: false, error: 'Sesi tidak valid.' };
  if (!passcode.trim()) return { ok: false, error: 'Kata sandi catatan wajib diisi.' };
  const db = loadDb();
  const key = resolveStorageKey(session);
  if (db.careerJournalPasscodes[key]) {
    return { ok: false, error: 'Kata sandi catatan sudah pernah dibuat.' };
  }
  db.careerJournalPasscodes[key] = hashLocalPassword(passcode);
  if (!Array.isArray(db.careerJournals[key])) db.careerJournals[key] = [];
  saveDb(db);
  return {
    ok: true,
    vaultToken: encodeSessionToken(key, session.role),
    entries: db.careerJournals[key],
  };
}

export function unlockCareerJournalLocal(
  token: string,
  passcode: string
): { ok: boolean; vaultToken?: string; entries?: CareerEmotionalNote[]; error?: string } {
  const session = decodeSessionToken(token);
  if (!session) return { ok: false, error: 'Sesi tidak valid.' };
  const db = loadDb();
  const key = resolveStorageKey(session);
  const storedHash = db.careerJournalPasscodes[key];
  if (!storedHash) {
    return { ok: false, error: 'Kata sandi catatan belum dibuat.' };
  }
  if (!verifyLocalPassword(passcode, storedHash)) {
    return { ok: false, error: 'Kata sandi catatan salah.' };
  }
  const { kept, changed } = purgeExpiredCareerNotes(db.careerJournals[key]);
  if (changed) {
    db.careerJournals[key] = kept;
    saveDb(db);
  }
  return {
    ok: true,
    vaultToken: encodeSessionToken(key, session.role),
    entries: kept,
  };
}

export function changeCareerJournalPasscodeLocal(
  token: string,
  currentPasscode: string,
  newPasscode: string
): { ok: boolean; vaultToken?: string; message?: string; error?: string } {
  const session = decodeSessionToken(token);
  if (!session) return { ok: false, error: 'Sesi tidak valid.' };
  const db = loadDb();
  const key = resolveStorageKey(session);
  const storedHash = db.careerJournalPasscodes[key];
  if (!storedHash || !verifyLocalPassword(currentPasscode, storedHash)) {
    return { ok: false, error: 'Sandi catatan saat ini salah.' };
  }
  if (!newPasscode.trim()) {
    return { ok: false, error: 'Sandi catatan baru wajib diisi.' };
  }
  db.careerJournalPasscodes[key] = hashLocalPassword(newPasscode);
  saveDb(db);
  return {
    ok: true,
    vaultToken: encodeSessionToken(key, session.role),
    message: 'Kata sandi catatan harian berhasil diperbarui.',
  };
}

export function saveCareerJournalEntriesLocal(
  token: string,
  entries: CareerEmotionalNote[]
): { ok: boolean; savedAt: string; entries: CareerEmotionalNote[] } {
  const session = decodeSessionToken(token);
  if (!session) {
    return { ok: false, savedAt: new Date().toISOString(), entries: [] };
  }
  const db = loadDb();
  const key = resolveStorageKey(session);
  const nowIso = new Date().toISOString();
  const sanitized: CareerEmotionalNote[] = entries.slice(0, 120).map((item, idx) => {
    const createdMs = Date.parse(String(item.createdAt || ''));
    const baseCreatedMs = Number.isNaN(createdMs) ? Date.now() : createdMs;
    const rawExpMs = Date.parse(String(item.expiresAt || ''));
    const expiresMs = Number.isNaN(rawExpMs)
      ? baseCreatedMs + THREE_MONTHS_MS
      : rawExpMs;
    return {
      id: String(item.id || `cj-${Date.now()}-${idx}`).slice(0, 80),
      title: String(item.title || '').slice(0, 160),
      mood: String(item.mood || 'Tenang / Refleksi').slice(0, 80),
      content: String(item.content || '').slice(0, 12000),
      createdAt: new Date(baseCreatedMs).toISOString(),
      updatedAt: nowIso,
      expiresAt: new Date(expiresMs).toISOString(),
    };
  });
  const { kept } = purgeExpiredCareerNotes(sanitized);
  db.careerJournals[key] = kept;
  if (session.role !== 'admin') recordUserActivity(db, session.key, 'action');
  saveDb(db);
  return { ok: true, savedAt: nowIso, entries: kept };
}

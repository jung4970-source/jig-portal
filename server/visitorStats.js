import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { classifyBotRequest, getBotBlockStats, isLinkPreviewBot } from './botGuard.js';

const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
const STATS_FILE = path.join(DATA_DIR, 'visitor-stats.json');
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const ONLINE_WINDOW_MS = 5 * 60 * 1000; // Active within last 5 minutes
const MAX_DAILY_RETENTION = 90;
const MAX_WEEKLY_RETENTION = 26;
const MAX_ACTIVITIES = 200;

const BOT_RE = /kube-probe|bot|crawler|spider|slurp|curl|wget|python-requests|go-http-client|headless|uptime|pingdom|monitoring|healthcheck/i;

// Ephemeral RAM-only salts for deduplicating unique visitors without ever storing any IP on disk
let ephemeralSaltDay = '';
let ephemeralSalt = crypto.randomBytes(32).toString('hex');
let ephemeralSaltWeek = '';
let ephemeralWeekSalt = crypto.randomBytes(32).toString('hex');

// RAM-only tracking maps (never persisted to disk!)
const activeSessions = new Map(); // anonSessionKey -> lastSeenMs
const todayVisitorSet = new Map(); // dayKey -> Set<anonVisitorKey>
const weekVisitorSet = new Map(); // weekKey -> Set<anonVisitorKey>

function getKstKeys(nowMs = Date.now()) {
  const kst = new Date(nowMs + KST_OFFSET_MS);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  const todayKey = `${y}-${m}-${d}`;

  // Monday 00:00 KST ~ Sunday 23:59:59 KST
  const dow = kst.getUTCDay(); // 0=Sun, 1=Mon, ... 6=Sat
  const daysSinceMon = (dow + 6) % 7;
  const monDate = new Date(Date.UTC(y, kst.getUTCMonth(), kst.getUTCDate() - daysSinceMon));
  const sunDate = new Date(Date.UTC(y, kst.getUTCMonth(), kst.getUTCDate() - daysSinceMon + 6));
  const wy = monDate.getUTCFullYear();
  const wm = String(monDate.getUTCMonth() + 1).padStart(2, '0');
  const wd = String(monDate.getUTCDate()).padStart(2, '0');
  const weekKey = `${wy}-${wm}-${wd}`;
  const weekRangeKst = `${wm}/${wd}(월) ~ ${String(sunDate.getUTCMonth() + 1).padStart(2, '0')}/${String(sunDate.getUTCDate()).padStart(2, '0')}(일)`;

  return { todayKey, weekKey, weekRangeKst };
}

function getDailySalt(todayKey) {
  if (ephemeralSaltDay !== todayKey) {
    ephemeralSaltDay = todayKey;
    ephemeralSalt = crypto.randomBytes(32).toString('hex');
    // Prune stale in-memory dedup sets from older days
    for (const k of todayVisitorSet.keys()) {
      if (k !== todayKey) todayVisitorSet.delete(k);
    }
  }
  return ephemeralSalt;
}

function getWeeklySalt(weekKey) {
  if (ephemeralSaltWeek !== weekKey) {
    ephemeralSaltWeek = weekKey;
    ephemeralWeekSalt = crypto.randomBytes(32).toString('hex');
    for (const wk of weekVisitorSet.keys()) {
      if (wk !== weekKey) weekVisitorSet.delete(wk);
    }
  }
  return ephemeralWeekSalt;
}

function loadStore() {
  try {
    if (fs.existsSync(STATS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(STATS_FILE, 'utf8'));
      return {
        totalVisitors: Number(raw.totalVisitors || 0),
        totalPageviews: Number(raw.totalPageviews || 0),
        daily: raw.daily && typeof raw.daily === 'object' ? raw.daily : {},
        weekly: raw.weekly && typeof raw.weekly === 'object' ? raw.weekly : {},
        recentActivities: Array.isArray(raw.recentActivities) ? raw.recentActivities.slice(0, MAX_ACTIVITIES) : [],
        updatedAt: raw.updatedAt || new Date().toISOString(),
      };
    }
  } catch (err) {
    console.error('[visitorStats] load error:', err.message);
  }
  return {
    totalVisitors: 0,
    totalPageviews: 0,
    daily: {},
    weekly: {},
    recentActivities: [],
    updatedAt: new Date().toISOString(),
  };
}

let store = loadStore();
let saveTimer = null;

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      // Trim old aggregate buckets cleanly
      const dayKeys = Object.keys(store.daily).sort();
      while (dayKeys.length > MAX_DAILY_RETENTION) {
        delete store.daily[dayKeys.shift()];
      }
      const weekKeys = Object.keys(store.weekly).sort();
      while (weekKeys.length > MAX_WEEKLY_RETENTION) {
        delete store.weekly[weekKeys.shift()];
      }
      if (Array.isArray(store.recentActivities) && store.recentActivities.length > MAX_ACTIVITIES) {
        store.recentActivities = store.recentActivities.slice(0, MAX_ACTIVITIES);
      }
      store.updatedAt = new Date().toISOString();
      const tmp = `${STATS_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
      fs.renameSync(tmp, STATS_FILE);
    } catch (err) {
      console.error('[visitorStats] save error:', err.message);
    }
  }, 1500);
}

function parseUserAgent(ua = '') {
  const s = String(ua || '');
  let device = 'Desktop';
  if (/ipad|tablet|playbook|silk/i.test(s)) device = 'Tablet';
  else if (/mobile|android|iphone|ipod|blackberry|opera mini|iemobile/i.test(s)) device = 'Mobile';

  let os = 'Other';
  if (/windows/i.test(s)) os = 'Windows';
  else if (/iphone|ipad|ipod/i.test(s)) os = 'iOS';
  else if (/android/i.test(s)) os = 'Android';
  else if (/mac os x|macintosh/i.test(s)) os = 'macOS';
  else if (/linux/i.test(s)) os = 'Linux';

  let browser = 'Other';
  if (/whale\//i.test(s)) browser = 'Naver Whale';
  else if (/edg\//i.test(s)) browser = 'Edge';
  else if (/opr\/|opera/i.test(s)) browser = 'Opera';
  else if (/firefox\//i.test(s)) browser = 'Firefox';
  else if (/chrome\//i.test(s) && !/edg\//i.test(s)) browser = 'Chrome';
  else if (/safari\//i.test(s) && !/chrome\//i.test(s)) browser = 'Safari';

  return { device, os, browser };
}

function normalizePath(rawPath = '/') {
  const p = String(rawPath || '/').split('?')[0].trim() || '/';
  if (p === '/' || p === '/index.html') return '/';
  if (p.startsWith('/ATP')) return '/ATP/';
  if (p.startsWith('/k8s-monitor')) return '/k8s-monitor/';
  if (p.startsWith('/gis-monitor')) return '/gis-monitor/';
  if (p.startsWith('/make-image')) return '/make-image/';
  if (p.startsWith('/virtual-ai')) return '/virtual-ai';
  return p.slice(0, 64);
}

function makeAnonKey(req, clientToken = '', scopeSalt = '') {
  const cleanClient = String(clientToken || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  if (cleanClient.length >= 8) {
    return crypto.createHash('sha256').update(`cid:${cleanClient}:${scopeSalt}`).digest('hex').slice(0, 24);
  }
  // Ephemeral RAM-only HMAC (never stored on disk; raw IP is immediately discarded after hashing)
  const rawNet = String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.ip || 'anon').split(',')[0].trim();
  const ua = String(req.headers['user-agent'] || '').slice(0, 120);
  return crypto.createHmac('sha256', scopeSalt).update(`${rawNet}|${ua}`).digest('hex').slice(0, 24);
}

function pruneOnline(nowMs = Date.now()) {
  for (const [k, ts] of activeSessions.entries()) {
    if (nowMs - ts > ONLINE_WINDOW_MS) activeSessions.delete(k);
  }
}

export function isBotRequest(req) {
  if (isLinkPreviewBot(req)) return true;
  if (classifyBotRequest(req)) return true;
  const ua = String(req.headers['user-agent'] || '');
  if (!ua || BOT_RE.test(ua)) return true;
  const acceptLang = String(req.headers['accept-language'] || '').trim();
  if (!acceptLang || acceptLang === '*') return true;
  return false;
}

export function resetVisitorStats() {
  activeSessions.clear();
  todayVisitorSet.clear();
  weekVisitorSet.clear();
  store = {
    totalVisitors: 0,
    totalPageviews: 0,
    daily: {},
    weekly: {},
    recentActivities: [],
    updatedAt: new Date().toISOString(),
  };
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${STATS_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmp, STATS_FILE);
  } catch (err) {
    console.error('[visitorStats] reset error:', err.message);
  }
  return getPublicStats();
}

function getAnonSessionTag(req, clientId = '') {
  const { todayKey } = getKstKeys();
  const dailySalt = getDailySalt(todayKey);
  const hash = makeAnonKey(req, clientId, `day:${dailySalt}`);
  return `S-${hash.slice(0, 6).toUpperCase()}`;
}

const VALID_CATEGORIES = new Set(['page', 'click', 'download', 'service', 'section']);

export function recordActivity(
  req,
  { category = 'page', action = '페이지 열람', pagePath = '/', detail = '', verified = true } = {},
) {
  if (isBotRequest(req)) return null;
  const nowIso = new Date().toISOString();
  const sessionTag = getAnonSessionTag(req);
  const { device, os, browser } = parseUserAgent(req.headers['user-agent']);
  const country =
    String(req.headers['cf-ipcountry'] || 'LOCAL')
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, 6) || 'LOCAL';

  const cleanCat = VALID_CATEGORIES.has(category) ? category : 'click';
  const cleanAction = String(action || '활동').trim().slice(0, 60);
  const cleanPath = normalizePath(pagePath);
  const cleanDetail = String(detail || '').trim().slice(0, 140);

  if (!Array.isArray(store.recentActivities)) store.recentActivities = [];
  // Deduplicate identical consecutive activity from the same session within 3 seconds
  const prev = store.recentActivities[0];
  if (
    prev &&
    prev.sessionTag === sessionTag &&
    prev.action === cleanAction &&
    prev.pagePath === cleanPath &&
    prev.detail === cleanDetail &&
    Date.now() - new Date(prev.ts).getTime() < 3000
  ) {
    return prev;
  }

  const entry = {
    ts: nowIso,
    sessionTag,
    country,
    device,
    os,
    browser,
    category: cleanCat,
    action: cleanAction,
    pagePath: cleanPath,
    detail: cleanDetail,
    verified: Boolean(verified),
  };

  store.recentActivities.unshift(entry);
  if (store.recentActivities.length > MAX_ACTIVITIES) {
    store.recentActivities.length = MAX_ACTIVITIES;
  }
  scheduleSave();
  return entry;
}

export function recordVisit(req, { pagePath = '/', clientId = '', heartbeatOnly = false } = {}) {
  if (isBotRequest(req)) return getPublicStats();

  const nowMs = Date.now();
  const { todayKey, weekKey } = getKstKeys(nowMs);
  const dailySalt = getDailySalt(todayKey);
  const weeklySalt = getWeeklySalt(weekKey);

  // Ephemeral session key for online presence (RAM only)
  const sessKey = makeAnonKey(req, clientId, `online:${weeklySalt}`);
  activeSessions.set(sessKey, nowMs);
  pruneOnline(nowMs);

  const dayKeyAnon = makeAnonKey(req, clientId, `day:${dailySalt}`);
  const weekKeyAnon = makeAnonKey(req, clientId, `week:${weeklySalt}`);

  if (!todayVisitorSet.has(todayKey)) todayVisitorSet.set(todayKey, new Set());
  if (!weekVisitorSet.has(weekKey)) weekVisitorSet.set(weekKey, new Set());

  if (!store.daily[todayKey]) {
    store.daily[todayKey] = {
      visitors: 0,
      pageviews: 0,
      paths: {},
      devices: {},
      browsers: {},
      os: {},
      countries: {},
    };
  }
  if (!store.weekly[weekKey]) {
    store.weekly[weekKey] = { visitors: 0, pageviews: 0 };
  }

  const dayBucket = store.daily[todayKey];
  const weekBucket = store.weekly[weekKey];
  const isNewToday = !todayVisitorSet.get(todayKey).has(dayKeyAnon);
  const isNewWeek = !weekVisitorSet.get(weekKey).has(weekKeyAnon);

  let dirty = false;

  if (isNewToday) {
    todayVisitorSet.get(todayKey).add(dayKeyAnon);
    dayBucket.visitors += 1;
    store.totalVisitors += 1;

    const { device, os, browser } = parseUserAgent(req.headers['user-agent']);
    dayBucket.devices[device] = (dayBucket.devices[device] || 0) + 1;
    dayBucket.os[os] = (dayBucket.os[os] || 0) + 1;
    dayBucket.browsers[browser] = (dayBucket.browsers[browser] || 0) + 1;

    const cc = String(req.headers['cf-ipcountry'] || 'LOCAL').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) || 'LOCAL';
    dayBucket.countries[cc] = (dayBucket.countries[cc] || 0) + 1;
    dirty = true;
  }

  if (isNewWeek) {
    weekVisitorSet.get(weekKey).add(weekKeyAnon);
    weekBucket.visitors += 1;
    dirty = true;
  }

  if (!heartbeatOnly) {
    const cleanPath = normalizePath(pagePath);
    dayBucket.pageviews += 1;
    weekBucket.pageviews += 1;
    store.totalPageviews += 1;
    dayBucket.paths[cleanPath] = (dayBucket.paths[cleanPath] || 0) + 1;
    dirty = true;
    const PAGE_LABELS = {
      '/': '포트폴리오 메인 진입',
      '/k8s-monitor/': 'K8s 관제 대시보드 진입',
      '/ATP/': 'AI 자동매매(ATP) 조회 진입',
      '/gis-monitor/': 'GIS 네트워크 관제 진입',
      '/make-image/': '이미지·영상 스튜디오 진입',
      '/virtual-ai': 'Virtual AI 채팅 진입',
    };
    recordActivity(req, {
      category: 'page',
      action: PAGE_LABELS[cleanPath] || `페이지 진입 (${cleanPath})`,
      pagePath: cleanPath,
      verified: true,
    });
  }

  if (dirty) scheduleSave();
  return getPublicStats();
}

export function getPublicStats() {
  const nowMs = Date.now();
  pruneOnline(nowMs);
  const { todayKey, weekKey, weekRangeKst } = getKstKeys(nowMs);
  const dayBucket = store.daily[todayKey] || { visitors: 0, pageviews: 0 };
  const weekBucket = store.weekly[weekKey] || { visitors: 0, pageviews: 0 };

  return {
    onlineNow: activeSessions.size,
    todayVisitors: dayBucket.visitors || 0,
    weekVisitors: weekBucket.visitors || 0,
    totalVisitors: store.totalVisitors || 0,
    weekRangeKst,
    todayKey,
  };
}

export function getAdminAnalytics() {
  const pub = getPublicStats();
  const nowMs = Date.now();
  const { todayKey, weekKey } = getKstKeys(nowMs);
  const dayBucket = store.daily[todayKey] || { visitors: 0, pageviews: 0 };
  const weekBucket = store.weekly[weekKey] || { visitors: 0, pageviews: 0 };

  // Build 14-day KST series
  const dailySeries = [];
  const kstNow = new Date(nowMs + KST_OFFSET_MS);
  for (let i = 13; i >= 0; i--) {
    const dt = new Date(Date.UTC(kstNow.getUTCFullYear(), kstNow.getUTCMonth(), kstNow.getUTCDate() - i));
    const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
    const b = store.daily[key] || { visitors: 0, pageviews: 0 };
    dailySeries.push({
      date: key,
      label: `${String(dt.getUTCMonth() + 1).padStart(2, '0')}/${String(dt.getUTCDate()).padStart(2, '0')}`,
      visitors: b.visitors || 0,
      pageviews: b.pageviews || 0,
    });
  }

  // Aggregate last 30 days of paths, devices, browsers, os, countries (purely anonymous totals)
  const agg = { paths: {}, devices: {}, browsers: {}, os: {}, countries: {} };
  const last30Keys = Object.keys(store.daily).sort().slice(-30);
  for (const k of last30Keys) {
    const b = store.daily[k];
    if (!b) continue;
    for (const dim of ['paths', 'devices', 'browsers', 'os', 'countries']) {
      for (const [label, cnt] of Object.entries(b[dim] || {})) {
        agg[dim][label] = (agg[dim][label] || 0) + Number(cnt || 0);
      }
    }
  }

  const toRanked = (obj, limit = 10) => {
    const entries = Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, limit);
    const total = entries.reduce((s, [, v]) => s + v, 0) || 1;
    return entries.map(([label, count]) => ({
      label,
      count,
      pct: Math.round((count / total) * 1000) / 10,
    }));
  };

  // Build per-session anonymous behavior summaries from recentActivities (Zero IP stored)
  const activities = Array.isArray(store.recentActivities) ? store.recentActivities : [];
  const sessMap = new Map();
  for (const act of activities) {
    let s = sessMap.get(act.sessionTag);
    if (!s) {
      s = {
        sessionTag: act.sessionTag,
        country: act.country,
        device: act.device,
        os: act.os,
        browser: act.browser,
        firstSeen: act.ts,
        lastSeen: act.ts,
        actionCount: 0,
        verified: Boolean(act.verified),
        paths: [],
        highlights: [],
      };
      sessMap.set(act.sessionTag, s);
    }
    s.actionCount += 1;
    if (act.verified) s.verified = true;
    if (act.ts < s.firstSeen) s.firstSeen = act.ts;
    if (act.ts > s.lastSeen) s.lastSeen = act.ts;
    if (act.pagePath && !s.paths.includes(act.pagePath)) s.paths.push(act.pagePath);
    if (act.category !== 'page' && s.highlights.length < 4) {
      const lbl = act.detail ? `${act.action}(${act.detail})` : act.action;
      if (!s.highlights.includes(lbl)) s.highlights.push(lbl);
    }
  }
  const sessionSummaries = Array.from(sessMap.values())
    .sort((a, b) => new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime())
    .slice(0, 30)
    .map((s) => ({
      ...s,
      durationSec: Math.max(0, Math.round((new Date(s.lastSeen).getTime() - new Date(s.firstSeen).getTime()) / 1000)),
    }));

  return {
    summary: {
      ...pub,
      todayPageviews: dayBucket.pageviews || 0,
      weekPageviews: weekBucket.pageviews || 0,
      totalPageviews: store.totalPageviews || 0,
    },
    dailySeries,
    topPaths: toRanked(agg.paths, 10),
    devices: toRanked(agg.devices, 5),
    browsers: toRanked(agg.browsers, 8),
    os: toRanked(agg.os, 8),
    countries: toRanked(agg.countries, 10),
    botBlocks: getBotBlockStats(),
    recentActivities: activities.slice(0, 120),
    sessionSummaries,
    privacyPolicy: '개인정보보호법 준수: 접속자 IP 및 개인 식별 정보는 디스크·로그에 일절 저장하지 않으며, 순수 익명 집계 수치(현재/오늘/이번주 월~일 KST/누적·경로·기기 비율)와 임시 익명 세션 행동 로그만 보관합니다.',
    updatedAt: store.updatedAt,
  };
}

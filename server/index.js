import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { createProxyMiddleware } from 'http-proxy-middleware';
import {
  listManagedGroupsStatus,
  controlContainer,
  controlGroup,
  getContainerLogs,
} from './dockerApi.js';
import {
  getK8sClusterStatus,
  rolloutRestartWorkload,
  scaleWorkload,
  deletePodForSelfHealing,
  getPodLogs,
} from './k8sApi.js';
import {
  UPLOADS_DIR,
  DOCS_DIR,
  ensureDataDir,
  loadProfile,
  saveProfile,
  verifyAdminPassword,
  saveAdminPassword,
} from './profileStore.js';
import {
  recordVisit,
  recordActivity,
  getPublicStats,
  getAdminAnalytics,
  resetVisitorStats,
} from './visitorStats.js';
import {
  botGuardMiddleware,
  ROBOTS_TXT,
  checkAdminLoginLock,
  recordAdminLoginFailure,
  clearAdminLoginFailures,
  createRateLimitMiddleware,
} from './botGuard.js';

ensureDataDir();

const upload = multer({
  dest: UPLOADS_DIR,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(png|jpe?g|webp|gif|avif)$/i.test(file.mimetype)) cb(null, true);
    else cb(new Error('이미지 파일(PNG, JPG, WebP, GIF)만 업로드할 수 있습니다.'));
  },
});

const docUpload = multer({
  dest: DOCS_DIR,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedExt = ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.txt', '.md', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.hwp', '.hwpx', '.zip'];
    if (allowedExt.includes(ext)) cb(null, true);
    else cb(new Error('허용되지 않은 파일 형식입니다. (PDF, 이미지, Office/HWP, TXT, ZIP 가능)'));
  },
});

function decodeUploadedFilename(raw = '') {
  try {
    // Multer parses multipart filename as latin1; recover UTF-8 Korean filenames safely
    const decoded = Buffer.from(raw, 'latin1').toString('utf8');
    if (decoded && !decoded.includes('\ufffd')) return decoded;
  } catch {
    // ignore
  }
  return raw || 'document';
}

const PORT = Number(process.env.PORT || 18090);
const VIRTUAL_AI_WEB_URL = process.env.VIRTUAL_AI_WEB_URL || 'http://host.docker.internal:18080';
const IMAGE_STUDIO_URL = process.env.IMAGE_STUDIO_URL || 'http://host.docker.internal:8787';
const GIS_MONITOR_URL = process.env.GIS_MONITOR_URL || 'http://host.docker.internal:18095';
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://host.docker.internal:11434';
const VIRTUAL_AI_BACKEND_URL = process.env.VIRTUAL_AI_BACKEND_URL || 'http://host.docker.internal:8000';
const VIRTUAL_AI_ADMIN_API_URL = process.env.VIRTUAL_AI_ADMIN_API_URL || 'http://host.docker.internal:18105';
const VIRTUAL_AI_LIVE2D_URL = process.env.VIRTUAL_AI_LIVE2D_URL || 'http://host.docker.internal:15967';
const SD_SERVER_URL = process.env.SD_SERVER_URL || 'http://host.docker.internal:1234';
const ATP_WEB_URL = process.env.ATP_WEB_URL || 'http://host.docker.internal:18300';

const SESSION_COOKIE = 'jig_portal_admin';
let SESSION_SECRET = crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

function signSession(exp) {
  const payload = String(exp);
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function parseCookies(req) {
  const raw = req.headers.cookie || '';
  const map = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    map[k] = decodeURIComponent(v);
  }
  return map;
}

function isAdminAuthenticated(req) {
  const token = parseCookies(req)[SESSION_COOKIE];
  if (!token || !token.includes('.')) return false;
  const [expStr, sig] = token.split('.');
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(expStr).digest('hex');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function isSameOriginMutation(req) {
  const m = req.method.toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return true;
  const origin = String(req.headers.origin || '').trim();
  if (!origin) return true; // Non-browser / same-origin clients without Origin
  const host = String(req.headers.host || '').trim().toLowerCase();
  try {
    const u = new URL(origin);
    return u.host.toLowerCase() === host;
  } catch {
    return false;
  }
}

function requireAdmin(req, res, next) {
  if (!isAdminAuthenticated(req)) {
    return res.status(401).json({ ok: false, error: '관리자 로그인이 필요합니다.' });
  }
  if (!isSameOriginMutation(req)) {
    return res.status(403).json({ ok: false, error: '허용되지 않은 교차 출처(CSRF) 요청입니다.' });
  }
  next();
}

async function probeHttp(url, timeoutMs = 2200) {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const r = await fetch(url, { signal: ctrl.signal });
    clearTimeout(t);
    return { online: r.status < 500, status: r.status };
  } catch {
    return { online: false, status: 0 };
  }
}

async function getOllamaInfo() {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    const [tagsRes, psRes] = await Promise.all([
      fetch(`${OLLAMA_URL}/api/tags`, { signal: ctrl.signal }),
      fetch(`${OLLAMA_URL}/api/ps`, { signal: ctrl.signal }).catch(() => null),
    ]);
    clearTimeout(t);
    const tags = tagsRes.ok ? await tagsRes.json() : { models: [] };
    const ps = psRes && psRes.ok ? await psRes.json() : { models: [] };
    return {
      online: tagsRes.ok,
      models: (tags.models || []).map((m) => ({ name: m.name, size: m.size || 0 })),
      loaded: (ps.models || []).map((m) => ({ name: m.name, sizeVram: m.size_vram || 0 })),
    };
  } catch {
    return { online: false, models: [], loaded: [] };
  }
}

async function getImageStudioSummary() {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    const [stRes, medRes] = await Promise.all([
      fetch(`${IMAGE_STUDIO_URL}/api/status`, { signal: ctrl.signal }),
      fetch(`${IMAGE_STUDIO_URL}/api/media`, { signal: ctrl.signal }).catch(() => null),
    ]);
    clearTimeout(t);
    const st = stRes.ok ? await stRes.json() : null;
    const med = medRes && medRes.ok ? await medRes.json() : null;
    return {
      online: stRes.ok,
      activePreset: st?.settings?.activePreset || null,
      gpuOnline: Boolean(st?.inference?.online),
      ollamaModel: st?.settings?.ollamaModel || null,
      mediaCount: Array.isArray(med?.items) ? med.items.length : 0,
    };
  } catch {
    return { online: false, activePreset: null, gpuOnline: false, ollamaModel: null, mediaCount: 0 };
  }
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

// Global security headers + search indexing opt-out (preserves same-origin iframes & Virtual AI STT microphone)
app.use((req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=(), usb=(), microphone=(self)');
  const cfVisitor = String(req.headers['cf-visitor'] || '');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https' || cfVisitor.includes('"https"')) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

app.get('/robots.txt', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.type('text/plain; charset=utf-8').send(ROBOTS_TXT);
});

app.use(botGuardMiddleware);

const llmChatRateLimit = createRateLimitMiddleware({
  name: 'llm-chat',
  windowMs: 60 * 1000,
  max: 20,
  message: 'AI 대화/음성 요청 한도(분당 20회)를 초과했습니다. 잠시 후 다시 시도해 주세요.',
});

const gpuImageRateLimit = createRateLimitMiddleware({
  name: 'gpu-image',
  windowMs: 60 * 1000,
  max: 15,
  message: '이미지 생성 요청 한도(분당 15회)를 초과했습니다. 잠시 후 다시 시도해 주세요.',
});

const visitorEventRateLimit = createRateLimitMiddleware({
  name: 'visitor-event',
  windowMs: 60 * 1000,
  max: 60,
  message: '이벤트 전송 한도를 초과했습니다.',
});

function hasSameHostReferer(req) {
  const referer = String(req.headers.referer || '');
  const host = String(req.headers.host || '');
  return Boolean(referer && host && referer.includes(host));
}

function trackProxiedHtmlEntry(req, pagePath) {
  if (req.method !== 'GET') return;
  if (!(req.path === '/' || req.path === '')) return;
  if (!String(req.headers.accept || '').includes('text/html')) return;
  if (hasSameHostReferer(req)) {
    recordVisit(req, { pagePath });
  } else {
    recordActivity(req, {
      category: 'page',
      action: `직접 HTML 조회 (${pagePath})`,
      pagePath,
      detail: 'Referer 없음 · JS 미확인',
      verified: false,
    });
  }
}

// =========================================================================
// 1. Reverse Proxy Routes (Mounted BEFORE express.json so bodies stream cleanly!)
// =========================================================================

// Virtual AI Chat SPA & its root-level assets / Live2D / APIs
const virtualAiProxy = createProxyMiddleware({
  target: VIRTUAL_AI_WEB_URL,
  changeOrigin: true,
  ws: true,
  proxyTimeout: 120000,
  timeout: 120000,
  on: {
    error: (_err, _req, res) => {
      if (!res.headersSent) {
        res.status(503).send(
          '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>Virtual AI 오프라인</title><style>body{background:#0b0f19;color:#eef2ff;font-family:sans-serif;display:grid;place-items:center;min-height:100vh;margin:0}div{max-width:460px;padding:28px;background:#131a2b;border:1px solid #26314a;border-radius:14px;text-align:center}a{color:#60a5fa}</style></head><body><div><h2>Virtual AI 서비스가 중지 상태입니다</h2><p>통합 관리자 페이지 또는 데스크톱 컨트롤러에서 Virtual AI 컨테이너를 실행해 주세요.</p><p><a href="/">메인으로 돌아가기</a> · <a href="/admin">통합 관리 페이지</a></p></div></body></html>',
        );
      }
    },
  },
});

// /virtual-ai & /virtual-ai/* -> rewrite prefix to / on virtual-ai-web (:18080)
app.use('/virtual-ai', (req, _res, next) => {
  trackProxiedHtmlEntry(req, '/virtual-ai');
  next();
});
app.use(
  '/virtual-ai',
  createProxyMiddleware({
    target: VIRTUAL_AI_WEB_URL,
    changeOrigin: true,
    ws: true,
    pathRewrite: (p) => (p === '' || p === '/' ? '/' : p),
    proxyTimeout: 120000,
    timeout: 120000,
    on: {
      error: (_err, _req, res) => {
        if (!res.headersSent) {
          res.status(503).send(
            '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>Virtual AI 오프라인</title><style>body{background:#0b0f19;color:#eef2ff;font-family:sans-serif;display:grid;place-items:center;min-height:100vh;margin:0}div{max-width:460px;padding:28px;background:#131a2b;border:1px solid #26314a;border-radius:14px;text-align:center}a{color:#60a5fa}</style></head><body><div><h2>Virtual AI 서비스가 현재 중지되어 있습니다</h2><p><a href="/admin">통합 관리 페이지</a> 또는 데스크톱 컨트롤러에서 Virtual AI 서비스를 켜주세요.</p><p><a href="/">← 포트폴리오 메인으로</a></p></div></body></html>',
          );
        }
      },
    },
  }),
);

// Virtual AI frontend root-absolute paths (/assets/*, /live2d/*, /api/chat, /api/tts/synthesize, /api/health)
app.use('/assets', createProxyMiddleware({ target: VIRTUAL_AI_WEB_URL, changeOrigin: true, pathRewrite: (p) => `/assets${p}` }));
app.use('/live2d', createProxyMiddleware({ target: VIRTUAL_AI_WEB_URL, changeOrigin: true, pathRewrite: (p) => `/live2d${p}` }));
app.use('/api/chat', llmChatRateLimit, (req, _res, next) => {
  if (req.method === 'POST') {
    recordActivity(req, { category: 'service', action: 'Virtual AI 채팅 메시지 전송', pagePath: '/virtual-ai', verified: true });
  }
  next();
}, createProxyMiddleware({ target: VIRTUAL_AI_WEB_URL, changeOrigin: true, pathRewrite: () => '/api/chat', proxyTimeout: 120000 }));
app.use('/api/tts/synthesize', llmChatRateLimit, (req, _res, next) => {
  if (req.method === 'POST') {
    recordActivity(req, { category: 'service', action: 'Virtual AI 음성 합성(TTS)', pagePath: '/virtual-ai', verified: true });
  }
  next();
}, createProxyMiddleware({ target: VIRTUAL_AI_WEB_URL, changeOrigin: true, pathRewrite: () => '/api/tts/synthesize', proxyTimeout: 120000 }));
app.use('/api/health', createProxyMiddleware({ target: VIRTUAL_AI_WEB_URL, changeOrigin: true, pathRewrite: () => '/api/health' }));
app.use('/api/vtuber/status', createProxyMiddleware({ target: VIRTUAL_AI_WEB_URL, changeOrigin: true, pathRewrite: () => '/api/vtuber/status' }));
app.use('/api/vtuber/ingest', llmChatRateLimit, createProxyMiddleware({ target: VIRTUAL_AI_WEB_URL, changeOrigin: true, pathRewrite: () => '/api/vtuber/ingest', proxyTimeout: 120000 }));

// Autonomous AI Trading Platform (ATP — Public READ-ONLY at /ATP, Authenticated ADMIN at /admin/atp)
const atpPublicProxy = createProxyMiddleware({
  target: ATP_WEB_URL,
  changeOrigin: true,
  ws: true,
  pathRewrite: (p) => (p.startsWith('/ATP') ? p : `/ATP${p}`),
  proxyTimeout: 120000,
  timeout: 120000,
  on: {
    proxyReq: (proxyReq) => {
      proxyReq.setHeader('X-ATP-Access-Mode', 'readonly');
    },
    error: (_err, _req, res) => {
      if (res && !res.headersSent && typeof res.status === 'function') {
        res.status(503).send(
          '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>ATP 오프라인</title><style>body{background:#0b0f19;color:#eef2ff;font-family:sans-serif;display:grid;place-items:center;min-height:100vh;margin:0}div{max-width:460px;padding:28px;background:#131a2b;border:1px solid #26314a;border-radius:14px;text-align:center}a{color:#60a5fa}</style></head><body><div><h2>AI 자동매매 플랫폼(ATP)이 현재 중지되어 있습니다</h2><p><a href="/admin">통합 관리 페이지</a>에서 ATP 컨테이너를 시작해 주세요.</p><p><a href="/">← 포트폴리오 메인으로</a></p></div></body></html>',
        );
      }
    },
  },
});

const atpAdminProxy = createProxyMiddleware({
  target: ATP_WEB_URL,
  changeOrigin: true,
  ws: true,
  pathRewrite: (p) => {
    const clean = p.replace(/^\/admin\/atp/i, '');
    return clean.startsWith('/ATP') ? clean : `/ATP${clean || '/'}`;
  },
  proxyTimeout: 120000,
  timeout: 120000,
  on: {
    proxyReq: (proxyReq) => {
      proxyReq.setHeader('X-ATP-Access-Mode', 'admin');
    },
    error: (_err, _req, res) => {
      if (res && !res.headersSent && typeof res.status === 'function') {
        res.status(503).json({ detail: 'ATP 백엔드/웹 서비스에 연결할 수 없습니다.' });
      }
    },
  },
});

// Public /ATP access-mode & strict server-side READ-ONLY gate (blocks all POST/PUT/PATCH/DELETE)
app.get('/ATP/api/access-mode', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    read_only: true,
    is_admin: false,
    mode: 'public_readonly',
    admin_url: '/admin',
    message: '공개 조회 전용 모드입니다. 현황 조회만 가능하며 모든 조작 기능은 비활성화되어 있습니다.',
  });
});
app.use('/ATP', (req, res, next) => {
  if (req.originalUrl === '/ATP') return res.redirect(301, '/ATP/');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())) {
    return res.status(403).json({
      ok: false,
      detail: '공개 조회 전용 페이지입니다. 데이터 조작 및 매매 제어는 관리자 페이지(/admin) 로그인 후 이용할 수 있습니다.',
    });
  }
  trackProxiedHtmlEntry(req, '/ATP/');
  next();
});
app.use('/ATP', atpPublicProxy);

// Authenticated Admin /admin/atp access-mode & full-control reverse proxy (requires jig_portal_admin cookie)
app.get('/admin/atp/api/access-mode', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isAdminAuthenticated(req)) {
    return res.status(401).json({ ok: false, detail: '관리자 로그인이 필요합니다.' });
  }
  res.json({
    read_only: false,
    is_admin: true,
    mode: 'admin',
    public_url: '/ATP/',
    message: '관리자 제어 모드입니다. 매매·정책·학습·계좌 조작이 가능합니다.',
  });
});
app.use('/admin/atp', (req, res, next) => {
  if (!isAdminAuthenticated(req)) {
    if (req.path.startsWith('/api/')) {
      return res.status(401).json({ ok: false, detail: '관리자 로그인이 필요합니다.' });
    }
    return res.redirect(302, '/admin');
  }
  if (req.originalUrl === '/admin/atp') return res.redirect(301, '/admin/atp/');
  next();
});
app.use('/admin/atp', atpAdminProxy);

// Authenticated Admin /admin/make-image reverse proxy (allows admin gallery deletion & settings while blocking external DELETE/PUT)
const imageStudioAdminProxy = createProxyMiddleware({
  target: IMAGE_STUDIO_URL,
  changeOrigin: true,
  ws: true,
  pathRewrite: (p) => {
    const clean = p.replace(/^\/admin\/make-image/i, '');
    return clean || '/';
  },
  proxyTimeout: 300000,
  timeout: 300000,
  on: {
    proxyReq: (proxyReq) => {
      // Strip external Cloudflare headers only after jig_portal_admin authentication succeeded
      proxyReq.removeHeader('cf-ray');
      proxyReq.removeHeader('cf-connecting-ip');
      proxyReq.removeHeader('x-forwarded-for');
    },
    error: (_err, _req, res) => {
      if (res && !res.headersSent && typeof res.status === 'function') {
        res.status(503).json({ ok: false, error: '이미지 스튜디오 서비스에 연결할 수 없습니다.' });
      }
    },
  },
});

app.use('/admin/make-image', (req, res, next) => {
  if (!isAdminAuthenticated(req)) {
    if (req.path.startsWith('/api/')) {
      return res.status(401).json({ ok: false, error: '관리자 로그인이 필요합니다.' });
    }
    return res.redirect(302, '/admin');
  }
  if (!isSameOriginMutation(req)) {
    return res.status(403).json({ ok: false, error: '허용되지 않은 교차 출처(CSRF) 요청입니다.' });
  }
  if (req.originalUrl === '/admin/make-image') return res.redirect(301, '/admin/make-image/');
  next();
});
app.use('/admin/make-image', imageStudioAdminProxy);

// Local fallback proxy for /make-image/* (Cloudflare also routes /make-image/* directly to :8787)
app.use('/make-image', (req, res, next) => {
  if (req.method === 'POST' && req.path.startsWith('/api/')) {
    return gpuImageRateLimit(req, res, next);
  }
  trackProxiedHtmlEntry(req, '/make-image/');
  next();
});
app.use(
  '/make-image',
  createProxyMiddleware({
    target: IMAGE_STUDIO_URL,
    changeOrigin: true,
    ws: true,
    pathRewrite: (p) => `/make-image${p}`,
    proxyTimeout: 300000,
    timeout: 300000,
  }),
);

// GeoPulse GIS Network Monitor (Spring Boot + PostGIS + OpenLayers + SSE)
app.use((req, res, next) => {
  if (req.originalUrl === '/gis-monitor') return res.redirect(301, '/gis-monitor/');
  next();
});
app.use('/gis-monitor', (req, _res, next) => {
  trackProxiedHtmlEntry(req, '/gis-monitor/');
  next();
});
app.use(
  '/gis-monitor',
  createProxyMiddleware({
    target: GIS_MONITOR_URL,
    changeOrigin: true,
    ws: true,
    pathRewrite: (p) => `/gis-monitor${p}`,
    proxyTimeout: 0,
    timeout: 0,
    on: {
      error: (_err, _req, res) => {
        if (!res.headersSent) {
          res.status(503).send(
            '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>GeoPulse 오프라인</title><style>body{background:#0e1116;color:#f3f4f6;font-family:sans-serif;display:grid;place-items:center;min-height:100vh;margin:0}div{max-width:460px;padding:28px;background:#151a22;border:1px solid #27303f;border-radius:12px;text-align:center}a{color:#60a5fa}</style></head><body><div><h2>GIS 네트워크 관제 서비스가 현재 중지되어 있습니다</h2><p><a href="/admin">통합 관리 페이지</a>에서 GeoPulse GIS 컨테이너를 켜주세요.</p><p><a href="/">← 포트폴리오 메인으로</a></p></div></body></html>',
          );
        }
      },
    },
  }),
);

// =========================================================================
// 2. Portfolio Main Page (/ & /portal/*)
// =========================================================================
app.use('/portal/api', express.json({ limit: '2mb' }));

// Public anonymous visitor stats (no IP persisted)
app.get('/portal/api/visitors', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, ...getPublicStats() });
});

app.post('/portal/api/visitors/ping', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  // Reject automated/headless browser pings or cross-origin synthetic hits
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  const isSameOrigin = secFetchSite === 'same-origin' || hasSameHostReferer(req);
  if (req.body?.wd === true || !isSameOrigin) {
    return res.json({ ok: true, ...getPublicStats() });
  }
  const pagePath = typeof req.body?.path === 'string' ? req.body.path : '/';
  const heartbeatOnly = Boolean(req.body?.heartbeat);
  const stats = recordVisit(req, { pagePath, heartbeatOnly });
  res.json({ ok: true, ...stats });
});

// Anonymous visitor behavior event endpoint (clicks, downloads, section views — Zero IP stored)
app.post('/portal/api/visitors/event', visitorEventRateLimit, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  const isSameOrigin = secFetchSite === 'same-origin' || hasSameHostReferer(req);
  if (req.body?.wd === true || !isSameOrigin) {
    return res.json({ ok: true });
  }
  const category = typeof req.body?.category === 'string' ? req.body.category : 'click';
  const action = typeof req.body?.action === 'string' ? req.body.action : '';
  const pagePath = typeof req.body?.path === 'string' ? req.body.path : '/';
  const detail = typeof req.body?.detail === 'string' ? req.body.detail : '';
  if (action.trim()) {
    recordActivity(req, { category, action, pagePath, detail, verified: true });
  }
  res.json({ ok: true });
});

app.get('/portal/api/overview', async (_req, res) => {
  const [profile, virtualWeb, virtualBackend, imageStudio, gisMonitor, atpTrading, k8s] = await Promise.all([
    Promise.resolve(loadProfile()),
    probeHttp(`${VIRTUAL_AI_WEB_URL}/`),
    probeHttp(`${VIRTUAL_AI_BACKEND_URL}/health`),
    getImageStudioSummary(),
    probeHttp(`${GIS_MONITOR_URL}/gis-monitor/api/health`),
    probeHttp(`${ATP_WEB_URL}/ATP/api/health`),
    getK8sClusterStatus(),
  ]);

  res.json({
    ok: true,
    profile,
    visitors: getPublicStats(),
    liveStatus: {
      k8sCluster: Boolean(k8s.k8sOnline && k8s.readyWorkloads > 0),
      k8sReadyWorkloads: k8s.readyWorkloads || 0,
      k8sTotalWorkloads: k8s.totalWorkloads || 0,
      virtualAi: virtualWeb.online && virtualBackend.online,
      virtualAiWeb: virtualWeb.online,
      imageStudio: imageStudio.online,
      imageGpu: imageStudio.gpuOnline,
      activeImagePreset: imageStudio.activePreset,
      gisMonitor: gisMonitor.online,
      atpTrading: atpTrading.online,
    },
  });
});

function sanitizePublicText(text) {
  if (!text) return text;
  return String(text)
    .replace(/:\d{2,5}\b/g, '')
    .replace(/\bhost\.docker\.internal\b/gi, 'Internal Host');
}

// Public Read-Only Kubernetes Showcase Monitor API (sanitized: no secrets, no host paths, no internal ports, no /admin routes)
app.get('/portal/api/k8s-monitor', async (_req, res) => {
  const [k8s, docker, ollama] = await Promise.all([
    getK8sClusterStatus(),
    listManagedGroupsStatus(),
    getOllamaInfo(),
  ]);

  const workloads = (k8s.workloads || []).map((w) => ({
    kind: w.kind,
    name: w.name,
    label: w.label,
    role: w.role,
    url: w.url,
    port: 'Internal',
    desired: w.desired,
    ready: w.ready,
    healthy: w.healthy,
    rolling: w.rolling,
    stopped: w.stopped,
    strategy: w.strategy,
    rollingDetail: w.rollingDetail,
    resources: w.resources,
    probes: {
      startup: sanitizePublicText(w.probes?.startup),
      readiness: sanitizePublicText(w.probes?.readiness),
      liveness: sanitizePublicText(w.probes?.liveness),
    },
    pods: (w.pods || []).map((p) => ({
      name: p.name,
      phase: p.phase,
      ready: p.ready,
      readyText: p.readyText,
      restarts: p.restarts,
      age: p.age,
    })),
  }));

  const hybridGroups = (docker.groups || []).map((g) => ({
    id: g.id,
    name: g.name,
    description: g.description,
    url: g.url,
    runningCount: g.runningCount,
    totalCount: g.totalCount,
    allRunning: g.allRunning,
    containers: (g.containers || []).map((c) => ({
      name: c.name,
      role: c.role,
      port: g.id === 'gpu-inference' ? 'CUDA Bridge' : 'Host Bridge',
      running: c.running,
      state: c.state,
    })),
  }));

  const sanitizedIngresses = (k8s.ingresses || []).map((ing) => ({
    ...ing,
    paths: (ing.paths || [])
      .filter((p) => !String(p.path || '').toLowerCase().startsWith('/admin'))
      .map((p) => ({
        ...p,
        service: String(p.service || '').replace(/:\d+$/, ''),
      })),
  }));

  const hybridRunning = hybridGroups.reduce((a, g) => a + (g.runningCount || 0), 0);
  const hybridTotal = hybridGroups.reduce((a, g) => a + (g.totalCount || 0), 0);
  const totalPods = (k8s.pods || []).length;
  const readyPods = (k8s.pods || []).filter((p) => p.ready).length;

  res.json({
    ok: true,
    readOnly: true,
    updatedAt: new Date().toISOString(),
    cluster: {
      online: Boolean(k8s.k8sOnline),
      namespace: k8s.namespace || 'jig-prod',
      runtime: 'Kubernetes (kubeadm) + NGINX Ingress + Hybrid Docker',
      readyWorkloads: k8s.readyWorkloads || 0,
      totalWorkloads: k8s.totalWorkloads || 0,
      readyPods,
      totalPods,
      ingressCount: sanitizedIngresses.length,
      pvcCount: (k8s.pvcs || []).length,
      hybridRunning,
      hybridTotal,
      ollamaOnline: Boolean(ollama.online),
      ollamaModelsCount: (ollama.models || []).length,
    },
    workloads,
    services: (k8s.services || []).map((s) => ({
      name: s.name,
      type: s.type,
      ports: String(s.type || '').includes('Headless') ? 'Headless (Internal)' : 'ClusterIP (Internal)',
      dns: s.dns,
    })),
    ingresses: sanitizedIngresses,
    pvcs: k8s.pvcs || [],
    hybridGroups,
    events: (k8s.events || []).slice(0, 15).map((e) => ({
      type: e.type,
      reason: e.reason,
      object: e.object,
      message: sanitizePublicText(e.message),
      count: e.count,
      age: e.age,
    })),
  });
});

app.get('/portal/api/documents/:id/download', (req, res) => {
  const profile = loadProfile();
  const doc = (profile.documents || []).find((d) => d.id === req.params.id);
  if (!doc || !doc.filename) return res.status(404).send('파일을 찾을 수 없습니다.');
  const filePath = path.join(DOCS_DIR, path.basename(doc.filename));
  if (!fs.existsSync(filePath)) return res.status(404).send('서버에서 파일을 찾을 수 없습니다.');
  const downloadName = doc.originalName || doc.filename;
  recordActivity(req, {
    category: 'download',
    action: '첨부 문서 다운로드',
    pagePath: '/',
    detail: doc.title || downloadName,
    verified: true,
  });
  const encoded = encodeURIComponent(downloadName);
  res.setHeader('Content-Disposition', `attachment; filename="document${path.extname(downloadName)}"; filename*=UTF-8''${encoded}`);
  if (doc.mimeType) res.setHeader('Content-Type', doc.mimeType);
  res.sendFile(filePath);
});

app.get('/portal/api/documents/:id/preview', (req, res) => {
  const profile = loadProfile();
  const doc = (profile.documents || []).find((d) => d.id === req.params.id);
  if (!doc || !doc.filename) return res.status(404).send('파일을 찾을 수 없습니다.');
  const filePath = path.join(DOCS_DIR, path.basename(doc.filename));
  if (!fs.existsSync(filePath)) return res.status(404).send('서버에서 파일을 찾을 수 없습니다.');
  const displayName = doc.originalName || doc.filename;
  recordActivity(req, {
    category: 'download',
    action: '첨부 문서 미리보기',
    pagePath: '/',
    detail: doc.title || displayName,
    verified: true,
  });
  const encoded = encodeURIComponent(displayName);
  const ext = path.extname(filePath).toLowerCase();
  const safeInlineMime = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/plain; charset=utf-8',
  };
  const inlineType = safeInlineMime[ext];
  if (inlineType) {
    res.setHeader('Content-Disposition', `inline; filename="preview${ext}"; filename*=UTF-8''${encoded}`);
    res.setHeader('Content-Type', inlineType);
  } else {
    res.setHeader('Content-Disposition', `attachment; filename="document${ext}"; filename*=UTF-8''${encoded}`);
    res.setHeader('Content-Type', 'application/octet-stream');
  }
  res.sendFile(filePath);
});

app.use('/portal/uploads', express.static(UPLOADS_DIR, { maxAge: '7d' }));
app.use('/portal', express.static(path.resolve('./public/portfolio'), { setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') }));

// Public Read-Only Kubernetes Architecture & Live Status Monitor (/k8s-monitor/)
app.use((req, res, next) => {
  if (req.originalUrl === '/k8s-monitor') return res.redirect(301, '/k8s-monitor/');
  next();
});
app.use('/k8s-monitor', express.static(path.resolve('./public/k8s-monitor'), { setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') }));
app.get('/k8s-monitor/', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.resolve('./public/k8s-monitor/index.html'));
});

app.get('/', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.resolve('./public/portfolio/index.html'));
});

// =========================================================================
// 3. Unified Project Admin Portal (/admin & /admin/api/*)
// =========================================================================
app.use('/admin/api', express.json({ limit: '2mb' }));

app.get('/admin/api/session', (req, res) => {
  const cfAccessEmail = String(req.headers['cf-access-authenticated-user-email'] || '').trim();
  res.json({
    ok: true,
    authenticated: isAdminAuthenticated(req),
    cfAccessActive: Boolean(cfAccessEmail),
    cfAccessEmail: cfAccessEmail || null,
  });
});

app.post('/admin/api/login', async (req, res) => {
  const lock = checkAdminLoginLock(req);
  if (lock.locked) {
    res.setHeader('Retry-After', String(lock.retryAfterSec));
    const mins = Math.ceil(lock.retryAfterSec / 60);
    return res.status(429).json({
      ok: false,
      error: `로그인 시도 횟수를 초과했습니다. 약 ${mins}분 후 다시 시도해 주세요.`,
      retryAfterSec: lock.retryAfterSec,
    });
  }

  const supplied = String(req.body?.password || '');
  if (!verifyAdminPassword(supplied)) {
    const st = recordAdminLoginFailure(req);
    await new Promise((r) => setTimeout(r, 600));
    const msg = st.locked
      ? '비밀번호를 5회 연속 잘못 입력하여 15분간 로그인이 잠겼습니다.'
      : `비밀번호가 올바르지 않습니다. (남은 시도 ${st.remaining}회)`;
    return res.status(st.locked ? 429 : 401).json({ ok: false, error: msg });
  }

  clearAdminLoginFailures(req);
  const exp = Date.now() + SESSION_TTL_MS;
  const token = signSession(exp);
  const isSecure =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    String(req.headers['cf-visitor'] || '').includes('"https"');
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/admin; HttpOnly; SameSite=Lax; Max-Age=86400${isSecure ? '; Secure' : ''}`,
  );
  res.json({ ok: true, authenticated: true });
});

app.post('/admin/api/logout', (_req, res) => {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/admin; HttpOnly; SameSite=Lax; Max-Age=0`);
  res.json({ ok: true });
});

app.post('/admin/api/sessions/revoke', requireAdmin, (_req, res) => {
  SESSION_SECRET = crypto.randomBytes(32).toString('hex');
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/admin; HttpOnly; SameSite=Lax; Max-Age=0`);
  res.json({ ok: true });
});

app.put('/admin/api/password', requireAdmin, (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '').trim();
  if (!verifyAdminPassword(currentPassword)) {
    return res.status(400).json({ ok: false, error: '현재 비밀번호가 일치하지 않습니다.' });
  }
  const hasLetter = /[A-Za-z]/.test(newPassword);
  const hasDigit = /\d/.test(newPassword);
  const hasSpecial = /[^A-Za-z0-9]/.test(newPassword);
  if (newPassword.length < 12 || !hasLetter || !hasDigit || !hasSpecial) {
    return res.status(400).json({
      ok: false,
      error: '새 비밀번호는 12자 이상이며 영문·숫자·특수문자를 모두 포함해야 합니다.',
    });
  }
  saveAdminPassword(newPassword);
  SESSION_SECRET = crypto.randomBytes(32).toString('hex');
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/admin; HttpOnly; SameSite=Lax; Max-Age=0`);
  res.json({ ok: true, reloginRequired: true });
});

app.get('/admin/api/visitors', requireAdmin, (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, ...getAdminAnalytics() });
});

app.post('/admin/api/visitors/reset', requireAdmin, (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  resetVisitorStats();
  res.json({ ok: true, ...getAdminAnalytics() });
});

app.get('/admin/api/overview', requireAdmin, async (_req, res) => {
  const [k8s, docker, ollama, imageStudio, healthChecks] = await Promise.all([
    getK8sClusterStatus(),
    listManagedGroupsStatus(),
    getOllamaInfo(),
    getImageStudioSummary(),
    Promise.all([
      probeHttp(`${GIS_MONITOR_URL}/gis-monitor/api/health`).then((r) => ({ id: 'gis-monitor', label: 'GIS 관제 앱 (K8s :18095)', ...r })),
      probeHttp(`${ATP_WEB_URL}/ATP/api/health`).then((r) => ({ id: 'atp-trading', label: 'AI 자동매매 ATP (Host :18300)', ...r })),
      probeHttp(`${IMAGE_STUDIO_URL}/api/status`).then((r) => ({ id: 'image-web', label: 'Image Studio Web (K8s :8787)', ...r })),
      probeHttp(`${SD_SERVER_URL}/v1/models`).then((r) => ({ id: 'sd-server', label: 'GPU sd-server (Host :1234)', ...r })),
      probeHttp(`${VIRTUAL_AI_WEB_URL}/`).then((r) => ({ id: 'virtual-web', label: 'Virtual AI Web (Host :18080)', ...r })),
      probeHttp(`${VIRTUAL_AI_BACKEND_URL}/health`).then((r) => ({ id: 'virtual-be', label: 'Virtual AI Backend (Host :8000)', ...r })),
      probeHttp(`${VIRTUAL_AI_ADMIN_API_URL}/health`).then((r) => ({ id: 'virtual-admin-api', label: 'Memory Admin API (Host :18105)', ...r })),
      probeHttp(`${VIRTUAL_AI_LIVE2D_URL}/`).then((r) => ({ id: 'live2d', label: 'Live2D Web (Host :15967)', ...r })),
    ]),
  ]);

  res.json({
    ok: true,
    k8s,
    docker,
    ollama,
    imageStudio,
    healthChecks,
    profile: loadProfile(),
    timestamp: new Date().toISOString(),
  });
});

app.post('/admin/api/k8s/:kind/:name/restart', requireAdmin, async (req, res) => {
  try {
    const result = await rolloutRestartWorkload(req.params.kind, req.params.name);
    res.json({ ok: true, result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/admin/api/k8s/:kind/:name/scale', requireAdmin, async (req, res) => {
  try {
    const result = await scaleWorkload(req.params.kind, req.params.name, req.body?.replicas);
    res.json({ ok: true, result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.delete('/admin/api/k8s/pods/:podName', requireAdmin, async (req, res) => {
  try {
    const result = await deletePodForSelfHealing(req.params.podName);
    res.json({ ok: true, result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.get('/admin/api/k8s/pods/:podName/logs', requireAdmin, async (req, res) => {
  try {
    const logs = await getPodLogs(req.params.podName, req.query.tail);
    res.json({ ok: true, logs });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/admin/api/containers/:name/:action', requireAdmin, async (req, res) => {
  try {
    const result = await controlContainer(req.params.name, req.params.action);
    res.json({ ok: true, result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/admin/api/groups/:groupId/:action', requireAdmin, async (req, res) => {
  try {
    const results = await controlGroup(req.params.groupId, req.params.action);
    res.json({ ok: true, results });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.get('/admin/api/containers/:name/logs', requireAdmin, async (req, res) => {
  try {
    const logs = await getContainerLogs(req.params.name, req.query.tail);
    res.json({ ok: true, logs });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// Switch Qwen-Image-2.1 preset (Standard <-> Turbo) & restart sd-server
app.post('/admin/api/image-studio/preset', requireAdmin, async (req, res) => {
  try {
    const preset = String(req.body?.preset || '');
    if (!['standard-uncensored', 'turbo-uncensored'].includes(preset)) {
      return res.status(400).json({ ok: false, error: '유효하지 않은 프리셋입니다.' });
    }
    const r = await fetch(`${IMAGE_STUDIO_URL}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activePreset: preset }),
    });
    if (!r.ok) throw new Error(`이미지 스튜디오 설정 변경 실패 (HTTP ${r.status})`);
    await controlContainer('qwen-image-sd-server', 'restart');
    res.json({ ok: true, preset });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Unload all Ollama VRAM models on demand
app.post('/admin/api/ollama/unload', requireAdmin, async (_req, res) => {
  try {
    const info = await getOllamaInfo();
    for (const m of info.loaded) {
      await fetch(`${OLLAMA_URL}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: m.name, keep_alive: 0 }),
      }).catch(() => {});
    }
    res.json({ ok: true, unloaded: info.loaded.map((m) => m.name) });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Portfolio profile editor API
app.get('/admin/api/profile', requireAdmin, (_req, res) => {
  res.json({ ok: true, profile: loadProfile() });
});

app.put('/admin/api/profile', requireAdmin, (req, res) => {
  try {
    const saved = saveProfile(req.body);
    res.json({ ok: true, profile: saved });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// Upload profile avatar, hero cover, or project thumbnail
app.post('/admin/api/profile/upload', requireAdmin, upload.single('image'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ ok: false, error: '이미지 파일을 선택해 주세요.' });
    const slot = String(req.body?.slot || 'avatar'); // 'avatar' | 'cover' | 'project:<id>'
    const extMap = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif', 'image/avif': '.avif' };
    const ext = extMap[req.file.mimetype.toLowerCase()] || path.extname(req.file.originalname || '.png') || '.png';
    const safePrefix = slot.replace(/[^a-z0-9_-]/gi, '_');
    const filename = `${safePrefix}-${Date.now()}${ext}`;
    const dest = path.join(UPLOADS_DIR, filename);
    fs.renameSync(req.file.path, dest);

    const url = `/portal/uploads/${filename}`;
    const profile = loadProfile();

    const removeOldFile = (oldUrl) => {
      if (oldUrl && oldUrl.startsWith('/portal/uploads/')) {
        const oldPath = path.join(UPLOADS_DIR, path.basename(oldUrl));
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      }
    };

    if (slot === 'avatar') {
      removeOldFile(profile.avatarUrl);
      profile.avatarUrl = url;
    } else if (slot === 'cover') {
      removeOldFile(profile.coverUrl);
      profile.coverUrl = url;
    } else if (slot.startsWith('project:')) {
      const projId = slot.slice('project:'.length);
      const proj = (profile.projects || []).find((p) => p.id === projId);
      if (proj) {
        removeOldFile(proj.imageUrl);
        proj.imageUrl = url;
      }
    }

    const saved = saveProfile(profile);
    res.json({ ok: true, url, profile: saved });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.delete('/admin/api/profile/upload', requireAdmin, (req, res) => {
  try {
    const slot = String(req.body?.slot || '');
    const profile = loadProfile();
    const removeOldFile = (oldUrl) => {
      if (oldUrl && oldUrl.startsWith('/portal/uploads/')) {
        const oldPath = path.join(UPLOADS_DIR, path.basename(oldUrl));
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      }
    };
    if (slot === 'avatar') {
      removeOldFile(profile.avatarUrl);
      profile.avatarUrl = '';
    } else if (slot === 'cover') {
      removeOldFile(profile.coverUrl);
      profile.coverUrl = '';
    } else if (slot.startsWith('project:')) {
      const projId = slot.slice('project:'.length);
      const proj = (profile.projects || []).find((p) => p.id === projId);
      if (proj) {
        removeOldFile(proj.imageUrl);
        proj.imageUrl = '';
      }
    }
    const saved = saveProfile(profile);
    res.json({ ok: true, profile: saved });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// Upload certificate / portfolio / resume attachment
app.post('/admin/api/documents/upload', requireAdmin, docUpload.single('file'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ ok: false, error: '업로드할 파일을 선택해 주세요.' });
    const originalName = decodeUploadedFilename(req.file.originalname);
    const ext = path.extname(originalName).toLowerCase() || '.bin';
    const id = `doc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const filename = `${id}${ext}`;
    const dest = path.join(DOCS_DIR, filename);
    fs.renameSync(req.file.path, dest);

    const title = String(req.body?.title || '').trim() || path.basename(originalName, ext);
    const category = String(req.body?.category || '포트폴리오').trim() || '포트폴리오';
    const description = String(req.body?.description || '').trim();
    const isPrimaryPortfolio = req.body?.isPrimaryPortfolio === 'true' || req.body?.isPrimaryPortfolio === true;

    const profile = loadProfile();
    profile.documents = Array.isArray(profile.documents) ? profile.documents : [];
    if (isPrimaryPortfolio) {
      profile.documents.forEach((d) => {
        d.isPrimaryPortfolio = false;
      });
    }

    const mimeMap = {
      '.pdf': 'application/pdf',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.txt': 'text/plain; charset=utf-8',
      '.md': 'text/plain; charset=utf-8',
    };
    const mimeType = mimeMap[ext] || req.file.mimetype || 'application/octet-stream';

    const docItem = {
      id,
      title,
      category,
      description,
      originalName,
      filename,
      mimeType,
      size: req.file.size || 0,
      url: `/portal/api/documents/${id}/preview`,
      isPrimaryPortfolio,
      uploadedAt: new Date().toISOString(),
    };
    profile.documents.unshift(docItem);
    const saved = saveProfile(profile);
    res.json({ ok: true, document: docItem, profile: saved });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.put('/admin/api/documents/:id', requireAdmin, (req, res) => {
  try {
    const profile = loadProfile();
    const list = Array.isArray(profile.documents) ? profile.documents : [];
    const target = list.find((d) => d.id === req.params.id);
    if (!target) return res.status(404).json({ ok: false, error: '문서를 찾을 수 없습니다.' });

    if (typeof req.body?.title === 'string') target.title = req.body.title.trim() || target.title;
    if (typeof req.body?.category === 'string') target.category = req.body.category.trim() || target.category;
    if (typeof req.body?.description === 'string') target.description = req.body.description.trim();
    if (typeof req.body?.isPrimaryPortfolio === 'boolean') {
      if (req.body.isPrimaryPortfolio) {
        list.forEach((d) => {
          d.isPrimaryPortfolio = false;
        });
      }
      target.isPrimaryPortfolio = req.body.isPrimaryPortfolio;
    }

    const saved = saveProfile(profile);
    res.json({ ok: true, document: target, profile: saved });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.delete('/admin/api/documents/:id', requireAdmin, (req, res) => {
  try {
    const profile = loadProfile();
    const list = Array.isArray(profile.documents) ? profile.documents : [];
    const idx = list.findIndex((d) => d.id === req.params.id);
    if (idx < 0) return res.status(404).json({ ok: false, error: '문서를 찾을 수 없습니다.' });

    const [removed] = list.splice(idx, 1);
    if (removed?.filename) {
      const filePath = path.join(DOCS_DIR, path.basename(removed.filename));
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }
    const saved = saveProfile(profile);
    res.json({ ok: true, profile: saved });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.use('/admin', express.static(path.resolve('./public/admin'), { setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') }));
app.get(['/admin', '/admin/'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.resolve('./public/admin/index.html'));
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[jig-portal] Gateway & Admin listening on http://0.0.0.0:${PORT}`);
});
server.on('upgrade', (req, socket, head) => {
  const rawUrl = String(req.url || '');
  if (rawUrl.includes('..')) {
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
    socket.destroy();
    return;
  }
  const lowerUrl = rawUrl.toLowerCase();
  if (lowerUrl.startsWith('/admin/atp')) {
    if (!isAdminAuthenticated(req)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    atpAdminProxy.upgrade(req, socket, head);
    return;
  }
  if (lowerUrl.startsWith('/atp')) {
    atpPublicProxy.upgrade(req, socket, head);
    return;
  }
  socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
  socket.destroy();
});

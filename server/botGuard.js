import crypto from 'node:crypto';

// Multi-layer Bot, Crawler & Vulnerability Scanner Guard (Zero IP Storage)
// Blocks automated crawlers, security scanners, spoofed headless bots, and exploit probes
// while never blocking Kubernetes probes, internal health checks, real browsers,
// or messenger link-preview fetchers (KakaoTalk/Slack/LinkedIn/Discord OG previews).

const INTERNAL_PROBE_RE = /^kube-probe\//i;
const LINK_PREVIEW_BOT_RE = /kakaotalk-scrap|facebookexternalhit|twitterbot|slackbot|discordbot|telegrambot|whatsapp|linkedinbot/i;
const EPHEMERAL_RL_SALT = crypto.randomBytes(32).toString('hex');

const KNOWN_BOT_UA_RE = new RegExp(
  [
    'bot\\b',
    'crawler',
    'spider',
    'slurp',
    'scraper',
    'palo\\s*alto',
    'cortex-xpanse',
    'expanse',
    'censys',
    'shodan',
    'zgrab',
    'masscan',
    'nuclei',
    'nikto',
    'sqlmap',
    'nmap',
    'wpscan',
    'dirbuster',
    'gobuster',
    'ffuf',
    'httpx',
    'netcraft',
    'python-requests',
    'python-urllib',
    'aiohttp',
    'go-http-client',
    'java\\/',
    'apache-httpclient',
    'okhttp',
    'curl\\/',
    'wget\\/',
    'libwww-perl',
    'scrapy',
    'headlesschrome',
    'phantomjs',
    'selenium',
    'playwright',
    'puppeteer',
    'ahrefs',
    'semrush',
    'mj12bot',
    'dotbot',
    'petalbot',
    'bytespider',
    'gptbot',
    'oai-searchbot',
    'chatgpt-user',
    'claudebot',
    'anthropic-ai',
    'ccbot',
    'facebookexternalhit',
    'meta-externalagent',
    'twitterbot',
    'slackbot',
    'discordbot',
    'telegrambot',
    'whatsapp',
    'kakaotalk-scrap',
    'linkedinbot',
    'bingpreview',
    'yandex',
    'baiduspider',
    'sogou',
    'duckduckbot',
    'applebot',
    'webatlabot',
    'infrawatch',
    'infrawat\\.ch',
    'uptime',
    'pingdom',
    'monitoring',
    'healthcheck',
    'check_http',
  ].join('|'),
  'i',
);

// Common spoofed/emulated headless bot User-Agent presets seen in automated web scans
const SPOOFED_BOT_UA_RE = new RegExp(
  [
    'iPhone OS 13_2_3 like Mac OS X\\) AppleWebKit\\/605\\.1\\.15 \\(KHTML, like Gecko\\) Version\\/13\\.0\\.3 Mobile\\/15E148 Safari\\/604\\.1',
    'Chrome\\/127\\.0\\.0\\.0 Safari\\/537\\.36 OPR\\/113\\.0\\.0\\.0',
    'Firefox\\/108\\.0$',
    'Windows NT (?:5\\.[012]|6\\.[01])\\b',
  ].join('|'),
  'i',
);

function isOutdatedSpoofedBrowser(ua = '') {
  const chromeMatch = ua.match(/Chrome\/(\d+)\./i);
  if (chromeMatch && Number(chromeMatch[1]) < 90) return true;
  const ffMatch = ua.match(/Firefox\/(\d+)\./i);
  if (ffMatch && Number(ffMatch[1]) < 90) return true;
  return false;
}

// Common vulnerability scanner probe paths
const SCANNER_PATH_RE = new RegExp(
  [
    '^\\/\\.env',
    '^\\/\\.git',
    '^\\/\\.svn',
    '^\\/\\.hg',
    '^\\/\\.well-known\\/security',
    '^\\/wp-admin',
    '^\\/wp-login',
    '^\\/wp-content',
    '^\\/wp-includes',
    '^\\/xmlrpc\\.php',
    '^\\/phpmyadmin',
    '^\\/pma\\b',
    '^\\/phpinfo',
    '^\\/config\\.php',
    '^\\/vendor\\/phpunit',
    '^\\/cgi-bin\\/',
    '^\\/boaform\\/',
    '^\\/actuator\\b',
    '^\\/solr\\/',
    '^\\/manager\\/html',
    '^\\/console\\b',
    '^\\/eval-stdin\\.php',
    '\\.php$',
    '\\.asp$',
    '\\.aspx$',
    '\\.jsp$',
  ].join('|'),
  'i',
);

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

// In-memory anonymous block counters (Zero IPs stored)
const blockStats = {
  totalBlocked: 0,
  todayKey: '',
  todayBlocked: 0,
  byReason: {
    'known-bot': 0,
    'spoofed-bot': 0,
    'scanner-path': 0,
    'empty-ua': 0,
    'missing-lang': 0,
    'rate-limit': 0,
    'login-lockout': 0,
  },
};

function getKstDayKey() {
  const kst = new Date(Date.now() + KST_OFFSET_MS);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function recordBlock(reason) {
  const day = getKstDayKey();
  if (blockStats.todayKey !== day) {
    blockStats.todayKey = day;
    blockStats.todayBlocked = 0;
  }
  blockStats.totalBlocked += 1;
  blockStats.todayBlocked += 1;
  blockStats.byReason[reason] = (blockStats.byReason[reason] || 0) + 1;
}

export function getBotBlockStats() {
  const day = getKstDayKey();
  const todayBlocked = blockStats.todayKey === day ? blockStats.todayBlocked : 0;
  return {
    totalBlocked: blockStats.totalBlocked,
    todayBlocked,
    byReason: { ...blockStats.byReason },
  };
}

function isInternalRequest(req) {
  const ua = String(req.headers['user-agent'] || '');
  if (INTERNAL_PROBE_RE.test(ua)) return true;
  // Requests coming through Cloudflare always have cf-ray / cf-connecting-ip
  if (req.headers['cf-ray'] || req.headers['cf-connecting-ip']) return false;
  const ip = String(req.ip || req.socket?.remoteAddress || '');
  if (
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip.startsWith('::ffff:127.') ||
    ip.startsWith('10.') ||
    ip.startsWith('::ffff:10.') ||
    ip.startsWith('172.') ||
    ip.startsWith('::ffff:172.')
  ) {
    return true;
  }
  return false;
}

export function isLinkPreviewBot(req) {
  const ua = String(req.headers['user-agent'] || '');
  return LINK_PREVIEW_BOT_RE.test(ua);
}

export function classifyBotRequest(req) {
  if (isInternalRequest(req)) return null;

  const reqPath = String(req.path || req.originalUrl || '/').split('?')[0];
  if (reqPath === '/robots.txt') return null;

  // 1. Vulnerability scanner path probes (always blocked, even for preview bots)
  if (SCANNER_PATH_RE.test(reqPath)) return 'scanner-path';

  const ua = String(req.headers['user-agent'] || '').trim();
  // 2. Missing or suspiciously short User-Agent on external traffic
  if (!ua || ua.length < 10) return 'empty-ua';

  // 2-b. Allow messenger link-preview bots on read-only public showcase routes (never counted in visitor stats)
  if (
    LINK_PREVIEW_BOT_RE.test(ua) &&
    (req.method === 'GET' || req.method === 'HEAD') &&
    !reqPath.startsWith('/admin')
  ) {
    return null;
  }

  // 3. Explicit bot / crawler / scanner / script User-Agent
  if (KNOWN_BOT_UA_RE.test(ua)) return 'known-bot';

  // 4. Known spoofed/headless scanner browser presets & obsolete pre-2021 spoofed browsers
  if (SPOOFED_BOT_UA_RE.test(ua) || isOutdatedSpoofedBrowser(ua)) return 'spoofed-bot';

  // 5. External HTML page request pretending to be a browser without Accept-Language header
  const accept = String(req.headers.accept || '');
  const acceptLang = String(req.headers['accept-language'] || '').trim();
  const isHtmlNav = req.method === 'GET' && accept.includes('text/html');
  if (isHtmlNav && (!acceptLang || acceptLang === '*')) return 'missing-lang';

  return null;
}

export function botGuardMiddleware(req, res, next) {
  const reason = classifyBotRequest(req);
  if (!reason) return next();

  recordBlock(reason);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  return res.status(403).type('text/plain; charset=utf-8').send('Forbidden');
}

export const ROBOTS_TXT = [
  'User-agent: *',
  'Disallow: /',
  '',
].join('\n');

// =========================================================================
// Ephemeral RAM-only Rate Limiter & Admin Login Brute-Force Guard (Zero IP Storage)
// =========================================================================
function getEphemeralRateKey(req, scope) {
  const rawNet = String(
    req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.ip || 'anon',
  )
    .split(',')[0]
    .trim();
  return crypto.createHmac('sha256', EPHEMERAL_RL_SALT).update(`${scope}|${rawNet}`).digest('hex').slice(0, 24);
}

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILS = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000;
const loginFailures = new Map(); // anonKey -> { count, firstFailAt, lockedUntil }

export function checkAdminLoginLock(req) {
  const key = getEphemeralRateKey(req, 'admin-login');
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry) return { locked: false, retryAfterSec: 0 };
  if (entry.lockedUntil && entry.lockedUntil > now) {
    recordBlock('login-lockout');
    return { locked: true, retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000) };
  }
  if (now - entry.firstFailAt > LOGIN_WINDOW_MS) {
    loginFailures.delete(key);
  }
  return { locked: false, retryAfterSec: 0 };
}

export function recordAdminLoginFailure(req) {
  const key = getEphemeralRateKey(req, 'admin-login');
  const now = Date.now();
  let entry = loginFailures.get(key);
  if (!entry || now - entry.firstFailAt > LOGIN_WINDOW_MS) {
    entry = { count: 0, firstFailAt: now, lockedUntil: 0 };
  }
  entry.count += 1;
  if (entry.count >= LOGIN_MAX_FAILS) {
    entry.lockedUntil = now + LOGIN_LOCK_MS;
    recordBlock('login-lockout');
  }
  loginFailures.set(key, entry);
  // Prevent unbounded growth
  if (loginFailures.size > 2000) {
    for (const [k, v] of loginFailures.entries()) {
      if (now - v.firstFailAt > LOGIN_WINDOW_MS && (!v.lockedUntil || v.lockedUntil <= now)) {
        loginFailures.delete(k);
      }
    }
  }
  return {
    attempts: entry.count,
    remaining: Math.max(0, LOGIN_MAX_FAILS - entry.count),
    locked: Boolean(entry.lockedUntil && entry.lockedUntil > now),
  };
}

export function clearAdminLoginFailures(req) {
  const key = getEphemeralRateKey(req, 'admin-login');
  loginFailures.delete(key);
}

export function createRateLimitMiddleware({
  name = 'api',
  windowMs = 60 * 1000,
  max = 20,
  message = '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
} = {}) {
  const buckets = new Map(); // anonKey -> number[] (timestamps)
  return (req, res, next) => {
    if (isInternalRequest(req)) return next();
    const now = Date.now();
    const key = getEphemeralRateKey(req, `rl:${name}`);
    const list = (buckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (list.length >= max) {
      const oldest = list[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      recordBlock('rate-limit');
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({ ok: false, error: message, retryAfterSec });
    }
    list.push(now);
    buckets.set(key, list);
    if (buckets.size > 4000) {
      for (const [k, arr] of buckets.entries()) {
        if (!arr.length || now - arr[arr.length - 1] >= windowMs) buckets.delete(k);
      }
    }
    next();
  };
}

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const THEME_KEY = 'jig_portal_theme_v2';
let currentProfile = null;
let currentLiveStatus = {};
let activeProjectFilter = 'all';
let activeClTab = 'all';

function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeUrl(raw = '') {
  const s = String(raw || '').trim();
  if (!s) return '#';
  if (s.startsWith('/') || /^https?:\/\//i.test(s)) return s;
  return '#';
}

function showToast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 3000);
}

function formatBytes(bytes = 0) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getExt(name = '') {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : 'file';
}

function isPlaceholderItem(item) {
  const txt = `${item?.title || ''} ${item?.detail || ''}`;
  return txt.includes('관리자에서 입력') || txt.includes('/admin에서 자유롭게');
}

/* ==================== THEME ==================== */
function getTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}
function syncThemeUI() {
  const isDark = getTheme() === 'dark';
  $$('.theme-toggle-btn').forEach((btn) => {
    const icon = btn.querySelector('.theme-icon');
    if (icon) icon.textContent = isDark ? '☀' : '☾';
  });
}
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  try { localStorage.setItem(THEME_KEY, theme); } catch {}
  syncThemeUI();
}
function initTheme() {
  syncThemeUI();
  $$('.theme-toggle-btn').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme(getTheme() === 'dark' ? 'light' : 'dark'));
  });
}

/* ==================== PRINT / PDF ==================== */
function trackEvent(category, action, detail = '') {
  if (isAutomatedBrowser()) return;
  try {
    fetch('/portal/api/visitors/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category,
        action,
        path: '/',
        detail: String(detail || '').slice(0, 120),
        wd: Boolean(navigator.webdriver),
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {}
}

function triggerResumeExport(mode) {
  trackEvent('download', mode === 'pdf' ? '이력서 PDF 저장' : '이력서 인쇄', '');
  const prevTheme = getTheme();
  const prevTitle = document.title;
  const safeName = (currentProfile?.name || 'JIG').replace(/[\\/:*?"<>|]/g, '').trim() || 'JIG';

  if (mode === 'pdf') {
    document.title = `${safeName}_이력서_포트폴리오`;
    showToast('인쇄 창에서 "PDF로 저장"을 선택하면 깔끔한 A4 이력서로 저장됩니다.');
  }
  document.documentElement.setAttribute('data-theme', 'light');
  const cleanup = () => {
    document.documentElement.setAttribute('data-theme', prevTheme);
    document.title = prevTitle;
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  setTimeout(() => {
    window.print();
    setTimeout(cleanup, 1500);
  }, 120);
}

function copyText(text) {
  if (!text) return;
  const kind = text.includes('@') ? '이메일' : '연락처';
  trackEvent('click', '연락처 복사', kind);
  navigator.clipboard?.writeText(text).then(() => showToast(`복사됨: ${text}`)).catch(() => showToast(text));
}

/* ==================== LEFT SIDEBAR ==================== */
function renderLeftSidebar(p, live) {
  $('#sb-name').textContent = p.name || '정인국';
  $('#sb-role').textContent = p.role || 'Java / Spring Boot 백엔드';
  $('#mobile-name').textContent = p.name || '정인국';

  const services = Array.isArray(p.liveServices) ? p.liveServices : [];
  const TONE_MAP = {
    'k8s-monitor': 'k8s',
    'ai-trading': 'gis',
    'atp-trading': 'gis',
    'gis-monitor': 'gis',
    'virtual-ai': 'ai',
    'make-image': 'img',
    admin: 'adm',
  };

  $('#sb-live-services').innerHTML = services
    .map((svc) => {
      const online = svc.statusKey === 'alwaysOn' ? true : Boolean(live[svc.statusKey]);
      const tone = TONE_MAP[svc.id] || 'k8s';
      return `
      <a class="live-nav-item tone-${tone}" href="${esc(safeUrl(svc.url))}" target="_blank" rel="noopener">
        <span class="live-nav-icon">${esc(svc.badge || 'APP')}</span>
        <div class="live-nav-body">
          <div class="live-nav-top">
            <span class="live-nav-title">${esc(svc.title)}</span>
            <span class="live-nav-arrow">
              <span class="live-nav-dot ${online ? 'on' : ''}"></span>↗
            </span>
          </div>
          <p class="live-nav-sub">${esc(svc.shortDesc)}</p>
        </div>
      </a>`;
    })
    .join('');

  const links = [];
  if (p.email) {
    links.push(`<button type="button" class="sb-link" data-copy="${esc(p.email)}"><span class="sb-link-val">${esc(p.email)}</span><span class="sb-link-hint">복사</span></button>`);
  }
  if (p.phone) {
    links.push(`<button type="button" class="sb-link" data-copy="${esc(p.phone)}"><span class="sb-link-val">${esc(p.phone)}</span><span class="sb-link-hint">복사</span></button>`);
  }
  if (p.github) {
    links.push(`<a class="sb-link" href="${esc(safeUrl(p.github))}" target="_blank" rel="noopener"><span class="sb-link-val">GitHub</span><span class="sb-link-hint">↗</span></a>`);
  }
  if (p.blog) {
    links.push(`<a class="sb-link" href="${esc(safeUrl(p.blog))}" target="_blank" rel="noopener"><span class="sb-link-val">기술 블로그</span><span class="sb-link-hint">↗</span></a>`);
  }
  if (p.linkedin) {
    links.push(`<a class="sb-link" href="${esc(safeUrl(p.linkedin))}" target="_blank" rel="noopener"><span class="sb-link-val">LinkedIn</span><span class="sb-link-hint">↗</span></a>`);
  }
  $('#sb-links').innerHTML = links.join('');
  $('#sb-links').querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => copyText(b.dataset.copy)));
  $('#sb-links').querySelectorAll('a.sb-link').forEach((a) => {
    a.addEventListener('click', () => trackEvent('click', '외부 링크 클릭', a.querySelector('.sb-link-val')?.textContent || a.href));
  });
  $('#sb-live-services').querySelectorAll('a.live-nav-item').forEach((a) => {
    a.addEventListener('click', () => trackEvent('service', '라이브 서비스 이동', a.querySelector('.live-nav-title')?.textContent || a.getAttribute('href')));
  });
}

/* ==================== 1. PROFILE HEADER ==================== */
function renderIntro(p) {
  document.title = `${p.name || 'JIG'} — ${p.role || '백엔드 개발자 이력서'}`;

  if (p.coverUrl) {
    $('#hero-cover-img').src = p.coverUrl;
    $('#hero-cover').classList.remove('hidden');
  } else {
    $('#hero-cover').classList.add('hidden');
  }

  // Always show profile photo frame (shows uploaded photo or clean name/initials frame)
  $('#intro-avatar-initials').textContent = (p.name || 'JIG').trim().slice(0, 3);
  if (p.avatarUrl) {
    $('#intro-avatar-img').src = p.avatarUrl;
    $('#intro-avatar-img').classList.remove('hidden');
    $('#intro-avatar-initials').classList.add('hidden');
  } else {
    $('#intro-avatar-img').classList.add('hidden');
    $('#intro-avatar-initials').classList.remove('hidden');
  }

  $('#intro-name').textContent = p.name || '정인국';
  $('#intro-role').textContent = p.role || '';
  $('#intro-badge').textContent = p.badge || '구직 중';
  $('#intro-headline').textContent = p.headline || '';
  $('#intro-summary').textContent = p.summary || '';

  const contacts = [];
  if (p.email) contacts.push(`<button type="button" class="contact-btn" data-copy="${esc(p.email)}">${esc(p.email)}</button>`);
  if (p.phone) contacts.push(`<button type="button" class="contact-btn" data-copy="${esc(p.phone)}">${esc(p.phone)}</button>`);
  if (p.address || p.location) contacts.push(`<span>${esc(p.address || p.location)}</span>`);
  if (p.github) contacts.push(`<a class="contact-btn" href="${esc(safeUrl(p.github))}" target="_blank" rel="noopener">GitHub ↗</a>`);

  $('#intro-contacts').innerHTML = contacts.join('<span class="contact-sep">·</span>');
  $('#intro-contacts').querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => copyText(b.dataset.copy)));

  $('#quick-career').textContent = p.quickCareer || '-';
  $('#quick-edu').textContent = p.quickEducation || p.education?.[0]?.school || '-';
  $('#quick-major').textContent = p.quickMajor || p.education?.[0]?.major || '-';

  const docs = Array.isArray(p.documents) ? p.documents : [];
  const primaryDoc = docs.find((d) => d.isPrimaryPortfolio) || docs.find((d) => d.category === '포트폴리오') || docs[0] || null;
  const dlBox = $('#quick-portfolio-action');
  const dlSep = $('#fact-portfolio-sep');
  if (primaryDoc) {
    dlSep?.classList.remove('hidden');
    dlBox?.classList.remove('hidden');
    dlBox.innerHTML = `
      <span class="fact-k">포트폴리오</span>
      <button type="button" class="fact-dl-link" id="btn-quick-preview">미리보기</button>
      <span class="contact-sep">·</span>
      <a class="fact-dl-link" href="/portal/api/documents/${encodeURIComponent(primaryDoc.id)}/download">다운로드 ↓</a>
    `;
    $('#btn-quick-preview')?.addEventListener('click', () => openDocumentPreview(primaryDoc));
  } else {
    dlSep?.classList.add('hidden');
    dlBox?.classList.add('hidden');
    dlBox.innerHTML = '';
  }
}

/* ==================== 2. TECH STACK (Flat Position Rows) ==================== */
function renderSkills(p) {
  $('#skills-grid').innerHTML = (p.skills || [])
    .map(
      (cat) => `
    <div class="stack-row">
      <div class="stack-cat">${esc(cat.category)}</div>
      <div class="stack-pills">
        ${(cat.items || [])
          .map((it) => {
            const isCore = (Number(it.level) || 80) >= 88;
            return `<span class="stack-pill ${isCore ? 'core' : 'sub'}">${esc(it.name)}</span>`;
          })
          .join('')}
      </div>
    </div>`,
    )
    .join('');
}

/* ==================== 3. WORK EXPERIENCE (Clean Paragraph / Explicit Bullets Only) ==================== */
function renderDetailText(text = '') {
  const lines = String(text)
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!lines.length) return '';
  const allExplicitBullets = lines.every((l) => /^[-•·]\s*/.test(l));
  if (allExplicitBullets) {
    return `<ul class="entry-bullets">${lines.map((l) => `<li>${esc(l.replace(/^[-•·]\s*/, ''))}</li>`).join('')}</ul>`;
  }
  // Join soft-wrapped lines cleanly into natural readable sentences
  return `<p class="entry-desc" style="white-space:pre-line;">${esc(lines.join('\n'))}</p>`;
}

function renderExperiences(p) {
  const exps = p.experiences || [];
  $('#count-exp').textContent = `총 ${exps.length}건`;
  $('#list-experiences').innerHTML = exps
    .map(
      (e) => `
      <div class="entry-row">
        <div class="entry-left">
          <div class="entry-org">${esc(e.company || e.title || '')}</div>
          <div class="entry-period">${esc(e.period || '')}</div>
        </div>
        <div class="entry-right">
          <h3 class="entry-title">${esc(e.role || '')}</h3>
          ${renderDetailText(e.detail)}
        </div>
      </div>`,
    )
    .join('');
}

/* ==================== 4. PROJECTS (2-Column Borderless) ==================== */
function renderProjectRow(pr, liveStatus) {
  const isLive = pr.category !== 'work';
  let statusHtml = '';
  if (isLive) {
    const keyMap = {
      'k8s-infra': 'k8sCluster',
      'ai-trading': 'atpTrading',
      'atp-trading': 'atpTrading',
      'gis-monitor': 'gisMonitor',
      'virtual-ai': 'virtualAi',
      'make-image': 'imageStudio',
    };
    const key = keyMap[pr.id];
    const on = key ? Boolean(liveStatus[key]) : true;
    statusHtml = `<span class="entry-live-tag ${on ? '' : 'off'}">${on ? 'LIVE 운영 중' : 'OFFLINE'}</span>`;
  } else {
    statusHtml = '<span class="entry-work-tag">실무 프로젝트</span>';
  }

  return `
  <div class="entry-row">
    <div class="entry-left">
      <div class="entry-period">${esc(pr.period || '')}</div>
      ${statusHtml}
      ${
        pr.url
          ? `<a class="entry-cta no-print" href="${esc(safeUrl(pr.url))}" target="_blank" rel="noopener">${esc(pr.ctaLabel || '서비스 열기')} ↗</a>`
          : ''
      }
    </div>
    <div class="entry-right">
      <h3 class="entry-title">${esc(pr.title)}</h3>
      ${pr.subtitle ? `<div class="entry-subtitle">${esc(pr.subtitle)}</div>` : ''}
      ${pr.description ? `<p class="entry-desc">${esc(pr.description)}</p>` : ''}
      ${
        (pr.achievements || []).length
          ? `<ul class="entry-bullets">${pr.achievements.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>`
          : ''
      }
      <div class="entry-tags">
        ${(pr.tags || []).map((t) => `<span class="inline-tag">${esc(t)}</span>`).join('')}
      </div>
    </div>
  </div>`;
}

function renderProjects(p, liveStatus) {
  const all = p.projects || [];
  const liveProjs = all.filter((x) => x.category !== 'work');
  const workProjs = all.filter((x) => x.category === 'work');

  $('#live-projects-list').innerHTML = liveProjs.map((pr) => renderProjectRow(pr, liveStatus)).join('');
  $('#work-projects-list').innerHTML = workProjs.map((pr) => renderProjectRow(pr, liveStatus)).join('');
  $$('#sec-projects .entry-cta').forEach((a) => {
    a.addEventListener('click', () => {
      const title = a.closest('.entry-row')?.querySelector('.entry-title')?.textContent || a.getAttribute('href');
      trackEvent('service', '프로젝트 서비스 열기', title);
    });
  });
  applyProjectFilter(activeProjectFilter);
}

function applyProjectFilter(filter) {
  activeProjectFilter = filter;
  $$('#project-filter-tabs .seg-tab').forEach((b) => b.classList.toggle('active', b.dataset.filter === filter));
  $('#group-live-projects').classList.toggle('hidden', filter === 'work');
  $('#group-work-projects').classList.toggle('hidden', filter === 'live');
}

/* ==================== 5. EDUCATION, CERTIFICATIONS & ACTIVITIES (All Preserved) ==================== */
function renderEducation(p) {
  const edus = p.education || [];
  $('#list-education').innerHTML = edus
    .map(
      (e) => `
      <div class="entry-row">
        <div class="entry-left">
          <div class="entry-org">${esc(e.school || e.title || '')}</div>
          <div class="entry-period">${esc(e.period || '')}</div>
        </div>
        <div class="entry-right">
          <h3 class="entry-title">${esc(e.major || '')}</h3>
          ${renderDetailText(e.detail)}
        </div>
      </div>`,
    )
    .join('');

  const certs = p.certifications || [];
  $('#list-certifications').innerHTML = certs.length
    ? certs
        .map(
          (c) => `
        <div class="entry-row">
          <div class="entry-period">${esc(c.date || '')}${c.issuer ? ` · ${esc(c.issuer)}` : ''}</div>
          <div class="entry-title" style="font-size:0.96rem;">${esc(c.title || '')}</div>
          ${c.detail ? `<p class="entry-desc" style="margin-top:4px;font-size:0.86rem;">${esc(c.detail)}</p>` : ''}
        </div>`,
        )
        .join('')
    : '<div class="docs-empty-note">등록된 자격증·수상 이력이 없습니다.</div>';

  const acts = p.activities || [];
  $('#list-activities').innerHTML = acts.length
    ? acts
        .map(
          (a) => `
        <div class="entry-row">
          <div class="entry-period">${esc(a.period || '')}${a.category ? ` · ${esc(a.category)}` : ''}</div>
          <div class="entry-title" style="font-size:0.96rem;">${esc(a.title || '')}</div>
          ${a.detail ? `<p class="entry-desc" style="margin-top:4px;font-size:0.86rem;">${esc(a.detail)}</p>` : ''}
        </div>`,
        )
        .join('')
    : '<div class="docs-empty-note">등록된 활동·경험 이력이 없습니다.</div>';
}

/* ==================== 6. COVER LETTER (Clean Tabbed Reader) ==================== */
function renderCoverLetter(p) {
  const cl = p.coverLetter || {};
  const cleanTitle = (raw, fb) =>
    String(raw || fb)
      .replace(/^[a-z]\.\s*/i, '')
      .replace(/^part\s*[ab]\s*[-·:]\s*/i, '')
      .trim();

  $('#cl-career-title').textContent = cleanTitle(cl.careerAndTechTitle, '경력 · 사용 기술 및 프로젝트 경험');
  $('#cl-about-title').textContent = cleanTitle(cl.aboutMeTitle, '협업 스타일 · 강점 및 포부');

  const renderList = (items = []) =>
    items
      .map(
        (b) => `
      <article class="cl-item">
        <h4>${esc(b.heading || '')}</h4>
        <p>${esc(b.body || '')}</p>
      </article>`,
      )
      .join('');

  $('#cl-career-body').innerHTML = renderList(cl.careerAndTechSections || []);
  $('#cl-about-body').innerHTML = renderList(cl.aboutMeSections || []);
  applyClTab(activeClTab);
}

function applyClTab(tab) {
  activeClTab = tab;
  $$('#cl-tabs .seg-tab').forEach((b) => b.classList.toggle('active', b.dataset.cl === tab));
  $('#cl-panel-career').classList.toggle('hidden', tab === 'about');
  $('#cl-panel-about').classList.toggle('hidden', tab === 'career');
}

/* ==================== 7. DOCUMENTS ==================== */
function renderDocuments(p) {
  const docs = p.documents || [];
  const grid = $('#docs-grid');
  if (!docs.length) {
    grid.innerHTML = '<div class="docs-empty-note">등록된 첨부 파일이 아직 없습니다. (우측 상단 PDF 저장으로 이력서 전체를 저장할 수 있습니다.)</div>';
    return;
  }
  grid.innerHTML = docs
    .map(
      (d) => `
    <div class="doc-row">
      <div class="doc-row-info">
        <div class="doc-row-title">${esc(d.title)} <span class="inline-tag">${esc(d.category || '문서')}</span></div>
        <div class="doc-row-sub">${esc(d.description || d.originalName || '')} · ${esc(getExt(d.originalName || d.filename).toUpperCase())} (${formatBytes(d.size)})</div>
      </div>
      <div class="doc-row-actions no-print">
        <button type="button" class="btn-ghost sm btn-doc-preview" data-id="${esc(d.id)}">미리보기</button>
        <a class="btn-solid sm" href="/portal/api/documents/${encodeURIComponent(d.id)}/download">다운로드 ↓</a>
      </div>
    </div>`,
    )
    .join('');

  grid.querySelectorAll('.btn-doc-preview').forEach((btn) => {
    btn.addEventListener('click', () => {
      const doc = (currentProfile?.documents || []).find((x) => x.id === btn.dataset.id);
      if (doc) openDocumentPreview(doc);
    });
  });
}

async function openDocumentPreview(doc) {
  const modal = $('#doc-preview-modal');
  const body = $('#preview-body');
  const ext = getExt(doc.originalName || doc.filename);
  const previewUrl = `/portal/api/documents/${encodeURIComponent(doc.id)}/preview`;
  const downloadUrl = `/portal/api/documents/${encodeURIComponent(doc.id)}/download`;

  $('#preview-title').textContent = doc.title || doc.originalName;
  $('#preview-meta').textContent = `${doc.category || '문서'} · ${doc.originalName || ''} (${formatBytes(doc.size)})`;
  $('#preview-download-btn').href = downloadUrl;
  $('#preview-newtab-btn').href = previewUrl;

  if (ext === 'pdf') {
    body.innerHTML = `<iframe src="${esc(previewUrl)}" title="${esc(doc.title)}"></iframe>`;
  } else if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) {
    body.innerHTML = `<img src="${esc(previewUrl)}" alt="${esc(doc.title)}" />`;
  } else if (['txt', 'md'].includes(ext)) {
    body.innerHTML = '<pre>불러오는 중...</pre>';
    try {
      const txt = await fetch(previewUrl).then((r) => r.text());
      body.querySelector('pre').textContent = txt;
    } catch {
      body.querySelector('pre').textContent = '미리보기를 불러오지 못했습니다.';
    }
  } else {
    body.innerHTML = `<div class="preview-fallback"><p><strong>${esc(doc.originalName)}</strong> 형식은 다운로드로 확인해 주세요.</p><a class="btn-solid" href="${esc(downloadUrl)}">파일 다운로드 ↓</a></div>`;
  }
  modal.classList.remove('hidden');
}

/* ==================== SCROLL SPY ==================== */
function initScrollSpy() {
  const links = $$('.toc-link');
  const sections = links.map((a) => document.getElementById(a.dataset.target)).filter(Boolean);
  if (!sections.length) return;
  const seenSections = new Set(['sec-intro']);
  const SECTION_NAMES = {
    'sec-experience': '경력',
    'sec-skills': '기술 스택',
    'sec-education': '학력 · 자격 · 활동',
    'sec-cover-letter': '자기소개서',
    'sec-projects': '주요 프로젝트',
    'sec-documents': '증명서 · 파일',
  };
  const setActive = (id) => {
    links.forEach((a) => a.classList.toggle('active', a.dataset.target === id));
    if (!seenSections.has(id) && SECTION_NAMES[id]) {
      seenSections.add(id);
      trackEvent('section', '이력서 섹션 열람', SECTION_NAMES[id]);
    }
  };

  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const pos = window.scrollY + 130;
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 50) {
        setActive(sections[sections.length - 1].id);
        return;
      }
      let cur = sections[0].id;
      for (const s of sections) {
        if (s.offsetTop <= pos) cur = s.id;
      }
      setActive(cur);
    });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

/* ==================== VISITOR STATS (ANONYMOUS) ==================== */
function renderVisitorStats(v) {
  if (!v) return;
  const fmt = (n) => Number(n || 0).toLocaleString('ko-KR');
  if ($('#vs-online')) $('#vs-online').textContent = `${fmt(v.onlineNow)}명`;
  if ($('#vs-today')) $('#vs-today').textContent = `${fmt(v.todayVisitors)}명`;
  if ($('#vs-week')) $('#vs-week').textContent = `${fmt(v.weekVisitors)}명`;
  if ($('#vs-total')) $('#vs-total').textContent = `${fmt(v.totalVisitors)}명`;
  if ($('#vs-week-card') && v.weekRangeKst) {
    $('#vs-week-card').title = `이번 주 기준: ${v.weekRangeKst} (월 00:00 ~ 일 23:59 KST)`;
  }
  if ($('#mvs-online')) $('#mvs-online').textContent = `${fmt(v.onlineNow)}명`;
  if ($('#mvs-today')) $('#mvs-today').textContent = `${fmt(v.todayVisitors)}명`;
  if ($('#mvs-week')) $('#mvs-week').textContent = `${fmt(v.weekVisitors)}명`;
  if ($('#mvs-total')) $('#mvs-total').textContent = `${fmt(v.totalVisitors)}명`;
}

function isAutomatedBrowser() {
  try {
    if (navigator.webdriver) return true;
    if (Array.isArray(navigator.languages) && navigator.languages.length === 0) return true;
    if (/HeadlessChrome|PhantomJS|Playwright|Puppeteer/i.test(navigator.userAgent || '')) return true;
  } catch {}
  return false;
}

async function pingVisitor(heartbeat = false) {
  if (isAutomatedBrowser()) return;
  try {
    const res = await fetch('/portal/api/visitors/ping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: '/', heartbeat, wd: Boolean(navigator.webdriver) }),
      cache: 'no-store',
    });
    const data = await res.json();
    if (data?.ok) renderVisitorStats(data);
  } catch {
    // non-fatal
  }
}

function initVisitorTracker() {
  pingVisitor(false);
  setInterval(() => {
    if (document.visibilityState !== 'hidden') pingVisitor(true);
  }, 45000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') pingVisitor(true);
  });
}

/* ==================== BOOT ==================== */
function bindUI() {
  const sidebar = $('#sidebar');
  const overlay = $('#sidebar-overlay');
  const openMenu = () => {
    sidebar.classList.add('open');
    overlay.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  };
  const closeMenu = () => {
    sidebar.classList.remove('open');
    overlay.classList.add('hidden');
    document.body.style.overflow = '';
  };

  $('#btn-menu-open')?.addEventListener('click', openMenu);
  $('#btn-menu-close')?.addEventListener('click', closeMenu);
  overlay?.addEventListener('click', closeMenu);
  sidebar?.addEventListener('click', (e) => {
    if (e.target.closest('a')) closeMenu();
  });

  $$('.btn-print-trigger').forEach((b) => b.addEventListener('click', () => triggerResumeExport('print')));
  $$('.btn-pdf-trigger').forEach((b) => b.addEventListener('click', () => triggerResumeExport('pdf')));

  $$('#project-filter-tabs .seg-tab').forEach((b) =>
    b.addEventListener('click', () => {
      applyProjectFilter(b.dataset.filter);
      trackEvent('click', '프로젝트 필터 전환', b.textContent.trim());
    }),
  );
  $$('#cl-tabs .seg-tab').forEach((b) =>
    b.addEventListener('click', () => {
      applyClTab(b.dataset.cl);
      trackEvent('click', '자기소개서 탭 전환', b.textContent.trim());
    }),
  );

  $('#preview-close-btn')?.addEventListener('click', () => $('#doc-preview-modal').classList.add('hidden'));
  $('#doc-preview-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'doc-preview-modal') $('#doc-preview-modal').classList.add('hidden');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      $('#doc-preview-modal').classList.add('hidden');
      closeMenu();
    }
  });
}

async function boot() {
  initTheme();
  bindUI();
  initScrollSpy();

  try {
    const data = await fetch('/portal/api/overview', { cache: 'no-store' }).then((r) => r.json());
    if (!data.ok) throw new Error('overview error');
    currentProfile = data.profile;
    currentLiveStatus = data.liveStatus || {};

    renderLeftSidebar(currentProfile, currentLiveStatus);
    if (data.visitors) renderVisitorStats(data.visitors);
    renderIntro(currentProfile);
    renderSkills(currentProfile);
    renderExperiences(currentProfile);
    renderProjects(currentProfile, currentLiveStatus);
    renderEducation(currentProfile);
    renderCoverLetter(currentProfile);
    renderDocuments(currentProfile);
    $('#footer-copy').textContent = `© ${new Date().getFullYear()} ${currentProfile.name || '정인국'}`;
    initVisitorTracker();
  } catch (err) {
    console.error(err);
    showToast('이력서 데이터를 불러오지 못했습니다.');
  }
}

boot();

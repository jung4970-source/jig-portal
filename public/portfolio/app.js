const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const THEME_KEY = 'jig_portal_theme';
let currentProfile = null;
let currentLiveStatus = {};
let activeProjectFilter = 'all';

function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 3200);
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

/* ==================== THEME ==================== */
function getTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function syncThemeUI() {
  const isDark = getTheme() === 'dark';
  $$('.theme-toggle-btn').forEach((btn) => {
    const icon = btn.querySelector('.theme-icon');
    const label = btn.querySelector('.theme-label');
    if (icon) icon.textContent = isDark ? '☀' : '☾';
    if (label) label.textContent = isDark ? '라이트' : '다크';
  });
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {}
  syncThemeUI();
}

function initTheme() {
  syncThemeUI();
  $$('.theme-toggle-btn').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme(getTheme() === 'dark' ? 'light' : 'dark'));
  });
}

/* ==================== PRINT & PDF EXPORT ==================== */
function triggerResumeExport(mode) {
  const prevTheme = getTheme();
  const prevTitle = document.title;
  const safeName = (currentProfile?.name || 'JIG').replace(/[\\/:*?"<>|]/g, '').trim() || 'JIG';

  if (mode === 'pdf') {
    document.title = `${safeName}_이력서_자기소개서`;
    showToast('인쇄 창에서 대상 프린터를 "PDF로 저장"으로 선택하면 A4 PDF로 저장됩니다.');
  }

  // Force crisp light theme for printing/PDF
  document.documentElement.setAttribute('data-theme', 'light');

  const cleanup = () => {
    document.documentElement.setAttribute('data-theme', prevTheme);
    document.title = prevTitle;
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);

  setTimeout(() => {
    window.print();
    // Fallback cleanup in case afterprint does not fire
    setTimeout(cleanup, 1500);
  }, 120);
}

/* ==================== LEFT SIDEBAR ==================== */
function renderLeftSidebar(p, live) {
  $('#sb-name').textContent = p.name || 'JIG';
  $('#sb-role').textContent = p.role || 'Java / Spring Boot 백엔드 개발자';
  $('#mobile-name').textContent = p.name || 'JIG';

  // Live Services with clear descriptions
  const services = Array.isArray(p.liveServices) && p.liveServices.length
    ? p.liveServices
    : [
        {
          id: 'virtual-ai',
          badge: 'AI',
          title: 'Virtual AI 채팅',
          shortDesc: 'pgvector 장기기억 · STT/TTS 음성 대화 · Live2D 아바타 립싱크 실시간 채팅',
          url: '/virtual-ai',
          statusKey: 'virtualAi',
        },
        {
          id: 'make-image',
          badge: 'IMG',
          title: '이미지 · 영상 스튜디오',
          shortDesc: 'RTX 4060 8GB VRAM 로컬 이미지 생성 · 한글 프롬프트 최적화 · FFmpeg MP4 합성',
          url: '/make-image/',
          statusKey: 'imageStudio',
        },
        {
          id: 'admin',
          badge: 'ADM',
          title: '통합 프로젝트 관리',
          shortDesc: 'Docker 12개 컨테이너 제어 · 실시간 로그 조회 · 이력서 및 첨부파일 관리',
          url: '/admin',
          statusKey: 'alwaysOn',
        },
      ];

  $('#sb-live-services').innerHTML = services
    .map((svc) => {
      const online = svc.statusKey === 'alwaysOn' ? true : Boolean(live[svc.statusKey]);
      const statusLabel = svc.statusKey === 'alwaysOn' ? 'ADMIN' : online ? 'LIVE' : 'OFF';
      return `
      <a class="live-svc-card" href="${esc(svc.url)}" target="_blank" rel="noopener">
        <div class="live-svc-head">
          <div class="live-svc-title-wrap">
            <span class="svc-badge">${esc(svc.badge || 'APP')}</span>
            <span class="live-svc-title">${esc(svc.title)}</span>
          </div>
          <span class="dot-status ${online ? 'on' : 'off'}">${statusLabel}</span>
        </div>
        <p class="live-svc-desc">${esc(svc.shortDesc)}</p>
        <div class="live-svc-foot">
          <span>${esc(svc.url)}</span>
          <span>바로가기 ↗</span>
        </div>
      </a>`;
    })
    .join('');

  // Bottom LINKS & CONTACT
  const links = [];
  if (p.email) {
    links.push(`
      <button type="button" class="sb-link-item" data-copy="${esc(p.email)}">
        <span class="sb-link-main">
          <span class="sb-link-tag">MAIL</span>
          <span class="sb-link-label">${esc(p.email)}</span>
        </span>
        <span class="sb-link-arrow">복사</span>
      </button>`);
  }
  if (p.phone) {
    links.push(`
      <button type="button" class="sb-link-item" data-copy="${esc(p.phone)}">
        <span class="sb-link-main">
          <span class="sb-link-tag">TEL</span>
          <span class="sb-link-label">${esc(p.phone)}</span>
        </span>
        <span class="sb-link-arrow">복사</span>
      </button>`);
  }
  if (p.github) {
    links.push(`
      <a class="sb-link-item" href="${esc(p.github)}" target="_blank" rel="noopener">
        <span class="sb-link-main"><span class="sb-link-tag">GIT</span><span class="sb-link-label">GitHub</span></span>
        <span class="sb-link-arrow">↗</span>
      </a>`);
  }
  if (p.blog) {
    links.push(`
      <a class="sb-link-item" href="${esc(p.blog)}" target="_blank" rel="noopener">
        <span class="sb-link-main"><span class="sb-link-tag">LOG</span><span class="sb-link-label">기술 블로그 / Notion</span></span>
        <span class="sb-link-arrow">↗</span>
      </a>`);
  }
  if (p.linkedin) {
    links.push(`
      <a class="sb-link-item" href="${esc(p.linkedin)}" target="_blank" rel="noopener">
        <span class="sb-link-main"><span class="sb-link-tag">IN</span><span class="sb-link-label">LinkedIn</span></span>
        <span class="sb-link-arrow">↗</span>
      </a>`);
  }
  (p.customLinks || []).forEach((cl) => {
    if (!cl?.label || !cl?.url || cl.url === '#print') return;
    links.push(`
      <a class="sb-link-item" href="${esc(cl.url)}" target="_blank" rel="noopener">
        <span class="sb-link-main"><span class="sb-link-tag">LINK</span><span class="sb-link-label">${esc(cl.label)}</span></span>
        <span class="sb-link-arrow">↗</span>
      </a>`);
  });

  $('#sb-links').innerHTML = links.join('');
  $('#sb-links').querySelectorAll('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', () => copyText(btn.dataset.copy));
  });
}

function copyText(text) {
  if (!text) return;
  navigator.clipboard
    ?.writeText(text)
    .then(() => showToast(`복사되었습니다: ${text}`))
    .catch(() => showToast(text));
}

/* ==================== SECTION 1: INTRO ==================== */
function renderIntro(p) {
  document.title = `${p.name || 'JIG'} — ${p.role || '백엔드 개발자 이력서 · 포트폴리오'}`;

  // Cover image (only if uploaded)
  if (p.coverUrl) {
    $('#hero-cover-img').src = p.coverUrl;
    $('#hero-cover').classList.remove('hidden');
  } else {
    $('#hero-cover').classList.add('hidden');
  }

  // Avatar
  const initials = (p.name || 'JIG').trim().slice(0, 3).toUpperCase();
  $('#intro-avatar-initials').textContent = initials;
  if (p.avatarUrl) {
    $('#intro-avatar-img').src = p.avatarUrl;
    $('#intro-avatar-img').classList.remove('hidden');
    $('#intro-avatar-initials').classList.add('hidden');
  } else {
    $('#intro-avatar-img').classList.add('hidden');
    $('#intro-avatar-initials').classList.remove('hidden');
  }

  $('#intro-badge').textContent = p.badge || '구직 중 · Open to Work';
  $('#intro-name').textContent = p.name || 'JIG';
  $('#intro-role').textContent = p.role || '';
  $('#intro-headline').textContent = p.headline || '';
  $('#intro-summary').textContent = p.summary || '';

  // Contacts: Email, Phone, Address
  const contactItems = [];
  if (p.email) {
    contactItems.push(`
      <div class="contact-item">
        <span class="contact-key">Email</span>
        <button type="button" class="contact-copy-btn" data-copy="${esc(p.email)}" title="클릭하여 복사">${esc(p.email)}</button>
      </div>`);
  }
  if (p.phone) {
    contactItems.push(`
      <div class="contact-item">
        <span class="contact-key">Phone</span>
        <button type="button" class="contact-copy-btn" data-copy="${esc(p.phone)}" title="클릭하여 복사">${esc(p.phone)}</button>
      </div>`);
  }
  if (p.address || p.location) {
    contactItems.push(`
      <div class="contact-item">
        <span class="contact-key">Address</span>
        <span>${esc(p.address || p.location)}</span>
      </div>`);
  }
  $('#intro-contacts').innerHTML = contactItems.join('');
  $('#intro-contacts').querySelectorAll('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', () => copyText(btn.dataset.copy));
  });

  // Quick Summary Bar (학력, 전공, 경력, 포트폴리오 파일 다운로드)
  $('#quick-edu').textContent = p.quickEducation || p.education?.[0]?.school || '-';
  $('#quick-major').textContent = p.quickMajor || p.education?.[0]?.major || '-';
  $('#quick-career').textContent = p.quickCareer || '-';

  const docs = Array.isArray(p.documents) ? p.documents : [];
  const primaryDoc =
    docs.find((d) => d.isPrimaryPortfolio) ||
    docs.find((d) => d.category === '포트폴리오') ||
    docs[0] ||
    null;

  const dlBox = $('#quick-portfolio-action');
  if (primaryDoc) {
    dlBox.innerHTML = `
      <span class="quick-dl-meta" title="${esc(primaryDoc.originalName)}">${esc(primaryDoc.title)} (${formatBytes(primaryDoc.size)})</span>
      <div class="quick-dl-btns no-print">
        <button type="button" class="quick-dl-btn secondary" id="btn-quick-portfolio-preview">미리보기</button>
        <a class="quick-dl-btn" href="/portal/api/documents/${encodeURIComponent(primaryDoc.id)}/download">다운로드 ↓</a>
      </div>
    `;
    $('#btn-quick-portfolio-preview')?.addEventListener('click', () => openDocumentPreview(primaryDoc));
  } else {
    dlBox.innerHTML = `
      <strong class="quick-value quick-empty-val">등록된 파일 없음</strong>
      <span class="quick-dl-meta">추후 등록 예정</span>
    `;
  }
}

/* ==================== SECTION 2: BACKGROUND ==================== */
function renderBackground(p) {
  // Experiences
  const exps = p.experiences || [];
  $('#count-exp').textContent = `${exps.length}건`;
  $('#list-experiences').innerHTML = exps
    .map(
      (e) => `
    <div class="tl-item">
      <div class="tl-period">${esc(e.period || '')}</div>
      <div>
        <div class="tl-title">${esc(e.company || e.title || '')}</div>
        ${e.role ? `<div class="tl-sub">${esc(e.role)}</div>` : ''}
        <p class="tl-detail">${esc(e.detail || '')}</p>
      </div>
    </div>`,
    )
    .join('');

  // Education
  const edus = p.education || [];
  $('#count-edu').textContent = `${edus.length}건`;
  $('#list-education').innerHTML = edus
    .map(
      (e) => `
    <div class="tl-item">
      <div class="tl-period">${esc(e.period || '')}</div>
      <div>
        <div class="tl-title">${esc(e.school || e.title || '')}</div>
        ${e.major ? `<div class="tl-sub">${esc(e.major)}</div>` : ''}
        <p class="tl-detail">${esc(e.detail || '')}</p>
      </div>
    </div>`,
    )
    .join('');

  // Certifications & Awards
  const certs = p.certifications || [];
  $('#count-cert').textContent = `${certs.length}건`;
  $('#list-certifications').innerHTML = certs
    .map(
      (c) => `
    <div class="tl-item">
      <div class="tl-period">${esc(c.date || '')}${c.issuer ? ` · ${esc(c.issuer)}` : ''}</div>
      <div class="tl-title">${esc(c.title || '')}</div>
      ${c.detail ? `<p class="tl-detail">${esc(c.detail)}</p>` : ''}
    </div>`,
    )
    .join('');

  // Activities & Experiences
  const acts = p.activities || [];
  $('#count-act').textContent = `${acts.length}건`;
  $('#list-activities').innerHTML = acts
    .map(
      (a) => `
    <div class="tl-item">
      <div class="tl-period">${esc(a.period || '')}${a.category ? `<span class="tl-cat">${esc(a.category)}</span>` : ''}</div>
      <div class="tl-title">${esc(a.title || '')}</div>
      ${a.detail ? `<p class="tl-detail">${esc(a.detail)}</p>` : ''}
    </div>`,
    )
    .join('');

  // Skills
  $('#skills-grid').innerHTML = (p.skills || [])
    .map(
      (cat) => `
    <div class="skill-cat-box">
      <h4 class="skill-cat-title">${esc(cat.category)}</h4>
      <div class="skill-rows">
        ${(cat.items || [])
          .map(
            (it) => `
          <div>
            <div class="skill-row-top">
              <span>${esc(it.name)}</span>
              <span>${Number(it.level) || 80}%</span>
            </div>
            <div class="skill-bar"><div class="skill-bar-fill" style="width:${Math.min(100, Math.max(10, Number(it.level) || 80))}%"></div></div>
          </div>`,
          )
          .join('')}
      </div>
    </div>`,
    )
    .join('');
}

/* ==================== SECTION 3: COVER LETTER ==================== */
function renderCoverLetter(p) {
  const cl = p.coverLetter || {};
  $('#cl-career-title').textContent = cl.careerAndTechTitle || 'a. 경력 · 사용 기술 및 프로젝트 경험';
  $('#cl-about-title').textContent = cl.aboutMeTitle || 'b. 나라는 사람 (장단점 · 협업 스타일 · 포부)';

  const renderBlocks = (blocks = []) =>
    blocks
      .map(
        (b) => `
      <div class="essay-block">
        <h4>${esc(b.heading || '')}</h4>
        <p>${esc(b.body || '')}</p>
      </div>`,
      )
      .join('');

  $('#cl-career-body').innerHTML = renderBlocks(cl.careerAndTechSections || []);
  $('#cl-about-body').innerHTML = renderBlocks(cl.aboutMeSections || []);
}

/* ==================== SECTION 4: PROJECTS ==================== */
function renderProjectCard(pr, liveStatus) {
  const isLive = pr.category !== 'work';
  let statusBadge = '';
  if (isLive && pr.id === 'virtual-ai') {
    const on = Boolean(liveStatus.virtualAi);
    statusBadge = `<span class="dot-status ${on ? 'on' : 'off'}">${on ? 'LIVE' : 'OFFLINE'}</span>`;
  } else if (isLive && pr.id === 'make-image') {
    const on = Boolean(liveStatus.imageStudio);
    statusBadge = `<span class="dot-status ${on ? 'on' : 'off'}">${on ? 'LIVE' : 'OFFLINE'}</span>`;
  } else if (isLive && pr.id === 'gis-monitor') {
    const on = Boolean(liveStatus.gisMonitor);
    statusBadge = `<span class="dot-status ${on ? 'on' : 'off'}">${on ? 'LIVE' : 'OFFLINE'}</span>`;
  }

  return `
  <article class="project-card">
    ${pr.imageUrl ? `<div class="project-media"><img src="${esc(pr.imageUrl)}" alt="${esc(pr.title)}" loading="lazy" /></div>` : ''}
    <div class="project-body">
      <div class="project-meta-row">
        <div class="project-meta-left">
          <span class="proj-cat-badge ${isLive ? 'live' : 'work'}">${isLive ? '현재 서비스 중' : '이전 회사 프로젝트'}</span>
          ${pr.period ? `<span class="proj-period">${esc(pr.period)}</span>` : ''}
          ${pr.role ? `<span class="proj-role">· ${esc(pr.role)}</span>` : ''}
          ${statusBadge}
        </div>
        ${
          pr.url
            ? `<a class="btn btn-sm btn-primary no-print" href="${esc(pr.url)}" target="_blank" rel="noopener">${esc(pr.ctaLabel || '서비스 열기')} ↗</a>`
            : ''
        }
      </div>
      <h4>${esc(pr.title)}</h4>
      ${pr.subtitle ? `<p class="proj-subtitle">${esc(pr.subtitle)}</p>` : ''}
      <p class="proj-desc">${esc(pr.description || '')}</p>
      ${
        (pr.achievements || []).length
          ? `<ul class="proj-ach-list">${pr.achievements.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>`
          : ''
      }
      <div class="proj-tags">
        ${(pr.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
      </div>
    </div>
  </article>`;
}

function renderProjects(p, liveStatus) {
  const all = p.projects || [];
  const liveProjs = all.filter((x) => x.category !== 'work');
  const workProjs = all.filter((x) => x.category === 'work');

  $('#live-projects-list').innerHTML = liveProjs.map((pr) => renderProjectCard(pr, liveStatus)).join('');
  $('#work-projects-list').innerHTML = workProjs.map((pr) => renderProjectCard(pr, liveStatus)).join('');

  applyProjectFilter(activeProjectFilter);
}

function applyProjectFilter(filter) {
  activeProjectFilter = filter;
  $$('.filter-tab').forEach((b) => b.classList.toggle('active', b.dataset.filter === filter));
  $('#group-live-projects').classList.toggle('hidden', filter === 'work');
  $('#group-work-projects').classList.toggle('hidden', filter === 'live');
}

/* ==================== SECTION 5: DOCUMENTS (PREVIEW & DOWNLOAD) ==================== */
function renderDocuments(p) {
  const docs = p.documents || [];
  const grid = $('#docs-grid');

  if (!docs.length) {
    grid.innerHTML = `
      <div class="doc-empty">
        등록된 증명서 및 포트폴리오 파일이 아직 없습니다.
      </div>`;
    return;
  }

  grid.innerHTML = docs
    .map((d) => {
      const ext = getExt(d.originalName || d.filename);
      const dateStr = d.uploadedAt ? new Date(d.uploadedAt).toLocaleDateString('ko-KR') : '';
      return `
      <div class="doc-card">
        <div class="doc-card-head">
          <div class="doc-badges">
            <span class="doc-cat">${esc(d.category || '문서')}</span>
            ${d.isPrimaryPortfolio ? '<span class="doc-primary-badge">대표 포트폴리오</span>' : ''}
          </div>
          <span class="doc-ext">${esc(ext)} · ${formatBytes(d.size)}</span>
        </div>
        <h4 class="doc-title">${esc(d.title)}</h4>
        <p class="doc-desc">${esc(d.description || '첨부 문서입니다. 아래 버튼으로 내용을 미리보거나 다운로드할 수 있습니다.')}</p>
        <div class="doc-meta">${esc(d.originalName || d.filename)}${dateStr ? ` · ${dateStr}` : ''}</div>
        <div class="doc-actions no-print">
          <button type="button" class="btn btn-sm btn-outline btn-doc-preview" data-id="${esc(d.id)}">미리보기</button>
          <a class="btn btn-sm btn-primary" href="/portal/api/documents/${encodeURIComponent(d.id)}/download">다운로드 ↓</a>
        </div>
      </div>`;
    })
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
      const r = await fetch(previewUrl);
      const txt = await r.text();
      body.querySelector('pre').textContent = txt;
    } catch {
      body.querySelector('pre').textContent = '미리보기를 불러오지 못했습니다. 다운로드를 이용해 주세요.';
    }
  } else {
    body.innerHTML = `
      <div class="preview-fallback">
        <p><strong>${esc(doc.originalName)}</strong> (${esc(ext.toUpperCase())}) 형식은 브라우저 직접 미리보기를 지원하지 않습니다.</p>
        <p>아래 버튼으로 파일을 다운로드하여 확인해 주세요.</p>
        <a class="btn btn-primary" href="${esc(downloadUrl)}">파일 다운로드 ↓</a>
      </div>`;
  }

  modal.classList.remove('hidden');
}

/* ==================== RIGHT SCROLL-SYNCED TOC ==================== */
function initScrollSpy() {
  const links = $$('.toc-link');
  const sections = links.map((a) => document.getElementById(a.dataset.target)).filter(Boolean);
  if (!sections.length) return;

  const setActive = (id) => {
    links.forEach((a) => a.classList.toggle('active', a.dataset.target === id));
  };

  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const scrollPos = window.scrollY + 130;
      const nearBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 60;
      if (nearBottom) {
        setActive(sections[sections.length - 1].id);
        return;
      }
      let current = sections[0].id;
      for (const sec of sections) {
        if (sec.offsetTop <= scrollPos) current = sec.id;
      }
      setActive(current);
    });
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

/* ==================== BOOT ==================== */
function bindUI() {
  const sidebar = $('#sidebar');
  const overlay = $('#sidebar-overlay');
  const openMenu = () => {
    sidebar.classList.add('open');
    overlay.classList.remove('hidden');
  };
  const closeMenu = () => {
    sidebar.classList.remove('open');
    overlay.classList.add('hidden');
  };

  $('#btn-menu-open')?.addEventListener('click', openMenu);
  $('#btn-menu-close')?.addEventListener('click', closeMenu);
  overlay?.addEventListener('click', closeMenu);

  $$('.btn-print-trigger').forEach((b) => b.addEventListener('click', () => triggerResumeExport('print')));
  $$('.btn-pdf-trigger').forEach((b) => b.addEventListener('click', () => triggerResumeExport('pdf')));

  $$('.filter-tab').forEach((btn) => {
    btn.addEventListener('click', () => applyProjectFilter(btn.dataset.filter));
  });

  $('#preview-close-btn')?.addEventListener('click', () => $('#doc-preview-modal').classList.add('hidden'));
  $('#doc-preview-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'doc-preview-modal') $('#doc-preview-modal').classList.add('hidden');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') $('#doc-preview-modal').classList.add('hidden');
  });
}

async function boot() {
  initTheme();
  bindUI();
  initScrollSpy();

  try {
    const res = await fetch('/portal/api/overview', { cache: 'no-store' });
    const data = await res.json();
    if (!data.ok) throw new Error('overview error');
    currentProfile = data.profile;
    currentLiveStatus = data.liveStatus || {};

    renderLeftSidebar(currentProfile, currentLiveStatus);
    renderIntro(currentProfile);
    renderBackground(currentProfile);
    renderCoverLetter(currentProfile);
    renderProjects(currentProfile, currentLiveStatus);
    renderDocuments(currentProfile);
    $('#footer-copy').textContent = `© ${new Date().getFullYear()} ${currentProfile.name || 'JIG'} · Resume & Portfolio`;
  } catch (err) {
    console.error(err);
    showToast('포트폴리오 데이터를 불러오지 못했습니다.');
  }
}

boot();

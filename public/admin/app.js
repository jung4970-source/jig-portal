const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

let currentProfile = null;
let pollTimer = null;
let visitorActSessionFilter = 'all';
let visitorActCatFilter = 'all';

function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatBytes(bytes = 0) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function toast(msg, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  $('#toast-box').appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

async function api(url, opts = {}) {
  const res = await fetch(url, { credentials: 'same-origin', ...opts });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    showLogin();
    throw new Error(data.error || '로그인이 필요합니다.');
  }
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

function showLogin() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  $('#admin-shell').classList.add('hidden');
  $('#login-screen').classList.remove('hidden');
}

async function syncCfAccessBadge() {
  try {
    const s = await fetch('/admin/api/session', { credentials: 'same-origin' }).then((r) => r.json());
    const badge = $('#cf-access-badge');
    if (!badge) return;
    if (s.cfAccessActive) {
      badge.className = 'dot-badge on';
      badge.textContent = `✅ Zero Trust OTP 활성 (${s.cfAccessEmail || '인증됨'})`;
    } else {
      badge.className = 'dot-badge warn';
      badge.textContent = '⚠️ Cloudflare Access 미설정 (아래 안내 참고)';
    }
  } catch {}
}

function showAdmin() {
  $('#login-screen').classList.add('hidden');
  $('#admin-shell').classList.remove('hidden');
  syncCfAccessBadge();
  refreshOverview();
  if (!pollTimer) pollTimer = setInterval(refreshOverview, 10000);
}

function switchTab(tab) {
  $$('.nav-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tab}`));
  if (tab === 'visitors') {
    refreshVisitors();
  }
  if (tab === 'atp-trading') {
    const frame = $('#atp-admin-frame');
    if (frame && !frame.getAttribute('src')) {
      frame.setAttribute('src', frame.dataset.src || '/admin/atp/');
    }
  }
}

function renderRankedCard(title, subtitle, items = [], emptyText = '아직 집계된 데이터가 없습니다.') {
  const body = items.length
    ? `<div class="va-rank-list">
        ${items
          .map(
            (it) => `
          <div class="va-rank-row">
            <div class="va-rank-top">
              <span class="va-rank-label">${esc(it.label)}</span>
              <span class="va-rank-num"><strong>${Number(it.count || 0).toLocaleString('ko-KR')}</strong> (${it.pct}%)</span>
            </div>
            <div class="va-rank-bar"><span style="width:${Math.max(3, Math.min(100, Number(it.pct || 0)))}%"></span></div>
          </div>`,
          )
          .join('')}
      </div>`
    : `<div class="muted small">${esc(emptyText)}</div>`;

  return `
    <div class="panel">
      <div class="panel-head">
        <div>
          <h3>${esc(title)}</h3>
          ${subtitle ? `<div class="muted small">${esc(subtitle)}</div>` : ''}
        </div>
      </div>
      ${body}
    </div>`;
}

function formatDurationKo(sec = 0) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (s < 60) return `${s}초`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem ? `${m}분 ${rem}초` : `${m}분`;
}

function formatKstTime(iso) {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString('ko-KR', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  } catch {
    return iso;
  }
}

function renderActivitySection(sessions = [], activities = []) {
  const CAT_META = {
    page: { label: '페이지 진입', cls: 'info' },
    service: { label: '서비스 체험', cls: 'on' },
    download: { label: '다운로드·PDF', cls: 'warn' },
    click: { label: '클릭·조작', cls: 'off' },
    section: { label: '섹션 열람', cls: 'off' },
  };

  if (visitorActSessionFilter !== 'all' && !sessions.some((s) => s.sessionTag === visitorActSessionFilter)) {
    visitorActSessionFilter = 'all';
  }

  const sessCards = sessions.length
    ? sessions
        .map((s) => {
          const active = visitorActSessionFilter === s.sessionTag;
          const pathTrail = (s.paths || []).slice(0, 5).map((p) => `<code>${esc(p)}</code>`).join(' → ');
          const hiText = (s.highlights || []).length ? s.highlights.map((h) => esc(h)).join(' · ') : '페이지 탐색';
          return `
            <button type="button" class="va-sess-card ${active ? 'active' : ''}" data-sess="${esc(s.sessionTag)}">
              <div class="va-sess-top">
                <strong class="mono">${esc(s.sessionTag)}</strong>
                <span class="dot-badge ${s.verified ? 'on' : 'warn'}">${s.verified ? '실제 브라우저' : 'HTML만 조회'}</span>
                <span class="muted small" style="margin-left:auto;">${esc(s.country)} · ${esc(s.device)} · ${esc(s.os)}/${esc(s.browser)}</span>
              </div>
              <div class="va-sess-mid">
                <span>활동 <strong>${s.actionCount}건</strong> · 체류 <strong>${formatDurationKo(s.durationSec)}</strong> · 최근 ${formatKstTime(s.lastSeen)}</span>
              </div>
              <div class="va-sess-paths">${pathTrail || '<code>/</code>'}</div>
              <div class="va-sess-hi muted small">${hiText}</div>
            </button>`;
        })
        .join('')
    : '<div class="muted small">아직 기록된 접속자 행동 세션이 없습니다.</div>';

  const filtered = activities.filter((a) => {
    if (visitorActSessionFilter !== 'all' && a.sessionTag !== visitorActSessionFilter) return false;
    if (visitorActCatFilter === 'click' && a.category !== 'click' && a.category !== 'section') return false;
    if (visitorActCatFilter !== 'all' && visitorActCatFilter !== 'click' && a.category !== visitorActCatFilter) return false;
    return true;
  });

  const rowsHtml = filtered.length
    ? filtered
        .slice(0, 80)
        .map((a) => {
          const cm = CAT_META[a.category] || { label: a.category || '활동', cls: 'off' };
          return `
            <tr>
              <td class="mono" style="white-space:nowrap;">${formatKstTime(a.ts)}</td>
              <td>
                <button type="button" class="va-sess-link mono" data-sess="${esc(a.sessionTag)}">${esc(a.sessionTag)}</button>
                ${a.verified ? '' : '<span class="muted small" title="JS 미확인 단순 HTML 조회"> ⚠️</span>'}
              </td>
              <td class="small" style="white-space:nowrap;"><strong>${esc(a.country)}</strong> · ${esc(a.device)} · ${esc(a.browser)}</td>
              <td><span class="dot-badge ${cm.cls}">${esc(cm.label)}</span></td>
              <td>
                <strong>${esc(a.action)}</strong>
                <code style="margin-left:6px;">${esc(a.pagePath || '/')}</code>
                ${a.detail ? `<span class="muted small" style="margin-left:6px;">— ${esc(a.detail)}</span>` : ''}
              </td>
            </tr>`;
        })
        .join('')
    : '<tr><td colspan="5" class="muted small" style="text-align:center;padding:18px;">조건에 맞는 행동 이력이 없습니다.</td></tr>';

  return `
    <div class="panel">
      <div class="panel-head">
        <div>
          <h3>🕵️ 접속자 세션별 활동 요약 <span class="dot-badge on">🔒 익명 세션 · IP 미저장</span></h3>
          <div class="muted small">세션 카드를 클릭하면 해당 접속자가 시간순으로 어떤 페이지를 보고 무엇을 클릭·다운로드했는지 필터링됩니다. (임시 익명 코드로 자정/재시작 시 재생성)</div>
        </div>
        ${visitorActSessionFilter !== 'all' ? '<button type="button" class="btn btn-xs btn-secondary" id="btn-clear-sess-filter">전체 세션 보기 ✕</button>' : ''}
      </div>
      <div class="va-sess-grid">${sessCards}</div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h3>📋 실시간 접속자 행동 타임라인 ${visitorActSessionFilter !== 'all' ? `<span class="dot-badge on">세션 ${esc(visitorActSessionFilter)}</span>` : ''}</h3>
          <div class="muted small">최근 ${filtered.length}건 표시 (최대 200건 보관 · IP 주소 미저장)</div>
        </div>
        <div class="va-filter-pills" id="va-cat-filters">
          <button type="button" class="btn btn-xs ${visitorActCatFilter === 'all' ? 'btn-primary' : 'btn-secondary'}" data-vcat="all">전체</button>
          <button type="button" class="btn btn-xs ${visitorActCatFilter === 'page' ? 'btn-primary' : 'btn-secondary'}" data-vcat="page">페이지 진입</button>
          <button type="button" class="btn btn-xs ${visitorActCatFilter === 'service' ? 'btn-primary' : 'btn-secondary'}" data-vcat="service">서비스 체험</button>
          <button type="button" class="btn btn-xs ${visitorActCatFilter === 'download' ? 'btn-primary' : 'btn-secondary'}" data-vcat="download">다운로드·PDF</button>
          <button type="button" class="btn btn-xs ${visitorActCatFilter === 'click' ? 'btn-primary' : 'btn-secondary'}" data-vcat="click">클릭·섹션</button>
        </div>
      </div>
      <div style="overflow-x:auto;">
        <table class="ctr-table">
          <thead>
            <tr><th>시각 (KST)</th><th>익명 세션</th><th>국가 · 환경</th><th>유형</th><th>행동 · 경로 · 상세</th></tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>`;
}

async function refreshVisitors() {
  const root = $('#visitors-root');
  if (!root) return;
  try {
    const data = await api('/admin/api/visitors');
    const s = data.summary || {};
    const fmt = (n) => Number(n || 0).toLocaleString('ko-KR');
    const series = Array.isArray(data.dailySeries) ? data.dailySeries : [];
    const maxV = Math.max(1, ...series.map((d) => Number(d.visitors || 0)));

    const barsHtml = series
      .map((d) => {
        const isToday = d.date === s.todayKey;
        const pct = Math.round((Number(d.visitors || 0) / maxV) * 100);
        return `
          <div class="va-col ${isToday ? 'today' : ''}" title="${esc(d.date)} (KST) · 방문자 ${fmt(d.visitors)}명 · 페이지뷰 ${fmt(d.pageviews)}회">
            <span class="va-col-cnt">${fmt(d.visitors)}</span>
            <div class="va-bar-track">
              <div class="va-bar-fill" style="height:${d.visitors > 0 ? Math.max(8, pct) : 2}%"></div>
            </div>
            <span class="va-col-date">${esc(d.label)}</span>
          </div>`;
      })
      .join('');

    const bb = data.botBlocks || { totalBlocked: 0, todayBlocked: 0, byReason: {} };
    const br = bb.byReason || {};
    const botItems = [
      { label: '알려진 봇 · 크롤러 · 스캐너 (UA)', count: br['known-bot'] || 0 },
      { label: '브라우저 위장 헤드리스 봇', count: br['spoofed-bot'] || 0 },
      { label: '취약점 경로 스캔 (/.env, /wp-admin 등)', count: br['scanner-path'] || 0 },
      { label: 'Accept-Language 누락 자동화 요청', count: br['missing-lang'] || 0 },
      { label: '빈 / 비정상 User-Agent', count: br['empty-ua'] || 0 },
      { label: 'GPU/LLM API 과다 요청 제한 (429)', count: br['rate-limit'] || 0 },
      { label: '관리자 로그인 브루트포스 잠금 (429)', count: br['login-lockout'] || 0 },
    ];
    const botTotal = Math.max(1, bb.totalBlocked || 0);
    const botRanked = botItems
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count)
      .map((x) => ({ ...x, pct: Math.round((x.count / botTotal) * 1000) / 10 }));

    root.innerHTML = `
      <div class="panel master-bar">
        <div class="master-left">
          <h2>📊 접속자 익명 통계 <span class="dot-badge on">🔒 IP 미저장 · 봇 차단 활성</span></h2>
          <span class="muted small">기준 시간대: 한국 표준시(KST) · 주간 집계: ${esc(s.weekRangeKst || '월~일 00:00 기준')} · 마지막 저장: ${data.updatedAt ? new Date(data.updatedAt).toLocaleString('ko-KR') : '-'}</span>
        </div>
        <div class="master-actions">
          <button type="button" class="btn btn-secondary" id="btn-visitors-refresh">🔄 통계 새로고침</button>
          <button type="button" class="btn btn-danger" id="btn-visitors-reset">🗑 통계 초기화</button>
        </div>
      </div>

      <div class="va-privacy-banner">
        <strong>개인정보보호법 준수 &amp; 봇 차단:</strong> ${esc(data.privacyPolicy || '접속자 IP 및 개인 식별 정보는 저장하지 않으며, 순수 익명 집계 통계만 보관합니다.')}
        · <strong>오늘 차단된 봇/스캐너: ${fmt(bb.todayBlocked)}건</strong> (기동 후 누적 ${fmt(bb.totalBlocked)}건 · <code>/robots.txt Disallow: /</code> + 서버 403 차단 활성)
      </div>

      <div class="va-kpi-grid">
        <div class="va-kpi online">
          <span class="va-kpi-label">현재 접속자 (최근 5분)</span>
          <strong class="va-kpi-val">${fmt(s.onlineNow)}명</strong>
          <span class="va-kpi-sub">실시간 활성 세션</span>
        </div>
        <div class="va-kpi">
          <span class="va-kpi-label">오늘 방문자 (${esc(s.todayKey || 'KST')})</span>
          <strong class="va-kpi-val">${fmt(s.todayVisitors)}명</strong>
          <span class="va-kpi-sub">오늘 페이지뷰 ${fmt(s.todayPageviews)}회</span>
        </div>
        <div class="va-kpi">
          <span class="va-kpi-label">이번 주 방문자 (월~일)</span>
          <strong class="va-kpi-val">${fmt(s.weekVisitors)}명</strong>
          <span class="va-kpi-sub">${esc(s.weekRangeKst || '')} · PV ${fmt(s.weekPageviews)}회</span>
        </div>
        <div class="va-kpi">
          <span class="va-kpi-label">전체 누적 방문자</span>
          <strong class="va-kpi-val">${fmt(s.totalVisitors)}명</strong>
          <span class="va-kpi-sub">서비스 오픈 이후 누적</span>
        </div>
        <div class="va-kpi">
          <span class="va-kpi-label">봇 · 크롤러 차단 (오늘)</span>
          <strong class="va-kpi-val">${fmt(bb.todayBlocked)}건</strong>
          <span class="va-kpi-sub">누적 차단 ${fmt(bb.totalBlocked)}건 · PV ${fmt(s.totalPageviews)}회</span>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div>
            <h3>최근 14일 일별 방문자 추이 (KST)</h3>
            <div class="muted small">막대에 마우스를 올리면 해당 날짜의 방문자 수와 페이지뷰를 확인할 수 있습니다. (초록색 = 오늘)</div>
          </div>
        </div>
        <div class="va-chart">${barsHtml}</div>
      </div>

      <div class="summary-grid">
        ${renderRankedCard('🛡️ 봇 · 크롤러 차단 유형 (403 차단)', 'robots.txt + 서버 BotGuard 실시간 차단 집계 (IP 미저장)', botRanked, '서버 기동 이후 차단된 봇 요청이 아직 없습니다.')}
        ${renderRankedCard('인기 방문 경로 (최근 30일 PV)', '메인 페이지 및 서브 프로젝트 진입 비율', data.topPaths)}
        ${renderRankedCard('접속 기기 · OS · 브라우저 (최근 30일)', 'User-Agent 기반 익명 통계', [...(data.devices || []).map((x) => ({ ...x, label: `기기 · ${x.label}` })), ...(data.os || []).slice(0, 4).map((x) => ({ ...x, label: `OS · ${x.label}` })), ...(data.browsers || []).slice(0, 4).map((x) => ({ ...x, label: `브라우저 · ${x.label}` }))])}
        ${renderRankedCard('접속 국가 비율 (최근 30일)', 'Cloudflare CF-IPCountry 헤더 기반 (IP 미저장)', data.countries)}
      </div>

      ${renderActivitySection(data.sessionSummaries || [], data.recentActivities || [])}
    `;

    $('#btn-visitors-refresh')?.addEventListener('click', () => refreshVisitors());
    $('#btn-clear-sess-filter')?.addEventListener('click', () => {
      visitorActSessionFilter = 'all';
      refreshVisitors();
    });
    root.querySelectorAll('[data-sess]').forEach((el) => {
      el.addEventListener('click', () => {
        const tag = el.dataset.sess;
        visitorActSessionFilter = visitorActSessionFilter === tag ? 'all' : tag;
        refreshVisitors();
      });
    });
    root.querySelectorAll('[data-vcat]').forEach((el) => {
      el.addEventListener('click', () => {
        visitorActCatFilter = el.dataset.vcat;
        refreshVisitors();
      });
    });
    $('#btn-visitors-reset')?.addEventListener('click', async () => {
      if (!confirm('방문자 통계(오늘·이번 주·누적)를 0으로 초기화하시겠습니까?')) return;
      try {
        await api('/admin/api/visitors/reset', { method: 'POST' });
        toast('방문자 통계가 초기화되었습니다.', 'ok');
        refreshVisitors();
      } catch (err) {
        toast(`초기화 실패: ${err.message}`, 'err');
      }
    });
  } catch (err) {
    root.innerHTML = `<div class="panel"><div class="error-msg">방문자 통계 조회 오류: ${esc(err.message)}</div></div>`;
  }
}

async function refreshOverview() {
  try {
    const data = await api('/admin/api/overview');
    $('#last-updated').textContent = `마지막 갱신: ${new Date(data.timestamp).toLocaleTimeString('ko-KR')}`;

    $('#health-grid').innerHTML = (data.healthChecks || [])
      .map(
        (h) => `
      <div class="health-item">
        <span>${esc(h.label)}</span>
        <span class="dot-badge ${h.online ? 'on' : 'off'}">${h.online ? 'ONLINE' : 'OFFLINE'}</span>
      </div>`,
      )
      .join('');

    const img = data.imageStudio || {};
    const ol = data.ollama || {};
    const loadedNames = (ol.loaded || []).map((m) => m.name).join(', ') || '없음 (VRAM 비어 있음)';
    $('#runtime-info').innerHTML = `
      <div><strong>이미지 활성 모델:</strong> ${esc(img.activePreset || '-')} (갤러리 ${img.mediaCount ?? 0}건)</div>
      <div><strong>Ollama 상태:</strong> ${ol.online ? `온라인 (${(ol.models || []).length}개 설치)` : '오프라인'}</div>
      <div><strong>Ollama VRAM 로드 중:</strong> ${esc(loadedNames)}</div>
    `;

    renderK8sSection(data.k8s);
    if (typeof window.renderK8sLab === 'function') {
      window.renderK8sLab(data.k8s, data.docker);
    }
    const totalK8s = data.k8s?.totalWorkloads || 0;
    const readyK8s = data.k8s?.readyWorkloads || 0;
    const totalDocker = (data.docker?.groups || []).reduce((a, g) => a + (g.totalCount || 0), 0);
    const runDocker = (data.docker?.groups || []).reduce((a, g) => a + (g.runningCount || 0), 0);
    const totalTitle = $('#total-svc-title');
    if (totalTitle) {
      totalTitle.textContent = `전체 ${totalK8s + totalDocker}개 서비스 통합 제어`;
    }
    const totalBadge = $('#total-svc-badge');
    if (totalBadge) {
      totalBadge.textContent = `K8s ${readyK8s}/${totalK8s} + Docker ${runDocker}/${totalDocker} (전체 ${totalK8s + totalDocker}개)`;
      totalBadge.className = `dot-badge ${readyK8s === totalK8s && runDocker === totalDocker ? 'on' : 'warn'}`;
    }

    const stack = $('#groups-stack');
    if (!data.docker?.dockerOnline) {
      stack.innerHTML = `<div class="panel"><div class="error-msg">Docker API 연결 오류: ${esc(data.docker?.dockerError || '')}</div></div>`;
    } else {
      stack.innerHTML = (data.docker.groups || [])
        .map((g) => {
          const rows = g.containers
            .map(
              (c) => `
            <tr>
              <td><div class="ctr-name">${esc(c.name)}</div><div class="muted small">${esc(c.role)}</div></td>
              <td><code>:${esc(c.port)}</code></td>
              <td><span class="dot-badge ${c.running ? 'on' : 'off'}">${esc(c.state)}</span></td>
              <td class="muted small">${esc(c.statusText)}</td>
              <td>
                <div class="ctr-actions">
                  ${
                    c.readOnly
                      ? ''
                      : `
                    <button type="button" class="btn btn-xs btn-green act-ctr" data-name="${esc(c.name)}" data-act="start" ${c.running ? 'disabled' : ''}>시작</button>
                    <button type="button" class="btn btn-xs btn-danger act-ctr" data-name="${esc(c.name)}" data-act="stop" ${!c.running ? 'disabled' : ''}>중지</button>
                    <button type="button" class="btn btn-xs btn-secondary act-ctr" data-name="${esc(c.name)}" data-act="restart">재시작</button>`
                  }
                  <button type="button" class="btn btn-xs btn-secondary act-log" data-name="${esc(c.name)}">📄 로그</button>
                </div>
              </td>
            </tr>`,
            )
            .join('');

          return `
          <div class="panel">
            <div class="group-card-head">
              <div>
                <h3>${esc(g.name)} <span class="dot-badge ${g.allRunning ? 'on' : 'off'}">${g.runningCount}/${g.totalCount} 실행 중</span></h3>
                <div class="muted small">${esc(g.description)}</div>
              </div>
              <div class="group-actions">
                ${
                  g.id === 'ai-trading'
                    ? `<a href="/admin/atp/" target="_blank" class="btn btn-xs btn-primary">관리자 제어 ↗</a>
                       <a href="${esc(g.url)}" target="_blank" class="btn btn-xs btn-secondary">공개 조회 ↗</a>`
                    : `<a href="${esc(g.url)}" target="_blank" class="btn btn-xs btn-secondary">열기 ↗</a>`
                }
                ${
                  g.readOnly
                    ? ''
                    : `
                  <button type="button" class="btn btn-xs btn-green act-grp" data-grp="${esc(g.id)}" data-act="start">그룹 켜기</button>
                  <button type="button" class="btn btn-xs btn-danger act-grp" data-grp="${esc(g.id)}" data-act="stop">그룹 끄기</button>
                  <button type="button" class="btn btn-xs btn-secondary act-grp" data-grp="${esc(g.id)}" data-act="restart">재시작</button>`
                }
              </div>
            </div>
            <table class="ctr-table">
              <thead>
                <tr><th>컨테이너 / 역할</th><th>포트</th><th>상태</th><th>세부</th><th style="text-align:right">제어</th></tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>`;
        })
        .join('');

      stack.querySelectorAll('.act-ctr').forEach((btn) => {
        btn.addEventListener('click', () => runContainerAction(btn.dataset.name, btn.dataset.act, btn));
      });
      stack.querySelectorAll('.act-grp').forEach((btn) => {
        btn.addEventListener('click', () => runGroupAction(btn.dataset.grp, btn.dataset.act, btn));
      });
      stack.querySelectorAll('.act-log').forEach((btn) => {
        btn.addEventListener('click', () => openLogs(btn.dataset.name));
      });
    }

    if (data.profile && !currentProfile) {
      populateProfileForm(data.profile);
    }
    if ($('#tab-visitors')?.classList.contains('active')) {
      refreshVisitors();
    }
  } catch (err) {
    console.error(err);
  }
}

function renderK8sSection(k8s) {
  const box = $('#k8s-section');
  if (!box) return;
  if (!k8s || !k8s.k8sOnline) {
    box.innerHTML = `
      <div class="panel">
        <div class="group-card-head">
          <div>
            <h3>Kubernetes 클러스터 워크로드 <span class="dot-badge off">OFFLINE</span></h3>
            <div class="muted small">${esc(k8s?.k8sError || 'Kubernetes 클러스터에 연결되지 않았습니다.')}</div>
          </div>
        </div>
      </div>`;
    return;
  }

  const allReady = k8s.readyWorkloads === k8s.totalWorkloads && k8s.totalWorkloads > 0;
  const rows = (k8s.workloads || [])
    .map((w) => {
      const kindLabel = w.kind === 'statefulset' ? 'StatefulSet' : 'Deployment';
      const badgeCls = w.rolling ? 'warn' : w.healthy ? 'on' : 'off';
      const badgeTxt = w.rolling
        ? `Rolling (${w.ready}/${w.desired})`
        : w.stopped
          ? 'Scaled 0 (중지)'
          : `${w.ready}/${w.desired} Ready`;

      const podRows = (w.pods || []).length
        ? w.pods
            .map(
              (p) => `
          <div class="k8s-pod-row">
            <span class="dot-badge ${p.ready ? 'on' : p.phase === 'Terminating' ? 'warn' : 'off'}">${esc(p.phase)} ${esc(p.readyText)}</span>
            <span class="k8s-pod-name">${esc(p.name)}</span>
            <span class="muted small">IP ${esc(p.podIP)} · 재시작 ${p.restarts}회 · ${esc(p.age)}</span>
            <button type="button" class="btn btn-xs btn-secondary act-k8s-log" data-pod="${esc(p.name)}">📄 로그</button>
          </div>`,
            )
            .join('')
        : '<span class="muted small">실행 중인 Pod 없음</span>';

      const scaleBtns = [];
      if (w.allowStop) {
        if (w.desired === 0) {
          scaleBtns.push(
            `<button type="button" class="btn btn-xs btn-green act-k8s-scale" data-kind="${esc(w.kind)}" data-name="${esc(w.name)}" data-replicas="1">▶ 기동 (1)</button>`,
          );
        } else {
          scaleBtns.push(
            `<button type="button" class="btn btn-xs btn-danger act-k8s-scale" data-kind="${esc(w.kind)}" data-name="${esc(w.name)}" data-replicas="0">■ 중지 (0)</button>`,
          );
        }
      }
      if (w.maxReplicas > 1 && w.desired > 0) {
        if (w.desired < 2) {
          scaleBtns.push(
            `<button type="button" class="btn btn-xs btn-cyan act-k8s-scale" data-kind="${esc(w.kind)}" data-name="${esc(w.name)}" data-replicas="2">⬆ 확장 (2)</button>`,
          );
        } else {
          scaleBtns.push(
            `<button type="button" class="btn btn-xs btn-secondary act-k8s-scale" data-kind="${esc(w.kind)}" data-name="${esc(w.name)}" data-replicas="1">⬇ 축소 (1)</button>`,
          );
        }
      }

      return `
      <tr>
        <td>
          <div>
            <span class="k8s-kind-pill ${w.kind === 'statefulset' ? 'sts' : ''}">${kindLabel}</span>
            <strong class="ctr-name">${esc(w.name)}</strong>
            <a href="${esc(w.url)}" target="_blank" class="muted small" style="margin-left:6px;">↗</a>
          </div>
          <div class="muted small">${esc(w.label)} — ${esc(w.role)}</div>
          <div class="muted small mono">image: ${esc(w.image)} · :${esc(w.port)}</div>
        </td>
        <td>
          <span class="dot-badge ${badgeCls}">${badgeTxt}</span>
          <div class="muted small" style="margin-top:4px;">${esc(w.strategy)}</div>
        </td>
        <td><div class="k8s-pods-col">${podRows}</div></td>
        <td>
          <div class="ctr-actions">
            <button type="button" class="btn btn-xs btn-primary act-k8s-restart" data-kind="${esc(w.kind)}" data-name="${esc(w.name)}" ${w.desired === 0 ? 'disabled' : ''}>🔄 무중단 재시작</button>
            ${scaleBtns.join('')}
          </div>
        </td>
      </tr>`;
    })
    .join('');

  const ingressHtml = (k8s.ingresses || [])
    .map((ing) => {
      const badge = ing.bufferingOff ? ' <span class="dot-badge on">SSE 버퍼링 OFF</span>' : '';
      const lines = (ing.paths || [])
        .map(
          (p) =>
            `<div class="k8s-route-line"><span>${esc(p.path)} <span class="muted">(${esc(p.pathType)})</span></span><span>→ ${esc(p.service)}</span></div>`,
        )
        .join('');
      return `<div style="margin-bottom:8px;"><strong>${esc(ing.name)}</strong>${badge}${lines}</div>`;
    })
    .join('');

  const pvcHtml = (k8s.pvcs || []).length
    ? k8s.pvcs
        .map(
          (p) =>
            `<div class="k8s-route-line"><span>${esc(p.name)} (${esc(p.storageClass)})</span><span>${esc(p.capacity)} · <strong style="color:var(--green-text);">${esc(p.phase)}</strong></span></div>`,
        )
        .join('')
    : '<div class="muted small">연결된 PVC 없음</div>';

  box.innerHTML = `
    <div class="panel">
      <div class="group-card-head">
        <div>
          <h3>
            Kubernetes 클러스터 워크로드 (Namespace: <code>${esc(k8s.namespace)}</code>)
            <span class="dot-badge ${allReady ? 'on' : 'warn'}">${k8s.readyWorkloads}/${k8s.totalWorkloads} Ready</span>
          </h3>
          <div class="muted small">In-Cluster RBAC (ServiceAccount: jig-portal-admin-sa) · RollingUpdate(maxUnavailable: 0) 무중단 재시작 · Replicas 스케일링 · Pod 실시간 로그</div>
        </div>
      </div>
      <table class="ctr-table">
        <thead>
          <tr>
            <th>워크로드 / 역할</th>
            <th>상태 / 전략</th>
            <th>실행 중 Pod</th>
            <th style="text-align:right">K8s 제어</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="k8s-meta-strip">
        <div class="k8s-meta-box">
          <h4>NGINX Ingress 라우팅 (${(k8s.ingresses || []).length}개)</h4>
          ${ingressHtml || '<div class="muted small">Ingress 없음</div>'}
        </div>
        <div class="k8s-meta-box">
          <h4>영속 볼륨 클레임 (PVC)</h4>
          ${pvcHtml}
        </div>
      </div>
    </div>`;

  box.querySelectorAll('.act-k8s-restart').forEach((btn) => {
    btn.addEventListener('click', () => runK8sRestart(btn.dataset.kind, btn.dataset.name, btn));
  });
  box.querySelectorAll('.act-k8s-scale').forEach((btn) => {
    btn.addEventListener('click', () => runK8sScale(btn.dataset.kind, btn.dataset.name, Number(btn.dataset.replicas), btn));
  });
  box.querySelectorAll('.act-k8s-log').forEach((btn) => {
    btn.addEventListener('click', () => openPodLogs(btn.dataset.pod));
  });
}

async function runK8sRestart(kind, name, btn) {
  if (btn) btn.disabled = true;
  toast(`K8s ${kind}/${name} 무중단 롤링 재시작 요청 중...`);
  try {
    await api(`/admin/api/k8s/${encodeURIComponent(kind)}/${encodeURIComponent(name)}/restart`, { method: 'POST' });
    toast(`${kind}/${name} RollingUpdate 시작됨 (새 Pod Ready 후 구 Pod 교체)`, 'ok');
    setTimeout(refreshOverview, 1200);
  } catch (err) {
    toast(err.message, 'err');
    if (btn) btn.disabled = false;
  }
}

async function runK8sScale(kind, name, replicas, btn) {
  if (btn) btn.disabled = true;
  toast(`K8s ${kind}/${name} replicas=${replicas} 스케일 변경 중...`);
  try {
    await api(`/admin/api/k8s/${encodeURIComponent(kind)}/${encodeURIComponent(name)}/scale`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ replicas }),
    });
    toast(`${kind}/${name} 복제본을 ${replicas}개로 변경했습니다.`, 'ok');
    setTimeout(refreshOverview, 1200);
  } catch (err) {
    toast(err.message, 'err');
    if (btn) btn.disabled = false;
  }
}

async function openPodLogs(podName) {
  $('#log-modal-title').textContent = `K8s Pod 로그: ${podName} (최근 150줄)`;
  $('#log-viewer').textContent = 'Pod 로그 불러오는 중...';
  $('#log-modal').classList.remove('hidden');
  try {
    const res = await api(`/admin/api/k8s/pods/${encodeURIComponent(podName)}/logs?tail=150`);
    $('#log-viewer').textContent = res.logs || '(출력된 로그가 없습니다)';
  } catch (err) {
    $('#log-viewer').textContent = `오류: ${err.message}`;
  }
}

async function runContainerAction(name, action, btn) {
  if (btn) btn.disabled = true;
  toast(`${name} ${action} 요청 중...`);
  try {
    await api(`/admin/api/containers/${encodeURIComponent(name)}/${action}`, { method: 'POST' });
    toast(`${name} ${action} 완료`, 'ok');
    await refreshOverview();
  } catch (err) {
    toast(err.message, 'err');
    if (btn) btn.disabled = false;
  }
}

async function runGroupAction(groupId, action, btn) {
  if (btn) btn.disabled = true;
  toast(`그룹 [${groupId}] ${action} 진행 중...`);
  try {
    await api(`/admin/api/groups/${encodeURIComponent(groupId)}/${action}`, { method: 'POST' });
    toast(`그룹 [${groupId}] ${action} 완료`, 'ok');
    await refreshOverview();
  } catch (err) {
    toast(err.message, 'err');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function openLogs(name) {
  $('#log-modal-title').textContent = `로그: ${name} (최근 100줄)`;
  $('#log-viewer').textContent = '로그 불러오는 중...';
  $('#log-modal').classList.remove('hidden');
  try {
    const res = await api(`/admin/api/containers/${encodeURIComponent(name)}/logs?tail=100`);
    $('#log-viewer').textContent = res.logs || '(출력된 로그가 없습니다)';
  } catch (err) {
    $('#log-viewer').textContent = `오류: ${err.message}`;
  }
}

/* ==================== PORTFOLIO VISUAL EDITORS ==================== */
function renderUploadPreviews(p) {
  const setPrev = (sel, url, fallbackText) => {
    const el = $(sel);
    if (!el) return;
    el.innerHTML = url ? `<img src="${esc(url)}" alt="preview" />` : esc(fallbackText);
  };
  setPrev('#prev-avatar', p.avatarUrl, '미등록 (이니셜 표시)');
  setPrev('#prev-cover', p.coverUrl, '미사용');
  const vai = (p.projects || []).find((x) => x.id === 'virtual-ai');
  const img = (p.projects || []).find((x) => x.id === 'make-image');
  setPrev('#prev-proj-vai', vai?.imageUrl, '미등록');
  setPrev('#prev-proj-img', img?.imageUrl, '미등록');
}

function renderCustomLinksEditor() {
  const list = currentProfile.customLinks || [];
  const box = $('#pf-custom-links-list');
  box.innerHTML = list.length
    ? list
        .map(
          (item, i) => `
      <div class="dyn-row" data-idx="${i}">
        <input class="w-sm cl-label" value="${esc(item.label || '')}" placeholder="표시 이름" />
        <input class="cl-url" value="${esc(item.url || '')}" placeholder="https://..." />
        <button type="button" class="btn btn-xs btn-danger cl-del">삭제</button>
      </div>`,
        )
        .join('')
    : '<div class="muted small">등록된 커스텀 링크가 없습니다.</div>';

  box.querySelectorAll('.dyn-row').forEach((row) => {
    const i = Number(row.dataset.idx);
    row.querySelector('.cl-label').addEventListener('input', (e) => { currentProfile.customLinks[i].label = e.target.value; });
    row.querySelector('.cl-url').addEventListener('input', (e) => { currentProfile.customLinks[i].url = e.target.value; });
    row.querySelector('.cl-del').addEventListener('click', () => {
      currentProfile.customLinks.splice(i, 1);
      renderCustomLinksEditor();
    });
  });
}

function renderExperiencesEditor() {
  const list = currentProfile.experiences || [];
  const box = $('#pf-exp-editor');
  box.innerHTML = list
    .map(
      (item, i) => `
    <div class="dyn-card" data-idx="${i}">
      <div class="dyn-row">
        <input class="w-sm f-period" value="${esc(item.period || '')}" placeholder="기간 (예: 2023.03 — 2026.02)" />
        <input class="f-company" value="${esc(item.company || item.title || '')}" placeholder="회사 / 기관명" />
        <button type="button" class="btn btn-xs btn-danger f-del">삭제</button>
      </div>
      <input class="f-role" value="${esc(item.role || '')}" placeholder="부서 · 직책 · 역할" />
      <textarea rows="3" class="f-detail" placeholder="담당 업무 및 성과 상세">${esc(item.detail || '')}</textarea>
    </div>`,
    )
    .join('');

  box.querySelectorAll('.dyn-card').forEach((card) => {
    const i = Number(card.dataset.idx);
    card.querySelector('.f-period').addEventListener('input', (e) => { currentProfile.experiences[i].period = e.target.value; });
    card.querySelector('.f-company').addEventListener('input', (e) => { currentProfile.experiences[i].company = e.target.value; });
    card.querySelector('.f-role').addEventListener('input', (e) => { currentProfile.experiences[i].role = e.target.value; });
    card.querySelector('.f-detail').addEventListener('input', (e) => { currentProfile.experiences[i].detail = e.target.value; });
    card.querySelector('.f-del').addEventListener('click', () => {
      currentProfile.experiences.splice(i, 1);
      renderExperiencesEditor();
    });
  });
}

function renderEducationEditor() {
  const list = currentProfile.education || [];
  const box = $('#pf-edu-editor');
  box.innerHTML = list
    .map(
      (item, i) => `
    <div class="dyn-card" data-idx="${i}">
      <div class="dyn-row">
        <input class="w-sm f-period" value="${esc(item.period || '')}" placeholder="재학 기간" />
        <input class="f-school" value="${esc(item.school || item.title || '')}" placeholder="학교명" />
        <button type="button" class="btn btn-xs btn-danger f-del">삭제</button>
      </div>
      <input class="f-major" value="${esc(item.major || '')}" placeholder="전공 / 학위" />
      <textarea rows="2" class="f-detail" placeholder="이수 과목 · 졸업 프로젝트 등 상세">${esc(item.detail || '')}</textarea>
    </div>`,
    )
    .join('');

  box.querySelectorAll('.dyn-card').forEach((card) => {
    const i = Number(card.dataset.idx);
    card.querySelector('.f-period').addEventListener('input', (e) => { currentProfile.education[i].period = e.target.value; });
    card.querySelector('.f-school').addEventListener('input', (e) => { currentProfile.education[i].school = e.target.value; });
    card.querySelector('.f-major').addEventListener('input', (e) => { currentProfile.education[i].major = e.target.value; });
    card.querySelector('.f-detail').addEventListener('input', (e) => { currentProfile.education[i].detail = e.target.value; });
    card.querySelector('.f-del').addEventListener('click', () => {
      currentProfile.education.splice(i, 1);
      renderEducationEditor();
    });
  });
}

function renderCertificationsEditor() {
  const list = currentProfile.certifications || [];
  const box = $('#pf-cert-editor');
  box.innerHTML = list
    .map(
      (item, i) => `
    <div class="dyn-card" data-idx="${i}">
      <div class="dyn-row">
        <input class="w-sm f-date" value="${esc(item.date || '')}" placeholder="취득/수상일" />
        <input class="f-issuer" value="${esc(item.issuer || '')}" placeholder="발급/주최 기관" />
        <button type="button" class="btn btn-xs btn-danger f-del">삭제</button>
      </div>
      <input class="f-title" value="${esc(item.title || '')}" placeholder="자격증 / 수상명" />
      <textarea rows="2" class="f-detail" placeholder="세부 설명">${esc(item.detail || '')}</textarea>
    </div>`,
    )
    .join('');

  box.querySelectorAll('.dyn-card').forEach((card) => {
    const i = Number(card.dataset.idx);
    card.querySelector('.f-date').addEventListener('input', (e) => { currentProfile.certifications[i].date = e.target.value; });
    card.querySelector('.f-issuer').addEventListener('input', (e) => { currentProfile.certifications[i].issuer = e.target.value; });
    card.querySelector('.f-title').addEventListener('input', (e) => { currentProfile.certifications[i].title = e.target.value; });
    card.querySelector('.f-detail').addEventListener('input', (e) => { currentProfile.certifications[i].detail = e.target.value; });
    card.querySelector('.f-del').addEventListener('click', () => {
      currentProfile.certifications.splice(i, 1);
      renderCertificationsEditor();
    });
  });
}

function renderActivitiesEditor() {
  const list = currentProfile.activities || [];
  const box = $('#pf-act-editor');
  box.innerHTML = list
    .map(
      (item, i) => `
    <div class="dyn-card" data-idx="${i}">
      <div class="dyn-row">
        <input class="w-sm f-period" value="${esc(item.period || '')}" placeholder="기간" />
        <input class="w-sm f-cat" value="${esc(item.category || '')}" placeholder="구분 (행사/해외 등)" />
        <button type="button" class="btn btn-xs btn-danger f-del">삭제</button>
      </div>
      <input class="f-title" value="${esc(item.title || '')}" placeholder="활동 / 경험명" />
      <textarea rows="2" class="f-detail" placeholder="활동 내용 및 배운 점">${esc(item.detail || '')}</textarea>
    </div>`,
    )
    .join('');

  box.querySelectorAll('.dyn-card').forEach((card) => {
    const i = Number(card.dataset.idx);
    card.querySelector('.f-period').addEventListener('input', (e) => { currentProfile.activities[i].period = e.target.value; });
    card.querySelector('.f-cat').addEventListener('input', (e) => { currentProfile.activities[i].category = e.target.value; });
    card.querySelector('.f-title').addEventListener('input', (e) => { currentProfile.activities[i].title = e.target.value; });
    card.querySelector('.f-detail').addEventListener('input', (e) => { currentProfile.activities[i].detail = e.target.value; });
    card.querySelector('.f-del').addEventListener('click', () => {
      currentProfile.activities.splice(i, 1);
      renderActivitiesEditor();
    });
  });
}

function renderSkillsEditor() {
  const cats = currentProfile.skills || [];
  const box = $('#pf-skills-editor');
  box.innerHTML = cats
    .map(
      (cat, ci) => `
    <div class="dyn-card" data-ci="${ci}">
      <div class="dyn-row">
        <input class="sk-cat-name" value="${esc(cat.category)}" placeholder="카테고리명" style="font-weight:700;" />
        <button type="button" class="btn btn-xs btn-secondary sk-add-item">+ 기술 추가</button>
        <button type="button" class="btn btn-xs btn-danger sk-del-cat">삭제</button>
      </div>
      ${(cat.items || [])
        .map(
          (it, ii) => `
        <div class="dyn-row sk-item-row" data-ii="${ii}">
          <input class="sk-item-name" value="${esc(typeof it === 'string' ? it : it.name)}" placeholder="기술명" />
          <input type="number" min="10" max="100" class="w-xs sk-item-lvl" value="${typeof it === 'string' ? 85 : it.level || 80}" />
          <span class="muted small">%</span>
          <button type="button" class="btn btn-xs btn-danger sk-del-item">✕</button>
        </div>`,
        )
        .join('')}
    </div>`,
    )
    .join('');

  box.querySelectorAll('.dyn-card').forEach((card) => {
    const ci = Number(card.dataset.ci);
    card.querySelector('.sk-cat-name').addEventListener('input', (e) => { currentProfile.skills[ci].category = e.target.value; });
    card.querySelector('.sk-add-item').addEventListener('click', () => {
      currentProfile.skills[ci].items.push({ name: '새 기술', level: 80 });
      renderSkillsEditor();
    });
    card.querySelector('.sk-del-cat').addEventListener('click', () => {
      currentProfile.skills.splice(ci, 1);
      renderSkillsEditor();
    });
    card.querySelectorAll('.sk-item-row').forEach((row) => {
      const ii = Number(row.dataset.ii);
      row.querySelector('.sk-item-name').addEventListener('input', (e) => { currentProfile.skills[ci].items[ii].name = e.target.value; });
      row.querySelector('.sk-item-lvl').addEventListener('input', (e) => { currentProfile.skills[ci].items[ii].level = Number(e.target.value) || 80; });
      row.querySelector('.sk-del-item').addEventListener('click', () => {
        currentProfile.skills[ci].items.splice(ii, 1);
        renderSkillsEditor();
      });
    });
  });
}

function renderCoverLetterEditor(containerSel, arrKey) {
  currentProfile.coverLetter = currentProfile.coverLetter || {};
  const list = currentProfile.coverLetter[arrKey] || [];
  const box = $(containerSel);
  box.innerHTML = list
    .map(
      (item, i) => `
    <div class="dyn-card" data-idx="${i}">
      <div class="dyn-row">
        <input class="cl-head" value="${esc(item.heading || '')}" placeholder="소제목" style="font-weight:700;" />
        <button type="button" class="btn btn-xs btn-danger cl-del">삭제</button>
      </div>
      <textarea rows="5" class="cl-body" placeholder="자기소개서 본문 내용">${esc(item.body || '')}</textarea>
    </div>`,
    )
    .join('');

  box.querySelectorAll('.dyn-card').forEach((card) => {
    const i = Number(card.dataset.idx);
    card.querySelector('.cl-head').addEventListener('input', (e) => { currentProfile.coverLetter[arrKey][i].heading = e.target.value; });
    card.querySelector('.cl-body').addEventListener('input', (e) => { currentProfile.coverLetter[arrKey][i].body = e.target.value; });
    card.querySelector('.cl-del').addEventListener('click', () => {
      currentProfile.coverLetter[arrKey].splice(i, 1);
      renderCoverLetterEditor(containerSel, arrKey);
    });
  });
}

function renderProjectsEditor() {
  const projs = currentProfile.projects || [];
  const box = $('#pf-projects-editor');
  box.innerHTML = projs
    .map(
      (pr, i) => `
    <div class="dyn-card" data-idx="${i}">
      <div class="dyn-row">
        <select class="pr-cat" style="width:170px;flex:0 0 170px;">
          <option value="live" ${pr.category !== 'work' ? 'selected' : ''}>현재 서비스 중</option>
          <option value="work" ${pr.category === 'work' ? 'selected' : ''}>이전 회사 프로젝트</option>
        </select>
        <input class="pr-title" value="${esc(pr.title || '')}" placeholder="프로젝트 제목" style="font-weight:700;" />
        <button type="button" class="btn btn-xs btn-danger pr-del">삭제</button>
      </div>
      <div class="dyn-row">
        <input class="w-sm pr-period" value="${esc(pr.period || '')}" placeholder="기간" />
        <input class="pr-role" value="${esc(pr.role || '')}" placeholder="담당 역할" />
        <input class="w-sm pr-url" value="${esc(pr.url || '')}" placeholder="서비스 URL (선택)" />
        <input class="w-sm pr-cta" value="${esc(pr.ctaLabel || '')}" placeholder="버튼 라벨 (선택)" />
      </div>
      <input class="pr-sub" value="${esc(pr.subtitle || '')}" placeholder="한 줄 부제" />
      <textarea rows="3" class="pr-desc" placeholder="프로젝트 상세 설명">${esc(pr.description || '')}</textarea>
      <input class="pr-tags" value="${esc((pr.tags || []).join(', '))}" placeholder="기술 태그 (쉼표로 구분)" />
      <textarea rows="4" class="pr-ach" placeholder="핵심 구현 및 성과 (줄바꿈으로 구분)">${esc((pr.achievements || []).join('\n'))}</textarea>
    </div>`,
    )
    .join('');

  box.querySelectorAll('.dyn-card').forEach((card) => {
    const i = Number(card.dataset.idx);
    card.querySelector('.pr-cat').addEventListener('change', (e) => { currentProfile.projects[i].category = e.target.value; });
    card.querySelector('.pr-title').addEventListener('input', (e) => { currentProfile.projects[i].title = e.target.value; });
    card.querySelector('.pr-period').addEventListener('input', (e) => { currentProfile.projects[i].period = e.target.value; });
    card.querySelector('.pr-role').addEventListener('input', (e) => { currentProfile.projects[i].role = e.target.value; });
    card.querySelector('.pr-url').addEventListener('input', (e) => { currentProfile.projects[i].url = e.target.value; });
    card.querySelector('.pr-cta').addEventListener('input', (e) => { currentProfile.projects[i].ctaLabel = e.target.value; });
    card.querySelector('.pr-sub').addEventListener('input', (e) => { currentProfile.projects[i].subtitle = e.target.value; });
    card.querySelector('.pr-desc').addEventListener('input', (e) => { currentProfile.projects[i].description = e.target.value; });
    card.querySelector('.pr-tags').addEventListener('input', (e) => {
      currentProfile.projects[i].tags = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
    });
    card.querySelector('.pr-ach').addEventListener('input', (e) => {
      currentProfile.projects[i].achievements = e.target.value.split('\n').map((s) => s.trim()).filter(Boolean);
    });
    card.querySelector('.pr-del').addEventListener('click', () => {
      currentProfile.projects.splice(i, 1);
      renderProjectsEditor();
    });
  });
}

function renderAdminDocumentsList() {
  const docs = currentProfile?.documents || [];
  const box = $('#admin-docs-list');
  if (!docs.length) {
    box.innerHTML = '<div class="muted small">아직 업로드된 증명서·포트폴리오 파일이 없습니다. 위 양식에서 파일을 올려주세요.</div>';
    return;
  }

  box.innerHTML = docs
    .map(
      (d) => `
    <div class="dyn-card" data-doc-id="${esc(d.id)}">
      <div class="dyn-row" style="justify-content:space-between;">
        <div>
          <strong>${esc(d.title)}</strong>
          <span class="dot-badge ${d.isPrimaryPortfolio ? 'on' : 'off'}" style="margin-left:6px;">${esc(d.category)}${d.isPrimaryPortfolio ? ' · 대표 포트폴리오' : ''}</span>
          <div class="muted small" style="margin-top:3px;">${esc(d.originalName)} (${formatBytes(d.size)})</div>
        </div>
        <div class="ctr-actions">
          <a href="/portal/api/documents/${encodeURIComponent(d.id)}/preview" target="_blank" class="btn btn-xs btn-secondary">미리보기 ↗</a>
          <a href="/portal/api/documents/${encodeURIComponent(d.id)}/download" class="btn btn-xs btn-secondary">다운로드</a>
          <button type="button" class="btn btn-xs btn-primary doc-save-btn">수정 저장</button>
          <button type="button" class="btn btn-xs btn-danger doc-del-btn">삭제</button>
        </div>
      </div>
      <div class="dyn-row">
        <input class="doc-edit-title" value="${esc(d.title)}" placeholder="파일 제목" />
        <input class="w-sm doc-edit-cat" value="${esc(d.category)}" placeholder="분류" />
        <label class="checkbox-inline">
          <input type="checkbox" class="doc-edit-primary" ${d.isPrimaryPortfolio ? 'checked' : ''} />
          <span>대표 포트폴리오</span>
        </label>
      </div>
      <textarea rows="2" class="doc-edit-desc" placeholder="파일 설명">${esc(d.description || '')}</textarea>
    </div>`,
    )
    .join('');

  box.querySelectorAll('.dyn-card').forEach((card) => {
    const id = card.dataset.docId;
    card.querySelector('.doc-save-btn').addEventListener('click', async () => {
      try {
        const res = await api(`/admin/api/documents/${encodeURIComponent(id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: card.querySelector('.doc-edit-title').value.trim(),
            category: card.querySelector('.doc-edit-cat').value.trim(),
            description: card.querySelector('.doc-edit-desc').value.trim(),
            isPrimaryPortfolio: card.querySelector('.doc-edit-primary').checked,
          }),
        });
        currentProfile = res.profile;
        renderAdminDocumentsList();
        toast('파일 정보를 수정했습니다.', 'ok');
      } catch (err) {
        toast(err.message, 'err');
      }
    });
    card.querySelector('.doc-del-btn').addEventListener('click', async () => {
      if (!confirm('이 첨부 파일을 삭제하시겠습니까?')) return;
      try {
        const res = await api(`/admin/api/documents/${encodeURIComponent(id)}`, { method: 'DELETE' });
        currentProfile = res.profile;
        renderAdminDocumentsList();
        toast('첨부 파일을 삭제했습니다.', 'ok');
      } catch (err) {
        toast(err.message, 'err');
      }
    });
  });
}

function populateProfileForm(p) {
  currentProfile = structuredClone(p);
  $('#pf-name').value = p.name || '';
  $('#pf-role').value = p.role || '';
  $('#pf-badge').value = p.badge || '';
  $('#pf-email').value = p.email || '';
  $('#pf-phone').value = p.phone || '';
  $('#pf-address').value = p.address || p.location || '';
  $('#pf-quick-edu').value = p.quickEducation || '';
  $('#pf-quick-major').value = p.quickMajor || '';
  $('#pf-quick-career').value = p.quickCareer || '';
  $('#pf-headline').value = p.headline || '';
  $('#pf-summary').value = p.summary || '';
  $('#pf-github').value = p.github || '';
  $('#pf-blog').value = p.blog || '';
  $('#pf-linkedin').value = p.linkedin || '';
  $('#pf-cl-a-title').value = p.coverLetter?.careerAndTechTitle || '';
  $('#pf-cl-b-title').value = p.coverLetter?.aboutMeTitle || '';

  renderUploadPreviews(currentProfile);
  renderCustomLinksEditor();
  renderExperiencesEditor();
  renderEducationEditor();
  renderCertificationsEditor();
  renderActivitiesEditor();
  renderSkillsEditor();
  renderCoverLetterEditor('#pf-cl-a-editor', 'careerAndTechSections');
  renderCoverLetterEditor('#pf-cl-b-editor', 'aboutMeSections');
  renderProjectsEditor();
  renderAdminDocumentsList();
}

async function saveProfileForm() {
  try {
    currentProfile.coverLetter = {
      ...(currentProfile.coverLetter || {}),
      careerAndTechTitle: $('#pf-cl-a-title').value.trim(),
      aboutMeTitle: $('#pf-cl-b-title').value.trim(),
    };
    const payload = {
      ...(currentProfile || {}),
      name: $('#pf-name').value.trim(),
      role: $('#pf-role').value.trim(),
      badge: $('#pf-badge').value.trim(),
      email: $('#pf-email').value.trim(),
      phone: $('#pf-phone').value.trim(),
      address: $('#pf-address').value.trim(),
      location: $('#pf-address').value.trim(),
      quickEducation: $('#pf-quick-edu').value.trim(),
      quickMajor: $('#pf-quick-major').value.trim(),
      quickCareer: $('#pf-quick-career').value.trim(),
      headline: $('#pf-headline').value.trim(),
      summary: $('#pf-summary').value.trim(),
      github: $('#pf-github').value.trim(),
      blog: $('#pf-blog').value.trim(),
      linkedin: $('#pf-linkedin').value.trim(),
    };
    const res = await api('/admin/api/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    currentProfile = res.profile;
    renderUploadPreviews(currentProfile);
    toast('이력서·포트폴리오를 저장했습니다. 메인 페이지에 즉시 반영됩니다.', 'ok');
  } catch (err) {
    toast(`저장 실패: ${err.message}`, 'err');
  }
}

function bindEvents() {
  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#login-error').classList.add('hidden');
    try {
      await fetch('/admin/api/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: $('#login-password').value }),
      }).then(async (r) => {
        const d = await r.json();
        if (!r.ok || !d.ok) throw new Error(d.error || '로그인 실패');
      });
      $('#login-password').value = '';
      showAdmin();
    } catch (err) {
      $('#login-error').textContent = err.message;
      $('#login-error').classList.remove('hidden');
    }
  });

  $('#btn-logout').addEventListener('click', async () => {
    await fetch('/admin/api/logout', { method: 'POST', credentials: 'same-origin' });
    showLogin();
  });

  $$('.nav-tab').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  $('#btn-refresh').addEventListener('click', refreshOverview);
  $('#btn-all-start').addEventListener('click', (e) => runGroupAction('all', 'start', e.target));
  $('#btn-all-stop').addEventListener('click', (e) => runGroupAction('all', 'stop', e.target));

  $('#btn-ollama-unload').addEventListener('click', async () => {
    try {
      const r = await api('/admin/api/ollama/unload', { method: 'POST' });
      toast(r.unloaded?.length ? `VRAM 해제: ${r.unloaded.join(', ')}` : '현재 로드된 Ollama 모델이 없습니다.', 'ok');
      refreshOverview();
    } catch (err) {
      toast(err.message, 'err');
    }
  });

  const switchPreset = async (preset) => {
    toast(`모델 프리셋(${preset}) 전환 및 GPU 서버 재시작 중...`);
    try {
      await api('/admin/api/image-studio/preset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preset }),
      });
      toast(`프리셋이 ${preset}로 전환되었습니다.`, 'ok');
      refreshOverview();
    } catch (err) {
      toast(err.message, 'err');
    }
  };
  $('#btn-preset-standard').addEventListener('click', () => switchPreset('standard-uncensored'));
  $('#btn-preset-turbo').addEventListener('click', () => switchPreset('turbo-uncensored'));

  $('#btn-save-profile').addEventListener('click', saveProfileForm);
  $$('.btn-save-profile-dup').forEach((b) => b.addEventListener('click', saveProfileForm));

  $('#btn-add-link').addEventListener('click', () => {
    currentProfile.customLinks = currentProfile.customLinks || [];
    currentProfile.customLinks.push({ label: '새 링크', url: 'https://' });
    renderCustomLinksEditor();
  });

  $('#btn-add-exp').addEventListener('click', () => {
    currentProfile.experiences = currentProfile.experiences || [];
    currentProfile.experiences.push({ period: 'YYYY.MM — YYYY.MM', company: '회사명', role: '백엔드 개발', detail: '' });
    renderExperiencesEditor();
  });

  $('#btn-add-edu').addEventListener('click', () => {
    currentProfile.education = currentProfile.education || [];
    currentProfile.education.push({ period: 'YYYY.MM — YYYY.MM', school: '학교명', major: '전공', detail: '' });
    renderEducationEditor();
  });

  $('#btn-add-cert').addEventListener('click', () => {
    currentProfile.certifications = currentProfile.certifications || [];
    currentProfile.certifications.push({ date: 'YYYY.MM', issuer: '발급기관', title: '자격증/수상명', detail: '' });
    renderCertificationsEditor();
  });

  $('#btn-add-act').addEventListener('click', () => {
    currentProfile.activities = currentProfile.activities || [];
    currentProfile.activities.push({ period: 'YYYY.MM', category: '행사/해외', title: '활동명', detail: '' });
    renderActivitiesEditor();
  });

  $('#btn-add-skill-cat').addEventListener('click', () => {
    currentProfile.skills = currentProfile.skills || [];
    currentProfile.skills.push({ category: '새 기술 분야', items: [{ name: '기술명', level: 80 }] });
    renderSkillsEditor();
  });

  $('#btn-add-cl-a').addEventListener('click', () => {
    currentProfile.coverLetter.careerAndTechSections = currentProfile.coverLetter.careerAndTechSections || [];
    currentProfile.coverLetter.careerAndTechSections.push({ heading: '새 소제목', body: '' });
    renderCoverLetterEditor('#pf-cl-a-editor', 'careerAndTechSections');
  });

  $('#btn-add-cl-b').addEventListener('click', () => {
    currentProfile.coverLetter.aboutMeSections = currentProfile.coverLetter.aboutMeSections || [];
    currentProfile.coverLetter.aboutMeSections.push({ heading: '새 소제목', body: '' });
    renderCoverLetterEditor('#pf-cl-b-editor', 'aboutMeSections');
  });

  $('#btn-add-project').addEventListener('click', () => {
    currentProfile.projects = currentProfile.projects || [];
    currentProfile.projects.push({
      id: `proj-${Date.now()}`,
      category: 'work',
      period: 'YYYY.MM — YYYY.MM',
      role: '백엔드 개발',
      title: '새 프로젝트',
      subtitle: '',
      url: '',
      ctaLabel: '',
      imageUrl: '',
      tags: [],
      description: '',
      achievements: [],
    });
    renderProjectsEditor();
  });

  $('#btn-goto-docs')?.addEventListener('click', () => switchTab('documents'));
  $('#btn-goto-k8s-lab')?.addEventListener('click', () => switchTab('k8s-lab'));

  // Auto-fill title & default primary flag when choosing a portfolio file
  $('#doc-file')?.addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!$('#doc-title').value.trim()) {
      $('#doc-title').value = f.name.replace(/\.[^.]+$/, '');
    }
    const hasPrimary = (currentProfile?.documents || []).some((d) => d.isPrimaryPortfolio);
    if (!hasPrimary && $('#doc-category').value === '포트폴리오') {
      $('#doc-primary').checked = true;
    }
  });

  // Document upload form
  $('#doc-upload-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = $('#doc-file').files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('title', $('#doc-title').value.trim());
    fd.append('category', $('#doc-category').value);
    fd.append('description', $('#doc-desc').value.trim());
    fd.append('isPrimaryPortfolio', $('#doc-primary').checked ? 'true' : 'false');

    const btn = $('#btn-upload-doc');
    btn.disabled = true;
    try {
      toast('파일 업로드 중...');
      const res = await api('/admin/api/documents/upload', { method: 'POST', body: fd });
      currentProfile = res.profile;
      $('#doc-upload-form').reset();
      renderAdminDocumentsList();
      toast('파일을 업로드했습니다. 메인 페이지에서 미리보기·다운로드가 가능합니다.', 'ok');
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      btn.disabled = false;
    }
  });

  $$('.img-upload-input').forEach((input) => {
    input.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const slot = e.target.dataset.slot;
      const fd = new FormData();
      fd.append('slot', slot);
      fd.append('image', file);
      try {
        toast('이미지 업로드 중...');
        const res = await api('/admin/api/profile/upload', { method: 'POST', body: fd });
        currentProfile = res.profile;
        renderUploadPreviews(currentProfile);
        toast('이미지를 업로드하고 메인 페이지에 반영했습니다.', 'ok');
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        e.target.value = '';
      }
    });
  });

  $$('.btn-del-img').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const slot = btn.dataset.slot;
      try {
        const res = await api('/admin/api/profile/upload', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slot }),
        });
        currentProfile = res.profile;
        renderUploadPreviews(currentProfile);
        toast('이미지를 제거했습니다.', 'ok');
      } catch (err) {
        toast(err.message, 'err');
      }
    });
  });

  $('#btn-change-pw').addEventListener('click', async () => {
    try {
      const res = await api('/admin/api/password', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: $('#sec-cur').value,
          newPassword: $('#sec-new').value,
        }),
      });
      $('#sec-cur').value = '';
      $('#sec-new').value = '';
      toast('관리자 비밀번호가 안전하게(scrypt) 변경되었습니다. 새 비밀번호로 다시 로그인해 주세요.', 'ok');
      if (res.reloginRequired) showLogin();
    } catch (err) {
      toast(err.message, 'err');
    }
  });

  $('#btn-revoke-sessions')?.addEventListener('click', async () => {
    if (!confirm('모든 기기의 관리자 세션을 즉시 만료하고 로그아웃하시겠습니까?')) return;
    try {
      await api('/admin/api/sessions/revoke', { method: 'POST' });
      toast('모든 관리자 세션이 무효화되었습니다.', 'ok');
      showLogin();
    } catch (err) {
      toast(err.message, 'err');
    }
  });

  $('#btn-atp-reload')?.addEventListener('click', () => {
    const frame = $('#atp-admin-frame');
    if (frame) {
      frame.setAttribute('src', `${frame.dataset.src || '/admin/atp/'}?t=${Date.now()}`);
    }
  });
  $('#btn-goto-atp')?.addEventListener('click', () => switchTab('atp-trading'));

  $('#log-modal-close').addEventListener('click', () => $('#log-modal').classList.add('hidden'));
  $('#log-modal').addEventListener('click', (e) => {
    if (e.target.id === 'log-modal') $('#log-modal').classList.add('hidden');
  });
  $('#spec-modal-close')?.addEventListener('click', () => $('#spec-modal').classList.add('hidden'));
  $('#spec-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'spec-modal') $('#spec-modal').classList.add('hidden');
  });
}

window.jigApi = api;
window.jigToast = toast;
window.jigRefreshOverview = refreshOverview;
window.jigRunK8sRestart = runK8sRestart;
window.jigRunK8sScale = runK8sScale;
window.jigOpenPodLogs = openPodLogs;

async function boot() {
  const syncAdminTheme = () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const b = $('#btn-admin-theme');
    if (b) b.textContent = isDark ? '☀ 라이트' : '☾ 다크';
  };
  syncAdminTheme();
  $('#btn-admin-theme')?.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('jig_portal_theme_v2', next); } catch {}
    syncAdminTheme();
  });

  bindEvents();
  try {
    const r = await fetch('/admin/api/session', { credentials: 'same-origin' });
    const d = await r.json();
    if (d.authenticated) showAdmin();
    else showLogin();
  } catch {
    showLogin();
  }
}

boot();

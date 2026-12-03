const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const THEME_KEY = 'jig_portal_theme_v2';

let latestData = null;
let selectedNodeId = 'gis-monitor-app';
let activeView = 'all'; // 'all' | 'k8s' | 'hybrid'
let activeBottomTab = 'events'; // 'events' | 'workloads' | 'ingress' | 'hybrid'
let pollPaused = false;

const EVENT_KO = {
  Scheduled: '스케줄러가 워커 노드(docker-desktop)에 Pod 배치',
  Pulled: '컨테이너 이미지 준비 완료',
  Created: '컨테이너 런타임 인스턴스 생성',
  Started: '컨테이너 프로세스 기동 완료',
  Killing: 'RollingUpdate 교체 또는 종료 신호로 구 컨테이너 안전 정지',
  ScalingReplicaSet: 'Deployment 목표 Replica 수량 조정',
  SuccessfulCreate: 'ReplicaSet/StatefulSet 신규 Pod 프로비저닝',
  SuccessfulDelete: '교체 완료된 구버전 Pod 회수',
  Unhealthy: 'Readiness/Liveness Probe 응답 실패 감지',
};

function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}
function syncThemeUI() {
  $('#theme-icon').textContent = getTheme() === 'dark' ? '☀' : '☾';
}
function toggleTheme() {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem(THEME_KEY, next); } catch {}
  syncThemeUI();
  if (latestData) renderTopology(latestData);
}

/* ==================== RESOURCE QUOTA PARSERS (SRE METRICS) ==================== */
function parseCpuCores(raw = '') {
  const s = String(raw || '').trim();
  if (!s || s === '-') return 0;
  if (s.endsWith('m')) return parseFloat(s) / 1000 || 0;
  return parseFloat(s) || 0;
}

function parseMemMi(raw = '') {
  const s = String(raw || '').trim();
  if (!s || s === '-') return 0;
  if (s.endsWith('Gi')) return (parseFloat(s) || 0) * 1024;
  if (s.endsWith('Mi')) return parseFloat(s) || 0;
  if (s.endsWith('Ki')) return (parseFloat(s) || 0) / 1024;
  return parseFloat(s) || 0;
}

function computeClusterQuota(data) {
  let reqCpu = 0;
  let limCpu = 0;
  let reqMemMi = 0;
  let limMemMi = 0;
  let totalRestarts = 0;

  for (const w of data.workloads || []) {
    const mult = Math.max(1, w.desired || 0);
    if ((w.desired || 0) > 0) {
      reqCpu += parseCpuCores(w.resources?.reqCpu) * mult;
      limCpu += parseCpuCores(w.resources?.limCpu) * mult;
      reqMemMi += parseMemMi(w.resources?.reqMem) * mult;
      limMemMi += parseMemMi(w.resources?.limMem) * mult;
    }
    for (const p of w.pods || []) {
      totalRestarts += Number(p.restarts || 0);
    }
  }
  return {
    reqCpu: reqCpu.toFixed(2).replace(/\.?0+$/, ''),
    limCpu: limCpu.toFixed(2).replace(/\.?0+$/, ''),
    reqMemGi: (reqMemMi / 1024).toFixed(2).replace(/\.?0+$/, ''),
    limMemGi: (limMemMi / 1024).toFixed(2).replace(/\.?0+$/, ''),
    totalRestarts,
  };
}

/* ==================== KPI STRIP (SRE METRICS) ==================== */
function renderKPI(data) {
  const c = data.cluster || {};
  const q = computeClusterQuota(data);
  const totalSvc = (c.totalWorkloads || 0) + (c.hybridTotal || 0);
  const runningSvc = (c.readyWorkloads || 0) + (c.hybridRunning || 0);
  const pvcCap = (data.pvcs || [])[0]?.capacity || '2Gi';

  $('#kpi-strip').innerHTML = `
    <div class="kpi-box c-green">
      <div class="kpi-left">
        <span class="kpi-title">서비스 가용성 (Availability)</span>
        <span class="kpi-sub">K8s ${c.readyWorkloads || 0}/${c.totalWorkloads || 0} · 하이브리드 ${c.hybridRunning || 0}/${c.hybridTotal || 0}</span>
      </div>
      <div class="kpi-num"><strong>${runningSvc}</strong><span>/ ${totalSvc} Online</span></div>
    </div>
    <div class="kpi-box c-blue">
      <div class="kpi-left">
        <span class="kpi-title">Pod Ready · 누적 재시작</span>
        <span class="kpi-sub">누적 Restarts ${q.totalRestarts}회 · CrashLoop 0</span>
      </div>
      <div class="kpi-num"><strong>${c.readyPods || 0}</strong><span>/ ${c.totalPods || 0} Ready</span></div>
    </div>
    <div class="kpi-box c-purple">
      <div class="kpi-left">
        <span class="kpi-title">리소스 할당 (Req / Lim)</span>
        <span class="kpi-sub">RAM ${q.reqMemGi}Gi ~ ${q.limMemGi}Gi</span>
      </div>
      <div class="kpi-num"><strong>${q.reqCpu}</strong><span>~ ${q.limCpu} Core</span></div>
    </div>
    <div class="kpi-box c-teal">
      <div class="kpi-left">
        <span class="kpi-title">Ingress · 영속 스토리지</span>
        <span class="kpi-sub">SSE 무버퍼링 · PostGIS RWO</span>
      </div>
      <div class="kpi-num"><strong>${c.ingressCount || 0}</strong><span>규칙 · ${esc(pvcCap)}</span></div>
    </div>
  `;
}

/* ==================== OVERLAP-FREE INTERACTIVE SVG TOPOLOGY (1180 x 510) ==================== */
function buildTopologyModel(data) {
  const wMap = new Map((data.workloads || []).map((w) => [w.name, w]));
  const portalW = wMap.get('jig-portal');
  const gisW = wMap.get('gis-monitor-app');
  const dbW = wMap.get('gis-monitor-db');
  const imgW = wMap.get('qwen-image-studio-web');
  const gpuGrp = (data.hybridGroups || []).find((g) => g.id === 'gpu-inference');
  const vaiGrp = (data.hybridGroups || []).find((g) => g.id === 'virtual-ai');
  const pvc0 = (data.pvcs || [])[0];
  const c = data.cluster || {};

  // Symmetrical 3-row coordinates with generous spacing:
  // Zone header sits at y=36 (divider y=52).
  // Row 1: y=134 (pill top y=84, label bottom y=190)
  // Row 2: y=274 (pill top y=224, label bottom y=330)
  // Row 3: y=414 (pill top y=364, label bottom y=470)
  return {
    nodes: [
      {
        id: 'cloudflare',
        zone: 'edge',
        x: 84,
        y: 274,
        code: 'CF',
        label: 'Cloudflare',
        sub: 'Edge Tunnel',
        pill: 'TLS 1.3',
        pillTone: 'ok',
        color: '#f59e0b',
        online: true,
        detail: {
          kind: 'Zero-Trust Edge',
          title: 'Cloudflare Tunnel (cloudflared)',
          meta: 'jig-project.xyz TLS 1.3 종단 · 인바운드 포트포워딩 없이 로컬 NGINX Ingress로 단일 포워딩',
          url: '/',
        },
      },
      {
        id: 'ingress',
        zone: 'k8s',
        x: 272,
        y: 274,
        code: 'NGX',
        label: 'NGINX Ingress',
        sub: 'L7 Ingress (2규칙)',
        pill: 'SSE OFF · 60MB',
        pillTone: 'info',
        color: '#2563eb',
        online: (data.ingresses || []).length > 0,
        detail: {
          kind: 'Ingress Controller',
          title: 'jig-main-ingress + jig-sse-ingress',
          meta: '일반 HTTP(Max Body 60MB)와 실시간 SSE(/gis-monitor/api/stream, /make-image/api/ · proxy-buffering: off · 3600s) 분리 라우팅',
        },
      },
      {
        id: 'jig-portal',
        zone: 'k8s',
        x: 525,
        y: 134,
        code: 'WEB',
        label: 'jig-portal',
        sub: 'Portal · Gateway',
        pill: portalW?.healthy ? `${portalW.ready}/${portalW.desired} Ready` : 'OFF',
        pillTone: portalW?.healthy ? 'ok' : 'err',
        color: '#2563eb',
        online: Boolean(portalW?.healthy),
        workload: portalW,
        detail: {
          kind: 'Deployment',
          title: 'jig-portal (ClusterIP :18090)',
          meta: `${portalW?.rollingDetail || 'RollingUpdate'} · Req/Lim CPU ${portalW?.resources?.reqCpu}~${portalW?.resources?.limCpu}, RAM ${portalW?.resources?.reqMem}~${portalW?.resources?.limMem} · In-Cluster RBAC`,
          url: '/',
        },
      },
      {
        id: 'gis-monitor-app',
        zone: 'k8s',
        x: 525,
        y: 274,
        code: 'GIS',
        label: 'gis-monitor-app',
        sub: 'Spring Boot · SSE',
        pill: gisW?.healthy ? `${gisW.ready}/${gisW.desired} Ready` : 'OFF',
        pillTone: gisW?.healthy ? 'ok' : 'err',
        color: '#0d9488',
        online: Boolean(gisW?.healthy),
        workload: gisW,
        detail: {
          kind: 'Deployment',
          title: 'gis-monitor-app (ClusterIP :18095)',
          meta: `${gisW?.rollingDetail || 'RollingUpdate'} · Startup/Readiness/Liveness 3단 Probe · PostGIS 공간 쿼리 · VWorld 타일 프록시`,
          url: '/gis-monitor/',
        },
      },
      {
        id: 'qwen-image-studio-web',
        zone: 'k8s',
        x: 525,
        y: 414,
        code: 'IMG',
        label: 'qwen-image-web',
        sub: 'Image Studio · SSE',
        pill: imgW?.healthy ? `${imgW.ready}/${imgW.desired} Ready` : 'OFF',
        pillTone: imgW?.healthy ? 'ok' : 'err',
        color: '#d97706',
        online: Boolean(imgW?.healthy),
        workload: imgW,
        detail: {
          kind: 'Deployment',
          title: 'qwen-image-studio-web (ClusterIP :8787)',
          meta: `${imgW?.rollingDetail || 'RollingUpdate'} · RAM ${imgW?.resources?.reqMem}~${imgW?.resources?.limMem} · 호스트 CUDA GPU & Ollama 브릿지 연동`,
          url: '/make-image/',
        },
      },
      {
        id: 'gis-monitor-db',
        zone: 'k8s',
        x: 760,
        y: 274,
        code: 'DB',
        label: 'gis-monitor-db-0',
        sub: 'PostGIS 15 StatefulSet',
        pill: pvc0 ? `${pvc0.capacity} ${pvc0.phase}` : '2Gi Bound',
        pillTone: dbW?.healthy ? 'teal' : 'err',
        color: '#0d9488',
        online: Boolean(dbW?.healthy),
        workload: dbW,
        detail: {
          kind: 'StatefulSet + PVC',
          title: 'gis-monitor-db (Headless :5432)',
          meta: `PostgreSQL 15 / PostGIS 3.4 · 영속 PVC ${pvc0?.name || 'pgdata-gis-monitor-db-0'} (${pvc0?.capacity || '2Gi'} ${pvc0?.phase || 'Bound'}) · pg_isready Probe`,
        },
      },
      {
        id: 'virtual-ai',
        zone: 'hybrid',
        x: 1025,
        y: 134,
        code: 'AI9',
        label: 'Virtual AI (9)',
        sub: 'STT · TTS · Live2D · RAG',
        pill: vaiGrp ? `${vaiGrp.runningCount}/${vaiGrp.totalCount} Running` : 'OFF',
        pillTone: vaiGrp?.allRunning ? 'ok' : 'warn',
        color: '#7c3aed',
        online: Boolean(vaiGrp?.allRunning),
        detail: {
          kind: 'Hybrid Docker (9)',
          title: 'Virtual AI 호스트 마이크로서비스 (9개 컨테이너)',
          meta: 'host.docker.internal:18080 / :8000 / :15967 — pgvector 장기기억, STT/TTS 음성 파이프라인, Live2D 아바타',
          url: '/virtual-ai',
        },
      },
      {
        id: 'sd-server',
        zone: 'hybrid',
        x: 1025,
        y: 274,
        code: 'GPU',
        label: 'GPU sd-server',
        sub: 'RTX 4060 CUDA',
        pill: gpuGrp?.allRunning ? 'CUDA LIVE' : 'OFF',
        pillTone: gpuGrp?.allRunning ? 'ok' : 'err',
        color: '#7c3aed',
        online: Boolean(gpuGrp?.allRunning),
        detail: {
          kind: 'Hybrid CUDA Docker',
          title: 'qwen-image-sd-server (host.docker.internal:1234)',
          meta: 'RTX 4060 8GB VRAM CUDA 패스스루 전용 추론 서버 (GGUF Qwen-Image-2.1)',
        },
      },
      {
        id: 'ollama',
        zone: 'hybrid',
        x: 1025,
        y: 414,
        code: 'LLM',
        label: 'Host Ollama',
        sub: 'Local LLM Runtime',
        pill: c.ollamaOnline ? `${c.ollamaModelsCount || 0} Models` : 'OFF',
        pillTone: c.ollamaOnline ? 'ok' : 'err',
        color: '#7c3aed',
        online: Boolean(c.ollamaOnline),
        detail: {
          kind: 'Host Runtime',
          title: 'Host Ollama Server (host.docker.internal:11434)',
          meta: '로컬 LLM 추론 & 한글 프롬프트 컴파일러 · 추론 완료 시 VRAM 자동 해제(keep_alive: 0)',
        },
      },
    ],
    edges: [
      { from: 'cloudflare', to: 'ingress', type: 'http', label: 'HTTPS 443', lx: 178, ly: 262 },
      { from: 'ingress', to: 'jig-portal', type: 'http', label: '/ · /k8s-monitor', lx: 382, ly: 174 },
      { from: 'ingress', to: 'gis-monitor-app', type: 'sse', label: '/gis-monitor · SSE', lx: 398, ly: 262 },
      { from: 'ingress', to: 'qwen-image-studio-web', type: 'sse', label: '/make-image · SSE', lx: 382, ly: 374 },
      { from: 'gis-monitor-app', to: 'gis-monitor-db', type: 'db', label: 'CoreDNS :5432', lx: 642, ly: 262 },
      { from: 'jig-portal', to: 'virtual-ai', type: 'hybrid', label: 'host :18080', lx: 770, ly: 122 },
      { from: 'qwen-image-studio-web', to: 'sd-server', type: 'hybrid', label: 'CUDA :1234', lx: 775, ly: 344 },
      { from: 'qwen-image-studio-web', to: 'ollama', type: 'hybrid', label: 'Ollama :11434', lx: 775, ly: 428 },
    ],
  };
}

function renderTopology(data) {
  const svg = $('#topo-svg');
  const model = buildTopologyModel(data);
  const byId = new Map(model.nodes.map((n) => [n.id, n]));
  const isDark = getTheme() === 'dark';

  const zoneBgK8s = isDark ? 'rgba(59,130,246,0.07)' : '#f5f9ff';
  const zoneStrokeK8s = isDark ? 'rgba(59,130,246,0.35)' : '#bfdbfe';
  const zoneBgHyb = isDark ? 'rgba(139,92,246,0.07)' : '#faf7ff';
  const zoneStrokeHyb = isDark ? 'rgba(139,92,246,0.35)' : '#ddd6fe';
  const txtMain = isDark ? '#f1f5f9' : '#0f172a';
  const txtSub = isDark ? '#94a3b8' : '#64748b';
  const nodeFill = isDark ? '#151b23' : '#ffffff';
  const labelBg = isDark ? '#151b23' : '#ffffff';
  const labelBorder = isDark ? '#26303d' : '#e2e8f0';

  const isNodeVisible = (n) => {
    if (activeView === 'all') return true;
    if (activeView === 'k8s') return n.zone === 'edge' || n.zone === 'k8s';
    if (activeView === 'hybrid') return n.zone === 'hybrid' || n.id === 'jig-portal' || n.id === 'qwen-image-studio-web';
    return true;
  };

  const pillColors = {
    ok: { bg: isDark ? '#14532d' : '#dcfce7', fg: isDark ? '#86efac' : '#15803d' },
    info: { bg: isDark ? '#1e3a8a' : '#dbeafe', fg: isDark ? '#93c5fd' : '#1d4ed8' },
    teal: { bg: isDark ? '#134e4a' : '#ccfbf1', fg: isDark ? '#5eead4' : '#0f766e' },
    warn: { bg: isDark ? '#78350f' : '#fef3c7', fg: isDark ? '#fcd34d' : '#b45309' },
    err: { bg: isDark ? '#7f1d1d' : '#fee2e2', fg: isDark ? '#fca5a5' : '#dc2626' },
  };

  // Zone Boxes with Dedicated Header Band (Zero overlap with Row 1 pills at y=84!)
  const zonesSvg = `
    <rect x="206" y="14" width="654" height="482" rx="16" fill="${zoneBgK8s}" stroke="${zoneStrokeK8s}" stroke-width="1.5" />
    <line x1="206" y1="50" x2="860" y2="50" stroke="${zoneStrokeK8s}" stroke-width="1" opacity="0.7" />
    <text x="224" y="36" font-size="11.5" font-weight="800" fill="${isDark ? '#60a5fa' : '#2563eb'}">KUBERNETES CLUSTER · Namespace: jig-prod (Kustomize · RollingUpdate)</text>

    <rect x="892" y="14" width="268" height="482" rx="16" fill="${zoneBgHyb}" stroke="${zoneStrokeHyb}" stroke-width="1.5" stroke-dasharray="6 4" />
    <line x1="892" y1="50" x2="1160" y2="50" stroke="${zoneStrokeHyb}" stroke-width="1" opacity="0.7" />
    <text x="910" y="36" font-size="11.5" font-weight="800" fill="${isDark ? '#c4b5fd' : '#7c3aed'}">HYBRID HOST GPU · DOCKER</text>
  `;

  // Smooth Curved Edges with Clean Label Pill Backdrops (Zero line-on-text overlap!)
  const edgesSvg = model.edges
    .map((e) => {
      const a = byId.get(e.from);
      const b = byId.get(e.to);
      if (!a || !b) return '';
      const dim = !isNodeVisible(a) || !isNodeVisible(b);
      const dx = (b.x - a.x) * 0.44;
      const d = `M ${a.x + 29} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x - 29} ${b.y}`;
      const cls =
        e.type === 'sse'
          ? 'flow-sse'
          : e.type === 'hybrid'
            ? 'flow-hybrid'
            : e.type === 'db'
              ? 'flow-db'
              : 'flow-http-pulse';
      const lw = Math.max(66, e.label.length * 6.3 + 16);
      return `
        <g class="${dim ? 'flow-dimmed' : ''}">
          ${e.type === 'http' ? `<path d="${d}" class="flow-http" />` : ''}
          <path d="${d}" class="${cls}" />
          <rect x="${e.lx - lw / 2}" y="${e.ly - 10}" width="${lw}" height="18" rx="5" fill="${labelBg}" stroke="${labelBorder}" stroke-width="1" />
          <text x="${e.lx}" y="${e.ly + 2.5}" text-anchor="middle" font-size="9.8" font-weight="700" fill="${txtSub}">${esc(e.label)}</text>
        </g>`;
    })
    .join('');

  // Circular Icon Nodes + Top Status Pills
  const nodesSvg = model.nodes
    .map((n) => {
      const vis = isNodeVisible(n);
      const sel = selectedNodeId === n.id;
      const ringColor = n.online ? n.color : '#ef4444';
      const pc = pillColors[n.pillTone] || pillColors.ok;
      const pillW = Math.max(76, n.pill.length * 6.8 + 18);
      return `
        <g class="svg-node ${sel ? 'selected' : ''} ${vis ? '' : 'dimmed'}" data-node-id="${n.id}" transform="translate(${n.x}, ${n.y})">
          <rect x="${-pillW / 2}" y="-50" width="${pillW}" height="19" rx="9.5" fill="${pc.bg}" />
          <text x="0" y="-37" text-anchor="middle" font-size="10" font-weight="800" fill="${pc.fg}">${esc(n.pill)}</text>

          <circle r="27" fill="${nodeFill}" stroke="${ringColor}" stroke-width="3" class="node-ring" />
          <circle r="20" fill="${n.color}" opacity="0.12" />
          <text x="0" y="4" text-anchor="middle" font-size="12" font-weight="800" fill="${ringColor}">${esc(n.code)}</text>

          <circle cx="19" cy="-19" r="5" fill="${n.online ? '#22c55e' : '#ef4444'}" stroke="${nodeFill}" stroke-width="2" />

          <text x="0" y="42" text-anchor="middle" font-size="12" font-weight="800" fill="${txtMain}">${esc(n.label)}</text>
          <text x="0" y="56" text-anchor="middle" font-size="10.2" fill="${txtSub}">${esc(n.sub)}</text>
        </g>`;
    })
    .join('');

  svg.innerHTML = zonesSvg + edgesSvg + nodesSvg;

  svg.querySelectorAll('.svg-node').forEach((g) => {
    g.addEventListener('click', () => {
      selectedNodeId = g.dataset.nodeId;
      renderTopology(latestData);
    });
  });

  const active = byId.get(selectedNodeId) || model.nodes[0];
  const podText = active.workload?.pods?.length
    ? ` · Pod: ${active.workload.pods.map((p) => `${p.name} (${p.readyText}, Restarts ${p.restarts}, Uptime ${p.age})`).join(', ')}`
    : '';
  $('#node-inspector').innerHTML = `
    <div class="insp-main">
      <span class="insp-tag">${esc(active.detail.kind)}</span>
      <span class="insp-kv"><strong>${esc(active.detail.title)}</strong> — ${esc(active.detail.meta)}${esc(podText)}</span>
    </div>
    ${
      active.detail.url
        ? `<a href="${esc(active.detail.url)}" target="_blank" rel="noopener" class="insp-link">서비스 열기 ↗</a>`
        : '<span class="pill ok">Read-Only</span>'
    }
  `;
}

/* ==================== BOTTOM COMPACT TABBED TABLE (4 TABS) ==================== */
function renderBottomTable(data) {
  const wrap = $('#bottom-table-wrap');
  const countEl = $('#table-count');

  if (activeBottomTab === 'events') {
    const evs = data.events || [];
    countEl.textContent = `최근 ${evs.length}건`;
    wrap.innerHTML = `
      <table class="noc-table">
        <thead>
          <tr><th>발생 경과</th><th>사유 (Reason)</th><th>대상 오브젝트</th><th>원본 이벤트 메시지</th><th>운영 해설</th></tr>
        </thead>
        <tbody>
          ${
            evs.length
              ? evs
                  .map(
                    (e) => `
              <tr>
                <td class="mono">${esc(e.age)} 전</td>
                <td><span class="pill ${e.type === 'Warning' ? 'warn' : 'ok'}">${esc(e.reason)}</span></td>
                <td class="mono"><strong>${esc(e.object)}</strong></td>
                <td>${esc(e.message)}</td>
                <td>${esc(EVENT_KO[e.reason] || '클러스터 상태 변화 이벤트')}</td>
              </tr>`,
                  )
                  .join('')
              : '<tr><td colspan="5" style="text-align:center;padding:18px;color:var(--muted);">최근 이벤트가 없습니다.</td></tr>'
          }
        </tbody>
      </table>`;
  } else if (activeBottomTab === 'workloads') {
    const ws = data.workloads || [];
    countEl.textContent = `총 ${ws.length}개 워크로드`;
    wrap.innerHTML = `
      <table class="noc-table">
        <thead>
          <tr><th>워크로드</th><th>Kind</th><th>Ready</th><th>Restarts</th><th>배포 전략</th><th>CPU / RAM (Req~Lim)</th><th>Health Probe</th><th>Pod · Uptime</th></tr>
        </thead>
        <tbody>
          ${ws
            .map((w) => {
              const restarts = (w.pods || []).reduce((a, p) => a + (p.restarts || 0), 0);
              const probeKinds = ['startup', 'readiness', 'liveness'].filter((k) => w.probes?.[k]).join(' · ') || '-';
              return `
              <tr>
                <td><strong>${esc(w.name)}</strong><div style="font-size:0.72rem;color:var(--muted);">${esc(w.label)}</div></td>
                <td><span class="pill ${w.kind === 'statefulset' ? 'teal' : 'info'}">${w.kind === 'statefulset' ? 'StatefulSet' : 'Deployment'}</span></td>
                <td><span class="pill ${w.healthy ? 'ok' : 'warn'}">${w.ready}/${w.desired} Ready</span></td>
                <td class="mono" style="color:${restarts > 0 ? 'var(--amber)' : 'var(--green)'};font-weight:700;">${restarts}회</td>
                <td class="mono">${esc(w.rollingDetail)}</td>
                <td class="mono">${esc(w.resources?.reqCpu)}~${esc(w.resources?.limCpu)} / ${esc(w.resources?.reqMem)}~${esc(w.resources?.limMem)}</td>
                <td class="mono">${esc(probeKinds)}</td>
                <td class="mono">${(w.pods || []).map((p) => `${esc(p.name)} (${esc(p.age)})`).join('<br>') || '-'}</td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>`;
  } else if (activeBottomTab === 'ingress') {
    const svcByName = new Map((data.services || []).map((s) => [s.name, s]));
    const rows = [];
    for (const ing of data.ingresses || []) {
      for (const p of ing.paths || []) {
        const svcName = String(p.service || '').split(':')[0];
        const svc = svcByName.get(svcName);
        rows.push({
          ingress: ing.name,
          bufferingOff: ing.bufferingOff,
          path: p.path,
          pathType: p.pathType,
          service: p.service,
          dns: svc?.dns || '-',
          policy: ing.bufferingOff ? 'proxy-buffering: off · timeout 3600s (SSE)' : `proxy-body-size: ${ing.bodySize} · timeout 300s`,
        });
      }
    }
    countEl.textContent = `총 ${rows.length}개 라우팅 규칙`;
    wrap.innerHTML = `
      <table class="noc-table">
        <thead>
          <tr><th>Ingress 리소스</th><th>Path (Match)</th><th>Target Service</th><th>클러스터 CoreDNS</th><th>프록시 정책</th></tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r) => `
            <tr>
              <td><span class="pill ${r.bufferingOff ? 'teal' : 'info'}">${esc(r.ingress)}</span></td>
              <td class="mono"><strong>${esc(r.path)}</strong> <span style="color:var(--muted);">(${esc(r.pathType)})</span></td>
              <td class="mono">${esc(r.service)}</td>
              <td class="mono">${esc(r.dns)}</td>
              <td class="mono">${esc(r.policy)}</td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>`;
  } else {
    const rows = [];
    for (const g of data.hybridGroups || []) {
      for (const c of g.containers || []) {
        rows.push({ group: g.id === 'gpu-inference' ? 'GPU 추론' : 'Virtual AI', ...c });
      }
    }
    countEl.textContent = `호스트 Docker ${rows.length}개 컨테이너`;
    wrap.innerHTML = `
      <table class="noc-table">
        <thead>
          <tr><th>구분</th><th>컨테이너명</th><th>역할</th><th>호스트 바인딩</th><th>상태</th></tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r) => `
            <tr>
              <td><span class="pill ${r.group === 'GPU 추론' ? 'warn' : 'info'}">${esc(r.group)}</span></td>
              <td class="mono"><strong>${esc(r.name)}</strong></td>
              <td>${esc(r.role)}</td>
              <td class="mono">host.docker.internal:${esc(r.port)}</td>
              <td><span class="pill ${r.running ? 'ok' : 'err'}">${esc(r.state || (r.running ? 'running' : 'stopped'))}</span></td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>`;
  }
}

/* ==================== RIGHT INVENTORY SIDEBAR (SRE SUMMARY) ==================== */
function renderSidebar(data) {
  const ws = data.workloads || [];
  const svcs = data.services || [];
  const pvcs = data.pvcs || [];
  const hGroups = data.hybridGroups || [];
  const c = data.cluster || {};
  const q = computeClusterQuota(data);

  const wRows = ws
    .map(
      (w) => `
    <div class="inv-row clickable" data-pick="${esc(w.name)}">
      <div class="inv-left">
        <span class="inv-dot" style="background:${w.kind === 'statefulset' ? '#0d9488' : '#2563eb'}">${w.kind === 'statefulset' ? 'S' : 'D'}</span>
        <span class="inv-name">${esc(w.name)}</span>
      </div>
      <span class="inv-stat ${w.healthy ? 'on' : 'off'}">${w.ready}/${w.desired} Ready</span>
    </div>`,
    )
    .join('');

  const quotaRows = `
    <div class="inv-row"><span class="inv-name">CPU Requests / Limits</span><span class="inv-stat muted">${q.reqCpu} / ${q.limCpu} Core</span></div>
    <div class="inv-row"><span class="inv-name">RAM Requests / Limits</span><span class="inv-stat muted">${q.reqMemGi} / ${q.limMemGi} Gi</span></div>
    <div class="inv-row"><span class="inv-name">누적 Pod Restarts</span><span class="inv-stat ${q.totalRestarts > 0 ? 'muted' : 'on'}">${q.totalRestarts}회</span></div>
  `;

  const netRows = `
    <div class="inv-row clickable" data-pick="ingress">
      <div class="inv-left"><span class="inv-dot" style="background:#2563eb">I</span><span class="inv-name">NGINX Ingress</span></div>
      <span class="inv-stat on">${(data.ingresses || []).length}개 활성</span>
    </div>
    <div class="inv-row">
      <div class="inv-left"><span class="inv-dot" style="background:#0d9488">C</span><span class="inv-name">ClusterIP / Headless</span></div>
      <span class="inv-stat muted">${svcs.length}개</span>
    </div>
    ${pvcs
      .map(
        (v) => `
      <div class="inv-row clickable" data-pick="gis-monitor-db">
        <div class="inv-left"><span class="inv-dot" style="background:#0d9488">V</span><span class="inv-name">${esc(v.name)}</span></div>
        <span class="inv-stat on">${esc(v.capacity)} ${esc(v.phase)}</span>
      </div>`,
      )
      .join('')}
  `;

  const hybridRows = [
    ...hGroups.map(
      (g) => `
      <div class="inv-row clickable" data-pick="${g.id === 'gpu-inference' ? 'sd-server' : 'virtual-ai'}">
        <div class="inv-left">
          <span class="inv-dot" style="background:#7c3aed">${g.id === 'gpu-inference' ? 'G' : 'V'}</span>
          <span class="inv-name">${g.id === 'gpu-inference' ? 'GPU sd-server' : 'Virtual AI (9)'}</span>
        </div>
        <span class="inv-stat ${g.allRunning ? 'on' : 'off'}">${g.runningCount}/${g.totalCount} Up</span>
      </div>`,
    ),
    `<div class="inv-row clickable" data-pick="ollama">
      <div class="inv-left"><span class="inv-dot" style="background:#7c3aed">O</span><span class="inv-name">Host Ollama LLM</span></div>
      <span class="inv-stat ${c.ollamaOnline ? 'on' : 'off'}">${c.ollamaOnline ? `${c.ollamaModelsCount} Models` : 'OFF'}</span>
    </div>`,
  ].join('');

  const specRows = `
    <div class="inv-row"><span class="inv-name">배포 전략</span><span class="inv-stat muted">maxUnavailable: 0</span></div>
    <div class="inv-row"><span class="inv-name">SSE 스트리밍</span><span class="inv-stat on">Buffering OFF</span></div>
    <div class="inv-row"><span class="inv-name">권한 모델</span><span class="inv-stat muted">RBAC Read-Only</span></div>
    <div class="inv-row"><span class="inv-name">외부 TLS 종단</span><span class="inv-stat on">Cloudflare Tunnel</span></div>
  `;

  $('#noc-sidebar').innerHTML = `
    <div class="inv-card">
      <div class="inv-head"><h3>워크로드 가용성</h3><span class="inv-total">${c.readyWorkloads || 0}/${ws.length} Ready</span></div>
      <div class="inv-list">${wRows}</div>
    </div>
    <div class="inv-card">
      <div class="inv-head"><h3>리소스 할당 합계</h3><span class="inv-total">Quota</span></div>
      <div class="inv-list">${quotaRows}</div>
    </div>
    <div class="inv-card">
      <div class="inv-head"><h3>네트워크 · 스토리지</h3><span class="inv-total">jig-prod</span></div>
      <div class="inv-list">${netRows}</div>
    </div>
    <div class="inv-card">
      <div class="inv-head"><h3>하이브리드 호스트</h3><span class="inv-total">${c.hybridRunning || 0}/${c.hybridTotal || 0} Up</span></div>
      <div class="inv-list">${hybridRows}</div>
    </div>
    <div class="inv-card">
      <div class="inv-head"><h3>SRE 운영 정책</h3><span class="inv-total">Kustomize</span></div>
      <div class="inv-list">${specRows}</div>
    </div>
  `;

  $('#noc-sidebar').querySelectorAll('[data-pick]').forEach((el) => {
    el.addEventListener('click', () => {
      selectedNodeId = el.dataset.pick;
      renderTopology(latestData);
    });
  });
}

function renderAll(data) {
  latestData = data;
  $('#updated-meta').textContent = `${new Date(data.updatedAt).toLocaleTimeString('ko-KR')}${pollPaused ? ' (일시정지)' : ''}`;
  renderKPI(data);
  renderTopology(data);
  renderBottomTable(data);
  renderSidebar(data);
}

async function fetchStatus() {
  try {
    const res = await fetch('/portal/api/k8s-monitor', { cache: 'no-store' });
    const data = await res.json();
    if (!data.ok) throw new Error('API error');
    renderAll(data);
  } catch (err) {
    $('#updated-meta').textContent = `오류: ${err.message}`;
  }
}

syncThemeUI();
$('#btn-theme').addEventListener('click', toggleTheme);
$('#btn-refresh').addEventListener('click', fetchStatus);
$('#btn-toggle-poll').addEventListener('click', (e) => {
  pollPaused = !pollPaused;
  e.currentTarget.textContent = pollPaused ? '▶' : '❚❚';
  e.currentTarget.classList.toggle('paused', pollPaused);
  if (latestData) renderAll(latestData);
});

$$('.topo-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeView = btn.dataset.view;
    $$('.topo-tab').forEach((b) => b.classList.toggle('active', b === btn));
    if (latestData) renderTopology(latestData);
  });
});

$$('.btab').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeBottomTab = btn.dataset.btab;
    $$('.btab').forEach((b) => b.classList.toggle('active', b === btn));
    if (latestData) renderBottomTable(latestData);
  });
});

fetchStatus();
setInterval(() => {
  if (!pollPaused) fetchStatus();
}, 10000);

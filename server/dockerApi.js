import http from 'node:http';

const DOCKER_SOCKET = process.env.DOCKER_SOCKET || '/var/run/docker.sock';

export const MANAGED_GROUPS = [
  {
    id: 'ai-trading',
    name: 'AI 자동매매 플랫폼 ATP (호스트 Docker 4개 컨테이너)',
    description: '업비트 암호화폐 · 국내 주식(KIS) 멀티마켓 자율 학습형 AI 자동매매 · TimescaleDB · Redis · 과거 데이터 시장 재현',
    url: '/ATP/',
    containers: [
      { name: 'atp-db', role: 'TimescaleDB (PostgreSQL 16)', port: '5432' },
      { name: 'atp-redis', role: 'Redis 7 캐시·Rate Limit', port: '6379' },
      { name: 'atp-backend', role: 'FastAPI AI·ML/RL 트레이딩 백엔드', port: '18301' },
      { name: 'atp-web', role: 'React/Nginx 웹 대시보드 (/ATP)', port: '18300' },
    ],
  },
  {
    id: 'gpu-inference',
    name: 'GPU 추론 서버 (호스트 CUDA Docker)',
    description: 'RTX 4060 8GB VRAM CUDA 패스스루 전용 컨테이너 · K8s 이미지 스튜디오와 하이브리드 연동',
    url: '/make-image/',
    containers: [
      { name: 'qwen-image-sd-server', role: 'CUDA GPU 추론 서버 (sd-server)', port: '1234' },
    ],
  },
  {
    id: 'virtual-ai',
    name: 'Virtual AI 채팅 서비스 (호스트 Docker 8개 컨테이너)',
    description: 'Live2D 아바타 · 실시간 STT/TTS 음성 · 장기기억 RAG 백엔드 · PostgreSQL(pgvector)',
    url: '/virtual-ai',
    containers: [
      { name: 'virtual-ai-postgres', role: 'PostgreSQL + pgvector DB', port: '5432' },
      { name: 'virtual-ai-backend', role: '채팅 코어 백엔드 API', port: '8000' },
      { name: 'virtual-ai-backend-admin-memory-step432', role: '메모리 · 어드민 API', port: '18105' },
      { name: 'virtual-ai-stt-428-r1', role: 'STT 음성인식 API', port: '18081' },
      { name: 'virtual-ai-stt-small-451', role: 'STT 경량 API', port: '18083' },
      { name: 'virtual-ai-tts-437', role: 'TTS 음성합성 API', port: '18082' },
      { name: 'virtual-ai-live2d-web', role: 'Live2D 아바타 뷰어', port: '15967' },
      { name: 'virtual-ai-web', role: 'Virtual AI 웹 프론트엔드', port: '18080' },
    ],
  },
];

const ALLOWED_CONTAINERS = new Set(
  MANAGED_GROUPS.flatMap((g) => (g.readOnly ? [] : g.containers.map((c) => c.name))),
);
const ALL_INSPECTABLE = new Set(MANAGED_GROUPS.flatMap((g) => g.containers.map((c) => c.name)));

function dockerRequest(path, method = 'GET', timeoutMs = 45000) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        socketPath: DOCKER_SOCKET,
        path,
        method,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          resolve({ status: res.statusCode || 500, headers: res.headers, buffer: buf, text: buf.toString('utf8') });
        });
      },
    );
    req.on('timeout', () => {
      req.destroy(new Error(`Docker API timeout (${method} ${path})`));
    });
    req.on('error', (err) => reject(err));
    req.end();
  });
}

function stripDockerLogHeaders(buf) {
  if (!buf || buf.length === 0) return '';
  // Docker multiplexed stream: [type(1)][0][0][0][size(4)][payload(size)]
  const out = [];
  let offset = 0;
  let validMultiplex = false;
  while (offset + 8 <= buf.length) {
    const streamType = buf[offset];
    if ((streamType === 1 || streamType === 2) && buf[offset + 1] === 0 && buf[offset + 2] === 0 && buf[offset + 3] === 0) {
      const size = buf.readUInt32BE(offset + 4);
      if (offset + 8 + size <= buf.length) {
        validMultiplex = true;
        out.push(buf.subarray(offset + 8, offset + 8 + size).toString('utf8'));
        offset += 8 + size;
        continue;
      }
    }
    break;
  }
  return validMultiplex ? out.join('') : buf.toString('utf8');
}

export async function listManagedGroupsStatus() {
  let allDocker = [];
  let dockerOnline = true;
  let dockerError = null;
  try {
    const res = await dockerRequest('/containers/json?all=true', 'GET', 8000);
    if (res.status >= 200 && res.status < 300) {
      allDocker = JSON.parse(res.text);
    } else {
      dockerOnline = false;
      dockerError = `HTTP ${res.status}: ${res.text.slice(0, 160)}`;
    }
  } catch (err) {
    dockerOnline = false;
    dockerError = err.message;
  }

  const byName = new Map();
  for (const c of allDocker) {
    for (const rawName of c.Names || []) {
      const clean = rawName.replace(/^\//, '');
      byName.set(clean, c);
    }
  }

  const groups = MANAGED_GROUPS.map((group) => {
    const containers = group.containers.map((spec) => {
      const info = byName.get(spec.name);
      return {
        ...spec,
        exists: Boolean(info),
        state: info?.State || 'missing',
        statusText: info?.Status || '미생성',
        image: info?.Image || '-',
        running: info?.State === 'running',
        readOnly: Boolean(group.readOnly),
      };
    });
    const runningCount = containers.filter((c) => c.running).length;
    return {
      id: group.id,
      name: group.name,
      description: group.description,
      url: group.url,
      readOnly: Boolean(group.readOnly),
      runningCount,
      totalCount: containers.length,
      allRunning: runningCount === containers.length && containers.length > 0,
      anyRunning: runningCount > 0,
      containers,
    };
  });

  return { dockerOnline, dockerError, groups };
}

export async function controlContainer(name, action) {
  if (!ALLOWED_CONTAINERS.has(name)) {
    throw new Error(`제어가 허용되지 않은 컨테이너입니다: ${name}`);
  }
  if (!['start', 'stop', 'restart'].includes(action)) {
    throw new Error(`지원하지 않는 작업입니다: ${action}`);
  }
  const suffix = action === 'stop' ? '?t=20' : action === 'restart' ? '?t=20' : '';
  const res = await dockerRequest(`/containers/${encodeURIComponent(name)}/${action}${suffix}`, 'POST', 60000);
  // 204 = success, 304 = already started/stopped
  if (res.status === 204 || res.status === 304) {
    return { ok: true, name, action, status: res.status };
  }
  throw new Error(`컨테이너 ${name} ${action} 실패 (HTTP ${res.status}): ${res.text.slice(0, 200)}`);
}

export async function controlGroup(groupId, action) {
  if (!['start', 'stop', 'restart'].includes(action)) {
    throw new Error(`지원하지 않는 작업입니다: ${action}`);
  }
  const targetGroups =
    groupId === 'all'
      ? MANAGED_GROUPS.filter((g) => !g.readOnly)
      : MANAGED_GROUPS.filter((g) => g.id === groupId && !g.readOnly);

  if (!targetGroups.length) {
    throw new Error(`알 수 없는 서비스 그룹입니다: ${groupId}`);
  }

  const orderedNames = targetGroups.flatMap((g) => g.containers.map((c) => c.name));
  const sequence = action === 'stop' ? [...orderedNames].reverse() : orderedNames;
  const results = [];

  for (const name of sequence) {
    try {
      const r = await controlContainer(name, action);
      results.push({ name, ok: true, status: r.status });
      // Brief pause after PostgreSQL start so backends connect cleanly
      if ((name === 'virtual-ai-postgres' || name === 'gis-monitor-db') && (action === 'start' || action === 'restart')) {
        await new Promise((res) => setTimeout(res, 2500));
      }
    } catch (err) {
      results.push({ name, ok: false, error: err.message });
    }
  }
  return results;
}

export async function getContainerLogs(name, tail = 80) {
  if (!ALL_INSPECTABLE.has(name)) {
    throw new Error(`조회할 수 없는 컨테이너입니다: ${name}`);
  }
  const safeTail = Math.max(10, Math.min(300, Number(tail) || 80));
  const res = await dockerRequest(
    `/containers/${encodeURIComponent(name)}/logs?stdout=true&stderr=true&tail=${safeTail}`,
    'GET',
    10000,
  );
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`로그 조회 실패 (${res.status}): ${res.text.slice(0, 160)}`);
  }
  return stripDockerLogHeaders(res.buffer);
}

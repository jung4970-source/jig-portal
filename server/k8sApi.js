import fs from 'node:fs';
import https from 'node:https';

const SA_DIR = '/var/run/secrets/kubernetes.io/serviceaccount';
const TOKEN_PATH = `${SA_DIR}/token`;
const CA_PATH = `${SA_DIR}/ca.crt`;
const NS_PATH = `${SA_DIR}/namespace`;

const K8S_HOST = process.env.KUBERNETES_SERVICE_HOST || '';
const K8S_PORT = Number(process.env.KUBERNETES_SERVICE_PORT || 443);

export const MANAGED_WORKLOADS = [
  {
    kind: 'deployment',
    plural: 'deployments',
    name: 'jig-portal',
    label: 'JIG 통합 포털 & 관리자',
    role: '포트폴리오 메인 · 통합 어드민 · Virtual AI 프록시',
    url: '/',
    port: '18090',
    minReplicas: 1,
    maxReplicas: 3,
    allowStop: false,
    allowSelfHealTest: false,
  },
  {
    kind: 'deployment',
    plural: 'deployments',
    name: 'gis-monitor-app',
    label: 'GeoPulse GIS 실시간 관제 앱',
    role: 'Java 11 · Spring Boot 2.7 · OpenLayers · VWorld 프록시 · SSE',
    url: '/gis-monitor/',
    port: '18095',
    minReplicas: 0,
    maxReplicas: 3,
    allowStop: true,
    allowSelfHealTest: true,
  },
  {
    kind: 'statefulset',
    plural: 'statefulsets',
    name: 'gis-monitor-db',
    label: 'GeoPulse PostGIS 15 DB',
    role: 'StatefulSet · PostgreSQL 15 + PostGIS 3.4 · 2Gi PVC 영속 볼륨',
    url: '/gis-monitor/',
    port: '5432',
    minReplicas: 0,
    maxReplicas: 1,
    allowStop: true,
    allowSelfHealTest: false,
  },
  {
    kind: 'deployment',
    plural: 'deployments',
    name: 'qwen-image-studio-web',
    label: 'Qwen-Image 2.1 웹 스튜디오',
    role: 'Node.js 웹 스튜디오 · 호스트 GPU(sd-server) & Ollama 하이브리드 연동',
    url: '/make-image/',
    port: '8787',
    minReplicas: 0,
    maxReplicas: 3,
    allowStop: true,
    allowSelfHealTest: true,
  },
];

const SELF_HEAL_ALLOWED_APPS = new Set(['qwen-image-studio-web', 'gis-monitor-app']);

function getInClusterConfig() {
  if (!K8S_HOST || !fs.existsSync(TOKEN_PATH)) {
    return null;
  }
  const token = fs.readFileSync(TOKEN_PATH, 'utf8').trim();
  const ca = fs.existsSync(CA_PATH) ? fs.readFileSync(CA_PATH) : undefined;
  const namespace = fs.existsSync(NS_PATH) ? fs.readFileSync(NS_PATH, 'utf8').trim() : 'jig-prod';
  return { host: K8S_HOST, port: K8S_PORT, token, ca, namespace };
}

function k8sRequest(apiPath, { method = 'GET', body = null, contentType = 'application/json', timeoutMs = 10000 } = {}) {
  const cfg = getInClusterConfig();
  if (!cfg) {
    return Promise.reject(new Error('Kubernetes 클러스터 내부 실행 환경이 아닙니다.'));
  }

  return new Promise((resolve, reject) => {
    const payload = body != null ? (typeof body === 'string' ? body : JSON.stringify(body)) : null;
    const headers = {
      Authorization: `Bearer ${cfg.token}`,
      Accept: 'application/json',
    };
    if (payload != null) {
      headers['Content-Type'] = contentType;
      headers['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = https.request(
      {
        hostname: cfg.host,
        port: cfg.port,
        path: apiPath,
        method,
        ca: cfg.ca,
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({ status: res.statusCode || 500, text });
        });
      },
    );

    req.on('timeout', () => req.destroy(new Error(`Kubernetes API timeout (${method} ${apiPath})`)));
    req.on('error', reject);
    if (payload != null) req.write(payload);
    req.end();
  });
}

async function k8sJson(apiPath, opts = {}) {
  const res = await k8sRequest(apiPath, opts);
  let data = null;
  try {
    data = JSON.parse(res.text);
  } catch {
    data = null;
  }
  if (res.status < 200 || res.status >= 300) {
    const msg = data?.message || res.text.slice(0, 180) || `HTTP ${res.status}`;
    throw new Error(`K8s API 오류 (${res.status}): ${msg}`);
  }
  return data;
}

function formatAge(iso) {
  if (!iso) return '-';
  const sec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 60) return `${sec}초`;
  if (sec < 3600) return `${Math.floor(sec / 60)}분`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}시간 ${Math.floor((sec % 3600) / 60)}분`;
  return `${Math.floor(sec / 86400)}일 ${Math.floor((sec % 86400) / 3600)}시간`;
}

function summarizeProbe(p) {
  if (!p) return null;
  if (p.httpGet) return `HTTP GET ${p.httpGet.path}:${p.httpGet.port} (주기 ${p.periodSeconds || 10}s)`;
  if (p.exec) return `EXEC ${(p.exec.command || []).join(' ')} (주기 ${p.periodSeconds || 10}s)`;
  if (p.tcpSocket) return `TCP :${p.tcpSocket.port}`;
  return '설정됨';
}

export async function getK8sClusterStatus() {
  const cfg = getInClusterConfig();
  if (!cfg) {
    return {
      k8sOnline: false,
      k8sError: 'Kubernetes ServiceAccount 토큰이 감지되지 않았습니다 (Docker 단독 실행 모드).',
      namespace: 'jig-prod',
      workloads: [],
      pods: [],
      services: [],
      ingresses: [],
      pvcs: [],
      configMaps: [],
      events: [],
    };
  }

  const ns = cfg.namespace;
  try {
    const [depList, stsList, podList, svcList, ingList, pvcList, cmList, evtList] = await Promise.all([
      k8sJson(`/apis/apps/v1/namespaces/${ns}/deployments`),
      k8sJson(`/apis/apps/v1/namespaces/${ns}/statefulsets`),
      k8sJson(`/api/v1/namespaces/${ns}/pods`),
      k8sJson(`/api/v1/namespaces/${ns}/services`).catch(() => ({ items: [] })),
      k8sJson(`/apis/networking.k8s.io/v1/namespaces/${ns}/ingresses`).catch(() => ({ items: [] })),
      k8sJson(`/api/v1/namespaces/${ns}/persistentvolumeclaims`).catch(() => ({ items: [] })),
      k8sJson(`/api/v1/namespaces/${ns}/configmaps`).catch(() => ({ items: [] })),
      k8sJson(`/api/v1/namespaces/${ns}/events`).catch(() => ({ items: [] })),
    ]);

    const depByName = new Map((depList.items || []).map((d) => [d.metadata?.name, d]));
    const stsByName = new Map((stsList.items || []).map((s) => [s.metadata?.name, s]));
    const rawPods = podList.items || [];

    const pods = rawPods.map((p) => {
      const cStatuses = p.status?.containerStatuses || [];
      const readyCount = cStatuses.filter((c) => c.ready).length;
      const totalCount = cStatuses.length || (p.spec?.containers || []).length;
      const restarts = cStatuses.reduce((acc, c) => acc + (c.restartCount || 0), 0);
      const deleting = Boolean(p.metadata?.deletionTimestamp);
      const app = p.metadata?.labels?.app || '';
      return {
        name: p.metadata?.name || '',
        app,
        phase: deleting ? 'Terminating' : p.status?.phase || 'Unknown',
        ready: !deleting && readyCount === totalCount && totalCount > 0,
        readyText: `${readyCount}/${totalCount}`,
        restarts,
        podIP: p.status?.podIP || '-',
        nodeName: p.spec?.nodeName || '-',
        age: formatAge(p.metadata?.creationTimestamp),
        createdAt: p.metadata?.creationTimestamp || null,
        canSelfHealDelete: SELF_HEAL_ALLOWED_APPS.has(app) && !deleting,
      };
    });

    const workloads = MANAGED_WORKLOADS.map((spec) => {
      const obj = spec.kind === 'deployment' ? depByName.get(spec.name) : stsByName.get(spec.name);
      const desired = obj?.spec?.replicas ?? 0;
      const ready = obj?.status?.readyReplicas ?? 0;
      const updated = obj?.status?.updatedReplicas ?? 0;
      const c0 = obj?.spec?.template?.spec?.containers?.[0] || {};
      const image = c0.image || '-';
      const restartedAt = obj?.spec?.template?.metadata?.annotations?.['kubectl.kubernetes.io/restartedAt'] || null;
      const wPods = pods.filter((p) => p.app === spec.name);
      const strategy =
        spec.kind === 'deployment'
          ? obj?.spec?.strategy?.type || 'RollingUpdate'
          : obj?.spec?.updateStrategy?.type || 'RollingUpdate';
      const rollingDetail =
        spec.kind === 'deployment' && obj?.spec?.strategy?.rollingUpdate
          ? `maxUnavailable=${obj.spec.strategy.rollingUpdate.maxUnavailable}, maxSurge=${obj.spec.strategy.rollingUpdate.maxSurge}`
          : spec.kind === 'statefulset'
            ? 'OrderedReady (고정 이름·볼륨 유지)'
            : strategy;

      const envSummary = (c0.env || []).map((e) => {
        if (e.valueFrom?.secretKeyRef) return `${e.name} ← Secret(${e.valueFrom.secretKeyRef.name})`;
        if (e.valueFrom?.configMapKeyRef) return `${e.name} ← ConfigMap(${e.valueFrom.configMapKeyRef.name})`;
        return `${e.name}=${e.value ?? ''}`;
      });

      const volumes = (obj?.spec?.template?.spec?.volumes || []).map((v) => {
        if (v.hostPath) return `${v.name} (hostPath: ${v.hostPath.path})`;
        if (v.persistentVolumeClaim) return `${v.name} (PVC: ${v.persistentVolumeClaim.claimName})`;
        return v.name;
      });
      if (spec.kind === 'statefulset') {
        for (const vct of obj?.spec?.volumeClaimTemplates || []) {
          volumes.push(`${vct.metadata?.name} (PVC Template: ${vct.spec?.resources?.requests?.storage || '-'})`);
        }
      }

      return {
        ...spec,
        exists: Boolean(obj),
        desired,
        ready,
        updated,
        healthy: Boolean(obj) && desired > 0 && ready >= desired,
        stopped: Boolean(obj) && desired === 0 && wPods.length === 0,
        rolling: Boolean(obj) && desired > 0 && (ready < desired || wPods.some((p) => p.phase === 'Terminating')),
        image,
        imagePullPolicy: c0.imagePullPolicy || 'IfNotPresent',
        strategy,
        rollingDetail,
        restartedAt,
        resources: {
          reqCpu: c0.resources?.requests?.cpu || '-',
          reqMem: c0.resources?.requests?.memory || '-',
          limCpu: c0.resources?.limits?.cpu || '-',
          limMem: c0.resources?.limits?.memory || '-',
        },
        probes: {
          startup: summarizeProbe(c0.startupProbe),
          readiness: summarizeProbe(c0.readinessProbe),
          liveness: summarizeProbe(c0.livenessProbe),
        },
        envSummary,
        volumes,
        pods: wPods,
      };
    });

    const services = (svcList.items || []).map((s) => ({
      name: s.metadata?.name || '',
      type: s.spec?.clusterIP === 'None' ? 'Headless (StatefulSet용)' : s.spec?.type || 'ClusterIP',
      clusterIP: s.spec?.clusterIP || '-',
      dns: `${s.metadata?.name}.${ns}.svc.cluster.local`,
      ports: (s.spec?.ports || []).map((p) => `${p.port}→${p.targetPort}`).join(', '),
      selector: Object.entries(s.spec?.selector || {})
        .map(([k, v]) => `${k}=${v}`)
        .join(', '),
    }));

    const ingresses = (ingList.items || []).map((ing) => {
      const ann = ing.metadata?.annotations || {};
      const paths = [];
      for (const rule of ing.spec?.rules || []) {
        if (!rule.host && (ing.spec?.rules || []).some((r) => r.host)) continue;
        for (const p of rule.http?.paths || []) {
          paths.push({
            host: rule.host || '*',
            path: p.path,
            pathType: p.pathType,
            service: `${p.backend?.service?.name}:${p.backend?.service?.port?.number}`,
          });
        }
      }
      return {
        name: ing.metadata?.name || '',
        className: ing.spec?.ingressClassName || 'nginx',
        bufferingOff: ann['nginx.ingress.kubernetes.io/proxy-buffering'] === 'off',
        readTimeout: ann['nginx.ingress.kubernetes.io/proxy-read-timeout'] || '60',
        bodySize: ann['nginx.ingress.kubernetes.io/proxy-body-size'] || '1m',
        paths,
      };
    });

    const pvcs = (pvcList.items || []).map((pvc) => ({
      name: pvc.metadata?.name || '',
      phase: pvc.status?.phase || 'Unknown',
      capacity: pvc.status?.capacity?.storage || pvc.spec?.resources?.requests?.storage || '-',
      storageClass: pvc.spec?.storageClassName || 'hostpath',
      accessModes: (pvc.spec?.accessModes || []).join(', '),
    }));

    const configMaps = (cmList.items || [])
      .filter((cm) => cm.metadata?.name !== 'kube-root-ca.crt')
      .map((cm) => ({
        name: cm.metadata?.name || '',
        data: cm.data || {},
      }));

    const events = (evtList.items || [])
      .map((e) => {
        const ts = e.lastTimestamp || e.eventTime || e.metadata?.creationTimestamp || '';
        return {
          type: e.type || 'Normal',
          reason: e.reason || '',
          object: `${e.involvedObject?.kind || ''}/${e.involvedObject?.name || ''}`,
          message: e.message || '',
          count: e.count || 1,
          timestamp: ts,
          age: formatAge(ts),
        };
      })
      .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime())
      .slice(0, 25);

    return {
      k8sOnline: true,
      k8sError: null,
      namespace: ns,
      readyWorkloads: workloads.filter((w) => w.healthy).length,
      totalWorkloads: workloads.length,
      workloads,
      pods,
      services,
      ingresses,
      pvcs,
      configMaps,
      events,
    };
  } catch (err) {
    return {
      k8sOnline: false,
      k8sError: err.message,
      namespace: ns,
      workloads: [],
      pods: [],
      services: [],
      ingresses: [],
      pvcs: [],
      configMaps: [],
      events: [],
    };
  }
}

function findManagedWorkload(kind, name) {
  const k = String(kind || '').toLowerCase();
  const target = MANAGED_WORKLOADS.find((w) => w.kind === k && w.name === name);
  if (!target) {
    throw new Error(`제어가 허용되지 않은 K8s 워크로드입니다: ${kind}/${name}`);
  }
  return target;
}

export async function rolloutRestartWorkload(kind, name) {
  const cfg = getInClusterConfig();
  if (!cfg) throw new Error('Kubernetes 클러스터 내부에서만 사용할 수 있습니다.');
  const target = findManagedWorkload(kind, name);
  const now = new Date().toISOString();
  const patch = {
    spec: {
      template: {
        metadata: {
          annotations: {
            'kubectl.kubernetes.io/restartedAt': now,
          },
        },
      },
    },
  };
  await k8sJson(`/apis/apps/v1/namespaces/${cfg.namespace}/${target.plural}/${target.name}`, {
    method: 'PATCH',
    contentType: 'application/strategic-merge-patch+json',
    body: patch,
  });
  return { ok: true, kind: target.kind, name: target.name, restartedAt: now };
}

export async function scaleWorkload(kind, name, replicas) {
  const cfg = getInClusterConfig();
  if (!cfg) throw new Error('Kubernetes 클러스터 내부에서만 사용할 수 있습니다.');
  const target = findManagedWorkload(kind, name);
  const n = Number(replicas);
  if (!Number.isInteger(n) || n < target.minReplicas || n > target.maxReplicas) {
    throw new Error(`${target.name}의 허용 복제본 범위는 ${target.minReplicas}~${target.maxReplicas}입니다.`);
  }
  await k8sJson(`/apis/apps/v1/namespaces/${cfg.namespace}/${target.plural}/${target.name}/scale`, {
    method: 'PATCH',
    contentType: 'application/merge-patch+json',
    body: { spec: { replicas: n } },
  });
  return { ok: true, kind: target.kind, name: target.name, replicas: n };
}

export async function deletePodForSelfHealing(podName) {
  const cfg = getInClusterConfig();
  if (!cfg) throw new Error('Kubernetes 클러스터 내부에서만 사용할 수 있습니다.');
  const cleanPod = String(podName || '').trim();
  if (!/^[a-z0-9][a-z0-9.-]{1,250}$/.test(cleanPod)) {
    throw new Error('유효하지 않은 Pod 이름입니다.');
  }
  const pod = await k8sJson(`/api/v1/namespaces/${cfg.namespace}/pods/${encodeURIComponent(cleanPod)}`);
  const app = pod?.metadata?.labels?.app || '';
  if (!SELF_HEAL_ALLOWED_APPS.has(app)) {
    throw new Error(`안전상 Self-Healing 실습은 stateless 웹 앱(qwen-image-studio-web, gis-monitor-app) Pod만 허용됩니다.`);
  }
  await k8sJson(`/api/v1/namespaces/${cfg.namespace}/pods/${encodeURIComponent(cleanPod)}`, {
    method: 'DELETE',
  });
  return { ok: true, deletedPod: cleanPod, app };
}

export async function getPodLogs(podName, tail = 120) {
  const cfg = getInClusterConfig();
  if (!cfg) throw new Error('Kubernetes 클러스터 내부에서만 사용할 수 있습니다.');
  const cleanPod = String(podName || '').trim();
  if (!/^[a-z0-9][a-z0-9.-]{1,250}$/.test(cleanPod)) {
    throw new Error('유효하지 않은 Pod 이름입니다.');
  }
  const podList = await k8sJson(`/api/v1/namespaces/${cfg.namespace}/pods`);
  const exists = (podList.items || []).some((p) => p.metadata?.name === cleanPod);
  if (!exists) {
    throw new Error(`해당 Pod를 찾을 수 없습니다: ${cleanPod}`);
  }
  const safeTail = Math.max(10, Math.min(400, Number(tail) || 120));
  const res = await k8sRequest(
    `/api/v1/namespaces/${cfg.namespace}/pods/${encodeURIComponent(cleanPod)}/log?tailLines=${safeTail}`,
    { method: 'GET', timeoutMs: 12000 },
  );
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Pod 로그 조회 실패 (HTTP ${res.status}): ${res.text.slice(0, 160)}`);
  }
  return res.text;
}

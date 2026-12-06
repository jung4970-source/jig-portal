/* ==================== KUBERNETES CONTROL & BEGINNER LEARNING LAB ==================== */
(function () {
  let selectedFlowNode = 'deployment';
  let cmdFilterText = '';
  let lastK8sData = null;
  let lastDockerData = null;

  const EVENT_REASON_KO = {
    Scheduled: '스케줄러가 이 Pod를 실행할 노드(docker-desktop)에 배치함',
    Pulled: '컨테이너 이미지를 준비함 (로컬 캐시 사용 또는 다운로드 완료)',
    Created: 'Pod 내부에 실제 Docker 컨테이너를 생성함',
    Started: '컨테이너 프로세스 실행 시작됨',
    Killing: '구버전 Pod 종료 또는 강제 삭제로 컨테이너를 안전하게 정지 중',
    ScalingReplicaSet: 'Deployment가 목표 복제본(replicas) 수를 맞추기 위해 ReplicaSet 조정 중',
    SuccessfulCreate: 'ReplicaSet/StatefulSet이 목표 수량을 맞추기 위해 새 Pod를 자동 생성함 (Self-Healing 포함)',
    SuccessfulDelete: '초과된 구버전 또는 축소된 Pod를 정리함',
    Unhealthy: 'Readiness/Liveness Probe 헬스체크 응답 실패 (트래픽 차단 또는 재시작 판단)',
    BackOff: '컨테이너가 반복 종료되어 잠시 대기 후 재시도 중 (CrashLoopBackOff)',
    ProvisioningSucceeded: 'PVC 요청에 맞춰 영속 볼륨(PV)이 자동 생성·연결됨',
  };

  const DOCKER_TO_K8S_COMMANDS = [
    {
      task: '실행 중인 컨테이너(Pod) 목록 보기',
      docker: 'docker ps',
      kubectl: 'kubectl get pods -n jig-prod -o wide',
      diff: 'K8s는 네임스페이스(-n) 단위로 조회하며 Ready(1/1)·재시작 횟수·Pod IP까지 표시',
    },
    {
      task: '전체 리소스 한눈에 보기',
      docker: 'docker compose ps',
      kubectl: 'kubectl get pods,svc,pvc,ingress -n jig-prod',
      diff: '앱(Pod), 내부 주소(Service), 디스크(PVC), 외부 라우팅(Ingress)을 한 번에 확인',
    },
    {
      task: '실시간 로그 보기',
      docker: 'docker logs -f gis-monitor-app',
      kubectl: 'kubectl logs -f deploy/gis-monitor-app -n jig-prod',
      diff: 'Pod 이름이 매번 바뀌어도 deploy/<이름>으로 지정하면 현재 실행 중인 Pod 로그 출력',
    },
    {
      task: '컨테이너 내부 쉘 접속 / DB 접속',
      docker: 'docker exec -it gis-monitor-db psql -U geopulse',
      kubectl: 'kubectl exec -it statefulset/gis-monitor-db -n jig-prod -- psql -U geopulse -d geopulse',
      diff: '명령어 앞에 "--" 구분자를 넣는 점만 다르고 사용법은 Docker와 거의 동일',
    },
    {
      task: '무중단 재시작 (새 이미지 반영)',
      docker: 'docker compose up -d --force-recreate',
      kubectl: 'kubectl rollout restart deployment/gis-monitor-app -n jig-prod',
      diff: 'Docker는 잠시 끊기지만 K8s는 새 Pod가 1/1 Ready된 후 구 Pod를 꺼 무중단 교체',
    },
    {
      task: '배포 실패 시 이전 버전으로 즉시 롤백',
      docker: '(직접 이전 이미지 태그 수정 후 재기동)',
      kubectl: 'kubectl rollout undo deployment/gis-monitor-app -n jig-prod',
      diff: 'K8s가 이전 ReplicaSet 이력을 자동 보관해 명령 한 줄로 즉시 복구',
    },
    {
      task: '복제본(인스턴스) 수 늘리기/줄이기',
      docker: 'docker compose up -d --scale app=2',
      kubectl: 'kubectl scale deployment/qwen-image-studio-web -n jig-prod --replicas=2',
      diff: 'Service가 자동으로 2개 Pod에 트래픽을 분산(로드밸런싱)',
    },
    {
      task: '장애 원인 상세 조사 (왜 안 뜰까?)',
      docker: 'docker inspect <컨테이너>',
      kubectl: 'kubectl describe pod -l app=gis-monitor-app -n jig-prod',
      diff: '맨 아래 Events 섹션에 이미지 오류·Probe 실패·볼륨 오류 원인이 시간순으로 기록됨',
    },
    {
      task: '선언형 설정(YAML) 일괄 반영',
      docker: 'docker compose up -d',
      kubectl: 'kubectl apply -k ./jig-k8s/overlays/docker-desktop',
      diff: 'Kustomize가 base + 환경별 overlay + Secret을 합쳐 변경된 부분만 안전하게 반영',
    },
    {
      task: 'AI 자동매매(ATP) 하이브리드 스택 재빌드·기동',
      docker: 'docker compose -f ./ai-trading/compose.yaml up -d --build',
      kubectl: 'kubectl rollout restart deployment/jig-portal -n jig-prod',
      diff: 'ATP 4개 컨테이너는 호스트 Docker에서 독립 실행되며 K8s jig-portal이 /ATP(조회전용)·/admin/atp(관리자)로 연동',
    },
    {
      task: '클러스터 이벤트 타임라인 확인',
      docker: 'docker events',
      kubectl: 'kubectl get events -n jig-prod --sort-by=.lastTimestamp',
      diff: 'Pod 생성·스케일링·헬스체크 실패 등 클러스터에서 일어난 모든 사건을 시간순 추적',
    },
  ];

  function esc(str = '') {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function copyCmd(cmd) {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(cmd).then(() => window.jigToast?.(`명령어 복사됨: ${cmd}`, 'ok'));
    } else {
      window.jigToast?.(cmd, 'info');
    }
  }

  function getFlowExplanation(key, k8s, docker) {
    const podsCount = (k8s?.pods || []).length;
    const svcCount = (k8s?.services || []).length;
    const ingCount = (k8s?.ingresses || []).length;
    const pvcCount = (k8s?.pvcs || []).length;
    const hostDockerRunning = (docker?.groups || []).reduce((a, g) => a + (g.runningCount || 0), 0);

    const map = {
      cloudflare: {
        title: '1. Cloudflare Tunnel (외부 HTTPS 입구)',
        dockerCompare: '기존과 동일합니다. 집 PC에 포트포워딩 없이 jig-project.xyz HTTPS 트래픽을 안전하게 로컬로 전달합니다.',
        k8sRole: '이전에는 이미지 스튜디오와 포털을 Cloudflare 설정에서 수동 분기했지만, 이제는 모든 트래픽을 K8s NGINX Ingress 한 곳으로 넘깁니다.',
        liveInfo: '도메인: https://jig-project.xyz → K8s NGINX Ingress Controller (L7 Path Routing)',
      },
      ingress: {
        title: `2. NGINX Ingress (선언형 L7 라우터 · 현재 ${ingCount}개)`,
        dockerCompare: 'Docker에서 Nginx 컨테이너를 따로 띄우고 nginx.conf를 직접 고치던 역할입니다.',
        k8sRole: 'YAML(ingress.yaml)로 경로(/, /ATP, /gis-monitor/, /make-image/)와 업로드 한도(60MB), 실시간 SSE·WebSocket 버퍼링 해제(/gis-monitor/api/stream, /make-image/api/, /ATP/ws, /admin/atp/ws)를 선언하면 Ingress Controller가 자동으로 라우팅을 반영합니다.',
        liveInfo: (k8s?.ingresses || []).map((i) => `${i.name} (${i.paths.length}개 경로${i.bufferingOff ? ', SSE 버퍼링 OFF' : ''})`).join(' · ') || '-',
      },
      service: {
        title: `3. Service & CoreDNS (변하지 않는 내부 주소 · 현재 ${svcCount}개)`,
        dockerCompare: 'Docker Compose에서 같은 네트워크 컨테이너끼리 서비스 이름으로 통신하던 것과 비슷합니다.',
        k8sRole: 'Pod는 재시작될 때마다 IP(10.1.0.x)가 바뀝니다. Service는 고정된 내부 이름(예: gis-monitor-db:5432)을 제공하고, Pod가 2~3개로 늘어나면 자동으로 트래픽을 골고루 나눠줍니다(로드밸런싱).',
        liveInfo: (k8s?.services || []).map((s) => `${s.name} (${s.type} ${s.ports})`).join(' · ') || '-',
      },
      deployment: {
        title: '4. Deployment vs StatefulSet (Pod를 관리하는 감독관 · 현재 4개)',
        dockerCompare: 'docker-compose.yml의 각 서비스 정의 + restart: always의 초강력 업그레이드 버전입니다.',
        k8sRole: 'Deployment는 일반 웹앱(포털·GIS앱·이미지웹)을 담당하며 무중단 교체(RollingUpdate)·스케일링·자동복구(Self-Healing)를 수행합니다. StatefulSet은 DB(PostGIS) 전용으로, Pod 이름(gis-monitor-db-0)과 디스크(PVC)를 고정 유지합니다.',
        liveInfo: (k8s?.workloads || []).map((w) => `${w.kind}/${w.name} (${w.ready}/${w.desired})`).join(' · ') || '-',
      },
      pod: {
        title: `5. Pod (실제 컨테이너가 도는 최소 단위 · 현재 ${podsCount}개)`,
        dockerCompare: 'Docker의 "실행 중인 컨테이너 1개"와 거의 같지만, K8s에서는 컨테이너를 Pod라는 껍데기로 감싸서 관리합니다.',
        k8sRole: 'Pod는 "일회용"입니다. 문제가 생기거나 새 버전이 나오면 기존 Pod를 고쳐 쓰지 않고 새 Pod를 만들어 교체합니다. Probe(헬스체크)가 통과(1/1 Ready)해야만 트래픽을 받습니다.',
        liveInfo: (k8s?.pods || []).map((p) => `${p.name} (${p.phase} ${p.readyText}, IP ${p.podIP})`).join(' · ') || '-',
      },
      storage: {
        title: `6. PVC 영속 스토리지(${pvcCount}개) & 하이브리드 호스트 Docker(${hostDockerRunning}개)`,
        dockerCompare: 'PVC는 docker volume, hostPath는 docker -v 호스트 폴더 마운트와 같습니다.',
        k8sRole: 'PostGIS DB 데이터는 PVC(2Gi)에 영구 보관되어 Pod가 재시작돼도 유지됩니다. 호스트 Docker에는 AI 자동매매 플랫폼 ATP(4개 컨테이너 · TimescaleDB/Redis/FastAPI/React), CUDA GPU 추론 서버(sd-server), Virtual AI(8개 컨테이너)가 독립 실행되며 K8s와 내부 브릿지로 연결되는 하이브리드 구조를 사용합니다.',
        liveInfo: `PVC: ${(k8s?.pvcs || []).map((v) => `${v.name} (${v.capacity} ${v.phase})`).join(', ') || '-'} | 호스트 Docker: ${hostDockerRunning}개 실행 중`,
      },
    };
    return map[key] || map.deployment;
  }

  function openSpecModal(workload, k8s) {
    const titleEl = document.querySelector('#spec-modal-title');
    const bodyEl = document.querySelector('#spec-modal-body');
    const modal = document.querySelector('#spec-modal');
    if (!titleEl || !bodyEl || !modal) return;

    const svc = (k8s?.services || []).find((s) => s.name === workload.name);
    titleEl.textContent = `🔍 K8s 리소스 상세: ${workload.kind}/${workload.name}`;

    const envRows = (workload.envSummary || []).map((e) => `<div class="spec-chip">${esc(e)}</div>`).join('') || '<span class="muted small">없음</span>';
    const volRows = (workload.volumes || []).map((v) => `<div class="spec-chip">${esc(v)}</div>`).join('') || '<span class="muted small">없음 (Stateless)</span>';

    bodyEl.innerHTML = `
      <div class="spec-grid">
        <div class="spec-box">
          <h4>기본 워크로드 정보</h4>
          <div><strong>종류(Kind):</strong> ${esc(workload.kind === 'statefulset' ? 'StatefulSet (상태 유지형 · 고정 이름/디스크)' : 'Deployment (무상태형 · 무중단 교체/스케일링)')}</div>
          <div><strong>이미지:</strong> <code>${esc(workload.image)}</code> (pullPolicy: <code>${esc(workload.imagePullPolicy)}</code>)</div>
          <div><strong>배포 전략:</strong> ${esc(workload.strategy)} (<code>${esc(workload.rollingDetail)}</code>)</div>
          <div><strong>목표 / 정상 복제본:</strong> ${workload.ready} / ${workload.desired}</div>
          <div><strong>최근 롤링 재시작:</strong> ${workload.restartedAt ? esc(new Date(workload.restartedAt).toLocaleString('ko-KR')) : '최초 배포 상태'}</div>
        </div>
        <div class="spec-box">
          <h4>네트워크 &amp; 리소스 제한 (CPU / RAM)</h4>
          <div><strong>내부 Service DNS:</strong> <code>${esc(svc?.dns || '-')}</code></div>
          <div><strong>Service 타입 / 포트:</strong> ${esc(svc?.type || '-')} (<code>${esc(svc?.ports || '-')}</code>)</div>
          <div><strong>Requests (최소 보장):</strong> CPU <code>${esc(workload.resources?.reqCpu)}</code> · RAM <code>${esc(workload.resources?.reqMem)}</code></div>
          <div><strong>Limits (최대 상한):</strong> CPU <code>${esc(workload.resources?.limCpu)}</code> · RAM <code>${esc(workload.resources?.limMem)}</code></div>
        </div>
      </div>

      <div class="spec-box" style="margin-top:10px;">
        <h4>3단 헬스체크 (Probes) — 무중단 배포와 자가복구의 핵심</h4>
        <div><strong>Startup Probe (기동 대기):</strong> ${esc(workload.probes?.startup || '미설정 (빠른 기동 앱)')}</div>
        <div><strong>Readiness Probe (트래픽 유입 조건):</strong> ${esc(workload.probes?.readiness || '미설정')}</div>
        <div><strong>Liveness Probe (생존 감시 · 실패 시 재시작):</strong> ${esc(workload.probes?.liveness || '미설정')}</div>
      </div>

      <div class="spec-grid" style="margin-top:10px;">
        <div class="spec-box">
          <h4>주입된 환경변수 출처 (Secret 값은 보안상 비표시)</h4>
          <div class="spec-chips">${envRows}</div>
        </div>
        <div class="spec-box">
          <h4>연결된 스토리지 (Volumes / PVC)</h4>
          <div class="spec-chips">${volRows}</div>
        </div>
      </div>

      <div class="spec-box" style="margin-top:10px;">
        <h4>동일 정보 조회용 kubectl 명령어</h4>
        <div class="cmd-inline">
          <code>kubectl describe ${esc(workload.kind)}/${esc(workload.name)} -n ${esc(k8s?.namespace || 'jig-prod')}</code>
          <button type="button" class="btn btn-xs btn-secondary spec-copy-btn">📋 복사</button>
        </div>
      </div>
    `;

    bodyEl.querySelector('.spec-copy-btn')?.addEventListener('click', () => {
      copyCmd(`kubectl describe ${workload.kind}/${workload.name} -n ${k8s?.namespace || 'jig-prod'}`);
    });
    modal.classList.remove('hidden');
  }

  function scheduleLiveObservation() {
    // Poll faster for a few seconds so beginner can watch Pod transitions live!
    setTimeout(() => window.jigRefreshOverview?.(), 1000);
    setTimeout(() => window.jigRefreshOverview?.(), 3000);
    setTimeout(() => window.jigRefreshOverview?.(), 6000);
    setTimeout(() => window.jigRefreshOverview?.(), 10000);
  }

  async function runSelfHealDelete(podName, btn) {
    if (!confirm(`Self-Healing 실습: Pod "${podName}"를 강제 삭제할까요?\n\n삭제 직후 Kubernetes ReplicaSet이 0/1 상태를 감지하고 새 Pod를 자동으로 즉시 생성하는 과정을 실시간으로 관찰할 수 있습니다.`)) {
      return;
    }
    if (btn) btn.disabled = true;
    window.jigToast?.(`💥 Pod 삭제 요청: ${podName} — 곧 새 Pod가 자동 부활합니다!`, 'info');
    try {
      await window.jigApi(`/admin/api/k8s/pods/${encodeURIComponent(podName)}`, { method: 'DELETE' });
      window.jigToast?.(`Pod 삭제 완료! 아래 [실시간 Events]와 Pod 목록에서 자동 복구(Self-Healing)를 확인하세요.`, 'ok');
      scheduleLiveObservation();
    } catch (err) {
      window.jigToast?.(err.message, 'err');
      if (btn) btn.disabled = false;
    }
  }

  function renderK8sLab(k8s, docker) {
    lastK8sData = k8s;
    lastDockerData = docker;
    const root = document.querySelector('#k8s-lab-root');
    if (!root) return;

    if (!k8s || !k8s.k8sOnline) {
      root.innerHTML = `
        <div class="panel">
          <h2>☸️ Kubernetes 제어 · 학습실</h2>
          <div class="error-msg">Kubernetes 클러스터 연결 불가: ${esc(k8s?.k8sError || '')}</div>
        </div>`;
      return;
    }

    const ns = k8s.namespace || 'jig-prod';
    const imgW = (k8s.workloads || []).find((w) => w.name === 'qwen-image-studio-web');
    const gisW = (k8s.workloads || []).find((w) => w.name === 'gis-monitor-app');
    const imgPod = imgW?.pods?.find((p) => p.canSelfHealDelete);
    const gisPod = gisW?.pods?.find((p) => p.canSelfHealDelete);
    const flowInfo = getFlowExplanation(selectedFlowNode, k8s, docker);

    const flowNodes = [
      { key: 'cloudflare', icon: '🌐', title: 'Cloudflare', sub: 'HTTPS 입구' },
      { key: 'ingress', icon: '🚪', title: `Ingress (${(k8s.ingresses || []).length})`, sub: '경로/SSE 분기' },
      { key: 'service', icon: '🧭', title: `Service (${(k8s.services || []).length})`, sub: '고정 DNS/LB' },
      { key: 'deployment', icon: '📦', title: `Workload (${(k8s.workloads || []).length})`, sub: 'Deploy / STS' },
      { key: 'pod', icon: '🟢', title: `Pod (${(k8s.pods || []).length})`, sub: '실행 컨테이너' },
      { key: 'storage', icon: '💾', title: 'PVC · GPU', sub: '영속·하이브리드' },
    ];

    const workloadRows = (k8s.workloads || [])
      .map((w) => {
        const kindLabel = w.kind === 'statefulset' ? 'StatefulSet' : 'Deployment';
        const badgeCls = w.rolling ? 'warn' : w.healthy ? 'on' : 'off';
        const badgeTxt = w.rolling ? `Rolling (${w.ready}/${w.desired})` : w.stopped ? 'Scaled 0' : `${w.ready}/${w.desired} Ready`;

        const podHtml = (w.pods || []).length
          ? w.pods
              .map(
                (p) => `
            <div class="k8s-pod-row">
              <span class="dot-badge ${p.ready ? 'on' : p.phase === 'Terminating' ? 'warn' : 'off'}">${esc(p.phase)} ${esc(p.readyText)}</span>
              <span class="k8s-pod-name">${esc(p.name)}</span>
              <span class="muted small">IP ${esc(p.podIP)} · 재시작 ${p.restarts}회 · ${esc(p.age)}</span>
              <button type="button" class="btn btn-xs btn-secondary lab-pod-log" data-pod="${esc(p.name)}">📄 로그</button>
              ${
                p.canSelfHealDelete
                  ? `<button type="button" class="btn btn-xs btn-danger lab-pod-kill" data-pod="${esc(p.name)}" title="Pod를 강제 삭제해 K8s 자동복구(Self-Healing)를 직접 체험합니다">💥 삭제(복구체험)</button>`
                  : ''
              }
            </div>`,
              )
              .join('')
          : '<span class="muted small">실행 중인 Pod 없음</span>';

        const scaleBtns = [];
        if (w.allowStop) {
          scaleBtns.push(
            w.desired === 0
              ? `<button type="button" class="btn btn-xs btn-green lab-scale" data-kind="${esc(w.kind)}" data-name="${esc(w.name)}" data-replicas="1">▶ 기동(1)</button>`
              : `<button type="button" class="btn btn-xs btn-danger lab-scale" data-kind="${esc(w.kind)}" data-name="${esc(w.name)}" data-replicas="0">■ 중지(0)</button>`,
          );
        }
        if (w.maxReplicas > 1 && w.desired > 0) {
          scaleBtns.push(
            w.desired < 2
              ? `<button type="button" class="btn btn-xs btn-cyan lab-scale" data-kind="${esc(w.kind)}" data-name="${esc(w.name)}" data-replicas="2">⬆ 확장(2)</button>`
              : `<button type="button" class="btn btn-xs btn-secondary lab-scale" data-kind="${esc(w.kind)}" data-name="${esc(w.name)}" data-replicas="1">⬇ 축소(1)</button>`,
          );
        }

        return `
        <tr>
          <td>
            <div>
              <span class="k8s-kind-pill ${w.kind === 'statefulset' ? 'sts' : ''}">${kindLabel}</span>
              <strong class="ctr-name">${esc(w.name)}</strong>
              <span class="muted small">(${esc(w.label)})</span>
            </div>
            <div class="muted small">CPU ${esc(w.resources?.reqCpu)}~${esc(w.resources?.limCpu)} · RAM ${esc(w.resources?.reqMem)}~${esc(w.resources?.limMem)}</div>
          </td>
          <td>
            <span class="dot-badge ${badgeCls}">${badgeTxt}</span>
            <div class="muted small">${esc(w.strategy)}</div>
          </td>
          <td><div class="k8s-pods-col">${podHtml}</div></td>
          <td>
            <div class="ctr-actions">
              <button type="button" class="btn btn-xs btn-secondary lab-spec" data-name="${esc(w.name)}">🔍 Spec</button>
              <button type="button" class="btn btn-xs btn-primary lab-restart" data-kind="${esc(w.kind)}" data-name="${esc(w.name)}" ${w.desired === 0 ? 'disabled' : ''}>🔄 무중단 재시작</button>
              ${scaleBtns.join('')}
            </div>
          </td>
        </tr>`;
      })
      .join('');

    const eventRows = (k8s.events || []).length
      ? (k8s.events || [])
          .map((e) => {
            const explain = EVENT_REASON_KO[e.reason] || '클러스터 상태 변화 이벤트';
            return `
          <div class="k8s-event-row">
            <div class="k8s-event-top">
              <span class="dot-badge ${e.type === 'Warning' ? 'warn' : 'on'}">${esc(e.reason)}</span>
              <code class="ctr-name">${esc(e.object)}</code>
              <span class="muted small">${esc(e.age)} 전${e.count > 1 ? ` (×${e.count})` : ''}</span>
            </div>
            <div class="small">${esc(e.message)}</div>
            <div class="muted small">💡 ${esc(explain)}</div>
          </div>`;
          })
          .join('')
      : '<div class="muted small">최근 기록된 이벤트가 없습니다. 위 실습 버튼을 눌러 이벤트를 만들어 보세요!</div>';

    const svcRows = (k8s.services || [])
      .map(
        (s) => `
      <div class="k8s-route-line">
        <span><strong>${esc(s.name)}</strong> <span class="muted">(${esc(s.type)})</span></span>
        <span>${esc(s.clusterIP)} · ${esc(s.ports)}</span>
      </div>
      <div class="muted small mono" style="margin-bottom:6px;">내부 DNS: ${esc(s.dns)}</div>`,
      )
      .join('');

    const cmRows = (k8s.configMaps || [])
      .map((cm) => {
        const kv = Object.entries(cm.data || {})
          .map(([k, v]) => `<div class="k8s-route-line"><span>${esc(k)}</span><span>${esc(v)}</span></div>`)
          .join('');
        return `<div style="margin-bottom:8px;"><strong>ConfigMap: ${esc(cm.name)}</strong> <span class="muted small">(Docker .env 역할)</span>${kv}</div>`;
      })
      .join('');

    const filteredCmds = DOCKER_TO_K8S_COMMANDS.filter((c) => {
      if (!cmdFilterText.trim()) return true;
      const q = cmdFilterText.toLowerCase();
      return (
        c.task.toLowerCase().includes(q) ||
        c.docker.toLowerCase().includes(q) ||
        c.kubectl.toLowerCase().includes(q) ||
        c.diff.toLowerCase().includes(q)
      );
    });

    const cmdRows = filteredCmds
      .map(
        (c) => `
      <tr>
        <td><strong>${esc(c.task)}</strong><div class="muted small">${esc(c.diff)}</div></td>
        <td><code class="mono">${esc(c.docker)}</code></td>
        <td>
          <div class="cmd-inline">
            <code class="mono">${esc(c.kubectl)}</code>
            <button type="button" class="btn btn-xs btn-secondary lab-copy-cmd" data-cmd="${esc(c.kubectl)}">📋 복사</button>
          </div>
        </td>
      </tr>`,
      )
      .join('');

    root.innerHTML = `
      <!-- 1. Interactive Architecture Map -->
      <div class="panel">
        <div class="panel-head">
          <div>
            <h2>☸️ 내 Kubernetes 클러스터 구조 한눈에 이해하기 (Docker 경험자용)</h2>
            <p class="muted small">아래 6단계 카드를 클릭하면 <strong>Docker에서의 개념</strong>과 <strong>지금 내 서버(${esc(ns)})의 실제 설정값</strong>을 비교해 볼 수 있습니다.</p>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="lab-btn-refresh">🔄 상태 · 이벤트 새로고침</button>
        </div>

        <div class="k8s-flow-strip">
          ${flowNodes
            .map(
              (n, idx) => `
            <button type="button" class="k8s-flow-node ${selectedFlowNode === n.key ? 'active' : ''}" data-flow="${n.key}">
              <span class="k8s-flow-icon">${n.icon}</span>
              <strong>${esc(n.title)}</strong>
              <span class="muted small">${esc(n.sub)}</span>
            </button>${idx < flowNodes.length - 1 ? '<span class="k8s-flow-arrow">→</span>' : ''}`,
            )
            .join('')}
        </div>

        <div class="k8s-explain-card">
          <h3>${esc(flowInfo.title)}</h3>
          <div class="k8s-explain-grid">
            <div><span class="k8s-tag-docker">Docker 비유</span><p>${esc(flowInfo.dockerCompare)}</p></div>
            <div><span class="k8s-tag-k8s">Kubernetes 역할</span><p>${esc(flowInfo.k8sRole)}</p></div>
          </div>
          <div class="k8s-live-line"><strong>내 클러스터 현재 값:</strong> <code>${esc(flowInfo.liveInfo)}</code></div>
        </div>
      </div>

      <!-- 2. Hands-on Interactive Missions -->
      <div class="panel">
        <div class="panel-head">
          <div>
            <h3>🧪 직접 눌러보는 Kubernetes 핵심 기능 실습 (안전한 실시간 실험)</h3>
            <p class="muted small">Docker에는 없거나 수동이었던 K8s 3대 핵심 기능(무중단 배포 · 수평 확장 · 자가 복구)을 내 서버에서 직접 실행하고, 아래 [Pod 목록]과 [실시간 Events]로 확인해 보세요.</p>
          </div>
        </div>

        <div class="mission-grid">
          <div class="mission-card">
            <div class="mission-badge">실습 1 · Zero-Downtime</div>
            <h4>무중단 롤링 업데이트 (RollingUpdate)</h4>
            <p class="muted small">Docker는 재시작하면 잠시 끊기지만, K8s는 <strong>새 Pod를 먼저 1/1 Ready로 띄운 뒤</strong> 구 Pod를 끕니다.</p>
            <div class="cmd-inline">
              <code class="mono">kubectl rollout restart deploy/qwen-image-studio-web -n ${esc(ns)}</code>
              <button type="button" class="btn btn-xs btn-secondary lab-copy-cmd" data-cmd="kubectl rollout restart deploy/qwen-image-studio-web -n ${esc(ns)}">📋</button>
            </div>
            <div class="mission-actions">
              <button type="button" class="btn btn-sm btn-primary lab-restart" data-kind="deployment" data-name="qwen-image-studio-web">🔄 이미지웹 무중단 재시작</button>
              <button type="button" class="btn btn-sm btn-secondary lab-restart" data-kind="deployment" data-name="gis-monitor-app">🔄 GIS앱 무중단 재시작</button>
            </div>
          </div>

          <div class="mission-card">
            <div class="mission-badge">실습 2 · Scale Out / In</div>
            <h4>복제본 수평 확장 (Replicas 1 ↔ 2)</h4>
            <p class="muted small">버튼 한 번으로 앱 Pod를 2개로 늘립니다. 두 Pod가 <strong>서로 다른 Pod IP</strong>를 받고 Service가 트래픽을 자동 분산합니다.</p>
            <div class="cmd-inline">
              <code class="mono">kubectl scale deploy/qwen-image-studio-web -n ${esc(ns)} --replicas=2</code>
              <button type="button" class="btn btn-xs btn-secondary lab-copy-cmd" data-cmd="kubectl scale deploy/qwen-image-studio-web -n ${esc(ns)} --replicas=2">📋</button>
            </div>
            <div class="mission-actions">
              <button type="button" class="btn btn-sm btn-cyan lab-scale" data-kind="deployment" data-name="qwen-image-studio-web" data-replicas="2" ${imgW?.desired === 2 ? 'disabled' : ''}>⬆ 이미지웹 2개로 확장</button>
              <button type="button" class="btn btn-sm btn-secondary lab-scale" data-kind="deployment" data-name="qwen-image-studio-web" data-replicas="1" ${imgW?.desired === 1 ? 'disabled' : ''}>⬇ 1개로 원복</button>
            </div>
          </div>

          <div class="mission-card">
            <div class="mission-badge">실습 3 · Self-Healing</div>
            <h4>Pod 강제 삭제 → 자동 부활 체험</h4>
            <p class="muted small">Docker에서 <code>docker rm -f</code>하면 끝이지만, K8s는 <strong>목표 상태(replicas=1)</strong>를 지키기 위해 삭제 즉시 새 Pod를 자동 생성합니다.</p>
            <div class="cmd-inline">
              <code class="mono">kubectl delete pod ${esc(imgPod?.name || '<pod-name>')} -n ${esc(ns)}</code>
              <button type="button" class="btn btn-xs btn-secondary lab-copy-cmd" data-cmd="kubectl delete pod ${esc(imgPod?.name || '')} -n ${esc(ns)}">📋</button>
            </div>
            <div class="mission-actions">
              <button type="button" class="btn btn-sm btn-danger lab-pod-kill" data-pod="${esc(imgPod?.name || '')}" ${imgPod ? '' : 'disabled'}>💥 이미지웹 Pod 삭제(자동복구)</button>
              <button type="button" class="btn btn-sm btn-secondary lab-pod-kill" data-pod="${esc(gisPod?.name || '')}" ${gisPod ? '' : 'disabled'}>💥 GIS Pod 삭제</button>
            </div>
          </div>
        </div>
      </div>

      <!-- 3. Detailed Workload Inspector & Controller -->
      <div class="panel">
        <div class="panel-head">
          <div>
            <h3>🎛️ Kubernetes 워크로드 상세 제어 (${esc(ns)})</h3>
            <p class="muted small"><code>🔍 Spec</code>을 눌러 Probe·리소스 제한·ConfigMap/Secret 출처를 확인하거나, 직접 재시작·스케일링·Pod 로그를 제어하세요.</p>
          </div>
          <span class="dot-badge ${k8s.readyWorkloads === k8s.totalWorkloads ? 'on' : 'warn'}">${k8s.readyWorkloads}/${k8s.totalWorkloads} Ready</span>
        </div>
        <table class="ctr-table">
          <thead>
            <tr>
              <th>워크로드 / 리소스</th>
              <th>상태 / 배포전략</th>
              <th>실행 중 Pod (클릭하여 로그·복구체험)</th>
              <th style="text-align:right">제어</th>
            </tr>
          </thead>
          <tbody>${workloadRows}</tbody>
        </table>
      </div>

      <!-- 4. Live Events + Services / ConfigMap / PVC Explorer -->
      <div class="summary-grid">
        <div class="panel">
          <div class="panel-head">
            <h3>📡 실시간 클러스터 Events (kubectl get events)</h3>
            <span class="muted small">최신 ${(k8s.events || []).length}건</span>
          </div>
          <div class="k8s-events-feed">${eventRows}</div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <h3>🧭 내부 Service DNS · ConfigMap · PVC 현황</h3>
          </div>
          <div class="k8s-meta-box" style="margin-bottom:10px;">
            <h4>Services (고정 내부 주소 &amp; CoreDNS)</h4>
            ${svcRows || '<span class="muted small">없음</span>'}
          </div>
          <div class="k8s-meta-box" style="margin-bottom:10px;">
            <h4>ConfigMaps (일반 환경변수 — 비밀값은 Secret에 분리)</h4>
            ${cmRows || '<span class="muted small">없음</span>'}
          </div>
          <div class="k8s-meta-box">
            <h4>영속 볼륨 (PVC) — DB 데이터 영구 보관</h4>
            ${
              (k8s.pvcs || []).length
                ? (k8s.pvcs || [])
                    .map(
                      (v) =>
                        `<div class="k8s-route-line"><span>${esc(v.name)} (${esc(v.storageClass)} · ${esc(v.accessModes)})</span><span>${esc(v.capacity)} · <strong style="color:var(--green-text);">${esc(v.phase)}</strong></span></div>`,
                    )
                    .join('')
                : '<span class="muted small">없음</span>'
            }
          </div>
        </div>
      </div>

      <!-- 5. Docker <-> kubectl Cheat Sheet -->
      <div class="panel">
        <div class="panel-head">
          <div>
            <h3>📚 Docker 알면 바로 쓰는 kubectl 실전 명령어 사전 (내 서버 기준)</h3>
            <p class="muted small">PowerShell에서 그대로 복사해 실행하며 익혀보세요.</p>
          </div>
          <input type="text" id="lab-cmd-filter" placeholder="명령어 검색 (예: logs, scale, rollback, exec...)" value="${esc(cmdFilterText)}" style="max-width:280px;" />
        </div>
        <table class="ctr-table">
          <thead>
            <tr>
              <th style="width:28%;">작업 / 핵심 차이점</th>
              <th style="width:28%;">익숙한 Docker 명령어</th>
              <th style="width:44%;">Kubernetes (kubectl) 명령어</th>
            </tr>
          </thead>
          <tbody>${cmdRows}</tbody>
        </table>
      </div>
    `;

    // Bind events
    root.querySelector('#lab-btn-refresh')?.addEventListener('click', () => window.jigRefreshOverview?.());

    root.querySelectorAll('.k8s-flow-node').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedFlowNode = btn.dataset.flow;
        renderK8sLab(lastK8sData, lastDockerData);
      });
    });

    root.querySelectorAll('.lab-copy-cmd').forEach((btn) => {
      btn.addEventListener('click', () => copyCmd(btn.dataset.cmd));
    });

    root.querySelectorAll('.lab-spec').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = (lastK8sData?.workloads || []).find((x) => x.name === btn.dataset.name);
        if (w) openSpecModal(w, lastK8sData);
      });
    });

    root.querySelectorAll('.lab-restart').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await window.jigRunK8sRestart?.(btn.dataset.kind, btn.dataset.name, btn);
        scheduleLiveObservation();
      });
    });

    root.querySelectorAll('.lab-scale').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await window.jigRunK8sScale?.(btn.dataset.kind, btn.dataset.name, Number(btn.dataset.replicas), btn);
        scheduleLiveObservation();
      });
    });

    root.querySelectorAll('.lab-pod-log').forEach((btn) => {
      btn.addEventListener('click', () => window.jigOpenPodLogs?.(btn.dataset.pod));
    });

    root.querySelectorAll('.lab-pod-kill').forEach((btn) => {
      btn.addEventListener('click', () => runSelfHealDelete(btn.dataset.pod, btn));
    });

    const filterInput = root.querySelector('#lab-cmd-filter');
    if (filterInput) {
      filterInput.addEventListener('input', (e) => {
        cmdFilterText = e.target.value;
        const pos = e.target.selectionStart;
        renderK8sLab(lastK8sData, lastDockerData);
        const nextInput = document.querySelector('#lab-cmd-filter');
        if (nextInput) {
          nextInput.focus();
          if (typeof pos === 'number') nextInput.setSelectionRange(pos, pos);
        }
      });
    }
  }

  window.renderK8sLab = renderK8sLab;
})();

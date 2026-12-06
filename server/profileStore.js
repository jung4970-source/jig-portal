import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const DOCS_DIR = path.join(UPLOADS_DIR, 'docs');
export const PROFILE_FILE = path.join(DATA_DIR, 'profile.json');
export const AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');

export const PROFILE_SCHEMA_VERSION = 2;

export const DEFAULT_PROFILE = {
  schemaVersion: PROFILE_SCHEMA_VERSION,
  // 1. 기본 소개 (상단 카드)
  name: 'JIG',
  role: 'Java / Spring Boot 백엔드 개발자',
  badge: '구직 중 · Open to Work',
  headline: '개발부터 온프레미스(폐쇄망) 배포·운영, 로컬 AI 시스템 구축까지 끝까지 책임지는 3년차 백엔드 개발자입니다.',
  summary:
    'Java·Spring Boot·PostgreSQL 기반으로 지도(GIS) 통합 관제 시스템의 백엔드 핵심 API와 실시간 모니터링 파이프라인을 개발하고, 국토관리청·시청 등 공공기관 폐쇄망(Rocky Linux·Docker) 환경에 직접 서비스를 구축·운영해 왔습니다. 개인 서버(RTX 4060·Docker·Cloudflare Tunnel)에서도 실시간 멀티모달 AI 서비스를 직접 설계·배포하며 기술의 폭을 넓히고 있습니다.',
  email: 'your-email@example.com',
  phone: '010-0000-0000',
  address: '대한민국 서울특별시 (협의 가능)',
  location: '서울 / 원격·하이브리드 협의',
  quickEducation: '대학교 졸업 (관리자에서 학교명 입력)',
  quickMajor: '컴퓨터공학 전공 (관리자에서 수정)',
  quickCareer: '백엔드 개발 3년차 (Java · Spring Boot · Linux/Docker)',
  avatarUrl: '',
  coverUrl: '',

  // 좌측 하단 LINKS & CONTACT
  github: 'https://github.com/',
  blog: '',
  linkedin: '',
  customLinks: [],

  // 좌측 상단·중단 현재 서비스 중 프로젝트 안내 (url, statusKey와 매핑)
  liveServices: [
    {
      id: 'gis-monitor',
      badge: 'GIS',
      title: 'GIS 실시간 네트워크 관제',
      shortDesc: 'Java 11·Spring Boot·PostGIS·OpenLayers 실시간 장애 시뮬레이션 · 최단경로(CTE) · 엑셀 리포트',
      url: '/gis-monitor/',
      statusKey: 'gisMonitor',
    },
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
  ],

  // 2. 상세 약력 (학력/전공, 경력, 자격증/수상, 활동/경험)
  education: [
    {
      period: 'YYYY.MM — YYYY.MM',
      school: '[대학교명 입력]',
      major: '컴퓨터공학 / 소프트웨어 전공 (학사)',
      detail: '자료구조, 알고리즘, 데이터베이스, 운영체제, 컴퓨터 네트워크 등 CS 핵심 과목 이수 및 졸업 프로젝트 수행. (/admin에서 실제 학력·전공 내용으로 수정해 주세요.)',
    },
  ],
  experiences: [
    {
      period: 'YYYY.MM — YYYY.MM (약 3년)',
      company: '[이전 회사명 입력]',
      role: '개발팀 · 백엔드 개발 (온프레미스 구축·운영 포함)',
      detail:
        'Java 11 / Spring Boot 2.7 / PostgreSQL(PostGIS) 기반 지도(GIS) 인프라 통합 관제 및 실시간 장애 모니터링 시스템의 백엔드 핵심 개발 담당. 멀티모듈 아키텍처, 공간 데이터 처리, 재귀 쿼리 경로 탐색, 병렬 수집 스케줄러 및 비동기 작업 큐, 대용량 엑셀 공통 모듈을 구현했으며, 기관별 커스터마이징 요청을 API·DB 스펙으로 구체화해 팀원들과 협업 개발하고 국토관리청·시청 등 공공기관 폐쇄망(Rocky Linux 9·Docker) 환경 구축·배포·장애 대응까지 수행.',
    },
    {
      period: '2026 — 현재',
      company: 'Personal AI Infrastructure Lab (jig-project.xyz)',
      role: 'Solo Builder · 백엔드 & 로컬 AI 시스템 설계·운영',
      detail:
        '개인 RTX 4060(8GB VRAM) 서버 위에 Virtual AI(9개 Docker 컨테이너 · pgvector 장기기억 · STT/TTS · Live2D), Qwen-Image 2.1 로컬 이미지·영상 생성 스튜디오, 통합 리버스 프록시 게이트웨이, Docker 소켓 기반 통합 관리 대시보드 및 Windows WPF 데스크톱 컨트롤러를 직접 설계·배포·운영.',
    },
  ],
  certifications: [
    {
      date: 'YYYY.MM',
      title: '자격증 / 수상 경력 (관리자에서 입력)',
      issuer: '발급기관 / 주최기관',
      detail: '예: 정보처리기사, SQLD, 리눅스마스터, 교내/외 해커톤·프로젝트 수상 이력 등을 /admin에서 자유롭게 추가하세요.',
    },
  ],
  activities: [
    {
      period: 'YYYY.MM',
      category: '행사 · 기술 세미나 / 해외 경험',
      title: '대외활동 · 컨퍼런스 · 해외 경험 (관리자에서 입력)',
      detail: '참여한 개발자 컨퍼런스, 스터디, 해커톤, 해외 연수·교환학생·봉사활동 등의 경험을 /admin에서 자유롭게 추가하세요.',
    },
  ],

  // 보유 기술 스택
  skills: [
    {
      category: 'Backend (Core)',
      items: [
        { name: 'Java 11 / Spring Boot 2.7', level: 92 },
        { name: 'Spring Data JPA / QueryDSL', level: 90 },
        { name: 'Spring Security / REST API', level: 88 },
        { name: '멀티스레드 · 비동기 큐 · SSE', level: 88 },
        { name: 'Node.js (Express) / Python (FastAPI)', level: 85 },
      ],
    },
    {
      category: 'Database & GIS',
      items: [
        { name: 'PostgreSQL / PostGIS 공간 데이터', level: 90 },
        { name: '재귀 쿼리(CTE) · 쿼리 최적화', level: 88 },
        { name: 'pgvector 장기기억 RAG 설계', level: 84 },
        { name: 'pg_dump / pg_restore 백업·이관', level: 90 },
      ],
    },
    {
      category: 'Infra · DevOps · AI Ops',
      items: [
        { name: 'Rocky Linux 9 (RHEL) 폐쇄망 구축', level: 92 },
        { name: 'Docker / Compose 마이크로서비스', level: 92 },
        { name: 'Cloudflare Tunnel / Reverse Proxy', level: 88 },
        { name: 'Ollama · GGUF 8GB VRAM 추론 최적화', level: 86 },
        { name: 'Apache POI(SXSSF) / FFmpeg / Gradle', level: 86 },
      ],
    },
    {
      category: 'Frontend (보조 연동)',
      items: [
        { name: 'Thymeleaf / JavaScript / jQuery', level: 82 },
        { name: 'HTML5 / CSS3 / SSE · Range 스트리밍', level: 84 },
        { name: 'React / Vite 기본 연동 · Live2D 연동', level: 78 },
      ],
    },
  ],

  // 3. 자세한 자기소개서 (a: 경력·기술·작업·프로젝트 경험 / b: 나라는 사람 - 장단점·포부)
  coverLetter: {
    careerAndTechTitle: 'a. 경력 · 사용 기술 및 프로젝트 경험',
    careerAndTechSections: [
      {
        heading: 'Java / Spring Boot 백엔드 핵심 개발과 공간 데이터·동시성 처리',
        body: '저는 지난 약 3년간 Java 11과 Spring Boot 2.7을 중심으로 지도(GIS) 기반 인프라 통합 관제 및 실시간 모니터링 시스템의 백엔드를 설계·개발해 왔습니다. 핵심 관제 도메인과 외부 장비 연동 도메인을 Gradle 멀티모듈로 분리해 유지보수성을 높였고, 거점·연결 경로·사업·리포트 등 90여 개의 REST API와 Swagger 명세를 구축했습니다.\n\n특히 PostgreSQL(PostGIS)과 Hibernate Spatial을 활용해 좌표계 변환, 경로 길이 자동 산출, 커스텀 공간 함수를 통한 경유 거점 순서 계산을 구현했으며, WITH RECURSIVE 재귀 쿼리로 두 거점 간 최단 연결 경로(상위 5개)와 가용 자원을 단일 쿼리로 탐색하는 API를 개발했습니다. 또한 다수 외부 장비의 상태를 수집하는 과정에서 응답이 느린 진단 작업이 전체 주기를 지연시키는 문제를 해결하기 위해, 동적 ThreadPoolExecutor 병렬 스케줄러와 BlockingQueue 기반 비동기 워커 스레드를 분리하고 Spring Event와 SSE(SseEmitter)를 결합해 실시간 장애 알림 파이프라인을 안정화했습니다.',
      },
      {
        heading: '공통 모듈화 · 요구사항 스펙 구체화 및 공공기관 폐쇄망(Air-gapped) 구축·운영',
        body: '반복되는 비즈니스 로직을 구조화하는 데에도 집중했습니다. 대용량 리포트 다운로드 시 메모리 부하를 줄이기 위해 Apache POI 스트리밍(SXSSFWorkbook)과 어노테이션(@ExcelColumn)·Template Method 패턴 기반의 단일/다중 시트 엑셀 공통 모듈을 구현했고, 사업 정보·첨부파일·다중 엑셀 일괄 등록은 Facade 패턴 기반 단일 트랜잭션으로 묶어 데이터 정합성을 보장했습니다.\n\n또한 국토관리청·시청 등 인터넷이 완전히 차단된 공공기관 폐쇄망(Rocky Linux 9) 환경에 직접 서비스를 구축·납품했습니다. 로컬 DNF/YUM 저장소 구성, Docker 오프라인 이미지(docker load) 및 영속 볼륨 기반 DB 배포, firewalld 최소 포트 정책 적용, pg_dump/pg_restore 데이터 이관 및 PostGIS 확장 누락 여부를 점검하는 테이블 무결성 검증 절차를 표준 설치 가이드로 정립했습니다. 기관별 커스터마이징·수정 요청사항을 API와 DB 스키마 단위의 개발 스펙으로 구체화해 팀원들과 기능별 협업·통합을 진행하고, 운영 중 발생하는 현장 이슈도 로그와 DB를 직접 추적해 해결했습니다.',
      },
      {
        heading: '온프레미스 로컬 AI 멀티모달 서비스 직접 설계·운영 (개인 서버 실전 프로젝트)',
        body: '실무에서 다진 백엔드·Docker·운영 역량을 최신 AI 시스템으로 확장해, 현재 보고 계신 개인 서버(RTX 4060 8GB VRAM · Docker · Cloudflare Tunnel) 위에 세 가지 서비스를 직접 설계·배포해 운영하고 있습니다.\n\n첫째, Virtual AI 실시간 채팅 서비스는 FastAPI 백엔드, PostgreSQL(pgvector) 기반 단기/장기기억 승인·롤백 파이프라인, Ollama 로컬 LLM, STT/TTS 음성 처리, Live2D 아바타 립싱크까지 9개의 독립 Docker 컨테이너로 분리해 구성했습니다. 둘째, Qwen-Image 2.1 로컬 이미지·영상 스튜디오는 8GB VRAM 제약에서 발생하는 OOM 문제를 텍스트 인코더 CPU 오프로드, Batched CFG 비활성화, Ollama VRAM 자동 해제(keep_alive: 0) 설계로 해결하고, 네이티브 비동기 잡 폴링·SSE 진행률 표시·FFmpeg 영상 합성·HTTP 206 Range 스트리밍 재생까지 구현했습니다. 셋째, 이 모든 서비스를 단일 도메인(jig-project.xyz) 아래로 통합하는 Node.js 리버스 프록시 게이트웨이와 Docker 소켓 기반 통합 관리 대시보드(/admin), Windows WPF 데스크톱 컨트롤러까지 구축하며 설계부터 배포·운영 자동화까지 전 과정을 경험했습니다.',
      },
    ],
    aboutMeTitle: 'b. 나라는 사람 (성격 · 장단점 · 협업 스타일 · 입사 후 포부)',
    aboutMeSections: [
      {
        heading: '강점 — 코드 너머 실제 운영까지 끝까지 책임지는 오너십과 구조화 역량',
        body: '제 가장 큰 강점은 "기능이 로컬에서 돌아가는 것"에 만족하지 않고, "실제 운영 서버에서 장애 없이 안정적으로 서비스되는 것"까지 끝까지 책임지는 태도입니다. 폐쇄망 현장에서 DB 복원 시 PostGIS 확장이 빠져 공간 테이블 수가 불일치(36개 vs 32개)했던 문제를 겪은 뒤, 이후 모든 기관 배포에 적용할 수 있는 검증 체크리스트와 표준 설치 가이드를 문서화해 반복 오류를 크게 줄였습니다.\n\n협업에서는 모호한 요구사항을 API 입출력과 DB 스키마 단위로 명확히 정리해 공유하는 습관을 가지고 있습니다. 프론트엔드 기본 화면(Thymeleaf·jQuery 입력 폼, 버튼, 메인 화면 연동)과 Swagger 명세를 함께 관리하며 클라이언트 입장에서 쓰기 편한 인터페이스를 고민했고, 팀 내 불필요한 재작업을 줄이는 데 기여해 왔습니다.',
      },
      {
        heading: '보완점 — 완벽을 기하려는 디테일 집중과 우선순위 균형 잡기',
        body: '한 번 맡은 문제의 근본 원인을 끝까지 파고드는 성향 덕분에 장애 해결과 아키텍처 개선에 강점이 있지만, 때로는 세부 완성도에 과하게 시간을 쏟는 경향이 있습니다. 이를 보완하기 위해 작업에 들어가기 전 반드시 "핵심 동작(MVP) → 안정화 → 확장/리팩토링" 단계로 우선순위를 나누고, 일정과 영향 범위를 팀과 먼저 합의한 뒤 점진적으로 개선하는 방식을 실천하고 있습니다.',
      },
      {
        heading: '입사 후 포부 — 안정적인 백엔드 설계와 운영 효율을 함께 끌어올리는 개발자',
        body: '입사 후에는 그동안 쌓아 온 Java·Spring Boot·PostgreSQL 백엔드 개발 역량과 Rocky Linux·Docker 운영 경험을 바탕으로, 기존 서비스의 구조와 도메인 맥락을 빠르게 파악해 안정적인 기능 개발과 운영 품질 개선에 기여하겠습니다. 더 나아가 대용량 트래픽 환경에서의 성능 최적화와 자동화된 배포·모니터링 체계 구축, 그리고 필요한 경우 실무에 실질적인 가치를 더하는 AI 파이프라인 연동까지 유연하게 해낼 수 있는 백엔드 개발자로 꾸준히 성장하겠습니다.',
      },
    ],
  },

  // 4. 프로젝트 상세 (category: 'live' 현재 올라간 프로젝트 | 'work' 이전 회사 프로젝트)
  projects: [
    {
      id: 'virtual-ai',
      category: 'live',
      period: '2026 — 현재 (서비스 중)',
      role: '1인 설계 · 백엔드 · 마이크로서비스 인프라 구축',
      title: 'Virtual AI 실시간 음성 · Live2D 채팅 서비스',
      subtitle: 'pgvector 장기기억 파이프라인 + STT/TTS 음성 대화 + Live2D 아바타 립싱크',
      url: '/virtual-ai',
      ctaLabel: 'Virtual AI 바로 체험하기',
      imageUrl: '',
      tags: ['Python FastAPI', 'PostgreSQL pgvector', 'Ollama Qwen3', 'STT/TTS', 'Live2D', 'React/Vite', 'Docker (9 Containers)'],
      description:
        '로컬 LLM(Ollama Qwen3)과 PostgreSQL(pgvector) 기반 장기기억 승인·복원 워커를 결합한 실시간 인터랙티브 버츄얼 AI 채팅 플랫폼입니다. 음성 인식(STT)과 음성 합성(TTS) 오디오를 Live2D 웹 아바타의 실시간 립싱크와 연동했으며, DB·백엔드·메모리 워커·어드민 API·STT·TTS·Live2D·웹 프론트엔드 등 9개의 독립 Docker 컨테이너로 역할을 분리해 안정적으로 운영하고 있습니다.',
      achievements: [
        '단기 대화 컨텍스트와 pgvector 장기기억 추출·승인·롤백 워크플로우를 분리 설계해 기억 일관성 확보',
        'TTS 합성 오디오 스트림과 Live2D iframe 간 실시간 립싱크 및 감정 표현 연동 구현',
        '9개 Docker 컨테이너 네트워크 격리, 리소스 제한(mem_limit/pids_limit), 헬스체크 및 통합 프록시 라우팅 구축',
      ],
    },
    {
      id: 'make-image',
      category: 'live',
      period: '2026 — 현재 (서비스 중)',
      role: '1인 설계 · Node.js 백엔드 · GPU 추론 최적화 · 미디어 파이프라인',
      title: 'Qwen-Image 2.1 로컬 이미지 · 영상 생성 스튜디오',
      subtitle: 'RTX 4060 8GB VRAM GGUF 추론 최적화 + 한글 프롬프트 컴파일러 + FFmpeg MP4 합성',
      url: '/make-image/',
      ctaLabel: '이미지 · 영상 스튜디오 열기',
      imageUrl: '',
      tags: ['Node.js Express', 'SSE', 'stable-diffusion.cpp', 'CUDA 8GB VRAM', 'Ollama', 'FFmpeg', 'HTTP 206 Range'],
      description:
        '소비자용 RTX 4060(8GB VRAM) 단일 GPU 환경에서 7B DiT + 8B Qwen3-VL 구조의 Qwen-Image-2.1 모델을 안정적으로 구동하는 완전 로컬 크리에이티브 웹 스튜디오입니다. sd-server 네이티브 비동기 API와 SSE 스트리밍으로 실시간 스텝 진행률(Step 1/N → VAE)을 제공하고, Ollama 기반 한글→영문 프롬프트 최적화 및 FFmpeg xfade/zoompan MP4 영상 합성·HTTP 206 스트리밍 재생을 지원합니다.',
      achievements: [
        '텍스트 인코더 CPU 오프로드(--backend te=cpu), --batched-cfg off, --max-vram 및 Ollama keep_alive:0 자동 해제로 8GB VRAM 1024×1024 OOM 해결',
        '로컬 Abliterated GGUF 모델을 Ollama로 등록·재활용한 한글 프롬프트 컴파일러 및 2D 애니메이션 스타일 프리셋 구현',
        'FFmpeg 멀티 씬 영상 합성, HTTP 206 Range 스트리밍 플레이어, 프레임 PNG 캡처 및 원클릭 다운로드 구현',
      ],
    },
    {
      id: 'jig-portal',
      category: 'live',
      period: '2026 — 현재 (서비스 중)',
      role: '1인 설계 · 통합 게이트웨이 · Docker 소켓 제어 · WPF 컨트롤러',
      title: 'JIG 통합 포털 · 리버스 프록시 게이트웨이 & 통합 어드민',
      subtitle: '단일 도메인 멀티서비스 라우팅 + Docker 소켓 제어 대시보드 + Windows WPF 컨트롤러',
      url: '/admin',
      ctaLabel: '통합 관리 페이지 열기',
      imageUrl: '',
      tags: ['Node.js Express', 'http-proxy-middleware', 'Docker Engine API', 'Cloudflare Tunnel', 'PowerShell WPF'],
      description:
        '개인 포트폴리오(/), Virtual AI(/virtual-ai), 이미지 스튜디오(/make-image/), 통합 관리자(/admin)를 단일 HTTPS 도메인(jig-project.xyz) 아래로 통합 운영하는 게이트웨이 및 관리 플랫폼입니다. Docker Unix 소켓 API를 통해 12개 컨테이너의 그룹/개별 기동·중지·실시간 로그 조회와 Ollama VRAM 해제, 모델 스위칭, 포트폴리오·첨부파일 CMS 편집을 지원하며 Windows WPF 데스크톱 컨트롤러로 원클릭 제어가 가능합니다.',
      achievements: [
        'Cloudflare Tunnel + Express 리버스 프록시로 멀티 컨테이너 웹앱·WebSocket·SSE·정적 에셋 통합 라우팅',
        'HMAC 서명 HttpOnly 세션 쿠키 인증 및 Docker Engine 소켓 직접 통신 기반 실시간 컨테이너/로그 제어',
        'PowerShell Runspace + WPF GUI 기반 통합 데스크톱 컨트롤러로 전체 컨테이너 및 터널 서비스 일괄 제어',
      ],
    },
    {
      id: 'fiss-nms-backend',
      category: 'work',
      period: 'YYYY.MM — YYYY.MM (이전 회사 핵심 프로젝트)',
      role: '백엔드 핵심 개발 · 기본 화면(UI) 연동',
      title: '지도(GIS) 기반 인프라 통합 관제 및 실시간 모니터링 시스템',
      subtitle: 'Java 11 · Spring Boot 2.7 · PostGIS 공간 데이터 · 병렬 수집 · 비동기 장애 처리',
      url: '',
      ctaLabel: '',
      imageUrl: '',
      tags: ['Java 11', 'Spring Boot 2.7', 'Spring Data JPA', 'QueryDSL', 'PostgreSQL/PostGIS', 'Spring Security', 'Apache POI', 'Gradle Multi-Module', 'SSE'],
      description:
        '지자체 및 공공기관의 인프라(거점·연결 경로·장비)를 지도 위에서 통합 관리하고, 다수 외부 장비의 상태를 실시간으로 수집해 장애 발생 시 위치와 영향 범위를 관제하는 엔터프라이즈 웹 시스템입니다. 백엔드 핵심 도메인 API 설계·구현과 대용량 데이터·동시성 처리를 전담하고, Thymeleaf/jQuery 기반 관리자 기본 UI 연동을 함께 수행했습니다.',
      achievements: [
        '핵심 관제 도메인과 외부 장비 연동 도메인을 Gradle 멀티모듈로 분리하고 90여 개 REST API 및 Swagger 명세 구축',
        'PostgreSQL(PostGIS)·Hibernate Spatial 기반 공간 데이터 CRUD, 좌표계 변환 및 WITH RECURSIVE 재귀 쿼리 최단 경로(Top 5) 탐색 API 개발',
        'ThreadPoolExecutor 병렬 폴링 스케줄러와 BlockingQueue Producer-Consumer 비동기 워커 분리로 수집 지연 해소 및 SSE 실시간 장애 알림 구현',
        'Facade 패턴 단일 트랜잭션 일괄 등록 및 Apache POI SXSSFWorkbook + @ExcelColumn 어노테이션 기반 대용량 스트리밍 엑셀 공통 모듈 구축',
        'Spring Security 기반 세션 로그인, 역할별 접근 제어(RBAC), 동시 접속 1인 1세션 제한 및 사용자 작업 이력 추적 구현',
      ],
    },
    {
      id: 'public-airgapped-ops',
      category: 'work',
      period: 'YYYY.MM — YYYY.MM (이전 회사 현장 구축·운영)',
      role: '커스터마이징 개발 협업 · 공공기관 폐쇄망 구축·배포·운영',
      title: '공공기관 폐쇄망(Air-gapped) 오프라인 서버 구축·배포 표준화 및 운영',
      subtitle: '국토관리청 · 시청 등 인터넷 차단 환경 Rocky Linux 9 · Docker · PostgreSQL 구축 및 장애 대응',
      url: '',
      ctaLabel: '',
      imageUrl: '',
      tags: ['Rocky Linux 9', 'Local DNF Repo', 'Docker Offline', 'PostgreSQL 12', 'PostGIS', 'firewalld', 'systemd', 'pg_dump/pg_restore'],
      description:
        '외부 인터넷이 완전히 차단된 국토관리청·시청 등 공공기관 폐쇄망 서버에 관제 시스템을 안정적으로 설치·배포하고 운영한 프로젝트입니다. 기관별 커스터마이징 요청사항을 API·DB 스펙으로 구체화해 팀원들과 기능별 협업·통합을 진행하고, 오프라인 Linux·Docker·DB 구축 절차를 표준화해 다수 기관에 반복 납품했습니다.',
      achievements: [
        'Rocky Linux 9 로컬 DNF/YUM 저장소(BaseOS/AppStream) 구성 및 Docker·PostgreSQL·OpenJDK·GCC 오프라인 RPM 설치 체계 정립',
        'Docker 오프라인 이미지(docker load)·영속 볼륨(Volume) 기반 DB 컨테이너 구축(기관 정책에 따라 Native PostgreSQL·systemd 병행)',
        'DB 복원 시 PostGIS 확장 누락으로 공간 테이블이 일부 누락되는 이슈를 사전 차단하는 무결성 검증 절차(전체 테이블 수 확인) 표준화',
        'firewalld 최소 포트 방화벽 정책 적용, 운영 로그·DB 기반 현장 장애 원인 분석 및 긴급 패치 대응 수행',
      ],
    },
  ],

  // 5. 증명서 · 포트폴리오 파일 목록 (/admin에서 업로드·설명 편집·대표 포트폴리오 지정)
  documents: [],
};

export function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.mkdirSync(DOCS_DIR, { recursive: true });
}

function normalizeSkills(skills) {
  if (!Array.isArray(skills)) return DEFAULT_PROFILE.skills;
  return skills.map((cat) => ({
    category: String(cat?.category || '기타'),
    items: (Array.isArray(cat?.items) ? cat.items : []).map((it) =>
      typeof it === 'string'
        ? { name: it, level: 85 }
        : { name: String(it?.name || ''), level: Math.max(10, Math.min(100, Number(it?.level) || 80)) },
    ),
  }));
}

function normalizeProjects(projects) {
  if (!Array.isArray(projects) || !projects.length) return structuredClone(DEFAULT_PROFILE.projects);
  return projects.map((p, idx) => ({
    id: String(p?.id || `proj-${idx + 1}`),
    category: p?.category === 'work' ? 'work' : 'live',
    period: String(p?.period || ''),
    role: String(p?.role || ''),
    title: String(p?.title || ''),
    subtitle: String(p?.subtitle || ''),
    url: String(p?.url || ''),
    ctaLabel: String(p?.ctaLabel || ''),
    imageUrl: String(p?.imageUrl || ''),
    tags: Array.isArray(p?.tags) ? p.tags.map(String) : [],
    description: String(p?.description || ''),
    achievements: Array.isArray(p?.achievements) ? p.achievements.map(String) : [],
  }));
}

function normalizeDocuments(docs) {
  if (!Array.isArray(docs)) return [];
  return docs.map((d, idx) => ({
    id: String(d?.id || `doc-${idx + 1}`),
    title: String(d?.title || d?.originalName || '첨부 파일'),
    category: String(d?.category || '포트폴리오'),
    description: String(d?.description || ''),
    originalName: String(d?.originalName || ''),
    filename: String(d?.filename || ''),
    mimeType: String(d?.mimeType || 'application/octet-stream'),
    size: Number(d?.size || 0),
    url: String(d?.url || ''),
    isPrimaryPortfolio: Boolean(d?.isPrimaryPortfolio),
    uploadedAt: String(d?.uploadedAt || new Date().toISOString()),
  }));
}

export function loadProfile() {
  ensureDataDir();
  if (!fs.existsSync(PROFILE_FILE)) {
    fs.writeFileSync(PROFILE_FILE, JSON.stringify(DEFAULT_PROFILE, null, 2), 'utf8');
    return structuredClone(DEFAULT_PROFILE);
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(PROFILE_FILE, 'utf8'));
    // Auto-upgrade legacy v1 profile (preserving uploaded images/docs if any)
    if (!parsed.schemaVersion || parsed.schemaVersion < PROFILE_SCHEMA_VERSION) {
      const upgraded = {
        ...structuredClone(DEFAULT_PROFILE),
        avatarUrl: parsed.avatarUrl || '',
        coverUrl: parsed.coverUrl || '',
        documents: normalizeDocuments(parsed.documents),
      };
      // Preserve uploaded project thumbnails from v1
      if (Array.isArray(parsed.projects)) {
        for (const oldP of parsed.projects) {
          if (oldP?.id && oldP?.imageUrl) {
            const target = upgraded.projects.find((x) => x.id === oldP.id);
            if (target) target.imageUrl = oldP.imageUrl;
          }
        }
      }
      fs.writeFileSync(PROFILE_FILE, JSON.stringify(upgraded, null, 2), 'utf8');
      return upgraded;
    }

    const merged = {
      ...structuredClone(DEFAULT_PROFILE),
      ...parsed,
      schemaVersion: PROFILE_SCHEMA_VERSION,
      liveServices: Array.isArray(parsed.liveServices) && parsed.liveServices.length ? parsed.liveServices : structuredClone(DEFAULT_PROFILE.liveServices),
      skills: normalizeSkills(parsed.skills || DEFAULT_PROFILE.skills),
      projects: normalizeProjects(parsed.projects),
      experiences: Array.isArray(parsed.experiences) ? parsed.experiences : structuredClone(DEFAULT_PROFILE.experiences),
      education: Array.isArray(parsed.education) ? parsed.education : structuredClone(DEFAULT_PROFILE.education),
      certifications: Array.isArray(parsed.certifications) ? parsed.certifications : structuredClone(DEFAULT_PROFILE.certifications),
      activities: Array.isArray(parsed.activities) ? parsed.activities : structuredClone(DEFAULT_PROFILE.activities),
      customLinks: Array.isArray(parsed.customLinks) ? parsed.customLinks : [],
      coverLetter: {
        ...structuredClone(DEFAULT_PROFILE.coverLetter),
        ...(parsed.coverLetter || {}),
        careerAndTechSections: Array.isArray(parsed.coverLetter?.careerAndTechSections)
          ? parsed.coverLetter.careerAndTechSections
          : structuredClone(DEFAULT_PROFILE.coverLetter.careerAndTechSections),
        aboutMeSections: Array.isArray(parsed.coverLetter?.aboutMeSections)
          ? parsed.coverLetter.aboutMeSections
          : structuredClone(DEFAULT_PROFILE.coverLetter.aboutMeSections),
      },
      documents: normalizeDocuments(parsed.documents),
    };
    return merged;
  } catch {
    return structuredClone(DEFAULT_PROFILE);
  }
}

export function saveProfile(nextProfile) {
  ensureDataDir();
  const current = loadProfile();
  const merged = {
    ...current,
    ...(nextProfile || {}),
    schemaVersion: PROFILE_SCHEMA_VERSION,
  };
  merged.skills = normalizeSkills(merged.skills);
  merged.projects = normalizeProjects(merged.projects);
  merged.documents = normalizeDocuments(merged.documents);
  fs.writeFileSync(PROFILE_FILE, JSON.stringify(merged, null, 2), 'utf8');
  return merged;
}

function hashAdminPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function safeEqualStr(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export function verifyAdminPassword(supplied) {
  ensureDataDir();
  const input = String(supplied || '');
  if (fs.existsSync(AUTH_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8'));
      if (typeof parsed?.passwordHash === 'string' && parsed.passwordHash.startsWith('scrypt$')) {
        const [, salt, storedHex] = parsed.passwordHash.split('$');
        if (!salt || !storedHex) return false;
        const derivedHex = crypto.scryptSync(input, salt, 64).toString('hex');
        return safeEqualStr(derivedHex, storedHex);
      }
      if (parsed?.password) {
        const ok = safeEqualStr(input, String(parsed.password));
        if (ok) {
          // Transparently upgrade legacy plaintext password to salted scrypt hash
          saveAdminPassword(input);
        }
        return ok;
      }
    } catch {
      // fallback to env
    }
  }
  const envPw = process.env.ADMIN_PASSWORD || 'change-me-admin-password';
  return safeEqualStr(input, envPw);
}

export function loadAdminPassword() {
  ensureDataDir();
  if (fs.existsSync(AUTH_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8'));
      if (parsed?.password) return String(parsed.password);
    } catch {
      // fallback to env
    }
  }
  return process.env.ADMIN_PASSWORD || 'change-me-admin-password';
}

export function saveAdminPassword(newPassword) {
  ensureDataDir();
  fs.writeFileSync(
    AUTH_FILE,
    JSON.stringify({ passwordHash: hashAdminPassword(newPassword), updatedAt: new Date().toISOString() }, null, 2),
    'utf8',
  );
}

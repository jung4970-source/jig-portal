# JIG Unified Portal, Reverse Proxy Gateway & Admin

개인 이력서·포트폴리오 메인 페이지(`/`), 다중 마이크로서비스 리버스 프록시(`/gis-monitor/`, `/virtual-ai`, `/make-image/`), Docker Engine 소켓 기반 통합 관리 대시보드(`/admin`), Windows WPF 데스크톱 컨트롤러를 하나의 프로젝트로 통합한 포털 게이트웨이입니다.

## 주요 기능
- **포트폴리오 & 이력서 메인 (`/`)**: 라이트/다크 모드 전환, 우측 스크롤 연동 목차, A4 인쇄/PDF 저장, 증명서·포트폴리오 인라인 미리보기 및 다운로드
- **통합 리버스 프록시**: 단일 HTTPS 도메인 아래 다중 컨테이너 서비스(WebSocket · SSE 포함) 라우팅
- **통합 관리자 (`/admin`)**: HMAC HttpOnly 세션 쿠키 인증, Docker 소켓 기반 컨테이너/그룹 제어·실시간 로그 조회, 이력서/포트폴리오 CMS 및 문서 업로드
- **Windows 데스크톱 컨트롤러**: `JigProject-Control.vbs` / PowerShell WPF 기반 전체 서비스 일괄 제어

## 빠른 실행
```bash
cp .env.example .env
# .env 파일에서 ADMIN_PASSWORD 수정
docker compose up -d --build
```
- 개인 프로필 데이터와 업로드 파일(`data/`), 관리자 비밀번호(`.env`)는 `.gitignore`로 제외되어 있습니다.

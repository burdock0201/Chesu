# Chesu 온라인 멀티플레이어 + 런처 자동 업데이트 배포 가이드

친구에게 설치 파일(`.exe`) 링크를 보내 바로 멀티플레이하고, 추후 업데이트를 올리면 친구 PC의 런처가 자동으로 새 버전을 내려받는 구조입니다.

---

## 1단계. 멀티플레이 서버 24시간 호스팅 (1회)

루트 디렉터리에 `Dockerfile`, `render.yaml`, `railway.toml`이 준비되어 있습니다.

### Render 무료/유료 배포 예시
1. 현재 폴더를 GitHub 비공개/공개 리포지토리에 푸시합니다.
2. [Render](https://render.com) → **New + → Blueprint** (또는 Web Service → Docker)에서 해당 리포를 선택합니다. (`render.yaml`이 자동으로 포트 `8787`, 헬스체크 `/health`를 잡습니다.)
3. 배포 완료 후 발급된 주소(예: `https://chesu-server.onrender.com`)를 WebSocket 주소 `wss://chesu-server.onrender.com`으로 기록합니다.
   - 확인: 브라우저에서 `https://chesu-server.onrender.com/health` 접속 시 `{"ok":true,...}` 응답.

*(Railway를 쓸 경우 `railway.toml`이 동일하게 자동 인식됩니다.)*

---

## 2단계. 리포·서버 주소 연결 & 서명 비밀키 등록 (1회)

### 2-1. 클라이언트 기본 서버·업데이트 주소 설정
```powershell
pnpm release:config -- --repo <본인GitHub아이디>/<리포이름> --server wss://<배포된서버주소>
```
이 명령이 자동으로:
- [tauri.conf.json](apps/client/src-tauri/tauri.conf.json)의 업데이터 `endpoints`를 `https://github.com/<아이디>/<리포>/releases/latest/download/latest.json`으로 설정하고,
- [protocol/src/index.ts](packages/protocol/src/index.ts)의 `DEFAULT_SERVER_URL`을 `wss://...`로 고정합니다.

### 2-2. GitHub Actions 비밀키(Secrets) 등록
로컬 PC의 `C:\Users\<사용자>\.tauri\chesu.key` 파일 **전체 내용(1줄 텍스트)** 을 복사하여:
- GitHub 리포 → **Settings → Secrets and variables → Actions → Repository secrets**
  - `TAURI_SIGNING_PRIVATE_KEY`: `chesu.key` 내용 붙여넣기
  - *(선택)* `Variables` → `VITE_CHESU_SERVER_URL`: `wss://...` (스크립트로 이미 박았으면 생략 가능)

> ⚠️ `chesu.key` 비밀키는 절대 Git 커밋하거나 남에게 공유하지 마세요.

---

## 3단계. 배포 & 친구 다운로드 / 추후 자동 업데이트

### 첫 배포 (예: `0.1.0`)
```powershell
git add .
git commit -m "chore: release v0.1.0"
git tag v0.1.0
git push origin main --tags
```
GitHub Actions(`.github/workflows/release.yml`)가 자동으로 서명된 `Chesu_0.1.0_x64-setup.exe`, `.sig`, `latest.json`을 GitHub Releases에 업로드합니다.
- 친구에게는 GitHub Releases 페이지의 `Chesu_x.x.x_x64-setup.exe` 다운로드 링크만 보내면 됩니다.
- 설치 후 **온라인 → 방 만들기 → 방 코드 복사**로 친구가 바로 입장할 수 있습니다.

### 이후 업데이트 배포 (예: `0.2.0`)
코드를 수정한 뒤 버전만 올리고 태그를 푸시하면 끝납니다:
```powershell
pnpm version:bump 0.2.0
git add .
git commit -m "feat: update v0.2.0"
git tag v0.2.0
git push origin main --tags
```
친구 PC에서 기존 Chesu 앱을 켜면(또는 서버 버전 불일치로 `HELLO_REJECT`가 뜨면 / `설정 → 업데이트 확인` 클릭 시) 자동으로 `v0.2.0` 업데이트 창이 뜨고 **업데이트 후 재시작** 한 번으로 패치가 완료됩니다.

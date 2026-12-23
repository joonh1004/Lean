# Lean (린)

기대고 의지할 수 있는 개인 작업 공간. 로컬 서버는 Flask를 사용하고, 화면은 React로 작성합니다.

## 로컬 실행 (Windows PowerShell)

처음 설정할 때는 Python 3.12 이상과 Node.js가 필요합니다.

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm.cmd ci
npm.cmd run build:flask
.\.venv\Scripts\python.exe app.py
```

[http://127.0.0.1:5173](http://127.0.0.1:5173)을 엽니다. 다음 실행부터는 마지막 줄만 실행하면 됩니다. 화면 소스나 동기화 설정을 바꾼 뒤에는 `npm.cmd run build:flask`를 다시 실행합니다. 화면 개발 중에는 기존 `npm.cmd run dev`도 사용할 수 있습니다. 두 서버가 같은 포트를 사용하므로 전환 전에 기존 서버를 Ctrl+C로 종료합니다.

로그인하려면 프로젝트 루트의 `.env.local` 파일에 기존 Supabase 프로젝트 주소와 공개 키를 설정하고 다시 빌드합니다. 설정이 비어 있으면 앱은 Supabase 설정 안내를 표시합니다. [설정 방법](SYNC.md#owner-setup)

기존에도 이 주소로 Lean을 사용했다면 같은 브라우저 프로필에서 저장 기록을 계속 사용할 수 있습니다.

### 작업 대시보드 (로컬 전용)
모니터 서버가 `127.0.0.1:8765`에서 실행 중일 때, 로컬 Lean에서 **작업 대시보드**를 엽니다. Lean이 허용된 상태 필드만 읽어 자체 화면에 역할별 상태, 인계 기록, 별도 위임 작업의 관측 집계를 표시합니다. 모니터 화면 파일이나 원문 로그는 읽지 않습니다. 연결이 끊기면 마지막 관측을 남기고 애니메이션을 멈춥니다. 역할 상태와 위임 작업 수는 프로젝트 진행률이나 완료 여부를 뜻하지 않습니다.

GitHub Pages와 같은 정적 빌드는 메뉴와 안내만 표시하며 로컬 서비스에 접속하지 않습니다. 공개 주소와 로컬 주소(또는 다른 포트)의 Lean 데이터는 자동으로 공유되지 않습니다.

## 빌드 및 테스트
```bash
npm test
npx playwright install chromium
npx playwright test
npm run build -- --base ./
```
생성된 dist 폴더의 내용을 정적 웹 호스팅에 배포합니다. GitHub 저장소에 소스를 올리는 것과 GitHub Pages로 사이트를 공개하는 것은 별도 작업입니다.

## 파일
- app.py, lean_local.py: Flask 시작점과 로컬 기능
- index.html: React 시작 문서
- src/: 모든 React JSX, JavaScript, CSS 원본
- tests/: 단위·브라우저 테스트
- package.json, package-lock.json: 의존성 및 실행 명령
- playwright.config.cjs: 브라우저 테스트 설정

## 현재 기능과 한계
명언 관리·하루 진입, 오늘 화면, 할 일/일정 캘린더와 CRUD, 폴더·메모·링크 저장소 및 기록 연결을 포함합니다.
기본은 브라우저 저장입니다. **기기 동기화**는 소유자가 직접 구성하고 로그인한 뒤 전송을 확인해야 하는 선택 기능입니다. [설정·이전·충돌 해결·제한](SYNC.md)을 참조하세요. 저장하지 않은 문제 검토 초안은 동기화하지 않습니다.
기록은 접속한 origin의 localStorage에, 저장한 문제 이미지는 IndexedDB에 보관합니다. 브라우저 데이터를 삭제하면 유실될 수 있으며 다른 주소로 배포해도 자동 이전되지 않습니다. [문제은행 안내](PROBLEM_BANK.md)
이 소스에는 개발용 샘플 및 테스트용 문구가 있습니다. 실행 중인 브라우저의 실제 사용자 기록·프로필·자격증명은 포함하지 않습니다.

## 전달본
기존 프로젝트 personal-workspace의 검증된 스냅샷입니다. 내부 패키지명 및 화면의 Workspace 표기는 기존 구현을 유지했습니다.

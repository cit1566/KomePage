# 관심 이슈 `/issues` — 로컬 인계 및 이전 브라우저 자료

## 구현 범위

- 기존 Supabase Auth와 클라이언트가 연결된 `public.interest_issues`를 사용한다. 소유권은 DB RLS가 최종 강제하며 앱도 요청을 로그인 세션의 사용자 ID·토큰으로 고정한다. 등록·수정 payload는 제목, 링크, 메모, 분류만 포함하며 ID·소유자·시각은 DB가 결정한다.
- 조회 상태와 편집 폼은 계정 세션에만 속하는 화면 상태다. 브라우저 저장소 또는 공용 React Query 캐시에 이슈를 저장하지 않는다. 로그아웃·계정 교체 시 이 상태를 폐기하고 이전 요청을 취소한다. 이미 서버에서 처리한 변경을 클라이언트 취소가 되돌리지는 않는다.
- 등록·수정·삭제는 서버의 변경 응답을 확인한 뒤 목록을 다시 읽는다. 변경 결과가 모호하면 이중 제출을 피하도록 다시 읽기를 먼저 요구한다. 변경은 성공했지만 목록 갱신만 실패했다면 다시 읽기만 수행한다.
- 운영 테이블의 실제 권한은 확인하지 않았다. 제공된 테이블 화면은 테이블 존재의 근거일 뿐 RLS·grant 증거가 아니다. 운영 SQL 적용, 데이터 쓰기, 권한 변경, push·PR·배포는 이 작업 범위가 아니다. 배포 전에는 별도 승인 하에 운영 테이블의 열·기본값·트리거·RLS·grant를 읽기 전용으로 대조하고, 운영과 동일한 설정의 별도 프로젝트에서 비로그인/A/B 검증을 반복한다.

## 기존 브라우저 자료를 보존하고 수동으로 옮기기

새 화면은 예전 `localStorage` 키 `kome.interest-issues.v1`을 **읽거나 수정하거나 삭제하지 않는다**. 일괄 가져오기와 자동 동기화는 제공하지 않는다. 브라우저 자료에는 소유자 정보가 없으므로, 공유 기기에서는 본인 항목인지 확인할 수 없으면 옮기지 않는다.

1. 사이트 데이터를 지우기 전에 **기존과 같은 브라우저 프로필 및 기존 사이트 주소(프로토콜·호스트·포트)** 를 연다. 개발자 도구의 **Application/애플리케이션 → Local storage → 해당 사이트**(Firefox는 **Storage/저장소**)에서 `kome.interest-issues.v1` 값을 확인한다. 키가 없으면 다른 프로필·주소를 확인한다. 시크릿 브라우징 데이터를 닫았거나 삭제했으면 이 화면에서 복구할 수 없다.
2. 값을 수정하거나 지우지 말고 **전체 원문**을 로컬 텍스트 파일에 복사해 백업한다. 원문은 비공개로 보관한다. JSON을 읽을 수 없다면 원문을 보존한 상태에서 **사본**으로 복구한다. 채팅, 공개 문서, 외부 JSON 변환 사이트에 붙여넣지 않는다.
3. 기존 주소의 `/issues`에서 로그인한 뒤 화면의 **로그인 계정**이 넣으려는 계정인지 확인한다. 사본에서 옮길 항목의 제목·분류·링크·메모를 확인한다. 현재 목록에서 제목/링크를 검색해 네 필드가 같은 항목은 건너뛴다. 내용이 다른 유사 항목은 기존 행을 덮어쓰지 말고 수동으로 판단한다.
4. 원하는 항목만 **새 이슈 추가**로 한 건씩 입력한다. 기존 로컬 ID는 입력하지 않는다. 각 등록 후 목록에서 정확한 제목·링크·분류·메모를 확인하고, 마지막에 새 브라우저 세션에서 같은 계정으로 로그인해 확인한다. 원본 키와 백업은 검증 후에도 보관할 수 있다.

## 재현 명령

저장소 루트에서 실행한다. 기본 smoke는 로컬 Docker 데몬(`default` 컨텍스트의 Unix 소켓), 아래 로컬 이미지, 프로젝트 Node 및 npm 의존성만 사용한다. 브라우저는 선택 사항이다. 클라우드 키·환경 설정·실계정은 불필요하다. `tests/integration/interest-issues.fixture.sql`은 사용자 제공 SQL의 복사본이며 **격리 테스트 전용**이고, `supabase/migrations`에 들어가지 않는다.

```sh
npm ci
npm test
npm run lint
npm run build

# 아래 이미지가 로컬에 없을 때만 준비한다.
# docker pull postgres:17-alpine
# docker pull supabase/gotrue:v2.185.0
# docker pull postgrest/postgrest:v14.6
node tests/integration/interest-issues-smoke.mjs
```

Chromium 검증 예시(앱 의존성/록 파일에 브라우저 도구를 추가하지 않음):

```sh
npm install --prefix "$PWD/node_modules/.issues-browser" --no-save --package-lock=false playwright-core@1.65.1
ISSUES_PLAYWRIGHT_MODULE="$PWD/node_modules/.issues-browser/node_modules/playwright-core/index.mjs" \
ISSUES_CHROMIUM=/absolute/path/to/chrome \
node tests/integration/interest-issues-smoke.mjs --browser
```

- **단위/요청 계약:** 실제 SDK의 네트워크 경계만 가로채서 소유자 필터, 세션 토큰, 필드 허용 목록, 반환 행이 없을 때 실패 처리를 검증한다. SQL 권한의 증거는 아니다.
- **격리 DB/Auth:** 두 임시 GoTrue 계정에 실제 로그인해 PostgREST를 호출한다. 본인 CRUD·재로그인 지속성·DB 기본값/트리거·행 제한이 있는 다중 페이지 조회를 확인한다. 비로그인 읽기/쓰기 거부, A/B 상호 비공개, 직접 접근 시 권한 및 행 필터, denied write 이후 변경 없음을 확인한다.
- **격리 브라우저:** 로컬 Vite `/issues`와 같은 격리 서비스를 사용한다. GoTrue에서 실제 발급받은 합성 세션을 기존 SDK에 설치한다(메일 발송/매직 링크 전달 자체는 테스트하지 않는다). CRUD 후 재조회, 새 Chromium 컨텍스트에서 지속, 검색·필터, 같은 브라우저의 탭 간 계정 교체·로그아웃, 늦은 이전 응답과 작성 중 데이터 비노출, 브라우저 원본 보존을 확인한다. 응답 실패 테스트는 Chromium 라우팅 주입이며, 나머지 CRUD는 실제 격리 DB로 실행한다. 390px 화면 레이아웃을 점검하며 실물 휴대폰/운영 환경은 포함하지 않는다.
- 로컬 검증 환경: Node `v26.12.1`, npm `12.2.2`, Chrome for Testing `156.0.8078.80`. 종료 시 자체 생성한 컨테이너·임시 볼륨·네트워크만 제거한다.

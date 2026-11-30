# KOMEPAGE 캘린더 연동 · 운영 절차

## 화면과 신뢰 경계

- `/calendar`는 기존 날짜별 일기 섹션을 그대로 둔다. 캘린더는 `VITE_CALENDAR_DB_ENABLED=true`와 기존 Supabase 공개 URL/키가 모두 설정된 빌드에서만 DB에 연결하고, 나머지는 미연결로 표시한다.
- 공개 방문자는 `calendar_bookings`의 표시 필드만 읽는다. 예약을 등록하면 제목·설명·날짜·시간이 즉시 공개된다. 이 화면에는 비공개 초안이 없고, 개인/회사 자료를 입력하지 않는다.
- 수동 예약 수정·삭제는 이 사이트 전체의 `calendar_private.editors` 명단에 있는 인증 계정만 가능하다. 접근은 개별 소유권이 아닌 단일 사이트 편집 권한이며, ACL은 브라우저에서 볼 수 없다. Auth 세션을 재사용하되 사용자 수정 가능 메타데이터와 일기 편집 권한은 사용하지 않는다. DB 권한 회수는 기존 토큰에도 다음 요청부터 적용된다. UI는 재조회 전까지 편집 버튼을 잠시 표시할 수 있으나 RLS는 즉시 쓰기를 거부한다.
- 수동 예약의 수정·삭제는 반복 전체에 적용되며 삭제는 물리 삭제다. 같은 추가 대화상자에서 재시도한 요청은 같은 UUID를 사용하고, 이미 동일 내용으로 저장된 경우만 성공으로 처리한다. 여러 승인 편집자가 동시에 같은 수동 예약을 저장하면 마지막으로 성공한 변경이 남는다(버전 비교·변경 이력은 미구현).
- Hermes 행은 읽기 전용 스냅샷이다. **웹 화면은 실제 작업을 생성·수정·삭제·중지·실행하지 않는다.** 이 연동에는 스케줄러 쓰기 경로나 자동 실행/배포가 없다. 일기·이미지 마이그레이션/정책에는 변경이 없다.

## 격리 검증

월간 보드와 공통 메뉴의 브라우저 검증은 `CALENDAR_PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs node tests/integration/calendar-layout-browser.mjs`로 실행한다(Playwright Chromium 설치 필요). 실제 `/calendar`를 로컬에서 열되 API 응답은 합성 데이터로 대체한다. 스크린샷이 필요하면 `CALENDAR_SCREENSHOT_DIR`을 지정한다. 실제 Auth/DB 권한은 아래 별도 smoke test로 확인한다.

```sh
npm ci
npm test
npm run lint
npm run build
# 아래 세 이미지는 테스트 준비물이며 운영 프로젝트에 연결하지 않는다.
docker pull postgres:17-alpine
docker pull supabase/gotrue:v2.185.0
docker pull postgrest/postgrest:v14.6
node tests/integration/calendar-auth-smoke.mjs
```

- `npm test`: PGlite에서 실제 마이그레이션을 실행해 grants/RLS와 스냅샷 교체를 검증한다. 별도 SDK 테스트는 테스트용 HTTP 응답을 주입하며, 실제 Auth 검증을 대체하지 않는다. 라우트 SSR 테스트는 미리 채운 테스트용 쿼리 데이터만 사용한다.
- 별도 smoke test는 로컬 기본 Docker 소켓과 정해진 로컬 이미지만 사용해 임시 스택을 생성하고 정리한다. PostgreSQL은 호스트에 포트를 열지 않으며 Auth/REST는 임의 루프백 포트만 사용한다. 테스트 계정/비밀을 매번 생성하고 실제 GoTrue 로그인 토큰으로 PostgREST RPC, 편집·조회·RLS 거부를 확인한다. 기본 모드는 가상 원천으로 KST 연·월 경계와 멱등성을 검증한다. 캘린더 단독 스택이며 전체 Supabase 플랫폼 또는 운영 Auth 설정 검증으로 간주하지 않는다.

## 승인된 Hermes 메타데이터 가져오기 — 로컬 전용

2026-11-30 승인 목록으로 실제 로컬 Scheduled Jobs 저장소를 읽어 `activeWeekly=3`, `supportedWeekly=3`, `approved=1`, `publishable=1`, `missing=0`, `unsupported=0`을 확인했다. 승인된 토요일 일정 1건만 임시 격리 DB에 적재했으며, 익명 응답의 정확한 공개 제목·KST 날짜와 시각, 설명·원천 내부 필드의 미노출, 다른 작업 제외, 주간 반복 및 재적용 시 행 미갱신을 확인했다. 원천과 승인 파일의 바이트는 검증 전후 동일했고 테스트 스택은 제거했다. 운영 스케줄 변경·실행, 외부 게시, 운영 DB 연결은 하지 않았다.

위 승인 1건(토요일, 설명 미승인)을 재검증하려면 보호된 비공개 입력 경로를 `JOBS_FILE`, `APPROVALS_FILE`에 지정하고 아래 명령을 별도로 실행한다. 이 테스트는 임시 스택을 새로 만들며, 승인 값이나 작업 원문을 출력하지 않는다. 일반 승인 목록의 dry-run에는 아래 2단계 exporter를 사용한다.

```sh
node tests/integration/calendar-auth-smoke.mjs --approved-source "$JOBS_FILE" "$APPROVALS_FILE"
```

1. 작업 소유자가 주간 조사·검토의 **정확한 원천 작업 ID**, 임의로 생성한 별도 공개 UUID, 공개 제목·선택적 설명 및 일정 공개 범위를 비공개 경로에서 확인한다. 고정 주간 cron(요일 하나, 일정한 시·분), 무기한 반복, `UTC` 또는 `Asia/Seoul`만 지원한다. 원천에 시간대가 없으면 승인 카탈로그의 `source_timezone`에 운영자가 확인한 상속 시간대를 명시한다. 카탈로그는 저장소·웹·테스트 보고서에 올리지 않는다.
2. 원천이 맞는지 읽기 전용으로 확인한다. 이 경로는 작업을 실행하거나 수정할 수 있는 Hermes CLI를 호출하지 않는다. 원천 ID/제목/시간/프롬프트/전송정보를 출력하지 않는다.

   ```bash
   node scripts/export-calendar-hermes.mjs "$JOBS_FILE" "$APPROVALS_FILE"
   # 승인 없이 원천 형식과 호환 여부만 확인 (Bash)
   node scripts/export-calendar-hermes.mjs "$JOBS_FILE" <(printf '[]\n')
   ```

   카탈로그 형식 예시(가상값):

   ```json
   [{"job_id":"0123456789ab","id":"01234567-89ab-4def-8123-777777777777","title":"공개 승인된 주간 일정","source_timezone":"Asia/Seoul"}]
   ```

3. **승인 후 격리 DB에만** `supabase/migrations/20261130000100_calendar_bookings.sql`을 적용한다. 기존 Supabase `auth.uid()`와 역할을 사용한다. 운영자 전용 SQL 연결에서 검증한 Auth 사용자 UUID를 `insert into calendar_private.editors (user_id) values (…)`로 등록한다. 회수는 해당 ACL 행만 삭제한다. 브라우저에는 공개 URL/키만 둔다.
4. `--snapshot`으로 승인된 공개 표시 필드만 새 보호 파일에 저장한다. 실행상태·내역이 아니라 원천의 다음 실행 시각(KST)을 반복의 첫 날짜로 하는 **예정 일정**이다. 다음 동기화 후 과거 표시가 사라질 수 있다. 손상된 원천, 누락된 승인 ID, 지원하지 않는 승인 작업, 빈 승인 목록은 출력 없이 실패한다. 명시적으로 중지된 승인 작업은 제외된다. 아래 단계는 명시적 명령으로만 실행하며, 생성·적용을 동시에 한 운영자만 수행한다. 오래된 스냅샷을 재적용하거나 실패 후 기존 파일을 재사용하지 않는다.

   ```bash
   umask 077
   snapshot=$(mktemp "${TMPDIR:?}/kome-calendar.XXXXXXXX")
   (
     set -e
     trap 'rm -- "$snapshot"' EXIT
     node scripts/export-calendar-hermes.mjs "$JOBS_FILE" "$APPROVALS_FILE" --snapshot > "$snapshot"
     # 이 서비스명은 미리 검증한 전용 로컬 DB 연결 설정만 가리켜야 한다.
     PGSERVICE=kome_calendar_isolated CALENDAR_SNAPSHOT="$(< "$snapshot")" psql -X -v ON_ERROR_STOP=1 <<'SQL'
   \getenv snapshot CALENDAR_SNAPSHOT
   select calendar_private.replace_hermes_snapshot(:'snapshot'::jsonb);
   SQL
   )
   ```

   `replace_hermes_snapshot`은 웹 역할에 부여되지 않는다. 하나의 DB 트랜잭션에서 Hermes 행만 교체한다. 같은 스냅샷을 재입력하면 변경된 값이 없는 행은 갱신하지 않는다. 수동 행 ID 충돌은 전체 스냅샷을 거부한다. 적용 후 무권한 클라이언트로 읽어 확인하고, 원천 세부값을 로그나 캡처에 올리지 않는다.

## 활성화 · 복구 · 이후 승인

- 승인된 격리 환경에서 마이그레이션 적용, 익명·미승인·승인 계정 검증, 실제 승인된 목록으로 로컬 dry-run과 읽기 검증을 마친 뒤 캘린더 연결 플래그를 켠 빌드로 테스트한다. 프로덕션 전환은 이 작업의 승인이 아니다. 전체 공개 메타데이터가 이미 DB에 들어 있다면 플래그만 꺼도 API의 공개 조회는 남는다.
- Hermes 게시만 되돌리려면 운영자 SQL 세션에서 `select calendar_private.replace_hermes_snapshot('[]'::jsonb);`을 사용한다. 수동 예약은 유지된다. 캘린더 자체를 비활성화하려면 플래그를 끈 빌드로 되돌린다. DB의 공개 조회를 즉시 중단해야 하면 `revoke select on public.calendar_bookings from anon, authenticated;`를 별도로 적용한다. 웹의 쓰기 권한은 ACL을 회수하여 중단한다. 데이터를 보존해 백업·검증한 후에만 승인된 추후 마이그레이션으로 전용 테이블/스키마를 제거한다. 일기·이미지 정책은 건드리지 않는다.
- 추후 실행 스케줄 쓰기는 별도 승인과 프로젝트다. 승인된 정적 템플릿 카탈로그, 전용 격리 프로필/저장소와 제한된 gateway, 좁은 서버 인증, 재시도 및 충돌 처리, 실제 상태 재조회, 전송 차단을 비운영 환경에서 먼저 검증해야 한다. 브라우저가 프롬프트·명령·도구·전송 위치를 받아 스케줄러에 넘기는 방식은 사용하지 않는다.

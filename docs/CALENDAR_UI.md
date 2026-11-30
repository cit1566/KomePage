# 캘린더 UI 통합 계약

`/calendar`는 기존 메뉴와 날짜별 일기를 유지한다. `src/pages/CalendarPage.tsx`는 라우트 조립 지점이고, `src/pages/CalendarView.tsx`의 기본 내보내기는 서버/인증 코드가 없는 표현 컴포넌트다. 연결 플래그나 Supabase 설정이 없을 때 예약 입력은 `{ status: 'unconnected' }`이며, 예제 데이터나 수정 동작을 노출하지 않는다. DB 연동과 실행 경계는 [캘린더 연동 절차](CALENDAR_INTEGRATION.md)를 참고한다.

## 데이터 주입

- `bookingState`: `{ status: 'unconnected' }`, `{ status: 'loading' }`, `{ status: 'error', onRetry?: () => void }`, `{ status: 'ready', bookings: readonly CalendarBooking[] }`.
- `CalendarBooking` (`src/libs/calendar.ts`): `BookingDraft & { id: string; editable?: boolean }`. `id`는 전체 데이터에서 유일하고 안정적이어야 하며, 주간 반복도 모든 회차가 동일 ID를 사용한다. 동기화된 조회 전용 항목은 `editable: false`로 표시한다. 브라우저에는 공개가 승인된 제목/설명만 전달한다.
- `BookingDraft`: `{ title: string; date: string; time?: string; description?: string; repeat: 'none' | 'weekly'; until?: string }`. 날짜는 `YYYY-MM-DD`, 시간은 `HH:mm`인 **Asia/Seoul 벽시계 값**이다. 원천이 UTC 인스턴트나 다른 시간대를 사용하면 어댑터에서 해당 표시 값으로 변환해야 한다. 시간 없음은 미지정이며 자정으로 해석하지 않는다.
- `date`는 단건 날짜 또는 주간 시리즈의 최초 회차다. `until`은 `weekly`의 선택적 포함 종료일이다. UI는 주 7일 간격으로 현재 표시 월만 확장한다. 회차별 편집/건너뛰기 및 복합 반복은 이 계약에 없다. 같은 날짜의 표시 순서는 입력 순서이므로 원하는 순서는 어댑터에서 정한다. 월 이동을 위해 최초 회차가 이전 월인 시리즈도 포함해 조회 가능한 항목을 주입한다.
- `today?: string`은 기본 `Asia/Seoul` 오늘을 대신하는 테스트/주입 지점이다. 기존 일기 데이터는 별도 `daySupplement` 슬롯으로 유지한다.

## 변경 콜백

- `canEdit?: boolean` 기본 `false`. `true`이고 해당 콜백이 주입된 경우에만 버튼을 표시한다. 개별 `editable: false` 예약은 권한 있는 사용자에게도 수정/삭제를 제공하지 않는다.
- `onCreate(draft, requestId)`, `onUpdate(id, draft)`, `onDelete(id)` 각각 `void | Promise<void>`. `requestId`는 한 생성 대화상자 안에서 재시도해도 유지되는 UUID다. `draft`는 전체 편집 필드이며 비워 둔 선택 값은 생략되므로 전체 수정 시 기존 해당 값을 지운다는 의미다. 수정/삭제는 회차가 아닌 원본 예약 또는 시리즈 `id`를 전송한다.
- 어댑터는 성공 후 주입 데이터를 직접 갱신하거나 재조회하고 실패하면 throw/reject한다. UI가 일정 상태를 낙관적으로 바꾸거나 실패 세부 정보를 화면에 노출하지 않는다. 백그라운드 재조회 중 이미 보유한 유효 데이터는 `ready`를 유지하면 열린 상세가 불필요하게 닫히지 않는다. 인증/권한과 입력 검증은 서버에서 별도로 강제한다. 이 계약은 캘린더 레코드용이며 실제 실행 예약, 명령 또는 전송 설정을 다루지 않는다.

## 격리 검증

```sh
npm ci --ignore-scripts
npm test
npm run lint
npm run build
npm run dev -- --host 127.0.0.1 --port 4177 --strictPort
```

- `/calendar`: 예약 미연결 상태, 기존 메뉴·일기 섹션, 예약 CRUD 미노출. 데이터 연결 변수 없는 로컬 환경에서 확인한다.
- `/tests/fixtures/calendar-ui.html`: 개발 서버 전용 합성 데이터. 기본 `canEdit=false`; `?edit=1`로 메모리 콜백을 켠다. `?status=loading`, `?status=error`, `?empty`, `?edit=1&fail`, `?edit=1&slow`로 상태를 재현한다. `slow` 확인 후 DevTools에서 `window.dispatchEvent(new Event('fixture-release-delete'))`로 대기 중인 fixture 삭제를 끝낸다. 이 페이지와 합성 데이터는 프로덕션 빌드 엔트리가 아니다.
- 브라우저 점검: 이전/다음/오늘 및 12→1월, 반복 시작/종료·회차 날짜, 4건인 날짜의 `2건 더`와 모바일 카운트/바로가기, Enter/Tab/Esc 및 초점 복귀, 공개/읽기 전용 제어 숨김, 신규/수정의 콜백 payload, 취소 시 삭제 호출 없음, 삭제 대기 중 중복·Esc 방지와 실패 안내. 이 fixture 자체는 실데이터 접근이나 서버 권한을 검증하지 않는다.

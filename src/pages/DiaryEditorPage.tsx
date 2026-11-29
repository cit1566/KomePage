import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { authKeys, diaryKeys, useCreateDiary, useCurrentUser, useDiary, useUpdateDiary } from "@/hooks/useDiarys";
import { canWriteDiary } from "@/libs/auth/diaryAuthor";
import { toDiaryPayload, validateDiary, type DiaryFormValues } from "@/libs/api/diaryValidation";
import styles from "./WriteDiaryPage.module.css";
import { CheckIcon, LeftArrow } from "@/components/Atom/SVG";

const TAGS = ["일상", "생각", "기록", "추억", "감정", "여행"];
const MOODS = ["행복해요", "평온해요", "생각이 많아요", "슬퍼요", "화가 나요", "사랑스러워요"];
const WEATHERS = ["맑음", "구름 조금", "비", "눈", "안개", "무지개"];
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const paragraphsFrom = (value: unknown) => Array.isArray(value)
  ? value.filter((part): part is string => typeof part === "string").join("\n\n")
  : typeof value === "string" ? value : "";
const dateForInput = (value: string) => /^\d{4}\.\d{2}\.\d{2}$/.test(value) ? value.replaceAll(".", "-") : value.slice(0, 10);

export default function DiaryEditorPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const userQuery = useCurrentUser();
  const diaryQuery = useDiary(id);
  const createMutation = useCreateDiary();
  const updateMutation = useUpdateDiary();
  const diary = diaryQuery.data;
  const [values, setValues] = useState<DiaryFormValues>({ title: "", content: "", date: today(), excerpt: "", tag: "", imageUrl: "", alt: "", mood: "", weather: "" });
  const [isDirty, setIsDirty] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const initialValues: DiaryFormValues | null = diary ? {
      title: diary.title, content: paragraphsFrom(diary.content), date: dateForInput(diary.date),
      excerpt: diary.excerpt ?? "", tag: diary.tag ?? "", imageUrl: diary.img ?? "",
      alt: diary.alt ?? "", mood: diary.mood ?? "", weather: diary.weather ?? "",
  } : null;
  const currentValues = isEdit && initialValues && !isDirty ? initialValues : values;

  const charCount = useMemo(() => currentValues.content.replace(/\s/g, "").length, [currentValues.content]);
  const change = (key: keyof DiaryFormValues, value: string) => {
    setIsDirty(true);
    setValues((current) => ({ ...current, [key]: value }));
  };
  const canEdit = canWriteDiary(userQuery.data) && Boolean(diary && userQuery.data && diary.user_id === userQuery.data.id);
  const busy = isSaving || createMutation.isPending || updateMutation.isPending;

  const save = async (status: "published" | "draft") => {
    const validation = validateDiary(currentValues);
    if (validation) { setErrorMessage(validation); return; }
    if (!userQuery.data) { setErrorMessage("저장하려면 먼저 로그인해 주세요."); return; }
    if (!canWriteDiary(userQuery.data)) { setErrorMessage("로그인 상태를 확인할 수 없습니다. 다시 로그인해 주세요."); return; }
    setIsSaving(true);
    setErrorMessage("");
    try {
      const payload = toDiaryPayload(currentValues, userQuery.data.id, status);
      if (isEdit && id) {
        const updated = await updateMutation.mutateAsync({ id, input: payload });
        await queryClient.invalidateQueries({ queryKey: diaryKeys.detail(updated.id) });
        await queryClient.invalidateQueries({ queryKey: authKeys.user });
        navigate(`/diary/${updated.id}`);
      } else {
        const created = await createMutation.mutateAsync(payload);
        navigate(`/diary/${created.id}`);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "저장에 실패했습니다.");
    } finally { setIsSaving(false); }
  };

  if (userQuery.isLoading || (isEdit && diaryQuery.isLoading)) return <main className={styles.write_page}><section className={styles.write_guard}><p>불러오는 중...</p></section></main>;
  if (userQuery.error) return <main className={styles.write_page}><section className={styles.write_guard}><p className={styles.write_alert} role="alert">로그인 상태를 확인하지 못했습니다. Supabase 설정을 확인해 주세요.</p></section></main>;
  if (!userQuery.data) return <main className={styles.write_page}><section className={styles.write_guard}><h1>로그인이 필요합니다</h1><p>일기를 작성하거나 수정하려면 로그인해 주세요.</p><Link to={`/login?returnTo=${encodeURIComponent(window.location.pathname)}`}>이메일 로그인</Link></section></main>;
  if (!canWriteDiary(userQuery.data)) return <main className={styles.write_page}><section className={styles.write_guard}><h1>로그인 상태를 확인할 수 없습니다</h1><p>다시 로그인한 뒤 시도해 주세요.</p><Link to="/login">이메일 로그인</Link></section></main>;
  if (isEdit && (diaryQuery.error || !diary)) return <main className={styles.write_page}><section className={styles.write_guard}><p className={styles.write_alert} role="alert">일기를 찾을 수 없습니다.</p><Link to="/diary">목록으로</Link></section></main>;
  if (isEdit && !canEdit) return <main className={styles.write_page}><section className={styles.write_guard}><p className={styles.write_alert} role="alert">이 일기를 수정할 권한이 없습니다.</p><Link to="/diary">목록으로</Link></section></main>;

  const paragraphCount = currentValues.content.split(/\n\s*\n/).filter((part) => part.trim()).length;
  return (
    <main className={styles.write_page}>
      <div className={styles.write_toolbar}>
        <Link to={isEdit && id ? `/diary/${id}` : "/diary"} className={styles.write_toolbar__back}><LeftArrow /> 취소</Link>
        <div className={styles.write_toolbar__meta}><span>{charCount.toLocaleString()}자</span><span>·</span><span>약 {Math.max(1, Math.round(charCount / 200))}분 읽기</span></div>
        <div className={styles.write_toolbar__actions}>
          <button type="button" className={`${styles.write_btn} ${styles.write_btn__ghost}`} disabled={busy} onClick={() => void save("draft")}>임시저장</button>
          <button type="button" className={`${styles.write_btn} ${styles.write_btn__primary}`} disabled={busy} onClick={() => void save("published")}>{busy ? "저장 중..." : <><CheckIcon /> {isEdit ? "수정 완료" : "발행하기"}</>}</button>
        </div>
      </div>
      <div className={styles.write_layout}>
        <section className={styles.write_editor}>
          {currentValues.imageUrl && <img src={currentValues.imageUrl} alt={currentValues.alt || "커버 미리보기"} className={styles.write_cover__img} />}
          <label htmlFor="diary-image-url">커버 이미지 URL (선택)</label>
          <input id="diary-image-url" type="url" value={currentValues.imageUrl} onChange={(event) => change("imageUrl", event.target.value)} placeholder="https://..." />
          <label htmlFor="diary-date">작성일</label>
          <input id="diary-date" type="date" value={currentValues.date} onChange={(event) => change("date", event.target.value)} required />
          <textarea id="diary-title" className={styles.write_title_input} placeholder="제목을 입력하세요" rows={1} value={currentValues.title} onChange={(event) => change("title", event.target.value)} />
          <div className={styles.write_divider} />
          <textarea id="diary-content" className={styles.write_body_input} placeholder="문단 사이에 빈 줄을 넣어 일기를 작성하세요." rows={16} value={currentValues.content} onChange={(event) => change("content", event.target.value)} />
          <label htmlFor="diary-excerpt">요약 (선택)</label>
          <textarea id="diary-excerpt" value={currentValues.excerpt} onChange={(event) => change("excerpt", event.target.value)} rows={3} placeholder="비워두면 본문 앞부분을 사용합니다." />
          <label htmlFor="diary-image-alt">이미지 설명 (선택)</label>
          <input id="diary-image-alt" value={currentValues.alt} onChange={(event) => change("alt", event.target.value)} placeholder="이미지 대체 텍스트" />
        </section>
        <aside className={styles.write_sidebar}>
          <label htmlFor="diary-tag">태그</label><select id="diary-tag" value={currentValues.tag} onChange={(event) => change("tag", event.target.value)}><option value="">선택 안 함</option>{TAGS.map((tag) => <option key={tag}>{tag}</option>)}</select>
          <label htmlFor="diary-mood">오늘의 기분</label><select id="diary-mood" value={currentValues.mood} onChange={(event) => change("mood", event.target.value)}><option value="">선택 안 함</option>{MOODS.map((mood) => <option key={mood}>{mood}</option>)}</select>
          <label htmlFor="diary-weather">날씨</label><select id="diary-weather" value={currentValues.weather} onChange={(event) => change("weather", event.target.value)}><option value="">선택 안 함</option>{WEATHERS.map((weather) => <option key={weather}>{weather}</option>)}</select>
          <p>문단 {paragraphCount}개 · 작성일 {currentValues.date}</p>
          {!userQuery.data && <p>저장하려면 <Link to="/login">로그인</Link>이 필요합니다.</p>}
        </aside>
      </div>
      {errorMessage && <p className={styles.write_alert} role="alert">{errorMessage}</p>}
    </main>
  );
}

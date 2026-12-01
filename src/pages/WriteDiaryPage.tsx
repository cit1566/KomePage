import { LoadingSkeleton } from '@/components/LoadingSkeleton';
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  authKeys,
  diaryKeys,
  useCreateDiary,
  useCurrentUser,
  useDiary,
  useUpdateDiary,
} from "@/hooks/useDiarys";
import { canWriteDiary } from "@/libs/auth/diaryAuthor";
import { applyDiaryFormChange, diaryFormValuesFromDiary } from "@/libs/api/diaryForm";
import { toDiaryPayload, validateDiary, type DiaryFormValues } from "@/libs/api/diaryValidation";
import { diaryImageUploadsEnabled, removeDiaryImageIfOwned, uploadDiaryImage } from "@/libs/storage/diaryImage";
import { getExternalDiaryImageUrl, getOwnedDiaryImagePath, validateDiaryImageFile } from "@/libs/storage/diaryImageRules";
import DiaryImage from "@/components/DiaryImage";
import styles from "./WriteDiaryPage.module.css";
import { CheckIcon, ImgIcon, LeftArrow, UploadIcon } from "@/components/Atom/SVG";

const TAGS = ["일상", "생각", "기록", "추억", "감정", "여행"];

const MOODS = [
  { icon: "😊", label: "행복해요" },
  { icon: "😌", label: "평온해요" },
  { icon: "🤔", label: "생각이 많아요" },
  { icon: "😢", label: "슬퍼요" },
  { icon: "😤", label: "화가 나요" },
  { icon: "🥰", label: "사랑스러워요" },
];

const WEATHERS = [
  { icon: "☀️", label: "맑음" },
  { icon: "⛅", label: "구름 조금" },
  { icon: "🌧️", label: "비" },
  { icon: "❄️", label: "눈" },
  { icon: "🌫️", label: "안개" },
  { icon: "🌈", label: "무지개" },
];

function today(): string {
  const date = new Date();
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function emptyValues(): DiaryFormValues {
  return {
    title: "",
    content: "",
    date: today(),
    excerpt: "",
    tag: "",
    imageUrl: "",
    alt: "",
    mood: "",
    weather: "",
  };
}

function displayDate(value: string): string {
  return value.replaceAll("-", ".");
}

export default function WriteDiaryPage() {
  const { id } = useParams();
  const user = useCurrentUser();
  return <DiaryEditor key={`${user.data?.id ?? "anonymous"}:${id ?? "new-diary"}`} id={id} />;
}

function DiaryEditor({ id }: { id: string | undefined }) {
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const userQuery = useCurrentUser();
  const diaryQuery = useDiary(id);
  const createMutation = useCreateDiary();
  const updateMutation = useUpdateDiary();
  const diary = diaryQuery.data;
  const [values, setValues] = useState<DiaryFormValues>(emptyValues);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [pendingImage, setPendingImage] = useState<{ file: File; preview: string } | null>(null);
  const [isImageFieldsOpen, setIsImageFieldsOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const errorAlertRef = useRef<HTMLDivElement>(null);

  const initialValues = diary ? diaryFormValuesFromDiary(diary) : null;
  const currentValues = isEdit && initialValues && !isDirty ? initialValues : values;
  const storedImage = diary?.img === currentValues.imageUrl && diary.user_id
    ? getOwnedDiaryImagePath(currentValues.imageUrl, diary.user_id)
    : null;
  const externalImage = getExternalDiaryImageUrl(currentValues.imageUrl);
  const hasCover = Boolean(pendingImage || storedImage || externalImage);
  const charCount = useMemo(
    () => currentValues.content.replace(/\s/g, "").length,
    [currentValues.content],
  );
  const readTime = Math.max(1, Math.round(charCount / 200));
  const coverStatus = !diaryImageUploadsEnabled
    ? pendingImage
      ? "선택한 파일은 미리보기 상태예요. Storage 설정 전에는 저장할 수 없어요."
      : "파일은 미리 볼 수 있지만, Storage 설정 전에는 업로드되지 않아요."
    : pendingImage
      ? isSaving ? "이미지가 포함된 일기를 저장하는 중이에요." : "아직 업로드되지 않았어요. 일기를 저장할 때 업로드돼요."
      : "JPEG, PNG, WebP, AVIF · 5 MiB 이하";
  const paragraphCount = currentValues.content
    .split(/\n\s*\n/)
    .filter((part) => part.trim()).length;
  const isSaveDisabled =
    isSaving || createMutation.isPending || updateMutation.isPending ||
    !currentValues.title.trim() || !currentValues.content.trim();
  const canEdit = Boolean(
    diary && userQuery.data && diary.user_id === userQuery.data.id,
  );

  useEffect(() => {
    const title = titleRef.current;
    if (!title) return;
    title.style.height = "auto";
    title.style.height = `${title.scrollHeight}px`;
  }, [currentValues.title]);

  useEffect(() => {
    if (pendingImage) return () => URL.revokeObjectURL(pendingImage.preview);
  }, [pendingImage]);

  useEffect(() => {
    if (errorMessage) errorAlertRef.current?.scrollIntoView({ block: "center" });
  }, [errorMessage]);

  const change = (key: keyof DiaryFormValues, value: string) => {
    setIsDirty(true);
    setErrorMessage("");
    setValues((current) =>
      applyDiaryFormChange(current, initialValues, isEdit, isDirty, key, value),
    );
  };

  const handleImageFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file || isSaving) return;

    const validationError = validateDiaryImageFile(file);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }
    const user = userQuery.data;
    if (!user || !canWriteDiary(user)) {
      setErrorMessage("이미지를 첨부하려면 로그인 상태를 확인해 주세요.");
      return;
    }
    if (isEdit && !canEdit) {
      setErrorMessage("이 일기에 이미지를 첨부할 권한이 없습니다.");
      return;
    }

    setErrorMessage("");
    setPendingImage({ file, preview: URL.createObjectURL(file) });
  };

  const save = async (status: "published" | "draft") => {
    if (isSaveDisabled) return;
    if (pendingImage && !diaryImageUploadsEnabled) {
      setErrorMessage("파일 업로드가 아직 연결되지 않았어요. 파일 선택을 취소하면 일기는 저장할 수 있어요.");
      return;
    }
    const validation = validateDiary(storedImage || pendingImage ? { ...currentValues, imageUrl: "" } : currentValues);
    if (validation) {
      setErrorMessage(validation);
      return;
    }
    const user = userQuery.data;
    if (!user || !canWriteDiary(user)) {
      setErrorMessage("저장하려면 로그인 상태를 확인해 주세요.");
      return;
    }
    if (isEdit && !canEdit) {
      setErrorMessage("이 일기를 수정할 권한이 없습니다.");
      return;
    }

    setIsSaving(true);
    setErrorMessage("");
    try {
      const imageUrl = pendingImage ? (await uploadDiaryImage(pendingImage.file, user.id)).reference : currentValues.imageUrl;
      const payload = toDiaryPayload({ ...currentValues, imageUrl }, user.id, status);
      if (isEdit && id) {
        const updated = await updateMutation.mutateAsync({ id, input: payload });
        await queryClient.invalidateQueries({ queryKey: diaryKeys.detail(updated.id) });
        await queryClient.invalidateQueries({ queryKey: authKeys.user });
        if (initialValues?.imageUrl && initialValues.imageUrl !== imageUrl) {
          try {
            await removeDiaryImageIfOwned(initialValues.imageUrl, user.id);
          } catch {
            // The diary update has already succeeded; a failed cleanup only leaves an orphaned object.
          }
        }
        navigate(`/diary/${updated.id}`);
      } else {
        const created = await createMutation.mutateAsync(payload);
        navigate(`/diary/${created.id}`);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "저장에 실패했습니다.");
    } finally {
      setIsSaving(false);
    }
  };

  if (userQuery.isLoading || (isEdit && diaryQuery.isLoading)) {
    return (
      <main className={styles.write_page}>
        <LoadingSkeleton shape="editor" label="일기 편집 화면을 준비하는 중이에요." />
      </main>
    );
  }
  if (userQuery.error) {
    return (
      <main className={styles.write_page}>
        <section className={styles.write_access_state}>
          <p className={styles.write_alert} role="alert">로그인 상태를 확인하지 못했습니다. Supabase 설정을 확인해 주세요.</p>
        </section>
      </main>
    );
  }
  if (!userQuery.data) {
    return (
      <main className={styles.write_page}>
        <section className={styles.write_access_state}>
          <h1>로그인이 필요합니다</h1>
          <p>일기를 작성하거나 수정하려면 로그인해 주세요.</p>
          <Link to={`/login?returnTo=${encodeURIComponent(window.location.pathname)}`}>이메일 로그인</Link>
        </section>
      </main>
    );
  }
  if (!canWriteDiary(userQuery.data)) {
    return (
      <main className={styles.write_page}>
        <section className={styles.write_access_state}>
          <h1>로그인 상태를 확인할 수 없습니다</h1>
          <p>다시 로그인한 뒤 시도해 주세요.</p>
          <Link to="/login">이메일 로그인</Link>
        </section>
      </main>
    );
  }
  if (isEdit && (diaryQuery.error || !diary)) {
    return (
      <main className={styles.write_page}>
        <section className={styles.write_access_state}>
          <p className={styles.write_alert} role="alert">일기를 찾을 수 없습니다.</p>
          <Link to="/diary">목록으로</Link>
        </section>
      </main>
    );
  }
  if (isEdit && !canEdit) {
    return (
      <main className={styles.write_page}>
        <section className={styles.write_access_state}>
          <p className={styles.write_alert} role="alert">이 일기를 수정할 권한이 없습니다.</p>
          <Link to="/diary">목록으로</Link>
        </section>
      </main>
    );
  }

  return (
    <main className={styles.write_page}>
      {/* 툴바 */}
      <div className={styles.write_toolbar}>
        <Link
          to={isEdit && id ? `/diary/${id}` : "/diary"}
          className={styles.write_toolbar__back}
        >
          <LeftArrow />
          {isEdit ? "일기로 돌아가기" : "일기 목록"}
        </Link>

        <div className={styles.write_toolbar__meta}>
          <span className={styles.write_toolbar__stat}>{charCount.toLocaleString()}자</span>
          {charCount > 0 && <>
            <span className={styles.write_toolbar__sep}>·</span>
            <span className={`${styles.write_toolbar__stat} ${styles.write_toolbar__reading}`}>약 {readTime}분 읽기</span>
          </>}
        </div>

        <div className={styles.write_toolbar__actions}>
          <button
            type="button"
            className={`${styles.write_btn} ${styles.write_btn__ghost} ${
              isSaveDisabled ? styles.write_btn__disabled : ""
            }`}
            onClick={() => void save(diary?.status === "draft" ? "published" : "draft")}
            disabled={isSaveDisabled}
          >
            {diary?.status === "draft" ? "발행하기" : diary?.status === "published" ? "발행 취소" : "임시저장"}
          </button>
          <button
            type="button"
            className={`${styles.write_btn} ${styles.write_btn__primary} ${
              isSaveDisabled ? styles.write_btn__disabled : ""
            }`}
            onClick={() => void save(diary?.status === "draft" ? "draft" : "published")}
            disabled={isSaveDisabled}
          >
            {isSaving ? "저장 중..." : <><CheckIcon /> {isEdit ? "수정 완료" : "발행하기"}</>}
          </button>
        </div>
      </div>

      {errorMessage && (
        <div ref={errorAlertRef} className={styles.write_alert} role="alert">{errorMessage}</div>
      )}

      {/* 2단 레이아웃 */}
      <div className={styles.write_layout}>
        {/* 본문 에디터 */}
        <section className={styles.write_editor}>
          <input
            ref={fileInputRef}
            type="file"
            className={styles.write_file_input}
            accept=".jpg,.jpeg,.png,.webp,.avif,image/jpeg,image/png,image/webp,image/avif"
            onChange={handleImageFileChange}
            disabled={isSaving}
          />
          <button
            type="button"
            className={`${styles.write_cover} ${
              hasCover ? styles.write_cover__filled : ""
            }`}
            onClick={() => fileInputRef.current?.click()}
            aria-label={hasCover ? "커버 이미지 변경" : "커버 이미지 추가"}
            disabled={isSaving}
          >
            {hasCover ? (
              <>
                {storedImage && diary && !pendingImage
                  ? <DiaryImage diary={diary} alt={currentValues.alt || "커버 이미지 미리보기"} className={styles.write_cover__img} />
                  : <img src={pendingImage?.preview ?? externalImage ?? undefined} alt={currentValues.alt || "커버 이미지 미리보기"} referrerPolicy="no-referrer" className={styles.write_cover__img} />}
                <div className={styles.write_cover__change}>
                  <UploadIcon />
                  이미지 변경
                </div>
              </>
            ) : (
              <div className={styles.write_cover__placeholder}>
                <ImgIcon />
                <span>커버 이미지 추가</span>
              </div>
            )}
          </button>
          <div className={styles.write_cover_actions}>
            <button
              type="button"
              className={styles.write_image_upload}
              onClick={() => setIsImageFieldsOpen((open) => !open)}
              aria-expanded={isImageFieldsOpen}
              aria-controls="diary-cover-options"
            >이미지 옵션</button>
            {pendingImage && <button type="button" className={styles.write_image_upload} disabled={isSaving} onClick={() => { setPendingImage(null); setErrorMessage(""); }}>파일 선택 취소</button>}
          </div>
          <p className={styles.write_cover_help} role="status">
            {coverStatus}
          </p>

          {isImageFieldsOpen && (
            <div id="diary-cover-options" className={styles.write_cover_fields}>
              {hasCover && <button type="button" className={styles.write_image_upload} disabled={isSaving} onClick={() => { setPendingImage(null); change("imageUrl", ""); }}>커버 이미지 제거</button>}
              <label htmlFor="diary-image-url">외부 이미지 URL</label>
              <input
                id="diary-image-url"
                type="url"
                value={storedImage ? "" : currentValues.imageUrl}
                disabled={isSaving}
                onChange={(event) => { setPendingImage(null); change("imageUrl", event.target.value); }}
                placeholder="https://..."
              />
              <label htmlFor="diary-image-alt">이미지 설명 (선택)</label>
              <input
                id="diary-image-alt"
                value={currentValues.alt}
                onChange={(event) => change("alt", event.target.value)}
                placeholder="이미지 대체 텍스트"
              />
            </div>
          )}

          <input
            type="date"
            className={styles.write_date_input}
            aria-label="작성일"
            value={currentValues.date}
            onChange={(event) => change("date", event.target.value)}
            required
          />

          <textarea
            ref={titleRef}
            name="write_title_input"
            id="write_title_input"
            className={styles.write_title_input}
            placeholder="제목을 입력하세요"
            rows={1}
            value={currentValues.title}
            onChange={(event) => {
              const textarea = event.currentTarget;
              change("title", textarea.value);
              textarea.style.height = "auto";
              textarea.style.height = `${textarea.scrollHeight}px`;
            }}
          />

          <div className={styles.write_excerpt_field}>
            <label htmlFor="diary-excerpt">한 줄 소개 <span>(선택)</span></label>
            <input id="diary-excerpt" value={currentValues.excerpt}
              onChange={(event) => change("excerpt", event.target.value)}
              placeholder="일기 제목 아래에 표시할 문장" />
          </div>

          <div className={styles.write_divider} />

          <textarea
            name="write_body_input"
            id="write_body_input"
            className={styles.write_body_input}
            placeholder="오늘의 이야기를 적어보세요..."
            rows={16}
            value={currentValues.content}
            onChange={(event) => {
              const textarea = event.currentTarget;
              change("content", textarea.value);
              textarea.style.height = "auto";
              textarea.style.height = `${textarea.scrollHeight}px`;
            }}
          />
        </section>

        {/* 사이드바 */}
        <aside className={styles.write_sidebar}>
          <div
            className={`${styles.write_sidebar__section} ${styles.write_sidebar__section__tags}`}
          >
            <p className={styles.write_sidebar__label}>태그</p>
            <div className={styles.write_tag_grid}>
              {TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={`${styles.write_tag} ${
                    currentValues.tag === tag ? styles.write_tag__active : ""
                  }`}
                  onClick={() => change("tag", currentValues.tag === tag ? "" : tag)}
                  aria-pressed={currentValues.tag === tag}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.write_sidebar__divider} />

          <div
            className={`${styles.write_sidebar__section} ${styles.write_sidebar__section__mood}`}
          >
            <p className={styles.write_sidebar__label}>오늘의 기분</p>
            <div className={styles.write_mood_grid}>
              {MOODS.map(({ icon, label }) => (
                <button
                  key={label}
                  type="button"
                  className={`${styles.write_mood} ${
                    currentValues.mood === label ? styles.write_mood__active : ""
                  }`}
                  onClick={() => change("mood", currentValues.mood === label ? "" : label)}
                  aria-label={label}
                  title={label}
                  aria-pressed={currentValues.mood === label}
                >
                  {icon}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.write_sidebar__divider} />

          <div
            className={`${styles.write_sidebar__section} ${styles.write_sidebar__section__weather}`}
          >
            <p className={styles.write_sidebar__label}>날씨</p>
            <div className={styles.write_mood_grid}>
              {WEATHERS.map(({ icon, label }) => (
                <button
                  key={label}
                  type="button"
                  className={`${styles.write_mood} ${
                    currentValues.weather === label ? styles.write_mood__active : ""
                  }`}
                  onClick={() => change("weather", currentValues.weather === label ? "" : label)}
                  aria-label={label}
                  title={label}
                  aria-pressed={currentValues.weather === label}
                >
                  {icon}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.write_sidebar__divider} />

          <div className={`${styles.write_sidebar__section} ${styles.write_stats}`}>
            <div className={styles.write_stats__row}>
              <span className={styles.write_stats__key}>글자 수</span>
              <span className={styles.write_stats__val}>{charCount.toLocaleString()}</span>
            </div>
            <div className={styles.write_stats__row}>
              <span className={styles.write_stats__key}>읽기 시간</span>
              <span className={styles.write_stats__val}>{charCount > 0 ? `약 ${readTime}분` : "—"}</span>
            </div>
            <div className={styles.write_stats__row}>
              <span className={styles.write_stats__key}>작성일</span>
              <span className={styles.write_stats__val}>{displayDate(currentValues.date)}</span>
            </div>
            <div className={styles.write_stats__row}>
              <span className={styles.write_stats__key}>문단 수</span>
              <span className={styles.write_stats__val}>{paragraphCount}</span>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}

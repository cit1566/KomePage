import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useDeleteDiary, useCurrentUser, useDiaries, useDiary } from "@/hooks/useDiarys";
import styles from "./DiaryDetailPage.module.css";
import CenterLine from "@/components/Atom/CenterLine";
import DiaryImage from "@/components/DiaryImage";
import { LeftArrow, RightArrow } from "@/components/Atom/SVG";

const paragraphsFrom = (value: unknown) => Array.isArray(value)
  ? value.filter((part): part is string => typeof part === "string")
  : typeof value === "string" ? value.split(/\n\s*\n/).filter(Boolean) : [];
const displayDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.replaceAll("-", ".") : value;

export default function DiaryDetailPage() {
  const { id } = useParams();
  return <DiaryDetail key={id} id={id} />;
}

function DiaryDetail({ id }: { id: string | undefined }) {
  const navigate = useNavigate();
  const { data, isLoading, error } = useDiary(id);
  const { data: diaries } = useDiaries();
  const { data: user } = useCurrentUser();
  const deleteMutation = useDeleteDiary();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const deleteTargetRef = useRef<string | null>(null);
  const [deleteError, setDeleteError] = useState("");
  if (isLoading) return <main className={styles.diary_detail_page}><LoadingSkeleton shape="detail" label="일기를 불러오는 중이에요." /></main>;
  if (error || !data) return <main className={styles.diary_detail_page}><p role="alert">일기를 찾을 수 없거나 읽을 권한이 없습니다.</p><Link to="/diary">목록으로 돌아가기</Link></main>;

  const paragraphs = paragraphsFrom(data.content);
  const entries = diaries ?? [];
  const index = entries.findIndex((entry) => entry.id === data.id);
  const previous = index >= 0 ? entries[index + 1] : undefined;
  const next = index > 0 ? entries[index - 1] : undefined;
  const canManage = Boolean(user && user.id === data.user_id);
  const openDeleteDialog = () => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    deleteTargetRef.current = data.id;
    setDeleteError("");
    deleteButtonRef.current?.focus();
    dialog.showModal();
    cancelRef.current?.focus();
  };
  const remove = async () => {
    const target = deleteTargetRef.current;
    if (!dialogRef.current?.open || !canManage || target !== data.id || deleteMutation.isPending) return;
    setDeleteError("");
    try {
      await deleteMutation.mutateAsync(target);
      navigate("/diary", { replace: true });
    } catch (deleteError) {
      setDeleteError(deleteError instanceof Error ? deleteError.message : "삭제하지 못했습니다.");
    }
  };

  return (
    <main className={styles.diary_detail_page}>
      <div className={styles.to_diary_link}>
        <Link className={styles.link_box} to="/diary"><LeftArrow />모든 일기</Link>
        {canManage && <div className={styles.diary_actions}>
          <Link to={`/diary/${data.id}/edit`}>수정</Link>
          <button type="button" ref={deleteButtonRef} onClick={openDeleteDialog} disabled={deleteMutation.isPending}>삭제</button>
        </div>}
      </div>

      {data.img && <div className={styles.detail_image}><DiaryImage diary={data} alt={data.alt ?? data.title} /></div>}
      <article className={styles.diary_article}>
        <header className={styles.diary_header}>
          {data.tag && <span className={styles.diary_tag}>{data.tag}</span>}
          <time className={styles.diary_time} dateTime={data.date}>{displayDate(data.date)}</time>
          {data.status === "draft" && <span>임시 저장</span>}
        </header>
        <h1 className={styles.diary_title}>{data.title}</h1>
        {data.excerpt && <p className={styles.diary_excerpt}>{data.excerpt}</p>}
        <CenterLine />
        <div className={styles.diary_text_box}>{paragraphs.map((text, i) => <p key={`${i}-${text.slice(0, 12)}`}>{text}</p>)}</div>
        {(data.mood || data.weather) && <p>{[data.mood, data.weather].filter(Boolean).join(" · ")}</p>}
        <div className={styles.diary_text_deco}>✦</div>
      </article>
      <div className={styles.diary_link_box}>
        {previous ? <Link className={styles.diary_befor_page} to={`/diary/${previous.id}`}><span><LeftArrow />이전 일기</span><span>{previous.title}</span></Link> : <div className={styles.emptyButton} />}
        {next ? <Link className={styles.diary_next_page} to={`/diary/${next.id}`}><span>다음 일기<RightArrow /></span><span>{next.title}</span></Link> : <div className={styles.emptyButton} />}
      </div>
      {canManage && <dialog ref={dialogRef} className={styles.delete_dialog} role="alertdialog" aria-labelledby="delete-title" aria-describedby="delete-description"
        onCancel={(event) => { if (deleteMutation.isPending) event.preventDefault(); }}
        onClose={() => { deleteTargetRef.current = null; deleteButtonRef.current?.focus(); }}>
          <p className={styles.delete_eyebrow}>PERMANENT ACTION</p>
          <h2 id="delete-title">이 일기를 삭제할까요?</h2>
          <p id="delete-description">삭제한 기록은 복구할 수 없습니다. 계속 진행할까요?</p>
          {deleteError && <p className={styles.delete_error} role="alert">{deleteError}</p>}
          <div className={styles.delete_dialog_actions}>
            <button type="button" ref={cancelRef} onClick={() => dialogRef.current?.close()} disabled={deleteMutation.isPending}>취소</button>
            <button type="button" className={styles.delete_confirm_button} onClick={() => void remove()} disabled={deleteMutation.isPending}>
              {deleteMutation.isPending ? "삭제 중..." : "삭제하기"}
            </button>
          </div>
      </dialog>}
    </main>
  );
}

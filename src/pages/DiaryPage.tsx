import { Link, useSearchParams } from "react-router-dom";
import CenterLine from "@/components/Atom/CenterLine";
import { RightArrow } from "@/components/Atom/SVG";
import DiaryCard from "@/components/DiaryCard";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import styles from "./DiaryPage.module.css";
import { DIARY_PAGE_SIZE, useCurrentUser, useDiaries } from "@/hooks/useDiarys";

export default function DiaryPage() {
  const [params] = useSearchParams();
  const rawPage = Number(params.get("page") ?? 1);
  const page = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 100_000 ? rawPage : 1;
  const { data, isLoading, error, refetch } = useDiaries(page);
  const { data: user, isLoading: isUserLoading } = useCurrentUser();


  if (error) return <main className={styles.diary}><p role="alert">목록을 불러오지 못했어요.</p><button type="button" onClick={() => void refetch()}>다시 시도</button></main>;

  return (
    <main className={styles.diary}>
      <section className={styles.diary_title_box}>
        <div>
          <h1>Diary</h1>
          <p>기록하고, 생각하고, 쌓아가는 일기들</p>
        </div>
        {!isUserLoading && (
          <Link
            className={styles.diary_create_button}
            to={user ? "/diary/write_diary" : `/login?returnTo=${encodeURIComponent("/diary/write_diary")}`}
          >
            {user ? "새 일기 작성" : "로그인 후 작성"}
            <RightArrow />
          </Link>
        )}
      </section>
      <CenterLine />
      {isLoading ? <LoadingSkeleton shape="cards" label="일기를 불러오는 중이에요." className={styles.pending_cards} /> : !data?.length ? <p>이 페이지에 표시할 일기가 없어요.</p> : <section className={styles.diary_card_box}>
        {data.slice(0, DIARY_PAGE_SIZE).map((diary) => (
          <DiaryCard key={diary.id} diaryData={diary} />
        ))}
      </section>}
      {(page > 1 || (data?.length ?? 0) > DIARY_PAGE_SIZE) && <nav className={styles.pagination} aria-label="일기 페이지">
        {page > 1 && <Link to={page === 2 ? "/diary" : `/diary?page=${page - 1}`} onClick={() => window.scrollTo(0, 0)}>이전 페이지</Link>}
        <span aria-current="page">{page} 페이지</span>
        {(data?.length ?? 0) > DIARY_PAGE_SIZE && page < 100_000 && <Link to={`/diary?page=${page + 1}`} onClick={() => window.scrollTo(0, 0)}>다음 페이지</Link>}
      </nav>}
    </main>
  );
}

import { Link } from "react-router-dom";
import CenterLine from "@/components/Atom/CenterLine";
import { RightArrow } from "@/components/Atom/SVG";
import DiaryCard from "@/components/DiaryCard";
import styles from "./DiaryPage.module.css";
import { useCurrentUser, useDiaries } from "@/hooks/useDiarys";

export default function DiaryPage() {
  const { data, isLoading, error } = useDiaries();
  const { data: user, isLoading: isUserLoading } = useCurrentUser();

  if (isLoading) return <main className={styles.diary} aria-live="polite"><p>일기를 불러오는 중...</p></main>;
  if (error) return <main className={styles.diary}><p role="alert">목록을 불러오지 못했어요. Supabase 연결과 읽기 정책을 확인해 주세요.</p></main>;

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
      {!data?.length ? <p>작성한 공개 일기가 없어요.</p> : <section className={styles.diary_card_box}>
        {data.map((diary) => (
          <DiaryCard key={diary.id} diaryData={diary} />
        ))}
      </section>}
    </main>
  );
}

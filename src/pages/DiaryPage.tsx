"use client";
import CenterLine from "@/components/Atom/CenterLine";
import DiaryCard from "@/components/DiaryCard";
import styles from "./DiaryPage.module.css";
import { useDiaries } from "@/hooks/useDiarys";

export default function DiaryPage() {
  const { data, isLoading, error } = useDiaries();

  if (isLoading) return <p>Loading ...</p>;
  if (error) return <p>목록을 불러오지 못했어요.</p>;
  if (!data?.length) return <p>작성한 일기가 없어요.</p>;

  return (
    <main className={styles.diary}>
      <section className={styles.diary_title_box}>
        <h1>Diary</h1>
        <p>기록하고, 생각하고, 쌓아가는 일기들</p>
      </section>
      <CenterLine />
      <section className={styles.diary_card_box}>
        {data.map((diary) => (
          <DiaryCard key={diary.id} diaryData={diary} />
        ))}
      </section>
    </main>
  );
}

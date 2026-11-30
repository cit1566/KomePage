import { Link } from "react-router-dom";
import styles from "./HomePage.module.css";
import CenterLine from "@/components/Atom/CenterLine";
import LinkButton from "@/components/Atom/LinkButton";
import { RightArrow } from "@/components/Atom/SVG";
import { useDiaries } from "@/hooks/useDiarys";
import { MainDiaryCard } from "@/components/DiaryCard";
import Loading from "@/components/Loading";

const INTRO_IMAGE =
  "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=800&h=600&fit=crop&auto=format";

function RecentDiaryList() {
  const { data, isPending, error, refetch } = useDiaries();

  if (isPending) return <Loading />;
  if (error) return <div><p role="alert">일기를 불러오지 못했어요.</p><button type="button" onClick={() => void refetch()}>다시 시도</button></div>;
  const recent = (data ?? []).filter((diary) => diary.status === "published").slice(0, 3);
  if (!recent.length) return <p>표시할 공개 일기가 없어요.</p>;

  return (
    <>
      {recent.map((diaryData, index) => (
        <MainDiaryCard
          key={diaryData.id}
          diaryData={diaryData}
          isLast={index === recent.length - 1}
        />
      ))}
    </>
  );
}

export default function HomePage() {
  return (
    <main className={styles.home_container}>
      {/* 소개글 - 상단 */}
      <section className={styles.home_intro}>
        <div className={styles.discription}>
          <div className={styles.title_box}>
            <h1 className={styles.title}>KomeDaGe</h1>
            <p className={styles.greeting}>Welcome to</p>
          </div>
          <p className={styles.idntt}>
            기록하고, 생각하고, 쌓아가는 공간.
            <br />
            시간이 지나도 다시 돌아보고 싶은 것들을
            <br />
            여기에 남겨 둡니다.
          </p>

          <LinkButton
            title="About me"
            href="/about"
            className={styles.about_link}
          >
            <RightArrow />
          </LinkButton>
        </div>
        <div className={styles.discription_image}>
          <img src={INTRO_IMAGE} alt="책상 위 커피와 노트" />
        </div>
      </section>

      <CenterLine />

      {/* 다이어리 최신 글 - 중단 */}
      <section className={styles.recent_diaries}>
        <div className={styles.recent_diaries_title_box}>
          <div className={styles.recent_diaries_title}>
            <h2>Recent Diaries</h2>
            <p>최근에 기록한 일기들</p>
          </div>
          <div className={styles.recent_diaries_toDiary}>
            <Link className={styles.recent_diaries_toDiary_link} to="/diary">
              View all diaries
              <RightArrow />
            </Link>
          </div>
        </div>
        <div className={styles.article_box}>
          <RecentDiaryList />
        </div>
      </section>

      <CenterLine />

      {/* 인용문 */}
      <section className={styles.quote}>
        <div aria-hidden="true">"</div>
        <blockquote>
          사소한 오늘들이 모여
          <br />
          나의 하루가 되고, 삶이 된다.
        </blockquote>
        <cite>— Dong Gyu Kim</cite>
      </section>
    </main>
  );
}

import { Link } from "react-router-dom";
import type { Diary } from "@/libs/supabase/supabase";
import { firstSentenceFromContent } from "@/libs/api/diaryValidation";
import { RightArrow } from "@/components/Atom/SVG";
import styles from "./DiaryCard.module.css";
import DiaryImage from "./DiaryImage";

const FALLBACK_IMG = "/favicons.png";

interface DiaryCardProps {
  diaryData: Diary;
}

interface MainDiaryCardProps {
  diaryData: Diary;
  isLast?: boolean;
}

export default function DiaryCard({ diaryData }: DiaryCardProps) {
  const { id, alt, title, date, tag, excerpt } = diaryData;
  const preview = firstSentenceFromContent(diaryData.content) ?? excerpt;

  return (
    <Link className={styles.cardLink} to={`/diary/${id}`}>
      <article className={styles.diarycard}>
        <div className={styles.diarycard_img_box}>
          <DiaryImage diary={diaryData} alt={alt ?? title} fallback={FALLBACK_IMG} fallbackClassName={styles.coverFallback} />
        </div>
        <div className={styles.diarycard_info}>
          <span className={styles.diarycard_info_data}>{date}</span>
          <span className={styles.diarycard_info_tag}>{tag}</span>
        </div>
        <h2 className={styles.diarycard_title}>{title}</h2>
        <p className={styles.diarycard_excerpt}>{preview}</p>
      </article>
    </Link>
  );
}

export function MainDiaryCard({
  diaryData,
  isLast = false,
}: MainDiaryCardProps) {
  const { id, alt, title, date, excerpt } = diaryData;
  const preview = firstSentenceFromContent(diaryData.content) ?? excerpt;

  return (
    <Link className={styles.cardLink} to={`/diary/${id}`}>
      <article
        className={`${styles.recent_diaries_detail_box} ${
          isLast ? styles.border_none : ""
        }`}
      >
        <div className={styles.recent_diaries_detail_box_img}>
          <DiaryImage diary={diaryData} alt={alt ?? title} fallback={FALLBACK_IMG} fallbackClassName={styles.coverFallback} />
        </div>
        <div className={styles.recent_diaries_inner_box}>
          <div className={styles.recent_diaries_detail_box_script}>
            <p className={styles.script_date}>{date}</p>
            <h3 className={styles.script_title}>{title}</h3>
            <p className={styles.script_excerpt}>{preview}</p>
          </div>
          <div className={styles.recent_diaries_detail_box_arrow}>
            <RightArrow />
          </div>
        </div>
      </article>
    </Link>
  );
}

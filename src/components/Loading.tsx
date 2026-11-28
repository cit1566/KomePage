import styles from "./Loading.module.css";

export default function Loading({
  text = "불러오는 중...",
}: {
  text?: string;
}) {
  return (
    <div className={styles.loading} role="status" aria-live="polite">
      <span className={styles.spinner} />
      <p>{text}</p>
    </div>
  );
}

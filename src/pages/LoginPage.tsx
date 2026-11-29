import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { authKeys } from "@/hooks/useDiarys";
import { createEmailOtpSignInOptions } from "@/libs/auth/loginOptions";
import { ensureSupabaseConfigured, supabase } from "@/libs/supabase/supabase";
import { LeftArrow, RightArrow } from "@/components/Atom/SVG";
import styles from "./LoginPage.module.css";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const rawReturnTo = searchParams.get("returnTo") ?? "/diary";
  const returnTo = rawReturnTo.startsWith("/") && !rawReturnTo.startsWith("//") ? rawReturnTo : "/diary";

  const sendLink = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage("");
    setMessage("");
    setIsSending(true);
    try {
      ensureSupabaseConfigured();
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: createEmailOtpSignInOptions(`${window.location.origin}${returnTo}`),
      });
      if (error) throw error;
      setMessage("등록된 이메일 계정으로 로그인 링크를 요청했습니다. 메일함을 확인해 링크를 열어 주세요.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "로그인 링크를 보내지 못했습니다.");
    } finally { setIsSending(false); }
  };

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") {
        void queryClient.invalidateQueries({ queryKey: authKeys.user });
        void navigate(returnTo, { replace: true });
      }
    });
    return () => subscription.unsubscribe();
  }, [navigate, queryClient, returnTo]);

  return (
    <main className={styles.login_page}>
      <section className={styles.login_panel} aria-labelledby="login-title">
        <Link className={styles.login_back} to="/diary"><LeftArrow /> 일기 목록</Link>
        <div className={styles.login_intro}>
          <span className={styles.login_eyebrow}>KOME DAGE · PRIVATE NOTES</span>
          <h1 id="login-title">오늘의 기록을<br /><em>이어가세요.</em></h1>
          <p>등록된 이메일로 로그인 링크를 받아<br className={styles.desktop_break} /> 나만의 일기를 작성하고 관리할 수 있어요.</p>
        </div>
        <form className={styles.login_form} onSubmit={sendLink}>
          <label htmlFor="login-email">이메일 주소</label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="name@example.com"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <button type="submit" disabled={isSending}>
            {isSending ? "로그인 링크 보내는 중..." : <>로그인 링크 받기 <RightArrow /></>}
          </button>
        </form>
        {message && <p className={`${styles.login_notice} ${styles.login_notice_success}`} role="status">{message}</p>}
        {errorMessage && <p className={`${styles.login_notice} ${styles.login_notice_error}`} role="alert">{errorMessage}</p>}
        <p className={styles.login_note}>새 계정은 만들지 않습니다. 기존에 등록된 이메일 계정으로만 로그인할 수 있습니다.</p>
      </section>
    </main>
  );
}

import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { authKeys } from "@/hooks/useDiarys";
import { ensureSupabaseConfigured, supabase } from "@/libs/supabase/supabase";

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
        options: { emailRedirectTo: `${window.location.origin}${returnTo}` },
      });
      if (error) throw error;
      setMessage("로그인 링크를 이메일로 보냈습니다. 메일의 링크를 열어 로그인을 완료해 주세요.");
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
    <main style={{ maxWidth: 520, margin: "4rem auto", padding: "0 1rem" }}>
      <p><Link to="/diary">← 일기 목록</Link></p>
      <h1>로그인</h1>
      <p>이메일로 일회용 로그인 링크를 받아 일기 작성·수정 권한을 확인합니다.</p>
      <form onSubmit={sendLink}>
        <label htmlFor="login-email">이메일</label>
        <input id="login-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
        <button type="submit" disabled={isSending}>{isSending ? "전송 중..." : "로그인 링크 보내기"}</button>
      </form>
      {message && <p role="status">{message}</p>}
      {errorMessage && <p role="alert">{errorMessage}</p>}
    </main>
  );
}

import { NavLink, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import styles from "./Header.module.css";
import { MoonIcon, SunIcon } from "./Atom/SVG";
import { authKeys, diaryKeys, useCurrentUser } from "@/hooks/useDiarys";
import { ensureSupabaseConfigured, supabase } from "@/libs/supabase/supabase";
import { signOutWithCleanup } from "@/libs/auth/signOut";

const navigation = [
  { to: "/", label: "Home", description: "처음으로" },
  { to: "/about", label: "About", description: "나에 대하여" },
  { to: "/diary", label: "Diary", description: "일상의 기록" },
  { to: "/calendar", label: "Calendar", description: "날짜별 일정과 일기" },
  { to: "/issues", label: "Issues", description: "기사와 주제 메모" },
];

export default function Header() {
  const [dark, setDark] = useState(() => {
    let savedTheme = null;
    try { savedTheme = localStorage.getItem("theme"); } catch { /* use system theme */ }
    if (savedTheme) return savedTheme === "dark";
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const { data: currentUser } = useCurrentUser();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    setSignOutError("");
    try {
      ensureSupabaseConfigured();
      await queryClient.cancelQueries({ queryKey: diaryKeys.all });
      await signOutWithCleanup(
        () => supabase.auth.signOut(),
        () => {
          queryClient.setQueryData(authKeys.user, null);
          queryClient.removeQueries({ queryKey: diaryKeys.all });
        },
      );
      setMenuOpen(false);
      navigate("/", { replace: true });
    } catch (error) {
      void queryClient.invalidateQueries({ queryKey: diaryKeys.all });
      setSignOutError(error instanceof Error ? error.message : "로그아웃에 실패했습니다.");
    } finally {
      setIsSigningOut(false);
    }
  };

  useEffect(() => {
    const theme = dark ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("theme", theme); } catch { /* keep the selected theme for this visit */ }
  }, [dark]);

  const handleNavigation = () => {
    setMenuOpen(false);
  };

  useEffect(() => {
    if (!menuOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  return (
    <header className={styles.siteHeader}>
      <div className={styles.siteHeaderInner}>
        <NavLink
          to="/"
          className={styles.siteHeaderLogo}
          aria-label="KomeDaGe 홈"
          onClick={handleNavigation}
        >
          KomeDaGe
        </NavLink>

        <nav className={styles.siteHeaderDesktopNav} aria-label="주요 메뉴">
          {navigation.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                `${styles.siteHeaderDesktopLink}${
                  isActive ? ` ${styles.siteHeaderDesktopLinkActive}` : ""
                }`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>

        <div className={styles.siteHeaderActions}>
          <NavLink
            to={currentUser ? "/diary/write_diary" : "/login"}
            className={styles.siteHeaderAccountLink}
            onClick={handleNavigation}
          >
            {currentUser ? "새 기록" : "로그인"}
          </NavLink>
          {currentUser && (
            <button
              type="button"
              className={styles.siteHeaderLogoutButton}
              onClick={() => void handleSignOut()}
              disabled={isSigningOut}
            >
              {isSigningOut ? "로그아웃 중…" : "로그아웃"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setDark((d) => !d)}
            className={styles.siteHeaderIconButton}
            aria-label="테마 전환"
            aria-pressed={dark}
          >
            {dark ? <SunIcon /> : <MoonIcon />}
          </button>

          <button
            type="button"
            ref={menuButtonRef}
            className={`${styles.siteHeaderMenuButton}${
              menuOpen ? ` ${styles.siteHeaderMenuButtonOpen}` : ""
            }`}
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            aria-label={menuOpen ? "메뉴 닫기" : "메뉴 열기"}
          >
            <span />
            <span />
          </button>
        </div>
      </div>

      {signOutError && (
        <p className={styles.siteHeaderLogoutError} role="alert">
          로그아웃에 실패했습니다. {signOutError}
        </p>
      )}

      <div
        id="mobile-navigation"
        className={`${styles.siteHeaderMobilePanel}${
          menuOpen ? ` ${styles.siteHeaderMobilePanelOpen}` : ""
        }`}
        aria-hidden={!menuOpen}
        inert={!menuOpen}
      >
        <nav
          className={styles.siteHeaderMobileNav}
          aria-label="모바일 주요 메뉴"
        >
          {navigation.map(({ to, label, description }, index) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              tabIndex={menuOpen ? 0 : -1}
              onClick={handleNavigation}
              className={({ isActive }) =>
                `${styles.siteHeaderMobileLink}${
                  isActive ? ` ${styles.siteHeaderMobileLinkActive}` : ""
                }`
              }
            >
              <span className={styles.siteHeaderMobileIndex}>0{index + 1}</span>

              <span className={styles.siteHeaderMobileLabel}>{label}</span>

              <span className={styles.siteHeaderMobileDescription}>
                {description}
              </span>

              <svg
                className={styles.siteHeaderMobileArrow}
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
              >
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </NavLink>
          ))}
        </nav>

        {currentUser && (
          <button
            type="button"
            className={styles.siteHeaderMobileLogout}
            onClick={() => void handleSignOut()}
            disabled={isSigningOut}
            tabIndex={menuOpen ? 0 : -1}
          >
            {isSigningOut ? "로그아웃 중…" : "로그아웃"}
          </button>
        )}

        <p className={styles.siteHeaderMobileNote}>
          Thoughts, days, and little moments.
        </p>
      </div>
    </header>
  );
}

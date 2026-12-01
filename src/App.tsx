import { lazy, Suspense, useEffect, useRef } from "react";
import { matchRoutes, useLocation, useRoutes } from "react-router-dom";
import "./App.css";
import Header from "./components/Header";
import Footer from "./components/Footer";
import HomePage from "./pages/HomePage";
import LoginPage from "./pages/LoginPage";
import RouteLoading from "./components/LoadingSkeleton";
import { useDiaryAuthLifecycle } from "./hooks/useDiarys";

const AboutPage = lazy(() => import("./pages/AboutPage"));
const DiaryPage = lazy(() => import("./pages/DiaryPage"));
const DiaryDetailPage = lazy(() => import("./pages/DiaryDetailPage"));
const WriteDiaryPage = lazy(() => import("./pages/WriteDiaryPage"));

const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));
const CalendarPage = lazy(() => import("./pages/CalendarPage"));
const InterestIssuesPage = lazy(() => import("./pages/InterestIssuesPage"));

const routes = [
  { path: "/", title: "", element: <HomePage /> },
  { path: "/about", title: "소개", element: <AboutPage /> },
  { path: "/diary", title: "일기", element: <DiaryPage /> },
  { path: "/login", title: "로그인", element: <LoginPage /> },
  { path: "/calendar", title: "캘린더", element: <CalendarPage /> },
  { path: "/issues", title: "관심 이슈", element: <InterestIssuesPage /> },
  { path: "/diary/write_diary", title: "새 일기", element: <WriteDiaryPage /> },
  { path: "/diary/:id/edit", title: "일기 수정", element: <WriteDiaryPage /> },
  { path: "/diary/:id", title: "일기 읽기", element: <DiaryDetailPage /> },
  { path: "*", title: "페이지를 찾을 수 없음", element: <NotFoundPage /> },
];

export default function App() {
  useDiaryAuthLifecycle();
  const { pathname } = useLocation();
  const page = useRoutes(routes);
  const previousPath = useRef(pathname);
  const mainRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const title = matchRoutes(routes, pathname)?.at(-1)?.route.title;
    document.title = title ? `${title} | KomeDaGe` : "KomeDaGe";
    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      window.scrollTo(0, 0);
      mainRef.current?.focus({ preventScroll: true });
    }
  }, [pathname]);

  return <>
    <a className="skip-link" href="#main-content" onClick={(event) => {
      event.preventDefault();
      mainRef.current?.focus({ preventScroll: true });
      mainRef.current?.scrollIntoView({ block: "start" });
    }}>본문 바로가기</a>
    <Header />
    <div className="main_wrraper" id="main-content" ref={mainRef} tabIndex={-1}>
      <Suspense fallback={<RouteLoading pathname={pathname} />}>
        {page}
      </Suspense>
    </div>
    <Footer />
  </>;
}

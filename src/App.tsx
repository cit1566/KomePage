import { Route, Routes } from "react-router-dom";
import "./App.css";
import Header from "./components/Header";
import Footer from "./components/Footer";
import DiaryPage from "./pages/DiaryPage";
import HomePage from "./pages/HomePage";
import AboutPage from "./pages/AboutPage";
import DiaryDetailPage from "./pages/DiaryDetailPage";
import WriteDiaryPage from "./pages/WriteDiaryPage";
import LoginPage from "./pages/LoginPage";
import NotFoundPage from "./pages/NotFoundPage";
import CalendarPage from "./pages/CalendarPage";
import InterestIssuesPage from "./pages/InterestIssuesPage";

export default function App() {
  return (
    <>
      <Header />
      <div className={"main_wrraper"}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/diary" element={<DiaryPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/issues" element={<InterestIssuesPage />} />
          <Route path="/diary/write_diary" element={<WriteDiaryPage />} />
          <Route path="/diary/:id/edit" element={<WriteDiaryPage />} />
          <Route path="/diary/:id" element={<DiaryDetailPage />} />

          {/* 지정되지 않은 경로 */}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </div>
      <Footer />
    </>
  );
}

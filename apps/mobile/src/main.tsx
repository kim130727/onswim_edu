import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import "./styles.css";

const reviewMode = import.meta.env.VITE_TEST_REVIEW_MODE === "true" && import.meta.env.VITE_STATIC_MODE === "true"
  && new URLSearchParams(location.search).get("studentPreview") !== "1";
const ReviewWorkspace = reviewMode ? React.lazy(() => import("./screens/TestReviewWorkspace")) : null;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {ReviewWorkspace ? <React.Suspense fallback={<p role="status">검토 화면 불러오는 중…</p>}><ReviewWorkspace /></React.Suspense> : <App />}
  </React.StrictMode>,
);

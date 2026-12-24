import * as React from "react";
import { createRoot } from "react-dom/client";
import { I18nProvider } from "@diffs/i18n";
import { App } from "./App";
import "./app.css";

/**
 * Render the app, and if it throws, show the error in the window.
 *
 * A Tauri web view has no devtools by default: a render error would otherwise
 * leave an empty white window with nothing to go on. This catches the throw and
 * prints it where the person (and a screenshot) can see it.
 */
function showFatal(error: unknown) {
  const root = document.getElementById("root");
  if (!root) return;
  root.textContent = "";
  const pre = document.createElement("pre");
  pre.style.cssText =
    "padding:24px;font:12px/1.5 ui-monospace,Menlo,monospace;color:#ffb4b4;white-space:pre-wrap;";
  const err = error as { message?: string; stack?: string } | string;
  const head = typeof err === "string" ? err : err?.message ?? String(err);
  const stack = typeof err === "string" ? "" : err?.stack ?? "";
  pre.textContent = "diffs.work failed to start:\n\n" + head + "\n\n" + stack;
  root.appendChild(pre);
}

// A first line in the diagnostic log: if it is missing, the bundle never ran and
// the window is blank for a reason that has nothing to do with the app's logic.
void import("@tauri-apps/api/core")
  .then((m) => m.invoke("ui_log", { line: "main.tsx executed" }))
  .catch(() => {});

try {
  createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <I18nProvider>
        <App />
      </I18nProvider>
    </React.StrictMode>,
  );
} catch (error) {
  showFatal(error);
}

window.addEventListener("error", (e) => showFatal(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => showFatal(e.reason));

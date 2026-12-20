import React from "react";
import ReactDOM from "react-dom/client";
import { ThemeProvider } from "next-themes";
import App from "./App";
import { Toaster } from "@/components/ui/toaster";
import { hydrateDrafts } from "@/lib/workspace/drafts";
import "./styles.css";

await hydrateDrafts();
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider attribute="class" forcedTheme="dark" defaultTheme="dark" enableSystem={false} storageKey="folio:theme">
      <App />
      <Toaster />
    </ThemeProvider>
  </React.StrictMode>,
);

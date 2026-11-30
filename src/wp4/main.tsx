import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { WonderlandApp } from "./App";
import { applyAppearance, loadAppearance, loadProfileId } from "./appearance";
import { readSession } from "./session";
import "./styles.css";
import "./appearance.css";
import "./features.css";
import "./main-layout.css";
import "./briar-book.css";
import "./foldout-ledger.css";
import "./workspaces.css";
import "./market-page.css";
import "./wiki.css";
import "./node-trees.css";
import "./chapter-details.css";

// A separate entry is intentional: importing the original App would initialize
// its campaign seeds, player session, and remote data services.
applyAppearance(loadAppearance(readSession({getItem:key=>window.sessionStorage.getItem(key)})?.profileId || loadProfileId()));
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter basename="/wp4">
      <WonderlandApp />
    </BrowserRouter>
  </React.StrictMode>,
);

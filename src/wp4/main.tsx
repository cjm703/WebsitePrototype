import React from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { WonderlandApp } from "./App";
import { applyAppearance, normalizeAppearance } from "./appearance";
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
import "./ledger-ornaments.css";
import "./customization.css";

// A separate entry prevents the original website from initializing its campaign here.
applyAppearance(normalizeAppearance());
const router = createBrowserRouter([{ path: "*", element: <WonderlandApp/> }], { basename: "/wp4" });
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RouterProvider router={router}/>
  </React.StrictMode>,
);

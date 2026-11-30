import { useLayoutEffect, useState, type ReactNode } from "react";
import { useWP4Cloud } from "./cloud-context";
import { attachEditorConnection } from "./editor-runtime/connection";
import { clearEditorWorkingValues } from "./editor-runtime/storage";
import "./editor-workspace.css";

export function EditorWorkspace({ children, type }: { children: ReactNode; type: "items" | "cards" | "wiki" | "nodes" | "article" | "tags" }) {
  const { connection } = useWP4Cloud();
  const [attached, setAttached] = useState<typeof connection>(null);
  const profileId = connection?.read().cloud?.profileId;
  useLayoutEffect(() => {
    if (!connection || !profileId) return;
    const detach = attachEditorConnection(connection);
    setAttached(connection);
    return () => {
      detach();
      clearEditorWorkingValues();
    };
  }, [connection, profileId]);
  if (!connection || !profileId || attached !== connection) return null;
  return <div className="wp-editor-workspace" data-editor={type}>{children}</div>;
}

import { Component, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { AdminProvider, type AdminRoute, type OverlayApi } from "./context";
import Root from "./root";
import CreationsPage from "./routes/creations";
import SettingsPage from "./routes/settings";
import TemplatesPage from "./routes/templates";

export interface DraftActions {
  setDraft?: (text: string) => void;
  captureInsertion?: () => unknown;
  insertText?: (text: string, span: unknown) => boolean;
}

export interface AdminAppProps {
  workspace: string;
  sessionId?: string;
  /** Host-provided composer actions (session-scope standard prop). */
  inputActions?: DraftActions;
}

const CREATE_PROMPT = "/dsh-ppt 帮我创建PPT";

const PAGES: Record<AdminRoute, () => ReactNode> = {
  creations: CreationsPage,
  templates: TemplatesPage,
  settings: SettingsPage,
};

class PanelErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return <div className="aip-note error" style={{ margin: 12 }}>DSH-PPT 面板渲染失败：{this.state.error.message}</div>;
    }
    return this.props.children;
  }
}

/** The panel body: plain React state navigation so it runs on any host React version. */
export function AdminApp({ workspace, sessionId, inputActions }: AdminAppProps) {
  const [route, setRoute] = useState<AdminRoute>("creations");
  const [overlayNode, setOverlayNode] = useState<ReactNode>(null);
  const Page = PAGES[route];

  // Stable identity so pages can render modals through the context without re-render loops.
  const overlay = useMemo<OverlayApi>(
    () => ({
      show: (node: ReactNode) => setOverlayNode(node),
      hide: () => setOverlayNode(null),
    }),
    [],
  );

  // A dialog belongs to the page that opened it; navigating away must not leave it floating.
  useEffect(() => {
    setOverlayNode(null);
  }, [route]);

  const insertIntoComposer = (text: string): boolean => {
    const actions = inputActions;
    if (!actions) return false;
    try {
      const span = actions.captureInsertion?.();
      if (span !== undefined && actions.insertText?.(text, span)) return true;
    } catch {
      // fall through to replacing the draft
    }
    actions.setDraft?.(text);
    return Boolean(actions.setDraft);
  };

  const openCreateDraft = () => insertIntoComposer(CREATE_PROMPT);

  const openTemplateDraft = (templateId: string) =>
    insertIntoComposer(`/dsh-ppt 使用此模板来创建 PPT\n模板 ID：${templateId}`);

  return (
    <PanelErrorBoundary>
      <AdminProvider value={{ workspace, sessionId, navigate: setRoute, openCreateDraft, openTemplateDraft, overlay }}>
        <Root route={route} onNavigate={setRoute} overlay={overlayNode}>
          <Page />
        </Root>
      </AdminProvider>
    </PanelErrorBoundary>
  );
}

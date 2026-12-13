import { AdminApp } from "../../admin/app/plugin";
import { PluginIcon } from "../../admin/app/PluginIcon";
import { registerPluginCss, remountPluginCss } from "./pluginCss";

const TAB_ID = "dsh-ppt";
const TAB_KIND = "dsh-ppt";

export const inject = ["slots", "sidebarRight", "sidebarRightTabs"];

interface TabBodyProps {
  sessionId?: string;
  useSessions?: <T>(selector: (state: { byId: Record<string, { cwd?: string }> }) => T) => T;
  inputActions?: {
    setDraft?: (text: string) => void;
    captureInsertion?: () => unknown;
    insertText?: (text: string, span: unknown) => boolean;
  };
}

function GuideIcon() {
  return <PluginIcon size={18} />;
}

function Title() {
  // The tab reserves width from the registered title string, so the icon stays at 14px to avoid clipping.
  return (
    <span className="dsh-ppt-title-chip">
      <PluginIcon size={14} />
      <span>DSH-PPT</span>
    </span>
  );
}

function WithWorkspace({
  workspace,
  sessionId,
  inputActions,
}: {
  workspace: string;
  sessionId?: string;
  inputActions?: TabBodyProps["inputActions"];
}) {
  return <AdminApp workspace={workspace} sessionId={sessionId} inputActions={inputActions} />;
}

function WithSessions({
  sessionId,
  useSessions,
  inputActions,
}: TabBodyProps & { useSessions: NonNullable<TabBodyProps["useSessions"]> }) {
  const workspace = useSessions((state) => (sessionId ? state.byId[sessionId]?.cwd : undefined));
  if (!workspace) {
    return <div className="dsh-ppt-empty">请先在左侧选择一个会话，模板和创作都落在它的工作区里。</div>;
  }
  return <WithWorkspace workspace={workspace} sessionId={sessionId} inputActions={inputActions} />;
}

function Body(props: TabBodyProps) {
  if (props.useSessions) {
    return <WithSessions {...props} useSessions={props.useSessions} />;
  }
  return <div className="dsh-ppt-empty">当前面板拿不到会话工作区。</div>;
}

export function apply(ctx: any): void {
  ctx.effect(() => remountPluginCss(), "dsh-ppt: css");

  const service = (name: string) => (ctx as Record<string, any>)[name] ?? ctx.get?.(name);
  const tabs = service("sidebarRightTabs");
  if (tabs?.register) {
    ctx.effect(
      () =>
        tabs.register({
          id: TAB_ID,
          kind: TAB_KIND,
          priority: "extension",
          keepMounted: true,
          title: () => "DSH-PPT",
          guide: [
            {
              id: TAB_ID,
              order: 900,
              title: () => "DSH-PPT",
              description: () => "模板管理 · 我的创作 · 设置",
              icon: GuideIcon,
            },
          ],
        }),
      "dsh-ppt: tab type",
    );
  }

  const slots = service("slots");
  if (slots?.inject && slots?.register) {
    ctx.effect(
      () =>
        slots.inject("sidebar.right.pane.tab", () =>
          slots.register({ name: "sidebar.right.pane.tab", key: TAB_ID }, Body),
        ),
      "dsh-ppt: tab body",
    );
    ctx.effect(
      () =>
        slots.inject("sidebar.right.pane.tab.title", () =>
          slots.register({ name: "sidebar.right.pane.tab.title", key: TAB_ID }, Title),
        ),
      "dsh-ppt: tab title",
    );
  }
}
import type { TemplateInfo } from "./api";
import { useAdmin } from "./context";
import WorkspaceView from "../workspace/Workspace";

export type DeckRef = {
  id: string;
  name: string;
  pages: number;
  bytes: number;
  updatedAt: string;
};

/** The web studio workspace, embedded 1:1 inside the panel for a template or a creation. */
export function DeckWorkspace({
  kind,
  deck,
  onBack,
}: {
  kind: "template" | "creation";
  deck: DeckRef;
  onBack: () => void;
}) {
  const { workspace } = useAdmin();
  return (
    <WorkspaceView
      workspace={workspace}
      kind={kind}
      template={{
        id: deck.id,
        name: deck.name,
        pages: deck.pages,
        bytes: deck.bytes,
        updatedAt: deck.updatedAt,
      }}
      onBack={onBack}
    />
  );
}

export function TemplateWorkspace({
  template,
  onBack,
}: {
  template: TemplateInfo;
  onBack: () => void;
  onChanged?: () => void;
}) {
  return <DeckWorkspace kind="template" deck={template} onBack={onBack} />;
}
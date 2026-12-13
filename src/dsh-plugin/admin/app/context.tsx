import { createContext, useContext } from "react";

export type AdminRoute = "creations" | "templates" | "settings";

export interface AdminContextValue {
  workspace: string;
  sessionId?: string;
  navigate: (route: AdminRoute) => void;
  /** Fill the DSH composer with the PPT skill reference and a starter sentence. */
  openCreateDraft: () => boolean;
  /** Fill the DSH composer with "use this template" instructions for one template id. */
  openTemplateDraft: (templateId: string) => boolean;
}

const AdminContext = createContext<AdminContextValue>({
  workspace: "",
  navigate: () => undefined,
  openCreateDraft: () => false,
  openTemplateDraft: () => false,
});

export const AdminProvider = AdminContext.Provider;

export function useAdmin(): AdminContextValue {
  return useContext(AdminContext);
}

import { createContext, useContext, type ReactNode } from "react";

export type AdminRoute = "creations" | "templates" | "settings";

/**
 * Panel-wide overlay slot. Modals must render here instead of inside the page: the page lives in
 * `.aip-main`, which is the scrolling container *and* has `container-type: inline-size` — layout
 * containment makes it the containing block for absolutely positioned descendants, so a mask rendered
 * inside a page would be anchored to the scrolled content and drift off-screen.
 */
export interface OverlayApi {
  show: (node: ReactNode) => void;
  hide: () => void;
}

export interface AdminContextValue {
  workspace: string;
  sessionId?: string;
  navigate: (route: AdminRoute) => void;
  /** Fill the DSH composer with the PPT skill reference and a starter sentence. */
  openCreateDraft: () => boolean;
  /** Fill the DSH composer with "use this template" instructions for one template id. */
  openTemplateDraft: (templateId: string) => boolean;
  overlay: OverlayApi;
}

const AdminContext = createContext<AdminContextValue>({
  workspace: "",
  navigate: () => undefined,
  openCreateDraft: () => false,
  openTemplateDraft: () => false,
  overlay: { show: () => undefined, hide: () => undefined },
});

export const AdminProvider = AdminContext.Provider;

export function useAdmin(): AdminContextValue {
  return useContext(AdminContext);
}

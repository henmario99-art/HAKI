import { router } from "expo-router";
import type { ReactElement, ReactNode } from "react";

/** The phones' own navigator slides its screens. Web: page-stack.web.tsx. */
export function PageLayout({ children }: { children: ReactNode }) {
  return children as ReactElement;
}
export function goBack() {
  router.back();
}
export const PAGE_CSS = "";
export function installPageStack(): () => void {
  return () => {};
}

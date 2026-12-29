import type { ReactNode } from "react";
import { WorkspaceRoot } from "../../components/shell/Workspace";
export const viewport = { viewportFit: "cover" };
export const metadata = { title: "Workspace", robots: { index: false, follow: false } };

export default function Layout({ children }: { children: ReactNode }) {
    return <WorkspaceRoot>{children}</WorkspaceRoot>;
}

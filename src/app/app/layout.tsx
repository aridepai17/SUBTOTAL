import type { ReactNode } from "react";
import { Shell } from "../../components/shell/Shell";
import { GuestProvider } from "../../components/shell/Workspace";
export const viewport = { viewportFit: "cover" };
export default function Layout({ children }: { children: ReactNode }) {
    return (
        <Shell>
            <GuestProvider>{children}</GuestProvider>
        </Shell>
    );
}

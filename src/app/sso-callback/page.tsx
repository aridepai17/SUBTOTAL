import { redirect } from "next/navigation";
import { clerkEnabled } from "../../lib/clerk/mode";
import { destination } from "../../lib/supabase/paths";
import { Callback } from "./Callback";
export const metadata = {
    title: "Verify sign-in",
    robots: { index: false, follow: false },
};
export default async function Page({
    searchParams,
}: {
    searchParams: Promise<{ next?: string }>;
}) {
    if (!clerkEnabled) redirect("/sign-in");
    return <Callback next={destination((await searchParams).next)} />;
}

import { redirect } from "next/navigation";
import { clerkEnabled } from "../../lib/clerk/mode";
import { entry, destination } from "../../lib/supabase/paths";
import { AuthPage, type AuthParams } from "../sign-in/AuthPage";
export const metadata = { title: "Sign up", robots: { index: false, follow: false } };
export default async function SignUp({ searchParams }: { searchParams: AuthParams }) {
    if (!clerkEnabled) redirect(entry(destination((await searchParams).next)));
    return <AuthPage searchParams={searchParams} signup />;
}

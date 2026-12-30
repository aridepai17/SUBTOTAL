import { AuthPage, type AuthParams } from "./AuthPage";
export const metadata = { title: "Sign in", robots: { index: false, follow: false } };
export default function SignIn({ searchParams }: { searchParams: AuthParams }) {
    return <AuthPage searchParams={searchParams} />;
}

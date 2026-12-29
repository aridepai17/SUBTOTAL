import Link from "next/link";
import ReceiptMark from "../../components/ReceiptMark";
import ThemePicker from "../../components/theme/ThemePicker";
import { destination } from "../../lib/supabase/paths";
import { SignInForm } from "./SignInForm";
import "./sign-in.css";

export const metadata = { title: "Sign in", robots: { index: false, follow: false } };

export default async function SignIn({
    searchParams,
}: {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    const params = await searchParams;
    return (
        <main className="sign">
            <header>
                <Link href="/">
                    <ReceiptMark />
                    Subtotal
                </Link>
                <ThemePicker />
            </header>
            <aside>
                <div>
                    <h2>
                        Your calendar.
                        <br />
                        <span>Any device.</span>
                    </h2>
                    <p>
                        Sync subscriptions across devices. You choose whether to add
                        browser plans.
                    </p>
                    <div className="dates" aria-hidden="true">
                        {["12", "16", "31"].map((day) => (
                            <b key={day}>{day}</b>
                        ))}
                    </div>
                </div>
                <strong>Free to use, with or without an account.</strong>
            </aside>
            <section>
                <SignInForm
                    next={destination(params.next)}
                    reason={typeof params.reason === "string" ? params.reason : ""}
                    sample={params.sample === "1"}
                />
            </section>
        </main>
    );
}

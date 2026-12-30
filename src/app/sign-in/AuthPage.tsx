import Link from "next/link";
import ReceiptMark from "../../components/ReceiptMark";
import ThemePicker from "../../components/theme/ThemePicker";
import { destination } from "../../lib/supabase/paths";
import { clerkEnabled } from "../../lib/clerk/mode";
import { ClerkForm } from "./ClerkForm";
import { SignInForm } from "./SignInForm";
import "./sign-in.css";

export type AuthParams = Promise<Record<string, string | string[] | undefined>>;
export async function AuthPage({
    searchParams,
    signup = false,
}: {
    searchParams: AuthParams;
    signup?: boolean;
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
                {clerkEnabled ? (
                    <ClerkForm
                        signup={signup}
                        next={destination(params.next)}
                        sample={params.sample === "1"}
                        failed={params.reason === "retry"}
                    />
                ) : (
                    <SignInForm
                        next={destination(params.next)}
                        reason={typeof params.reason === "string" ? params.reason : ""}
                        sample={params.sample === "1"}
                    />
                )}
            </section>
        </main>
    );
}

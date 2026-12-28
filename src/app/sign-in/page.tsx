import Link from "next/link";
import ReceiptMark from "../../components/ReceiptMark";
import { TextLink } from "../../components/ui/controls";
export default function SignIn() {
    return (
        <main className="grid min-h-dvh place-items-center bg-canvas p-4">
            <section className="grid max-w-[380px] justify-items-start gap-5">
                <Link
                    href="/"
                    className="flex items-center gap-2 text-2xl font-extrabold"
                >
                    <ReceiptMark />
                    Subtotal
                </Link>
                <h1 className="text-4xl font-extrabold">Sign in</h1>
                <p>
                    Account sign-in isn’t available in this preview. Continue as a guest
                    to use your subscription list in this browser.
                </p>
                <TextLink href="/app">Continue as guest</TextLink>
            </section>
        </main>
    );
}

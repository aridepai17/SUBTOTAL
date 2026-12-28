import Link from "next/link";
import UpcomingSample from "../components/UpcomingSample";
import ReceiptMark from "../components/ReceiptMark";
import ThemePicker from "../components/theme/ThemePicker";

export default function Home() {
    return (
        <main className="flex min-h-dvh flex-col">
            <header className="bg-surface border-b-2 border-line">
                <div className="mx-auto flex min-h-[74px] max-w-7xl items-center justify-between px-4 sm:px-12">
                    <div className="flex items-center gap-2 text-2xl font-extrabold tracking-tight">
                        <ReceiptMark />
                        Subtotal
                    </div>
                    <ThemePicker />
                </div>
            </header>
            <section className="flex flex-1 flex-col items-center justify-center px-4 py-16 text-center">
                <h1 className="display-title">
                    Catch every charge
                    <br />
                    <span>before it catches you.</span>
                </h1>
                <p className="mt-6 text-muted sm:text-lg">
                    See your subscription renewals on one calendar.
                </p>
                <UpcomingSample />
                <Link
                    className="mt-6 rounded border-2 border-line bg-action px-6 py-3 font-bold text-on-action shadow-hard"
                    href="/app"
                >
                    Open the app →
                </Link>
            </section>
            <footer className="border-t-2 border-line bg-surface px-4 py-5 text-sm font-bold sm:px-12">
                Subtotal · Development preview
            </footer>
        </main>
    );
}

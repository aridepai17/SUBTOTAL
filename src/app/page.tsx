export default function Home() {
    return (
        <main className="mx-auto flex min-h-dvh max-w-5xl flex-col justify-between px-5 py-8 sm:px-12 sm:py-12">
            <header className="flex items-center gap-3 text-2xl font-black tracking-tight">
                <svg aria-hidden="true" viewBox="0 0 36 40" className="w-9" fill="none">
                    <path fill="currentColor" d="M2 1h32v38l-8-5-8 5-8-5-8 5z" />
                    <path stroke="#8cff98" strokeWidth="3" d="M9 10h18M9 17h18M9 24h10" />
                </svg>
                Subtotal
            </header>
            <section className="py-16 text-center">
                <h1 className="text-[clamp(2rem,7vw,5rem)] leading-[1.24] font-black tracking-[-0.06em]">
                    Catch every charge
                    <br />
                    <span className="box-decoration-clone bg-[#12100e] px-2 pb-1 text-[#8cff98]">
                        before it catches you.
                    </span>
                </h1>
                <p className="mt-8 text-lg">
                    See your subscription renewals on one calendar.
                </p>
            </section>
            <footer className="border-t-2 pt-4 text-sm font-bold">
                Subtotal · Development preview
            </footer>
        </main>
    );
}

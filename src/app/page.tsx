import { landingMetadata } from "../lib/brand";
import { AccountLink } from "../components/Account";
import Link from "next/link";
import ReceiptMark from "../components/ReceiptMark";
import ThemePicker from "../components/theme/ThemePicker";
import UpcomingSample from "../components/UpcomingSample";
import { Entry, Questions, Jump } from "../components/landing/Controls";
import { Preview, History } from "../components/landing/Preview";
import { demo } from "../fixtures/samples";
import { forecast } from "../domain/forecasts";
import { upcomingAgenda } from "../domain/agenda";
import "../components/landing/landing.css";
export const metadata = landingMetadata(process.env.SUBTOTAL_ORIGIN);

const { workspace: w, today } = demo;
const rates = forecast(w, () => new Date(today + "T12:00:00Z"));
const rolling = upcomingAgenda(w, today);
const usd = (n: number) => "$" + (n / 100).toFixed(2);
function Brand() {
    return (
        <div className="word">
            <ReceiptMark />
            Subtotal
        </div>
    );
}
function Explore({ className }: { className: string }) {
    return (
        <nav aria-label="Explore" className={className}>
            <Jump id="calendar">The calendar</Jump>
            <Jump id="features">Why bother</Jump>
            <Jump id="privacy">Privacy</Jump>
            <Jump id="faq">FAQ</Jump>
        </nav>
    );
}
export default function Home() {
    return (
        <div className="public">
            <header>
                <Brand />
                <Explore className="explore-wide" />
                <AccountLink />
                <ThemePicker />
                <Entry />
                <Explore className="explore-compact" />
            </header>
            <main>
                <section className="hero">
                    <div className="wrap">
                        <h1 className="display-title">
                            Catch every charge
                            <br />
                            <span>before it catches you.</span>
                        </h1>
                        <p>
                            That free trial ends on Saturday. Your yearly plan renews next
                            week.
                            <br />
                            See it all on one subscription calendar.
                        </p>
                        <div className="actions">
                            <Link className="primary" href="/demo">
                                Take it for a spin →
                            </Link>
                            <Jump id="calendar">See what it does ↓</Jump>
                        </div>
                        <small>
                            Free to use · No sign-in needed · Optional account sync
                        </small>
                        <Preview />
                        <Link className="primary" prefetch={false} href="/app">
                            Start my own list →
                        </Link>
                    </div>
                </section>
                <section>
                    <div className="wrap">
                        <span className="sticker">Why bother</span>
                        <h2 id="features" tabIndex={-1}>
                            Small charges add up.
                        </h2>
                        <article>
                            <div>
                                <h3>See the yearly cost.</h3>
                                <p>
                                    Put weekly payments and annual renewals on the same
                                    scale. These estimates use active plans only.
                                </p>
                            </div>
                            <div className="tiles">
                                {[
                                    ["Monthly", usd(rates.monthly)],
                                    ["Yearly", usd(rates.annual)],
                                    ["Trials ending soon", String(rolling.trials.length)],
                                ].map(([name, value]) => (
                                    <div key={name}>
                                        {name}
                                        <strong>{value}</strong>
                                    </div>
                                ))}
                            </div>
                        </article>
                        <article>
                            <div>
                                <h3>Know what’s next.</h3>
                                <p>
                                    Check the next 30 days before a trial converts or an
                                    annual charge comes around.
                                </p>
                            </div>
                            <UpcomingSample />
                        </article>
                        <article>
                            <div>
                                <h3>Spot a price hike.</h3>
                                <p>
                                    Follow each service across six months. A dated price
                                    change keeps earlier charges at their original rate.
                                </p>
                            </div>
                            <History />
                        </article>
                    </div>
                </section>
                <section>
                    <div className="wrap">
                        <h2 id="privacy" tabIndex={-1}>
                            Your list stays yours.
                        </h2>
                        <div className="privacy">
                            {[
                                [
                                    "▣",
                                    "On this device",
                                    "Guest data stays in this browser. Other browsers have their own lists.",
                                ],
                                [
                                    "↻",
                                    "Your choice to sync",
                                    "Sign in to sync across devices. Browser plans stay here until you choose to add them.",
                                ],
                                [
                                    "✎",
                                    "Manual entry",
                                    "Enter a service, price and date. No bank connection or card number required.",
                                ],
                                [
                                    "◆",
                                    "Local service tiles",
                                    "Names, colours and initials are bundled here. No logo service sees your list.",
                                ],
                            ].map(([icon, title, copy]) => (
                                <div key={title}>
                                    <b aria-hidden="true">{icon}</b>
                                    <h3>{title}</h3>
                                    <p>{copy}</p>
                                </div>
                            ))}
                        </div>
                        <div className="backup">
                            <p>
                                <strong>Keep your list safe.</strong> Clearing site data
                                erases guest plans. Download a JSON copy from your
                                personal workspace.
                            </p>
                            <Link prefetch={false} href="/app/settings#export">
                                Export JSON
                            </Link>
                            <Link prefetch={false} href="/app/settings#import">
                                Import backup
                            </Link>
                        </div>
                    </div>
                </section>
                <section>
                    <div className="wrap">
                        <article>
                            <h2 id="faq" tabIndex={-1}>
                                Frequently asked questions.
                            </h2>
                            <Questions />
                        </article>
                    </div>
                </section>
                <section className="closing">
                    <div className="wrap">
                        <h2>Ready for the next charge?</h2>
                        <Link className="primary" prefetch={false} href="/app">
                            Open the app →
                        </Link>
                        <Jump id="calendar">Back to the calendar ↑</Jump>
                    </div>
                </section>
            </main>
            <footer>
                <Brand />
                <span>© {new Date().getFullYear()} Subtotal</span>
            </footer>
        </div>
    );
}

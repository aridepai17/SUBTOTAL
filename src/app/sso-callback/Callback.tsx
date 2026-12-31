"use client";
import { HandleSSOCallback } from "@clerk/nextjs";
export function Callback({ next }: { next: string }) {
    const retry = "?reason=retry&next=" + encodeURIComponent(next);
    return (
        <main className="min-h-dvh grid place-content-center gap-4 p-6 text-center">
            <p role="status">Finishing Google sign-in…</p>
            <HandleSSOCallback
                navigateToApp={({ decorateUrl }) => location.replace(decorateUrl(next))}
                navigateToSignIn={() => location.replace("/sign-in" + retry)}
                navigateToSignUp={() => location.replace("/sign-up" + retry)}
            />
            <a className="sign-in-button" href={"/sign-in" + retry}>
                Return to sign in
            </a>
        </main>
    );
}

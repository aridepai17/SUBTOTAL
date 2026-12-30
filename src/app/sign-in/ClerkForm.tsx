"use client";
import { useAuth, useSignIn, useSignUp, ClerkFailed } from "@clerk/nextjs";
import { useIdentity } from "../../components/Account";
import { SignInForm } from "./SignInForm";
import { AuthFields, type AuthProps } from "./AuthFields";

function check(result: { error: { message?: string; code?: string } | null }) {
    if (result.error) throw new Error(result.error.code || "verification");
}

export function ClerkForm(props: AuthProps) {
    const { isLoaded, isSignedIn } = useAuth();
    const { signIn } = useSignIn();
    const { signUp } = useSignUp();
    const { state } = useIdentity();
    const { signup, next } = props;
    if (state === "member")
        return <SignInForm next={next} reason="" sample={props.sample} />;
    const flow = signup ? signUp : signIn;
    return (
        <>
            <ClerkFailed>
                <p role="alert">Sign-in could not load. Reload or continue as a guest.</p>
            </ClerkFailed>
            <AuthFields
                {...props}
                ready={isLoaded && !isSignedIn && state === "guest"}
                unavailable={
                    state === "unavailable" ||
                    state === "disabled" ||
                    (isSignedIn && state === "guest")
                }
                asyncSend={async (email, resend) => {
                    if (signup) {
                        if (!resend) check(await signUp.create({ emailAddress: email }));
                        check(await signUp.verifications.sendEmailCode());
                    } else {
                        if (!resend) check(await signIn.create({ identifier: email }));
                        check(await signIn.emailCode.sendCode());
                    }
                }}
                asyncVerify={async (code) => {
                    check(
                        signup
                            ? await signUp.verifications.verifyEmailCode({ code })
                            : await signIn.emailCode.verifyCode({ code }),
                    );
                    if (flow.status !== "complete") throw Error("additional");
                    check(
                        await flow.finalize({
                            navigate: ({ decorateUrl }) => {
                                window.location.replace(decorateUrl(next));
                            },
                        }),
                    );
                }}
                asyncGoogle={async () => {
                    check(
                        await flow.sso({
                            strategy: "oauth_google",
                            redirectUrl: next,
                            redirectCallbackUrl:
                                "/sso-callback?next=" + encodeURIComponent(next),
                        }),
                    );
                }}
            />
        </>
    );
}

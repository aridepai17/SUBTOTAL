import * as Menu from "@radix-ui/react-dropdown-menu";
import { useState } from "react";
import Link from "next/link";
import { leave } from "../data/exit";
import "./account-menu.css";

type Props = {
    owner: string;
    className?: string;
    name?: string;
    email?: string;
    photo?: string;
};

function Avatar({ name, photo }: Pick<Props, "photo"> & { name: string }) {
    const [failed, fail] = useState(false);
    const words = name.trim().split(/\s+/);
    const initials = [words[0], words.length > 1 ? words.at(-1) : ""]
        .map((word) => Array.from(word || "")[0])
        .join("")
        .toUpperCase();
    return (
        <span className="profile-avatar" aria-hidden="true">
            {initials}
            {photo && !failed && (
                // Clerk serves the avatar directly. Keep initials underneath while loading.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                    alt=""
                    width="34"
                    height="34"
                    referrerPolicy="no-referrer"
                    src={photo}
                    onError={() => fail(true)}
                />
            )}
        </span>
    );
}

export function AccountMenu({ owner, className, name, email, photo }: Props) {
    const display = name || email?.split("@")[0] || "You";
    const [busy, wait] = useState(false);
    const [error, say] = useState("");
    async function logout() {
        if (busy) return;
        wait(true);
        say("");
        try {
            const result = await leave(owner);
            if (result === "pending-edits")
                say("Sync or resolve pending edits in Settings before signing out.");
            else if (result !== "done") say("Couldn’t sign out. Please retry.");
        } catch {
            say("Couldn’t sign out. Check your connection and retry.");
        } finally {
            wait(false);
        }
    }
    return (
        <Menu.Root>
            <Menu.Trigger
                className={`profile-trigger ${className || ""}`}
                aria-label={`Account menu for ${display}`}
            >
                <Avatar key={photo} photo={photo} name={display} />
                <span className="profile-name" dir="auto">
                    {display}
                </span>
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16">
                    <path
                        d="M3 6l5 5 5-5"
                        stroke="currentColor"
                        strokeWidth="2"
                        fill="none"
                    />
                </svg>
            </Menu.Trigger>
            <Menu.Portal>
                <Menu.Content
                    className="profile-menu"
                    align="end"
                    sideOffset={6}
                    collisionPadding={12}
                    aria-label="Account options"
                >
                    <Menu.Label className="profile-label">
                        <strong dir="auto">{display}</strong>
                        {email && <span>{email}</span>}
                    </Menu.Label>
                    <Menu.Item asChild>
                        <Link href="/app/settings#account-data">Manage account</Link>
                    </Menu.Item>
                    <Menu.Item asChild>
                        <Link href="/app/settings">Settings</Link>
                    </Menu.Item>
                    <Menu.Separator className="border-t border-line" />
                    <Menu.Item
                        disabled={busy}
                        onSelect={(event) => {
                            event.preventDefault();
                            void logout();
                        }}
                    >
                        {busy ? "Signing out…" : "Sign out"}
                    </Menu.Item>
                    {error && (
                        <p role="alert" className="p-2 text-sm">
                            {error}
                        </p>
                    )}
                </Menu.Content>
            </Menu.Portal>
        </Menu.Root>
    );
}

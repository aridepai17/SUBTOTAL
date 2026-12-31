export type Reminder = {
    name: string;
    trial: boolean;
    renewal: string;
    token: string;
    tag: string;
};

export function message(job: Reminder, site: string, from: string, to: string) {
    const unsubscribe = site + "/api/reminders/unsubscribe?token=" + job.token;
    const name = job.name
        .replace(/[\p{Cc}\p{Cf}]/gu, " ")
        .trim()
        .slice(0, 160);
    const safe = name
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
    const date = new Intl.DateTimeFormat("en-GB", {
        dateStyle: "long",
        timeZone: "UTC",
    }).format(new Date(job.renewal));
    const subject = job.trial ? "Your trial is ending" : "Upcoming subscription renewal";
    const detail = job.trial
        ? "Your first charge is scheduled for "
        : "Your subscription is scheduled to renew on ";
    const settings = site + "/app/settings";
    return {
        from: "Subtotal <" + from + ">",
        to: [to],
        subject,
        tags: [{ name: "subtotal_delivery", value: job.tag }],
        headers: {
            "List-Unsubscribe": "<" + unsubscribe + ">",
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
        text: [
            subject,
            name,
            detail + date + ".",
            "Based on your Subtotal schedule. Check with the service for the actual charge.",
            "Manage reminders: " + settings,
            "Unsubscribe: " + unsubscribe,
        ].join("\n\n"),
        html: `<!doctype html><html lang="en"><body style="background:#fff;color:#111;font:16px/1.5 Arial,sans-serif"><main style="max-width:480px;margin:24px auto;padding:24px;border:2px solid #111"><strong>Subtotal</strong><h1 style="font-size:24px">${subject}</h1><p style="overflow-wrap:anywhere"><strong>${safe}</strong></p><p>${detail}<strong>${date}</strong>.</p><p>Based on your Subtotal schedule. Check with the service for the actual charge.</p><p><a style="color:#111" href="${settings}">Manage reminders</a> · <a style="color:#111" href="${unsubscribe}">Unsubscribe</a></p></main></body></html>`,
    };
}

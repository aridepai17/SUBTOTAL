// Accept public origins only. Never load secrets or contact a provider.
function config(site, project) {
    if (
        ![site, project].every((value) => {
            if (!URL.canParse(value)) return false;
            const url = new URL(value);
            return (
                url.protocol === "https:" &&
                url.origin === value &&
                !url.hostname.includes("*") &&
                url.hostname.includes(".") &&
                !url.hostname.endsWith(".")
            );
        }) ||
        !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(project)
    )
        throw Error(
            "Use exact HTTPS app and hosted Supabase origins without paths or trailing slashes.",
        );
    return {
        SUBTOTAL_ORIGIN: site,
        SUPABASE_URL: project,
        supabaseRedirect: site + "/auth/callback",
        googleRedirect: project + "/auth/v1/callback",
    };
}
const args = process.argv.slice(2);
if (args.length !== 4 || new Set(args).size !== 4)
    throw Error(
        "Supply four distinct public origins: staging app, staging project, production app, production project.",
    );
const staging = config(args[0], args[1]);
const production = config(args[2], args[3]);
console.log(JSON.stringify({ staging, production }, null, 2));

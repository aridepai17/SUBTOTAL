import { createHmac, timingSafeEqual } from "node:crypto";
export function proof(token: string, until: number, key: string) {
    return createHmac("sha256", key)
        .update("subtotal-delete:" + until + ":" + token)
        .digest("hex");
}
export function recent(value: string, token: string, key: string) {
    const [time, signature] = value.split(".");
    const until = Number(time);
    if (
        !signature ||
        !Number.isSafeInteger(until) ||
        until <= Date.now() ||
        until > Date.now() + 600000
    )
        return false;
    const expected = Buffer.from(proof(token, until, key));
    const supplied = Buffer.from(signature);
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

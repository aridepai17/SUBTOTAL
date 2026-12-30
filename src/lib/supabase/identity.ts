import type { SupabaseClient } from "@supabase/supabase-js";
import { id } from "../../domain/schema";

// Call only after verifying the provider session. The RPC has no owner input;
// the authenticated database request resolves its own internal account UUID.
export async function accountOwner(client: SupabaseClient): Promise<string> {
    const { data, error } = await client.rpc("subtotal_owner");
    if (error) throw Error("Account identity unavailable");
    const owner = id.safeParse(data);
    if (!owner.success) throw Error("Account identity unavailable");
    return owner.data;
}

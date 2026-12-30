// Build-time switch shared by server routes, the root layout and the browser.
export const clerkEnabled = process.env.NEXT_PUBLIC_SUBTOTAL_AUTH === "clerk";

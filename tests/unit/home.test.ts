import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Home from "../../src/app/page";

it("renders the preview without client state or credentials", () => {
    const html = renderToStaticMarkup(Home());
    expect(html).toContain("<main");
    expect(html).toContain("Subtotal");
    expect(html.match(/<h1\b/g)).toHaveLength(1);
});

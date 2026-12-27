import { renderToStaticMarkup as render } from "react-dom/server";
import { createElement as h } from "react";
import { it, expect } from "vitest";
import { Button, MoneyInput } from "../../src/components/ui/controls";
it("blocks a pending submission", () => {
    const html = render(h(Button, { busy: true, type: "submit" }));
    expect(html).toContain("disabled");
    expect(html).toContain('aria-busy="true"');
});
it("preserves incomplete decimal input and attaches validation", () => {
    const html = render(
        h(MoneyInput, { label: "Amount", defaultValue: "11.", error: "Enter cents" }),
    );
    expect(html).toContain('value="11."');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('role="alert"');
});

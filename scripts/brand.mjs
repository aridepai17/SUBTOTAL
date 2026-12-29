// Run from the repository root with Playwright Chromium installed.
import { chromium } from "@playwright/test";
import { readFile, writeFile, mkdir } from "node:fs/promises";

const font = await readFile(
    "node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2",
);
const mark = await readFile("src/components/ReceiptMark.tsx", "utf8");
const receipt = mark.match(/\bd="([^"]+)"/)?.[1];
if (!receipt) throw Error("Check ReceiptMark's path before generating icons.");
await mkdir("public/brand", { recursive: true });
const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});
try {
    const page = await browser.newPage();
    const images = await page.evaluate(
        async ({ receipt, font }) => {
            const face = new FontFace("DM", "url(data:font/woff2;base64," + font + ")", {
                weight: "100 1000",
            });
            document.fonts.add(await face.load());
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d");
            const green = "#8cff98";
            function box(x, y, w, h, r, color) {
                ctx.beginPath();
                ctx.roundRect(x, y, w, h, r);
                ctx.fillStyle = color;
                ctx.fill();
            }
            function icon(side, full = false, mask = false) {
                ctx.save();
                ctx.scale(side / 36, side / 36);
                box(0, 0, 36, 36, full ? 0 : 5, green);
                const scale = mask ? 0.96 : side <= 32 ? 1.28 : 1.15;
                ctx.translate(18, 18);
                ctx.scale(scale, scale);
                ctx.translate(-18, -18);
                ctx.strokeStyle = "#000";
                ctx.lineWidth = side <= 16 ? 2.7 : 2.1;
                ctx.lineJoin = ctx.lineCap = "round";
                ctx.stroke(
                    new Path2D(
                        side <= 16
                            ? "M10 28V8l4 2 4-2 4 2 4-2v20l-4-2-4 2-4-2zM15 15h6m-6 6h4"
                            : receipt,
                    ),
                );
                ctx.restore();
            }
            const output = {};
            function capture(name) {
                output[name] = canvas.toDataURL("image/png").split(",")[1];
            }
            for (const size of [16, 32, 48, 180, 192, 512]) {
                canvas.width = canvas.height = size;
                icon(size, size >= 180);
                capture(String(size));
            }
            icon(512, true, true);
            capture("maskable");
            canvas.width = 1200;
            canvas.height = 630;
            box(0, 0, 1200, 630, 0, "#000");
            function label(text, x, y, size, weight, color, spacing = 0, align = "left") {
                ctx.fillStyle = color;
                ctx.font = weight + " " + size + "px DM";
                ctx.letterSpacing = spacing + "px";
                ctx.textAlign = align;
                ctx.fillText(text, x, y);
            }
            ctx.save();
            ctx.translate(68, 64);
            icon(58);
            ctx.restore();
            label("Subtotal", 142, 110, 49, 900, "white", -2.5);
            label("Catch every", 62, 266, 97, 850, "white", -6);
            label("charge before", 62, 361, 97, 850, "white", -6);
            box(64, 390, 646, 114, 8, green);
            label("it catches you.", 78, 473, 94, 850, "black", -5.5);
            label("Your subscriptions on one calendar.", 69, 562, 31, 550, "white", -0.8);
            ctx.translate(951, 314);
            ctx.rotate(0.115);
            function paper(color, offset) {
                ctx.save();
                ctx.translate(offset, offset);
                ctx.beginPath();
                for (let i = 0; i <= 20; i++)
                    ctx.lineTo(-165 + i * 16.5, -217 + (i % 2) * 12);
                for (let i = 20; i >= 0; i--)
                    ctx.lineTo(-165 + i * 16.5, 217 - (i % 2) * 12);
                ctx.closePath();
                ctx.fillStyle = color;
                ctx.fill();
                ctx.restore();
            }
            paper(green, 12);
            paper("white", 0);
            label("Renewals", -133, -133, 43, 850, "black", -2);
            box(-132, -108, 264, 3, 0, "black");
            for (const [i, [name, price, color]] of [
                ["Music", "$11.99", "#62c6ff"],
                ["Cloud", "$2.99", "#ff9ad5"],
                ["Movies", "$15.49", "#ffd23f"],
            ].entries()) {
                const y = -52 + i * 52;
                box(-132, y - 21, 23, 23, 4, "black");
                box(-130, y - 19, 19, 19, 2, color);
                label(name, -97, y, 26, 650, "black", -0.8);
                label(price, 132, y, 26, 750, "black", -0.8, "right");
            }
            for (let x = -132; x < 132; x += 15) box(x, 88, 9, 2, 0, "black");
            label("Subtotal", -132, 151, 31, 850, "black", -1.4);
            label("$30.47", 132, 151, 33, 850, "black", -1.4, "right");
            capture("share");
            return output;
        },
        { receipt, font: font.toString("base64") },
    );
    const png = (name) => Buffer.from(images[name], "base64");
    for (const name of ["180", "192", "512", "maskable", "share"])
        await writeFile("public/brand/" + name + ".png", png(name));
    // ICO directory with embedded PNG frames for standard and high-DPI tabs.
    const sizes = [16, 32, 48];
    const directory = Buffer.alloc(6 + 16 * sizes.length);
    directory.writeUInt16LE(1, 2);
    directory.writeUInt16LE(sizes.length, 4);
    let offset = directory.length;
    for (const [i, size] of sizes.entries()) {
        const start = 6 + i * 16;
        directory[start] = directory[start + 1] = size;
        directory.writeUInt16LE(1, start + 4);
        directory.writeUInt16LE(32, start + 6);
        directory.writeUInt32LE(png(size).length, start + 8);
        directory.writeUInt32LE(offset, start + 12);
        offset += png(size).length;
    }
    await writeFile("src/app/favicon.ico", Buffer.concat([directory, ...sizes.map(png)]));
} finally {
    await browser.close();
}

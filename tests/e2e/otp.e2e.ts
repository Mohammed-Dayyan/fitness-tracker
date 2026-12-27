import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readOtp } from "../helpers/otp";
import { CHROME, chromeAvailable, startServer } from "./server";

let browser: Browser;
let server: Awaited<ReturnType<typeof startServer>>;

const newContext = (): Promise<BrowserContext> =>
  browser.newContext({ viewport: { width: 1100, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });

/** Asks for a code by email (no password) and waits for the code screen. */
async function signUp(page: Page, email: string, path = "/register") {
  await page.goto(`${server.url}${path}`, { waitUntil: "networkidle" });
  await page.fill("#email", email);
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.locator("#otp").waitFor({ timeout: 10_000 });
}

/** Waits for the code field to hold focus (React applies it just after the screen appears). */
const expectCodeFieldFocused = (page: Page) => page.waitForFunction(() => document.activeElement?.id === "otp", undefined, { timeout: 4000 });

describe.skipIf(!chromeAvailable)("the code screen, in a real browser", () => {
  beforeAll(async () => {
    server = await startServer(3260);
    browser = await chromium.launch({ executablePath: CHROME, headless: true });
  });
  afterAll(async () => {
    await browser?.close();
    server?.stop();
  });

  it("keeps the field focused after a wrong code, so the next digits can be typed straight away", async () => {
    const page = await (await newContext()).newPage();
    await signUp(page, "focus@example.com");
    await expectCodeFieldFocused(page);

    await page.keyboard.type("000000");
    await page.getByText(/incorrect or has expired/i).waitFor();
    await expectCodeFieldFocused(page); // used to fall to <body>, so the next digits went nowhere

    // No click: type the right code and get signed in.
    await page.keyboard.type(await readOtp("focus@example.com"));
    await page.waitForURL(`${server.url}/`);
  });

  it("accepts a pasted code that has a space or dash in it", async () => {
    const ctx = await newContext();
    const page = await ctx.newPage();
    await signUp(page, "paste@example.com");
    const code = await readOtp("paste@example.com");
    await page.evaluate((t) => navigator.clipboard.writeText(t), `${code.slice(0, 3)} ${code.slice(3)}`);
    await page.locator("#otp").click();
    await page.keyboard.press("Control+V");
    await page.waitForURL(`${server.url}/`); // all six digits arrived and it submitted itself
  });

  it("pasting a run of digits with dashes and text around them also works", async () => {
    const page = await (await newContext()).newPage();
    await signUp(page, "paste2@example.com");
    const code = await readOtp("paste2@example.com");
    await page.evaluate((t) => navigator.clipboard.writeText(t), `Code: ${code.slice(0, 3)}-${code.slice(3)}`);
    await page.locator("#otp").click();
    await page.keyboard.press("Control+V");
    await page.waitForURL(`${server.url}/`);
  });

  it("lets the person go back and fix a mistyped address", async () => {
    const page = await (await newContext()).newPage();
    await signUp(page, "typo@gmial.com");
    await page.getByRole("button", { name: /wrong email/i }).click();
    await page.locator("#email").waitFor();
    expect(await page.inputValue("#email")).toBe("typo@gmial.com"); // nothing to retype
    await page.fill("#email", "typo@gmail.com");
    await page.getByRole("button", { name: "Continue with email" }).click();
    await page.locator("#otp").waitFor();
    await page.getByText("typo@gmail.com", { exact: true }).waitFor({ state: "visible", timeout: 5000 });
    await page.keyboard.type(await readOtp("typo@gmail.com"));
    await page.waitForURL(`${server.url}/`);
  });

  it("asking again within the minute (sign-up, then sign-in) shows the code screen for the code already sent", async () => {
    const first = await (await newContext()).newPage();
    await signUp(first, "again@example.com");
    await readOtp("again@example.com");
    await first.context().close();

    const page = await (await newContext()).newPage();
    await signUp(page, "again@example.com", "/login");
    await page.getByText(/A code was sent a moment ago/).waitFor({ state: "visible", timeout: 5000 });
    expect(await page.getByText(/wait before asking/i).count()).toBe(0); // no error
    await page.keyboard.type(await readOtp("again@example.com"));
    await page.waitForURL(`${server.url}/`);
  });

  it("an existing account signs in with a code and no password", async () => {
    const page = await (await newContext()).newPage();
    await signUp(page, "returning@example.com");
    await page.keyboard.type(await readOtp("returning@example.com"));
    await page.waitForURL(`${server.url}/`);
    await page.context().clearCookies();

    await page.goto(`${server.url}/login`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Welcome back" }).waitFor();
    expect(await page.locator("#password").count()).toBe(0); // no password on the default screen
    await page.fill("#email", "returning@example.com");
    await page.getByRole("button", { name: "Continue with email" }).click();
    await page.locator("#otp").waitFor();
    await page.keyboard.type(await readOtp("returning@example.com"));
    await page.waitForURL(`${server.url}/`);
  });
  it("the Continue with Google button is hidden when Google isn't configured", async () => {
    const page = await (await newContext()).newPage();
    await page.goto(`${server.url}/login`, { waitUntil: "networkidle" });
    await page.locator("#email").waitFor();
    expect(await page.getByRole("link", { name: "Continue with Google" }).count()).toBe(0);
    await page.context().close();
  });
});

describe.skipIf(!chromeAvailable)("Continue with Google button, in a real browser", () => {
  let googleServer: Awaited<ReturnType<typeof startServer>>;
  let gBrowser: Browser;
  beforeAll(async () => {
    googleServer = await startServer(3262, { GOOGLE_CLIENT_ID: "e2e.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "e2e-secret" });
    gBrowser = await chromium.launch({ executablePath: CHROME, headless: true });
  });
  afterAll(async () => {
    await gBrowser?.close();
    googleServer?.stop();
  });

  it("shows the button on sign-in and sign-up when configured, keeps ?next, and explains a failed attempt", async () => {
    const page = await (await gBrowser.newContext()).newPage();
    await page.goto(`${googleServer.url}/login?next=%2Fhistory`, { waitUntil: "networkidle" });
    const button = page.getByRole("link", { name: "Continue with Google" });
    expect(await button.getAttribute("href")).toBe("/api/auth/google/start?next=%2Fhistory");
    await page.goto(`${googleServer.url}/register`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: "Continue with Google" }).waitFor();
    await page.goto(`${googleServer.url}/login?error=google_cancelled`, { waitUntil: "networkidle" });
    await page.getByText("Google sign-in was cancelled.").waitFor();
    await page.context().close();
  });

});

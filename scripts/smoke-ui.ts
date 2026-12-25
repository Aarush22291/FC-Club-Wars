import assert from "node:assert/strict";
import { chromium, type Page } from "playwright";
import { setTimeout as delay } from "node:timers/promises";
import sharp from "sharp";

type Credentials = { email: string; password: string };

async function signIn(
  page: Page,
  origin: string,
  credentials: Credentials,
  heading: string,
) {
  await page.goto(`${origin}/login`);
  await page.getByLabel("Email", { exact: true }).fill(credentials.email);
  await page.getByLabel("Email", { exact: true }).focus();
  await page.keyboard.press("Tab");
  assert.equal(
    await page.evaluate(() => document.activeElement?.id),
    "password",
    "Keyboard focus should advance to password.",
  );
  await page.getByLabel("Password", { exact: true }).fill(credentials.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("heading", { name: heading, exact: true })
    .waitFor({ timeout: 20_000 });
}

async function verifyMobile(page: Page) {
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
    true,
    "Page has horizontal overflow at mobile width.",
  );
}

export async function smokeUi(input: {
  origin: string;
  rep: Credentials;
  admin: Credentials;
  judge: Credentials;
  clubName: string;
  teamId: string;
  roundCount: number;
}) {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const errors: string[] = [];
  try {
    const pages = await Promise.all(
      Array.from({ length: 4 }, async () =>
        (
          await browser.newContext({ viewport: { width: 390, height: 844 } })
        ).newPage(),
      ),
    );
    for (const page of pages)
      page.on("pageerror", (error) => errors.push(error.name));
    const [rep, admin, judge, publicBoard] = pages;
    await signIn(rep, input.origin, input.rep, "Team dashboard");
    await rep.route("**/api/teams/me", async (route) => {
      await delay(700);
      await route.continue();
    });
    await rep.getByRole("link", { name: "Roster", exact: true }).click();
    await rep.getByRole("heading", { name: "Team roster" }).waitFor();
    await rep.getByText("Loading…", { exact: true }).waitFor();
    await rep.getByText("5/8 members").waitFor();
    await rep.unroute("**/api/teams/me");
    await rep.getByRole("button", { name: "Day 2", exact: true }).click();
    await rep.getByText("4/8 members").waitFor();
    await verifyMobile(rep);
    console.log(
      "Browser representative login, keyboard and day roster tabs passed.",
    );

    await rep.getByRole("link", { name: "Club settings" }).click();
    const logoForm = rep.getByRole("group", { name: "Club logo", exact: true });
    const image = await sharp({
      create: { width: 4, height: 4, channels: 3, background: "red" },
    })
      .png()
      .toBuffer();
    await logoForm
      .locator('input[type="file"]')
      .setInputFiles({
        name: "retry-test.png",
        mimeType: "image/png",
        buffer: image,
      });
    await rep.route("**/api/teams/me/logo", (route) => route.abort("failed"));
    await logoForm.getByRole("button", { name: "Upload" }).click();
    await rep
      .getByText(
        "Could not reach the server. Check your connection and retry.",
        { exact: true },
      )
      .waitFor();
    await rep.unroute("**/api/teams/me/logo");
    const uploaded = rep.waitForResponse(
      (response) =>
        response.url().endsWith("/api/teams/me/logo") &&
        response.request().method() === "POST",
    );
    await logoForm.getByRole("button", { name: "Upload" }).click();
    assert.equal((await uploaded).status(), 200);
    await rep.getByRole("button", { name: "Sign out", exact: true }).click();
    await rep.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
    await rep.goto(`${input.origin}/team`);
    await rep.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
    console.log(
      "Browser slow loading, aborted upload retry and session exit passed.",
    );

    await signIn(admin, input.origin, input.admin, "Admin dashboard");
    await admin
      .getByRole("navigation")
      .getByRole("link", { name: "Attendance", exact: true })
      .click();
    await admin
      .getByRole("heading", { name: "Attendance", exact: true })
      .waitFor();
    await admin.getByLabel("Club", { exact: true }).selectOption(input.teamId);
    const attendance = admin
      .locator("section")
      .filter({
        has: admin.getByRole("heading", { name: input.clubName, exact: true }),
      });
    await attendance
      .getByLabel("Synthetic Member 1", { exact: true })
      .selectOption("PRESENT");
    const attendanceSaved = admin.waitForResponse(
      (response) =>
        response.url().endsWith("/api/admin/attendance") &&
        response.request().method() === "PUT",
    );
    await attendance.getByRole("button", { name: "Save attendance" }).click();
    assert.equal((await attendanceSaved).status(), 200);
    await verifyMobile(admin);
    console.log("Browser admin attendance editing passed.");

    await publicBoard.goto(`${input.origin}/leaderboard`);
    const row = publicBoard
      .getByRole("row")
      .filter({ hasText: input.clubName });
    await row
      .getByText((1000 / input.roundCount).toFixed(2), { exact: true })
      .waitFor();
    await signIn(judge, input.origin, input.judge, "Judge dashboard");
    await judge
      .getByRole("link", { name: input.clubName, exact: true })
      .click();
    await judge.getByLabel("Synthetic Criterion (max 10)").fill("9.5");
    const saved = judge.waitForResponse(
      (response) =>
        response.url().includes("/api/judge/evaluations/") &&
        response.request().method() === "PUT",
    );
    await judge.getByRole("button", { name: "Update evaluation" }).click();
    assert.equal((await saved).status(), 200);
    const committedAt = Date.now();
    await row
      .getByText((950 / input.roundCount).toFixed(2), { exact: true })
      .waitFor({ timeout: 10_000 });
    const latencyMs = Date.now() - committedAt;
    await verifyMobile(judge);
    await verifyMobile(publicBoard);
    console.log(
      `Browser judge scoring and public refresh passed (${latencyMs} ms observed after edit response).`,
    );

    await admin
      .getByRole("navigation")
      .getByRole("link", { name: "Leaderboard", exact: true })
      .click();
    await admin.getByRole("heading", { name: "Visibility: Public" }).waitFor();
    admin.once("dialog", (dialog) => void dialog.accept());
    await admin.getByRole("button", { name: "Hide leaderboard" }).click();
    await publicBoard
      .getByText("Leaderboard not available.", { exact: true })
      .waitFor({ timeout: 10_000 });
    assert.equal(await publicBoard.getByRole("table").count(), 0);
    console.log(
      "Browser admin visibility toggle and public ranking removal passed.",
    );
    assert.deepEqual(errors, [], "Unexpected browser errors.");
  } finally {
    await browser.close();
  }
}

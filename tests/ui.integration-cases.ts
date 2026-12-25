import assert from "node:assert/strict";
import { chromium } from "playwright";
import sharp from "sharp";

// Optional browser regression against the same isolated test app, database and
// provider stubs as the HTTP integration suite. No live credentials are used.
export async function exerciseReviewUi(
  baseUrl: string,
  teamId: string,
  clubName: string,
) {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const errors: string[] = [];

  async function pageFor(id?: string) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      ignoreHTTPSErrors: true,
    });
    if (id) {
      await context.addCookies([
        {
          url: baseUrl,
          name: "__Secure-neon-auth.session_token",
          value: id,
          httpOnly: true,
          secure: true,
          sameSite: "Strict",
        },
      ]);
    }
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.name));
    return page;
  }

  try {
    const rep = await pageFor("fixture-new-rep");
    await rep.goto(`${baseUrl}/team/settings`);
    const logo = rep.getByRole("img", { name: "Club logo" });
    await logo.waitFor();
    const originalSrc = await logo.getAttribute("src");
    assert.ok(originalSrc);
    const image = await sharp({
      create: { width: 4, height: 4, channels: 3, background: "orange" },
    })
      .png()
      .toBuffer();
    const logoForm = rep.getByRole("group", { name: "Club logo", exact: true });
    await logoForm
      .locator('input[type="file"]')
      .setInputFiles({
        name: "replacement.png",
        mimeType: "image/png",
        buffer: image,
      });
    await logoForm.getByRole("button", { name: "Upload" }).click();
    await rep.waitForFunction((previous) => {
      const image = document.querySelector<HTMLImageElement>(
        'img[alt="Club logo"]',
      );
      return (
        image &&
        image.getAttribute("src") !== previous &&
        image.complete &&
        image.naturalWidth > 0
      );
    }, originalSrc);
    await rep.getByText("Saved.", { exact: true }).waitFor();

    const admin = await pageFor("fixture-admin");
    const endpoint = `/api/admin/teams/${teamId}`;
    let detailGets = 0;
    admin.on("request", (request) => {
      if (
        request.method() === "GET" &&
        new URL(request.url()).pathname === endpoint
      )
        detailGets++;
    });
    await admin.goto(`${baseUrl}/admin/teams/${teamId}`);
    const dayTwo = admin.getByRole("button", { name: "Day 2", exact: true });
    await dayTwo.click();
    await admin.getByText("5/8 members", { exact: false }).waitFor();
    const add = admin.getByRole("group", { name: "Add variable member" });
    await add.getByLabel("Name", { exact: true }).fill("Browser variable");
    await add.getByRole("button", { name: "Add member" }).click();
    await admin.getByText("6/8 members", { exact: false }).waitFor();
    await admin.getByText("Saved.", { exact: true }).waitFor();
    assert.equal(await dayTwo.getAttribute("aria-pressed"), "true");
    assert.equal(
      detailGets,
      2,
      "Expected one initial team detail request and one after mutation.",
    );

    const publicBoard = await pageFor();
    await publicBoard.goto(`${baseUrl}/leaderboard`);
    const row = publicBoard.getByRole("row").filter({ hasText: clubName });
    await row.getByText("950.00", { exact: true }).waitFor();
    let failed = false;
    await publicBoard.route("**/api/leaderboard", async (route) => {
      if (!failed) {
        failed = true;
        return route.abort("failed");
      }
      return route.continue();
    });
    await publicBoard
      .getByText(
        "Could not refresh. Showing the last received standings while retrying.",
        { exact: true },
      )
      .waitFor();
    await row.getByText("950.00", { exact: true }).waitFor();
    assert.equal(
      await publicBoard.getByText("Loading…", { exact: true }).count(),
      0,
    );
    await publicBoard
      .getByText(
        "Could not refresh. Showing the last received standings while retrying.",
        { exact: true },
      )
      .waitFor({ state: "hidden", timeout: 10_000 });
    await publicBoard.unroute("**/api/leaderboard");

    const judge = await pageFor("fixture-judge");
    await judge.goto(`${baseUrl}/judge/teams/${teamId}`);
    const score = judge.getByLabel("C (max 20)");
    await score.fill("19");
    await judge.getByRole("button", { name: "Update evaluation" }).click();
    await judge.getByText("Saved.", { exact: true }).waitFor();
    await judge.getByRole("button", { name: "Update evaluation" }).waitFor();
    // Wait for the refresh to settle and confirm feedback survived form sync.
    await judge.waitForFunction(
      () =>
        !Array.from(document.querySelectorAll("button")).find(
          (button) => button.textContent === "Update evaluation",
        )?.disabled,
    );
    assert.equal(await judge.getByText("Saved.", { exact: true }).count(), 1);
    assert.equal(await score.inputValue(), "19");
    await publicBoard.bringToFront();
    await row.getByText("975.00", { exact: true }).waitFor({ timeout: 10_000 });

    await admin.goto(`${baseUrl}/admin/leaderboard`);
    await admin.getByRole("heading", { name: "Visibility: Public" }).waitFor();
    admin.once("dialog", (dialog) => void dialog.accept());
    await admin.getByRole("button", { name: "Hide leaderboard" }).click();
    await admin.getByRole("heading", { name: "Visibility: Private" }).waitFor();
    await publicBoard.bringToFront();
    await publicBoard
      .getByText("Leaderboard not available.", { exact: true })
      .waitFor();
    assert.equal(await publicBoard.getByRole("table").count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

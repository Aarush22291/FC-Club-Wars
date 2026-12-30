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
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    headless: true,
  });
  const errors: string[] = [];

  async function pageFor(id?: string) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      ignoreHTTPSErrors: true,
      extraHTTPHeaders: { "x-test-ingress-ip": "192.0.2.55" },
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
    const rep = await pageFor();
    await rep.goto(`${baseUrl}/login`);
    await rep
      .getByLabel("Email", { exact: true })
      .fill("sdk-rep@example.invalid");
    await rep.getByLabel("Password", { exact: true }).fill("fixture-password");
    await rep.getByRole("button", { name: "Sign in", exact: true }).click();
    await rep
      .getByRole("heading", { name: "Team dashboard", exact: true })
      .waitFor();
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
    await logoForm.locator('input[type="file"]').setInputFiles({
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
    assert.equal(
      await admin.getByRole("navigation", { name: "Administration" }).count(),
      1,
    );
    await admin.getByRole("link", { name: "Skip to main content" }).focus();
    await admin.keyboard.press("Enter");
    assert.equal(
      await admin.evaluate(() => document.activeElement?.id),
      "main-content",
    );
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
      1,
      "Expected SSR initial team details and one API refresh after mutation.",
    );

    await admin.goto(`${baseUrl}/admin/rounds`);
    const createRound = admin
      .getByRole("heading", { name: "Configure a round" })
      .locator("..");
    await createRound.getByLabel("Name", { exact: true }).fill("Browser round");
    await createRound.getByLabel("Order", { exact: true }).fill("99");
    await createRound.getByLabel("Criterion 1 name").fill("Accuracy | clarity");
    await createRound.getByRole("button", { name: "Create round" }).click();
    const disposableRound = admin.locator("section").filter({
      has: admin.getByRole("heading", {
        name: "99. Browser round",
        exact: true,
      }),
    });
    await disposableRound.getByText("Accuracy | clarity · 10").waitFor();
    await disposableRound.getByRole("button", { name: "Remove round" }).click();
    await admin
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm", exact: true })
      .click();
    await disposableRound.waitFor({ state: "hidden" });

    await admin.goto(`${baseUrl}/admin/attendance`);
    await admin.getByLabel("Club", { exact: true }).selectOption(teamId);
    const attendance = admin.locator("section").filter({
      has: admin.getByRole("heading", { name: clubName, exact: true }),
    });
    const attendanceSelect = attendance.locator("select").last();
    await attendanceSelect.waitFor();
    const previousMark = await attendanceSelect.inputValue();
    await attendanceSelect.selectOption(
      previousMark === "PRESENT" ? "ABSENT" : "PRESENT",
    );
    await admin.getByRole("button", { name: "Day 2", exact: true }).click();
    const confirmation = admin.getByRole("dialog", {
      name: "Discard unsaved attendance marks?",
    });
    await confirmation.waitFor();
    assert.equal(
      await admin.evaluate(() => document.activeElement?.textContent),
      "Cancel",
    );
    await admin.keyboard.press("Escape");
    await confirmation.waitFor({ state: "hidden" });
    assert.equal(
      await admin
        .getByRole("button", { name: "Day 1", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    await admin.getByRole("button", { name: "Day 2", exact: true }).click();
    await admin
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm", exact: true })
      .click();
    assert.equal(
      await admin
        .getByRole("button", { name: "Day 2", exact: true })
        .getAttribute("aria-pressed"),
      "true",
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
    await judge.goto(`${baseUrl}/judge`);
    await judge.getByText("Submitted", { exact: false }).first().waitFor();
    await judge.route("**/api/judge/dashboard", (route) =>
      route.abort("failed"),
    );
    await judge.getByRole("button", { name: "Refresh", exact: true }).click();
    await judge
      .getByText("Could not reach the server.", { exact: false })
      .waitFor();
    assert.equal(
      await judge.getByText("Not scored", { exact: false }).count(),
      0,
    );
    await judge.unroute("**/api/judge/dashboard");
    await judge.getByRole("button", { name: "Refresh", exact: true }).click();
    await judge.getByText("Submitted", { exact: false }).first().waitFor();
    await judge.goto(`${baseUrl}/judge/teams/${teamId}`);
    const score = judge.getByLabel("C (max 20)");
    await score.fill("19");
    await judge.route("**/api/judge/dashboard", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.continue();
    });
    await judge.getByRole("button", { name: "Update evaluation" }).click();
    await judge.getByText("Saved.", { exact: true }).waitFor();
    assert.equal(
      await judge
        .getByRole("button", { name: "Update evaluation" })
        .isDisabled(),
      true,
      "Mutation remains locked until refresh completes.",
    );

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
    await admin.getByRole("button", { name: "Hide leaderboard" }).click();
    await admin
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm", exact: true })
      .click();
    await admin.getByRole("heading", { name: "Visibility: Private" }).waitFor();
    await publicBoard.bringToFront();
    await publicBoard
      .getByText("Leaderboard not available.", { exact: true })
      .waitFor();
    assert.equal(await publicBoard.getByRole("table").count(), 0);
    await admin.bringToFront();
    await admin.getByRole("button", { name: "Publish leaderboard" }).click();
    await admin
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm", exact: true })
      .click();
    await admin.getByRole("heading", { name: "Visibility: Public" }).waitFor();
    await publicBoard.bringToFront();
    // No reload here, the waiting page should open by itself.
    await row.getByText("975.00", { exact: true }).waitFor({ timeout: 15_000 });
    await admin.goto(`${baseUrl}/admin/notifications`);
    await admin
      .getByLabel("Title", { exact: true })
      .fill("Browser announcement fixture");
    await admin
      .getByLabel("Message", { exact: true })
      .fill("A synthetic notification for browser verification.");
    await admin
      .getByRole("button", { name: "Create notification", exact: true })
      .click();
    await admin
      .getByRole("heading", {
        name: "Browser announcement fixture",
        exact: true,
      })
      .waitFor();
    await rep.goto(`${baseUrl}/notifications`);
    const notice = rep
      .locator("section")
      .filter({
        has: rep.getByRole("heading", {
          name: "Browser announcement fixture",
          exact: true,
        }),
      });
    await notice
      .getByRole("button", { name: "Mark as read", exact: true })
      .click();
    await notice.getByText("Read", { exact: true }).waitFor();
    await admin.goto(`${baseUrl}/admin/audit`);
    await admin
      .getByLabel("Resource", { exact: true })
      .selectOption("notifications");
    await admin
      .getByRole("button", { name: "Apply filters", exact: true })
      .click();
    const noticeAudit = admin
      .locator("section")
      .filter({
        has: admin.getByRole("heading", {
          name: "INSERT notifications",
          exact: true,
        }),
      })
      .first();
    await noticeAudit
      .getByText("Previous and resulting values", { exact: true })
      .click();
    await noticeAudit.getByText(/Browser announcement fixture/).waitFor();
    await rep.getByRole("button", { name: "Sign out", exact: true }).click();
    await rep.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
    await rep.goto(`${baseUrl}/team`);
    await rep.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
    await rep.getByRole("link", { name: /Forgot.*password/i }).click();
    await rep
      .getByLabel("Email", { exact: true })
      .fill("recovery-browser@example.invalid");
    await rep
      .getByRole("button", { name: "Request reset link", exact: true })
      .click();
    await rep.getByText(/If this email belongs to an account/).waitFor();
    await rep.goto(`${baseUrl}/reset-password?token=synthetic-browser-token`);
    await rep.waitForURL(`${baseUrl}/reset-password`);
    await rep
      .getByLabel("New password", { exact: true })
      .fill("synthetic-browser-password");
    await rep
      .getByLabel("Confirm password", { exact: true })
      .fill("synthetic-browser-password");
    await rep
      .getByRole("button", { name: "Reset password", exact: true })
      .click();
    await rep
      .getByText("Password updated. Sign in with your new password.", {
        exact: true,
      })
      .waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

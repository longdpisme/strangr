import {
  type Browser,
  expect,
  type Page,
  test,
  type WebSocketRoute,
} from "@playwright/test";

/** Each person needs their own storage, and so their own anonymous session. */
async function openAs(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/");
  return page;
}

async function search(page: Page): Promise<void> {
  await page.getByLabel("Tôi đã đủ 18 tuổi").check();
  await page.getByRole("button", { name: "Tìm người lạ" }).click();
  // The first search asks for a profile, which has defaults for everything.
  const save = page.getByRole("button", { name: "Tiếp tục" });
  await save.or(page.getByRole("status")).first().waitFor();
  if (await save.isVisible()) await save.click();
}

async function openPair(browser: Browser): Promise<[Page, Page]> {
  const a = await openAs(browser);
  const b = await openAs(browser);
  await search(a);
  await expect(a.getByRole("status")).toHaveText("Đang tìm người lạ...");
  await search(b);
  for (const page of [a, b]) {
    await expect(page.getByLabel("Nhập tin nhắn")).toBeFocused();
  }
  return [a, b];
}

async function openMenu(page: Page, item: string): Promise<void> {
  await page.getByRole("button", { name: "Tùy chọn" }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

test("two people find each other, chat, skip and leave", async ({
  browser,
}) => {
  const [a, b] = await openPair(browser);

  await a.getByLabel("Nhập tin nhắn").fill("Chào bạn <b>nhé</b>");
  await a.getByLabel("Nhập tin nhắn").press("Enter");
  await expect(b.getByRole("log")).toContainText("Chào bạn <b>nhé</b>");
  await b.getByLabel("Nhập tin nhắn").fill("Hi, chào");
  await b.getByRole("button", { name: "Gửi" }).click();
  await expect(a.getByRole("log")).toContainText("Hi, chào");

  await a.getByRole("button", { name: "Người khác" }).click();
  await expect(a.getByLabel("Nhập tin nhắn")).toBeVisible();
  await a.getByRole("button", { name: "Chắc chưa?" }).click();
  await expect(a.getByRole("status")).toHaveText("Đang tìm người lạ...");
  await expect(b.getByRole("log")).toContainText("Người lạ đã rời đi.");
  await expect(b.getByRole("log")).toContainText("Hi, chào");

  const c = await openAs(browser);
  await search(c);
  await expect(a.getByLabel("Nhập tin nhắn")).toBeVisible();
  await openMenu(a, "Rời đi");
  await expect(a.getByRole("button", { name: "Tìm người lạ" })).toBeEnabled();
  await c.close();
  await b.close();
});

test("searching requires being 18", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Tìm người lạ" }),
  ).toBeDisabled();
});

test("tells the other person when a tab closes", async ({ browser }) => {
  const [a, b] = await openPair(browser);
  await a.close();
  await expect(b.getByRole("log")).toContainText("Người lạ bị mất kết nối.");
  await b.close();
});

test("reconnects and keeps searching after the server drops", async ({
  page,
}) => {
  const sockets: WebSocketRoute[] = [];
  await page.routeWebSocket("/ws", (socket) => {
    sockets.push(socket);
    socket.connectToServer();
  });
  await page.goto("/");
  await search(page);
  await expect(page.getByRole("status")).toHaveText("Đang tìm người lạ...");

  await sockets[0]?.close({ code: 1012 });
  await expect(page.getByRole("status")).toHaveText("Đang kết nối...");
  await expect(page.getByRole("status")).toHaveText("Đang tìm người lạ...");
  expect(sockets).toHaveLength(2);
});

test("long text never widens a 360 px screen", async ({ browser }) => {
  const [a, b] = await openPair(browser);
  await a.getByLabel("Nhập tin nhắn").fill("x".repeat(1000));
  await a.getByRole("button", { name: "Gửi" }).click();
  await expect(b.getByRole("log")).toContainText("xxx");

  for (const page of [a, b]) {
    const width = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(width).toBe(360);
    await expect(page.getByLabel("Nhập tin nhắn")).toBeInViewport();
  }
  await a.close();
  await b.close();
});

test("reporting ends the chat and says what happens", async ({ browser }) => {
  const [a, b] = await openPair(browser);
  await openMenu(a, "Báo cáo");
  const submit = a.getByRole("button", { name: "Gửi báo cáo" });
  await expect(submit).toBeDisabled();
  await a.getByRole("radio", { name: "Quảng cáo hoặc lừa đảo" }).check();
  await a.getByLabel("Ghi chú (không bắt buộc)").fill("Bán hàng");
  await submit.click();

  await expect(a.getByRole("log")).toContainText("Đã gửi báo cáo");
  // The reported person must not learn why the chat ended.
  await expect(b.getByRole("log")).toContainText("Người lạ đã rời đi.");
  await a.close();
  await b.close();
});

test("blocking works after the other person left", async ({ browser }) => {
  const [a, b] = await openPair(browser);
  await openMenu(b, "Rời đi");
  await expect(a.getByRole("log")).toContainText("Người lạ đã rời đi.");
  await openMenu(a, "Chặn");
  await expect(a.getByRole("log")).toContainText("Đã chặn.");
  await a.close();
  await b.close();
});

test("profiles are remembered and shown to the partner", async ({
  browser,
}) => {
  const a = await openAs(browser);
  await a.getByLabel("Tôi đã đủ 18 tuổi").check();
  await a.getByRole("button", { name: "Tìm người lạ" }).click();
  await a.getByRole("button", { name: "fox" }).click();
  await a.getByLabel("Nickname").fill("Cáo nhỏ");
  await a.getByLabel("Slogan").fill("Thích đi phượt");
  await a.getByLabel("Tuổi").fill("15");
  await a.getByRole("button", { name: "Du lịch" }).click();
  await a.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(a.getByRole("alert")).toHaveText("Tuổi từ 18 đến 99.");
  await a.getByLabel("Tuổi").fill("25");
  await a.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(a.getByRole("status")).toHaveText("Đang tìm người lạ...");

  const b = await openAs(browser);
  await b.getByLabel("Tôi đã đủ 18 tuổi").check();
  await b.getByRole("button", { name: "Tìm người lạ" }).click();
  await b.getByRole("button", { name: "Du lịch" }).click();
  await b.getByRole("button", { name: "Tiếp tục" }).click();

  await expect(b.getByRole("heading", { name: "Cáo nhỏ" })).toBeVisible();
  await expect(b.getByText("Thích đi phượt")).toBeVisible();
  await expect(b.getByRole("log")).toContainText("Cùng thích: Du lịch");
  await expect(b.locator("header")).not.toContainText("25");

  await a.reload();
  await a.getByRole("button", { name: "Hồ sơ" }).click();
  await expect(a.getByLabel("Nickname")).toHaveValue("Cáo nhỏ");
  await expect(a.getByRole("button", { name: "fox" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await b.close();
  await a.close();
});

test("stickers and reactions reach the other person", async ({ browser }) => {
  const [a, b] = await openPair(browser);

  await a.getByRole("button", { name: "Sticker" }).click();
  await a.getByRole("button", { name: "👋" }).click();
  const sticker = b.getByRole("img", { name: "Sticker" });
  await expect(sticker).toHaveText("👋");

  await sticker.click();
  await b.getByRole("button", { name: "Haha" }).click();
  await expect(a.getByRole("log")).toContainText("Cảm xúc: 😂");

  await a.getByLabel("Nhập tin nhắn").fill("Xin chào bạn");
  await a.getByLabel("Nhập tin nhắn").press("Enter");
  await b.getByRole("log").getByText("Xin chào bạn").click();
  await b.getByRole("button", { name: "Yêu" }).click();
  await expect(a.getByRole("log")).toContainText("Cảm xúc: ❤️");
  await b.getByRole("log").getByText("Xin chào bạn").click();
  await b.getByRole("button", { name: "Yêu" }).click();
  await expect(a.getByRole("log")).not.toContainText("❤️");
  await a.close();
  await b.close();
});

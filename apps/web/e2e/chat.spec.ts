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

  await a.getByRole("button", { name: "Bỏ qua" }).click();
  await expect(a.getByRole("status")).toHaveText("Đang tìm người lạ...");
  await expect(b.getByRole("log")).toContainText("Người lạ đã rời đi.");
  await expect(b.getByRole("log")).toContainText("Hi, chào");

  const c = await openAs(browser);
  await search(c);
  await expect(a.getByLabel("Nhập tin nhắn")).toBeVisible();
  await a.getByRole("button", { name: "Rời đi" }).click();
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

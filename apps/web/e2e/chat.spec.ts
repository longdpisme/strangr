import {
  type Browser,
  expect,
  type Page,
  test,
  type WebSocketRoute,
} from "@playwright/test";

let people = 0;

/**
 * Each person needs their own storage, and so their own anonymous session,
 * and their own address for the limits on sessions.
 */
async function openAs(browser: Browser): Promise<Page> {
  people += 1;
  const context = await browser.newContext({
    extraHTTPHeaders: { "x-test-client-ip": `198.51.100.${people % 250}` },
  });
  const page = await context.newPage();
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
  await a.getByLabel("Tuổi", { exact: true }).fill("15");
  await a.getByRole("button", { name: "Du lịch" }).click();
  await a.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(a.getByRole("alert")).toHaveText("Tuổi từ 18 đến 99.");
  await a.getByLabel("Tuổi", { exact: true }).fill("25");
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

/** Fills only gender and who to meet, then searches. */
async function searchWith(page: Page, gender: string, meet: string) {
  await page.getByLabel("Tôi đã đủ 18 tuổi").check();
  await page.getByRole("button", { name: "Tìm người lạ" }).click();
  await page
    .getByRole("radiogroup", { name: "Giới tính" })
    .getByRole("radio", { name: gender })
    .click();
  await page
    .getByRole("radiogroup", { name: "Bạn muốn gặp" })
    .getByRole("radio", { name: meet })
    .click();
  await page.getByRole("button", { name: "Tiếp tục" }).click();
}

test("gender is matched both ways and never relaxed", async ({ browser }) => {
  const a = await openAs(browser);
  await a.clock.install();
  await a.reload();
  await searchWith(a, "Nam", "Nữ");
  await expect(a.getByRole("status")).toHaveText("Đang tìm người lạ...");

  // Another man who wants anyone is not who a wants.
  const b = await openAs(browser);
  await searchWith(b, "Nam", "Tất cả");
  await expect(b.getByRole("status")).toHaveText("Đang tìm người lạ...");
  await a.clock.fastForward(31_000);
  await expect(a.getByRole("status")).toHaveText("Đang tìm người lạ...");
  await expect(a.getByText("Ít người phù hợp lúc này.")).toBeVisible();
  await b.getByRole("button", { name: "Hủy" }).click();

  const c = await openAs(browser);
  await searchWith(c, "Nữ", "Nam");
  await expect(a.getByLabel("Nhập tin nhắn")).toBeVisible();
  await expect(c.getByLabel("Nhập tin nhắn")).toBeVisible();

  // The choice stays on the start screen after a reload.
  await a.reload();
  await expect(
    a
      .getByRole("radiogroup", { name: "Muốn gặp" })
      .getByRole("radio", { name: "Nữ" }),
  ).toHaveAttribute("aria-checked", "true");
  for (const page of [a, b, c]) await page.close();
});

test("meeting anyone from the waiting screen searches again", async ({
  browser,
}) => {
  const a = await openAs(browser);
  await a.clock.install();
  await a.reload();
  await searchWith(a, "Nam", "Nữ");
  await expect(a.getByRole("status")).toHaveText("Đang tìm người lạ...");
  await a.clock.fastForward(31_000);
  await a.getByRole("button", { name: "Gặp tất cả" }).click();

  const b = await openAs(browser);
  await searchWith(b, "Không nói", "Tất cả");
  await expect(a.getByLabel("Nhập tin nhắn")).toBeVisible();
  await expect(b.getByLabel("Nhập tin nhắn")).toBeVisible();
  await a.close();
  await b.close();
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

test("auto-saved chats can be read again and deleted", async ({ browser }) => {
  const a = await openAs(browser);
  await a.getByRole("button", { name: "Cuộc chat đã lưu" }).click();
  await expect(a.getByText("Chưa có cuộc chat nào được lưu.")).toBeVisible();
  await a.getByRole("switch", { name: /Tự động lưu cuộc chat/ }).click();
  await a.keyboard.press("Escape");

  const b = await openAs(browser);
  await search(a);
  await expect(a.getByRole("status")).toHaveText("Đang tìm người lạ...");
  await search(b);
  await expect(a.getByRole("log")).toContainText(
    "Cuộc chat này đang được lưu trên máy bạn.",
  );
  await expect(b.getByRole("log")).toContainText(
    "Người lạ đang lưu cuộc chat này.",
  );
  await b.getByLabel("Nhập tin nhắn").fill("Nhớ mình nhé");
  await b.getByLabel("Nhập tin nhắn").press("Enter");
  await expect(a.getByRole("log")).toContainText("Nhớ mình nhé");
  await b.close();

  await a.reload();
  await a.getByRole("button", { name: "Cuộc chat đã lưu" }).click();
  await a.getByRole("button", { name: /Nhớ mình nhé/ }).click();
  await expect(a.getByRole("log")).toContainText("Nhớ mình nhé");
  await a.getByRole("button", { name: "Quay lại" }).click();

  await a.getByRole("button", { name: "Chọn", exact: true }).click();
  await a.getByRole("button", { name: "Chọn tất cả" }).click();
  await a.getByRole("button", { name: "Xóa (1)" }).click();
  await a.getByRole("button", { name: "Chắc chưa?" }).click();
  await expect(a.getByText("Chưa có cuộc chat nào được lưu.")).toBeVisible();
  await a.close();
});

test("saved chats expire after 30 days and stop at 200", async ({ page }) => {
  await page.goto("/");
  const day = 24 * 60 * 60 * 1000;
  await page.evaluate(async (day) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("strangr", 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("chats", { keyPath: "id" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const store = db.transaction("chats", "readwrite").objectStore("chats");
    const line = { from: "stranger", text: "", reactions: {}, at: 0 };
    store.put({
      id: "old",
      partner: null,
      startedAt: 0,
      endedAt: Date.now() - 31 * day,
      lines: [{ ...line, text: "cũ" }],
    });
    for (let i = 0; i < 201; i++) {
      store.put({
        id: `c${i}`,
        partner: null,
        startedAt: 0,
        endedAt: Date.now() - i * 1000,
        lines: [{ ...line, text: `chat ${i}` }],
      });
    }
    await new Promise((resolve) => {
      store.transaction.oncomplete = resolve;
    });
    db.close();
  }, day);

  await page.reload();
  await page.getByRole("button", { name: "Cuộc chat đã lưu" }).click();
  await expect(page.getByRole("button", { name: /chat 0$/ })).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveCount(200);
  await expect(page.getByRole("button", { name: /chat 200$/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /cũ/ })).toHaveCount(0);
});

test("shows typing, times, and new messages in a hidden tab's title", async ({
  browser,
}) => {
  const [a, b] = await openPair(browser);
  await a.getByLabel("Nhập tin nhắn").pressSequentially("Ch");
  await expect(b.getByRole("log")).toContainText("Người lạ đang gõ...");
  await a.getByLabel("Nhập tin nhắn").press("Enter");
  await expect(b.getByRole("log")).not.toContainText("đang gõ");
  await expect(b.getByRole("log").locator("time")).toHaveText("Vừa xong");

  const setHidden = (hidden: boolean) =>
    b.evaluate((hidden) => {
      Object.defineProperty(document, "hidden", {
        value: hidden,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await setHidden(true);
  await a.getByLabel("Nhập tin nhắn").fill("Còn đó không?");
  await a.getByLabel("Nhập tin nhắn").press("Enter");
  await expect(b).toHaveTitle(/^\(1\) strangr/);
  await setHidden(false);
  await expect(b).toHaveTitle(/^strangr/);
  await a.close();
  await b.close();
});

test("a reply quotes the line it answers, and the last line shows seen", async ({
  browser,
}) => {
  const [a, b] = await openPair(browser);
  await a.getByLabel("Nhập tin nhắn").fill("Bạn thích phim gì?");
  await a.getByLabel("Nhập tin nhắn").press("Enter");
  await expect(a.getByRole("log")).toContainText("Đã xem");

  await b.getByText("Bạn thích phim gì?").click();
  await b.getByRole("button", { name: "Trả lời", exact: true }).click();
  await expect(b.getByText("Đang trả lời:")).toBeAttached();
  await b.getByLabel("Nhập tin nhắn").fill("Interstellar");
  await b.getByLabel("Nhập tin nhắn").press("Enter");

  const quote = a.getByRole("button", { name: /^Trả lời tin:/ });
  await expect(quote).toHaveText(/Bạn thích phim gì\?/);
  await expect(a.getByRole("log")).toContainText("Interstellar");
  await expect(b.getByRole("log")).toContainText("Đã xem");
  await a.close();
  await b.close();
});

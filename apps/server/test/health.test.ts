import { afterEach, beforeEach, expect, test } from "vitest";
import { buildApp } from "../src/app.ts";

let app: ReturnType<typeof buildApp>;

beforeEach(() => {
  app = buildApp();
});

afterEach(() => app.close());

test("GET /health reports ok", async () => {
  const response = await app.inject({ method: "GET", url: "/health" });

  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({ status: "ok" });
});

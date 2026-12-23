import { expect, test } from "vitest";
import { loadConfig } from "../src/config.ts";

test("production refuses to start without a strong session secret", () => {
  expect(() => loadConfig({ NODE_ENV: "production" })).toThrow(
    "SESSION_SECRET",
  );
  expect(() => loadConfig({ SESSION_SECRET: "short" })).toThrow(
    "SESSION_SECRET",
  );
  expect(loadConfig({}).sessionSecret).toHaveLength(43);
});

test("reads a comma-separated list of origins", () => {
  const { allowedOrigins } = loadConfig({
    ALLOWED_ORIGINS: "https://a.example, https://b.example",
  });

  expect(allowedOrigins).toEqual(["https://a.example", "https://b.example"]);
});

import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { expect } from "vitest";
import { buildApp } from "../src/app.ts";
import { LibsqlSafetyStore } from "../src/safety-store.ts";
import { TestClient } from "./client.ts";

export interface Person {
  client: TestClient;
  token: string;
  ip: string;
}

/** A real server on a random port, with its own SQLite file. */
export class TestServer {
  readonly logLines: string[] = [];
  readonly #directory = mkdtempSync(join(tmpdir(), "strangr-"));
  readonly databaseUrl = `file:${join(this.#directory, "test.sqlite")}`;
  app!: FastifyInstance;
  url = "";

  static async start(): Promise<TestServer> {
    const server = new TestServer();
    await server.#listen();
    return server;
  }

  async stop(): Promise<void> {
    await this.app.close();
    rmSync(this.#directory, { recursive: true });
  }

  async restart(): Promise<void> {
    await this.app.close();
    await this.#listen();
  }

  async #listen(): Promise<void> {
    this.app = await buildApp({
      sessionSecret: "s".repeat(32),
      store: new LibsqlSafetyStore(this.databaseUrl),
      allowedOrigins: ["https://web.example"],
      clientIpHeader: "x-test-ip",
      logger: {
        level: "trace",
        stream: { write: (line) => this.logLines.push(line) },
      },
    });
    await this.app.listen({ host: "127.0.0.1", port: 0 });
    const { port } = this.app.server.address() as AddressInfo;
    this.url = `ws://127.0.0.1:${port}/ws`;
  }

  async createToken(): Promise<string> {
    const response = await this.app.inject({
      method: "POST",
      url: "/api/sessions",
      payload: { ageConfirmed: true },
    });
    return response.json().token;
  }

  /** Opens a connection and says hello, without waiting for the answer. */
  async open(token: string, ip = "192.0.2.1"): Promise<TestClient> {
    const client = new TestClient(this.url, { "x-test-ip": ip });
    await once(client.socket, "open");
    client.send({ type: "hello", token });
    return client;
  }

  async connect(token?: string, ip?: string): Promise<TestClient> {
    const client = await this.open(token ?? (await this.createToken()), ip);
    expect(await client.next()).toEqual({ type: "ready" });
    return client;
  }

  async connectPair(): Promise<[TestClient, TestClient]> {
    const [a, b] = [await this.connect(), await this.connect()];
    await match(a, b);
    return [a, b];
  }

  async person(ip: string): Promise<Person> {
    const token = await this.createToken();
    return { client: await this.connect(token, ip), token, ip };
  }

  post(path: string, token: string, payload: object) {
    return this.app.inject({
      method: "POST",
      url: path,
      headers: { authorization: `Bearer ${token}` },
      payload,
    });
  }
}

/** Matches two connected people who are alone on the server. */
export async function match(a: TestClient, b: TestClient): Promise<string> {
  a.send({ type: "find" });
  expect(await a.next()).toEqual({ type: "waiting" });
  b.send({ type: "find" });
  const matched = { type: "matched", roomId: expect.any(String) };
  const message = await a.next();
  expect(message).toEqual(matched);
  expect(await b.next()).toEqual(message);
  return message.type === "matched" ? message.roomId : "";
}

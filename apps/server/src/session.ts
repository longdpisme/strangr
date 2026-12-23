import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Issues and verifies stateless tokens shaped like `<id>.<expiry>.<signature>`. */
export class SessionTokens {
  readonly #secret: string;

  constructor(secret: string) {
    this.#secret = secret;
  }

  issue(): { token: string; expiresAt: string } {
    const expiry = Date.now() + SESSION_TTL_MS;
    const payload = `${randomBytes(16).toString("base64url")}.${expiry}`;
    return {
      token: `${payload}.${this.#sign(payload).toString("base64url")}`,
      expiresAt: new Date(expiry).toISOString(),
    };
  }

  /** Returns the anonymous user id, or null if the token is forged or expired. */
  verify(token: string): string | null {
    const [id, expiry, signature, ...rest] = token.split(".");
    if (!id || !expiry || !signature || rest.length > 0) return null;

    const actual = Buffer.from(signature, "base64url");
    const expected = this.#sign(`${id}.${expiry}`);
    if (actual.length !== expected.length) return null;
    if (!timingSafeEqual(actual, expected)) return null;

    return Number(expiry) > Date.now() ? id : null;
  }

  #sign(payload: string): Buffer {
    return createHmac("sha256", this.#secret).update(payload).digest();
  }
}

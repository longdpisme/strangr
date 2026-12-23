import type { ReportReason } from "@strangr/server/protocol";

const TOKEN_KEY = "strangr.token";

export class BannedError extends Error {}

/** Returns this browser's anonymous session, creating it the first time. */
export async function getToken(): Promise<string> {
  const saved = localStorage.getItem(TOKEN_KEY);
  if (saved) return saved;

  // The start screen only lets people through once they confirm their age.
  const response = await post("/api/sessions", { ageConfirmed: true });
  if (response.status === 403) throw new BannedError();
  if (!response.ok) throw new Error(`Session refused: ${response.status}`);
  const { token } = await response.json();
  localStorage.setItem(TOKEN_KEY, token);
  return token;
}

export function forgetToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

export interface SafetyApi {
  block(roomId: string): Promise<void>;
  report(roomId: string, reason: ReportReason, note: string): Promise<void>;
}

export const safetyApi: SafetyApi = {
  block: (roomId) => postAsUser("/api/blocks", { roomId }),
  report: (roomId, reason, note) =>
    postAsUser("/api/reports", { roomId, reason, note }),
};

async function postAsUser(path: string, body: object): Promise<void> {
  const authorization = `Bearer ${await getToken()}`;
  const response = await post(path, body, { authorization });
  if (!response.ok) throw new Error(`${path} failed: ${response.status}`);
}

function post(
  path: string,
  body: object,
  headers: Record<string, string> = {},
): Promise<Response> {
  return fetch(path, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

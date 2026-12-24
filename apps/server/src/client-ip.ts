import { createHmac } from "node:crypto";
import { isIPv6 } from "node:net";
import type { FastifyRequest } from "fastify";

/**
 * Returns a keyed hash of the client's address, so that the address itself is
 * never kept. `header` names the header set by the hosting proxy; clients can
 * forge it anywhere else.
 */
export function clientIpHash(
  request: FastifyRequest,
  secret: string,
  header: string | undefined,
): string {
  const forwarded = header && request.headers[header.toLowerCase()];
  const ip = typeof forwarded === "string" ? forwarded.trim() : request.ip;
  return createHmac("sha256", secret)
    .update(`ip:${normalizeIp(ip)}`)
    .digest("base64url");
}

/** One home usually owns a whole IPv6 /64, so that counts as one address. */
export function normalizeIp(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped?.[1]) return mapped[1];
  if (!isIPv6(ip)) return ip;

  const [head = "", tail] = ip.toLowerCase().split("::");
  const left = head === "" ? [] : head.split(":");
  const right = tail ? tail.split(":") : [];
  const zeros = Array(Math.max(0, 8 - left.length - right.length)).fill("0");
  return [...left, ...zeros, ...right]
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":");
}

import { parseArgs } from "node:util";
import { loadDatabaseUrl } from "./config.ts";
import {
  type BanKind,
  LibsqlSafetyStore,
  type Report,
  type SafetyStore,
} from "./safety-store.ts";

const HOUR_MS = 60 * 60 * 1000;

const USAGE = `Usage: npm run admin -- <command>

  reports                          List the 50 newest reports
  show <report id>                 Show one report with its chat
  ban <report id> [--ip] [--hours <n>]
                                   Ban the reported session, or with --ip also
                                   its address. Permanent without --hours.
  bans                             List the active bans
  unban <ban>                      Lift a ban, named as in the list of bans

A running server applies changes within a minute.`;

/** Runs one command and returns what to print. Throws on wrong usage. */
export async function runAdmin(
  args: string[],
  store: SafetyStore,
): Promise<string> {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: { ip: { type: "boolean" }, hours: { type: "string" } },
  });
  const [command, ...rest] = positionals;

  switch (command) {
    case "reports": {
      const reports = await store.listReports(50);
      return reports.map(summarize).join("\n") || "No reports.";
    }
    case "show":
      return describe(await requireReport(store, rest[0]));
    case "ban": {
      const report = await requireReport(store, rest[0]);
      const hours = values.hours === undefined ? null : Number(values.hours);
      if (hours !== null && !(hours > 0)) throw new Error("Invalid --hours");

      const ban = {
        reason: `report ${report.id}: ${report.reason}`,
        expiresAt: hours === null ? null : Date.now() + hours * HOUR_MS,
      };
      await store.addBan({ ...ban, kind: "session", value: report.reportedId });
      if (values.ip) {
        await store.addBan({ ...ban, kind: "ip", value: report.reportedIp });
      }
      const target = values.ip ? "session and address" : "session";
      return `Banned the ${target} from report ${report.id}.`;
    }
    case "bans": {
      const bans = await store.activeBans();
      return (
        bans
          .map(({ kind, value, reason, expiresAt }) => {
            const end = expiresAt === null ? "forever" : isoDate(expiresAt);
            return `${kind}:${value}  until ${end}  (${reason})`;
          })
          .join("\n") || "No active bans."
      );
    }
    case "unban": {
      const ban = /^(session|ip):(.+)$/.exec(rest[0] ?? "");
      if (!ban?.[2]) break;
      const removed = await store.removeBan(ban[1] as BanKind, ban[2]);
      return removed ? "Ban lifted." : "No such ban.";
    }
  }
  throw new Error(USAGE);
}

async function requireReport(
  store: SafetyStore,
  id: string | undefined,
): Promise<Report> {
  const report = id ? await store.getReport(Number(id)) : null;
  if (!report) throw new Error(`No report with id ${id ?? "(missing)"}`);
  return report;
}

function summarize(report: Report): string {
  const { id, createdAt, reason, reportedId, lines, note } = report;
  const suffix = note && `  "${printable(note)}"`;
  return `#${id}  ${isoDate(createdAt)}  ${reason}  against ${reportedId}  ${lines.length} lines${suffix}`;
}

function describe(report: Report): string {
  const lines = report.lines.map(({ seq, from, text, at, replyTo }) => {
    const number = seq === undefined ? "" : `#${seq} `;
    const reply = replyTo === undefined ? "" : `(↩ #${replyTo}) `;
    return `${number}[${at}] ${from}: ${reply}${printable(text)}`;
  });
  const profiles = Object.entries(report.profiles).map(
    ([who, { nickname, slogan, avatar }]) =>
      `${who}: ${printable(nickname)} (${avatar}) "${printable(slogan)}"`,
  );
  return [summarize(report), ...profiles, "", ...lines].join("\n");
}

function isoDate(time: number): string {
  return new Date(time).toISOString();
}

/** Strangers wrote this text, so it must not control the terminal. */
function printable(text: string): string {
  return text.replace(/\p{Cc}/gu, " ");
}

if (import.meta.main) {
  const store = new LibsqlSafetyStore(
    loadDatabaseUrl(process.env),
    process.env.DATABASE_AUTH_TOKEN,
  );
  try {
    await store.init();
    console.log(await runAdmin(process.argv.slice(2), store));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    store.close();
  }
}

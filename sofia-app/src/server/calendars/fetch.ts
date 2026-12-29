import "server-only";

import { lookup as resolve, type LookupAddress } from "node:dns";
import { get } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { createGunzip } from "node:zlib";

import { CalendarError } from "./errors";

/*
 * Opening an address typed by a user, from our server. It must only ever
 * reach a public website: never a machine of our own network, whatever the
 * name resolves to at that instant (the address checked is the one used), and
 * never through a redirect that would escape the check.
 */

const MAX_REDIRECTS = 4;
/** Ten years of a busy institute, uncompressed. */
const MAX_BYTES = 25 * 1024 * 1024;

const reserved = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  reserved.addSubnet(network, prefix, "ipv4");
}
// Inside the public IPv6 range, the parts that lead elsewhere (tunnels to IPv4, documentation).
for (const [network, prefix] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const) {
  reserved.addSubnet(network, prefix, "ipv6");
}
const publicIpv6 = new BlockList();
publicIpv6.addSubnet("2000::", 3, "ipv6");

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !reserved.check(address, "ipv4");
  if (family === 6) return publicIpv6.check(address, "ipv6") && !reserved.check(address, "ipv6");
  return false;
}

/** The address as SOFIA opens it: https, on a public name. Agendas often give "webcal://". */
export function calendarAddress(input: string): URL {
  const typed = input.trim().replace(/^(?:webcals?|http):\/\//i, "https://");
  let url: URL;
  try {
    url = new URL(typed);
  } catch {
    throw new CalendarError("address");
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const internal = !host.includes(".") || /\.(?:local|localhost|internal|intranet|lan|home|arpa|test|invalid|example)$/.test(host);
  if (url.protocol !== "https:" || url.username || url.password || url.port || internal || isIP(host.replace(/^\[|\]$/g, ""))) throw new CalendarError("address");
  url.hash = "";
  return url;
}

/** Resolves the name once, refuses it if any of its addresses is not public, and connects to what was checked. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  resolve(hostname, { ...options, all: true }, (error, addresses: LookupAddress[]) => {
    if (error) return callback(error, "", 0);
    const [first] = addresses;
    if (!first || !addresses.every((entry) => isPublicAddress(entry.address))) return callback(new CalendarError("address"), "", 0);
    if (options.all) return (callback as unknown as (error: null, addresses: LookupAddress[]) => void)(null, addresses);
    callback(null, first.address, first.family);
  });
};

type Answer = { redirect: string } | { body: string };

function open(url: URL, signal: AbortSignal): Promise<Answer> {
  return new Promise((done, fail) => {
    const request = get(
      url,
      { lookup: publicLookup, signal, agent: false, headers: { Accept: "text/calendar, */*;q=0.5", "Accept-Encoding": "gzip", "User-Agent": "SOFIA-Calendar/1.0" } },
      (response) => {
        const status = response.statusCode ?? 0;
        const stop = (error: Error) => {
          request.destroy();
          fail(error);
        };
        if (status >= 300 && status < 400 && response.headers.location) {
          request.destroy();
          return done({ redirect: response.headers.location });
        }
        if (status === 404 || status === 410) return stop(new CalendarError("not_found"));
        if (status === 401 || status === 403) return stop(new CalendarError("denied"));
        if (status !== 200) return stop(new CalendarError("unreachable", `HTTP ${status}`));
        const encoding = response.headers["content-encoding"]?.toLowerCase() ?? "identity";
        if (encoding !== "gzip" && encoding !== "identity") return stop(new CalendarError("unsupported", `Encoding ${encoding}`));
        const body = encoding === "gzip" ? response.pipe(createGunzip()) : response;
        const chunks: Buffer[] = [];
        let size = 0;
        body.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) return stop(new CalendarError("too_large"));
          chunks.push(chunk);
        });
        body.on("end", () => done({ body: Buffer.concat(chunks).toString("utf8") }));
        body.on("error", stop);
        response.on("error", stop);
        response.on("aborted", () => stop(new CalendarError("unreachable", "Connection cut")));
      },
    );
    request.on("error", fail);
  });
}

async function download(input: string, signal: AbortSignal): Promise<string> {
  let url = calendarAddress(input);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    try {
      const answer = await open(url, signal);
      if ("body" in answer) return answer.body;
      url = calendarAddress(new URL(answer.redirect, url).toString());
    } catch (error) {
      if (error instanceof CalendarError) throw error;
      throw new CalendarError("unreachable", error instanceof Error ? error.message : undefined);
    }
  }
  throw new CalendarError("unreachable", "Too many redirects");
}

type Fetcher = (address: string, signal: AbortSignal) => Promise<string>;
let override: Fetcher | undefined;

export function setCalendarFetcherForTesting(fetcher: Fetcher | undefined) {
  override = fetcher;
}

/** The content of a calendar link, within `budgetMs` in all. A passing failure is tried once more. */
export async function fetchCalendar(address: string, budgetMs: number): Promise<string> {
  const read = override ?? download;
  const signal = AbortSignal.timeout(budgetMs);
  try {
    return await read(address, signal);
  } catch (error) {
    if (!(error instanceof CalendarError) || error.code !== "unreachable" || signal.aborted) throw error;
    return read(address, signal);
  }
}

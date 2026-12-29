import type { LookupAddress } from "node:dns";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchCalendar } from "@/server/calendars/fetch";

/** What the name typed by the user resolves to. */
const answer = vi.hoisted(() => ({ addresses: [] as LookupAddress[], asked: 0 }));
vi.mock("node:dns", () => ({
  lookup: (_host: string, _options: unknown, callback: (error: null, addresses: LookupAddress[]) => void) => {
    answer.asked += 1;
    callback(null, answer.addresses);
  },
}));

describe("a public name that leads to our own network", () => {
  beforeEach(() => {
    answer.asked = 0;
  });

  it.each<[string, LookupAddress[]]>([
    ["this machine", [{ address: "127.0.0.1", family: 4 }]],
    ["the cloud's credentials", [{ address: "169.254.169.254", family: 4 }]],
    ["a private network in IPv6", [{ address: "fd00::1", family: 6 }]],
    [
      "one public and one private address",
      [
        { address: "8.8.8.8", family: 4 },
        { address: "10.0.0.5", family: 4 },
      ],
    ],
    ["nothing", []],
  ])("is refused before any connection: %s", async (_name, addresses) => {
    answer.addresses = addresses;
    await expect(fetchCalendar("https://agenda.institut-piege.fr/agenda.ics", 3_000)).rejects.toMatchObject({ code: "address" });
    // Asked once: the address checked is the one that would have been used.
    expect(answer.asked).toBe(1);
  });
});

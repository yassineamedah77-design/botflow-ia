#!/usr/bin/env node
/**
 * IndexNow notifier — pings Bing/Yandex/Seznam/Naver instantly when URLs change.
 *
 * Usage:
 *   node scripts/indexnow.mjs                   # pings all sitemap URLs
 *   node scripts/indexnow.mjs <url1> <url2>     # pings specific URLs
 *
 * Run automatically on Vercel deploy via:
 *   vercel.json: { "buildCommand": "next build && (node scripts/indexnow.mjs || true)" }
 */

import { existsSync, readFileSync } from "node:fs";

const KEY = "ed9d7c95b3a6edcb78a73fc7fcffd2ba";
const HOST = "www.botflow-ia.fr"; // doit être l'hôte exact des URL envoyées, sinon IndexNow répond 422
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`;
// Pendant la compilation, le site en ligne est encore l'ancien : on lit le sitemap qui vient d'être construit.
const BUILT_SITEMAP = ".next/server/app/sitemap.xml.body";
const SITEMAP_URL = `https://${HOST}/sitemap.xml`;
const INDEXNOW_ENDPOINT = "https://api.indexnow.org/IndexNow";

async function readSitemap() {
  if (existsSync(BUILT_SITEMAP)) return readFileSync(BUILT_SITEMAP, "utf8");
  const res = await fetch(SITEMAP_URL);
  if (!res.ok) throw new Error(`Sitemap fetch failed: ${res.status}`);
  return res.text();
}

async function fetchSitemapUrls() {
  const xml = await readSitemap();
  const matches = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)];
  return matches.map((m) => m[1]);
}

async function notifyIndexNow(urls) {
  if (urls.length === 0) {
    console.log("[indexnow] no URLs to submit");
    return;
  }
  const body = {
    host: HOST,
    key: KEY,
    keyLocation: KEY_LOCATION,
    urlList: urls,
  };
  console.log(`[indexnow] submitting ${urls.length} URL(s) to ${INDEXNOW_ENDPOINT}`);
  const res = await fetch(INDEXNOW_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  console.log(`[indexnow] response ${res.status}: ${text || "(empty body — success)"}`);
  if (!res.ok && res.status !== 200 && res.status !== 202) {
    process.exitCode = 1;
  }
}

async function main() {
  // Un aperçu Vercel n'est pas le site public : rien à signaler.
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") return;
  const argv = process.argv.slice(2);
  const urls = argv.length > 0 ? argv : await fetchSitemapUrls();
  await notifyIndexNow(urls);
}

main().catch((err) => {
  console.error("[indexnow] error:", err.message);
  process.exitCode = 1;
});

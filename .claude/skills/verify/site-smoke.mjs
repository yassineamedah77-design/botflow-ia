// Contrôle de bout en bout du site vitrine, sur le build de production.
// Usage, depuis la racine et après `npm run build` :
//   node .claude/skills/verify/site-smoke.mjs [dossier-des-captures]
// Vérifie toutes les pages du sitemap (statut, titre, h1, erreurs JavaScript, texte coupé)
// puis tous les liens internes et ancres. Aucune requête ne sort de la machine : le formulaire
// de contact ne peut donc pas partir vers la vraie boîte mail.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = Number(process.env.SMOKE_PORT || 4310);
const BASE = `http://localhost:${PORT}`;
const PROD = "https://www.botflow-ia.fr";
const OUT = process.argv[2] || join(tmpdir(), "botflow-site-smoke");
const CAPTURES = ["/", "/pt", "/en"];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 },
];

const problems = [];
const report = (where, what) => problems.push(`${where} : ${what}`);

function loadChromium() {
  // Playwright global (sessions cloud), sinon celui de sofia-app.
  for (const from of [import.meta.url, new URL("../../../sofia-app/package.json", import.meta.url)]) {
    for (const name of ["playwright", "@playwright/test"]) {
      try {
        return createRequire(from)(name).chromium;
      } catch {}
    }
  }
  console.error("Playwright introuvable : lance `npm ci` dans sofia-app/.");
  process.exit(2);
}

async function waitForServer(server) {
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw new Error(`next start s'est arrêté (code ${server.exitCode}), port ${PORT} déjà pris ?`);
    try {
      if ((await fetch(`${BASE}/robots.txt`)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("le serveur n'a pas répondu en 30 s");
}

// Les pages masquent ce qui dépasse (overflow-x), donc la largeur du document ne trahit rien : on mesure
// chaque texte. Est voulu ce qu'on fait glisser, ce qui défile en boucle, et ce que masque un cadre
// tenant lui-même dans l'écran (accordéon replié).
function findCutText() {
  const cut = [];
  const screen = document.documentElement.clientWidth;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const text = node.data.trim();
    if (!text || node.parentElement.closest('[aria-hidden="true"], script, style, noscript, svg')) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    if (![...range.getClientRects()].some((r) => r.right > screen + 1)) continue;
    let intended = false;
    for (let el = node.parentElement; el && el !== document.body; el = el.parentElement) {
      const overflow = getComputedStyle(el).overflowX;
      if (/auto|scroll/.test(overflow)) intended = true;
      if (/hidden|clip/.test(overflow) && el.getBoundingClientRect().right < screen) intended = true;
      if (el.getAnimations().some((a) => a.effect.getTiming().iterations === Infinity)) intended = true;
    }
    if (!intended) cut.push(text.slice(0, 40));
  }
  return cut;
}

async function checkPage(context, path, viewport) {
  const where = `${path} (${viewport.name})`;
  const page = await context.newPage();
  page.on("pageerror", (e) => report(where, `erreur JavaScript « ${e.message} »`));
  page.on("console", (m) => {
    const url = m.location().url;
    // Les ressources externes sont coupées exprès, et /_vercel/ n'existe qu'une fois déployé.
    if (m.type() === "error" && (!url || url.startsWith(BASE)) && !url.includes("/_vercel/")) report(where, `console « ${m.text()} » ${url.replace(BASE, "")}`);
  });
  try {
    const res = await page.goto(BASE + path, { waitUntil: "load" });
    if (res.status() !== 200) report(where, `statut ${res.status()}`);
    if (!(await page.title())) report(where, "titre vide");
    const h1 = await page.locator("h1").count();
    if (h1 !== 1) report(where, `${h1} balises h1`);
    // La photo se prend avant le défilement ; une page noire ou blanche pèse environ 20 Ko.
    if (CAPTURES.includes(path)) {
      await page.waitForTimeout(800);
      const png = await page.screenshot({ path: join(OUT, `${path.slice(1) || "fr"}-${viewport.name}.png`) });
      if (png.length < 40_000) report(where, "capture vide");
    }
    // Défile jusqu'en bas : les sections et animations à la demande doivent aussi se charger sans erreur.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += innerHeight) {
        scrollTo({ top: y, behavior: "instant" });
        await new Promise((r) => setTimeout(r, 60));
      }
    });
    const cut = await page.evaluate(findCutText);
    if (cut.length) report(where, `texte coupé à droite : ${cut.slice(0, 5).join(" | ")}`);
    return {
      ids: await page.$$eval("[id]", (els) => els.map((e) => e.id)),
      links: await page.$$eval("a[href]", (els) => els.map((a) => a.href)),
    };
  } catch (e) {
    report(where, e.message.split("\n")[0]);
    return { ids: [], links: [] };
  } finally {
    await page.close();
  }
}

if (!existsSync(".next/BUILD_ID")) {
  console.error("Pas de build : lance `npm run build` à la racine d'abord.");
  process.exit(2);
}
// Un serveur oublié sur ce port répondrait à la place du nouveau build, et tout paraîtrait bon.
if (await fetch(BASE).then(() => true, () => false)) {
  console.error(`Le port ${PORT} répond déjà : arrête ce serveur, ou choisis un autre port avec SMOKE_PORT.`);
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { stdio: "ignore" });
let browser;
let pages = 0;
let checkedLinks = 0;
try {
  await waitForServer(server);
  const sitemap = await (await fetch(`${BASE}/sitemap.xml`)).text();
  const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  if (!paths.length) report("/sitemap.xml", "aucune page listée");

  browser = await loadChromium().launch({ executablePath: process.env.E2E_CHROMIUM_PATH || undefined });
  const idsByPath = new Map();
  const targets = new Map();
  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
    await context.route((url) => url.origin !== BASE, (route) => route.abort());
    const queue = [...paths];
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let path = queue.shift(); path; path = queue.shift()) {
          const { ids, links } = await checkPage(context, path, viewport);
          pages++;
          idsByPath.set(path, new Set([...(idsByPath.get(path) ?? []), ...ids]));
          for (const href of links) {
            const url = new URL(href.replace(PROD, BASE));
            if (url.origin === BASE) targets.set(url.pathname + url.hash, path);
          }
        }
      }),
    );
    await context.close();
  }

  const statuses = new Map();
  for (const [target, from] of targets) {
    checkedLinks++;
    const [path, hash] = target.split("#");
    if (!statuses.has(path)) statuses.set(path, (await fetch(BASE + path)).status);
    if (statuses.get(path) !== 200) report(from, `lien mort vers ${path} (${statuses.get(path)})`);
    else if (hash && idsByPath.has(path) && !idsByPath.get(path).has(decodeURIComponent(hash))) report(from, `ancre absente ${target}`);
  }
} catch (e) {
  report("contrôle", e.message);
} finally {
  await browser?.close();
  server.kill();
}

console.log(`${pages} affichages et ${checkedLinks} liens internes contrôlés. Captures : ${OUT}`);
if (problems.length) {
  console.log(`${problems.length} problème(s) :\n${[...new Set(problems)].map((p) => `  ${p}`).join("\n")}`);
  process.exit(1);
}
console.log("Tout est bon.");

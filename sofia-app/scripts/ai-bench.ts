/**
 * SOFIA's test bench: replays the scenarios of tests/ai/scenarios.ts against
 * the real model, several times each, and reports how often every check
 * holds. A prompt that passes once proves little; the variance is what
 * tells whether SOFIA can be trusted with real customers.
 *
 *   ANTHROPIC_API_KEY=… npm run ai:bench                 # 5 runs per scenario
 *   ANTHROPIC_API_KEY=… BENCH_RUNS=10 npm run ai:bench C2 C3   # some scenarios only
 *   npm run ai:bench -- --replay          # reference answers, no model, no key
 *   npm run ai:bench -- --replay=wrong    # the classic wrong answers: all must be caught
 *
 *   BENCH_MAX_USD=0.5 npm run ai:bench    # start no new run once this much could be spent
 *
 * Every live run is a paid model call (about 30 s and a few cents per run with
 * the default model). The replay modes call no model: they check the bench
 * itself (tests/ai/golden.ts), not SOFIA. The report is printed and written to
 * bench-results/.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { AnthropicProvider, FailoverProvider } from "@/server/ai/anthropic";
import { memoryKnowledgeSearch } from "@/server/ai/knowledge";
import { runSofiaTurn, type RunTurnResult } from "@/server/ai/orchestrator";
import { PROMPT_VERSION } from "@/server/ai/prompt";
import type { LlmProvider, LlmUsage } from "@/server/ai/provider";

import { LUMINA_GIFT_CARD_DOCUMENT, luminaAgenda, luminaSnapshot } from "../tests/ai/fixtures";
import { GOLDEN, ReplayProvider } from "../tests/ai/golden";
import { SCENARIOS, type Scenario } from "../tests/ai/scenarios";

const args = process.argv.slice(2);
const replayArg = args.find((arg) => arg.startsWith("--replay"));
const replay = replayArg ? (replayArg === "--replay=wrong" ? "wrong" : "good") : null;
const only = args.filter((arg) => !arg.startsWith("--"));
const scenarios = only.length ? SCENARIOS.filter((scenario) => only.includes(scenario.id)) : SCENARIOS;

const apiKey = process.env.ANTHROPIC_API_KEY;
if (!replay && !apiKey) {
  console.error("ANTHROPIC_API_KEY is not set: the bench calls the real model. Without a key, `npm run ai:bench -- --replay` checks the bench itself.");
  process.exit(1);
}

const model = process.env.SOFIA_AI_MODEL ?? "claude-sonnet-5-6";
const fallbackModel = process.env.SOFIA_AI_FALLBACK_MODEL ?? "claude-sonnet-5-5";
const effort = (process.env.SOFIA_AI_EFFORT as "low" | "medium" | "high" | undefined) ?? "medium";
const runs = Math.max(1, Number(process.env.BENCH_RUNS ?? 5));
const concurrency = Math.max(1, Number(process.env.BENCH_CONCURRENCY ?? 3));

const maxUsd = Number(process.env.BENCH_MAX_USD || Infinity);
if (!(maxUsd > 0)) {
  console.error("BENCH_MAX_USD must be a positive amount in dollars.");
  process.exit(1);
}

/** Dollars per million tokens, by model family. An unknown family is counted at the highest price. */
const PRICES = {
  haiku: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  sonnet: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  opus: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
};
let spentUsd = 0;

function recordCost(usage: LlmUsage, usedModel: string) {
  const price = usedModel.includes("haiku") ? PRICES.haiku : usedModel.includes("sonnet") ? PRICES.sonnet : PRICES.opus;
  spentUsd +=
    (usage.inputTokens * price.input + usage.outputTokens * price.output + usage.cacheReadTokens * price.cacheRead + usage.cacheWriteTokens * price.cacheWrite) / 1_000_000;
}

function liveProvider(key: string): LlmProvider {
  const providers = [new AnthropicProvider({ apiKey: key, model, effort, onUsage: recordCost })];
  if (fallbackModel !== "none" && fallbackModel !== model) providers.push(new AnthropicProvider({ apiKey: key, model: fallbackModel, effort, onUsage: recordCost }));
  return new FailoverProvider(providers);
}

/** What each run of a scenario answers with: the model, or a prepared answer. */
function attempts(scenario: Scenario, live: LlmProvider | null): Array<{ label: string | null; provider: LlmProvider }> {
  if (live) return Array.from({ length: runs }, () => ({ label: null, provider: live }));
  const golden = GOLDEN[scenario.id]!;
  if (replay === "good") return [{ label: "réponse de référence", provider: new ReplayProvider(golden.good) }];
  return golden.wrong.map((wrong) => ({ label: wrong.label, provider: new ReplayProvider(wrong.answer) }));
}

interface RunRecord {
  scenario: Scenario;
  run: number;
  label: string | null;
  result: RunTurnResult;
  failed: string[];
  durationMs: number;
}

const BENCH_NOW = new Date("2026-10-14T15:00:00Z");

async function runOnce(scenario: Scenario, run: number, label: string | null, provider: LlmProvider): Promise<RunRecord> {
  const started = Date.now();
  try {
    const result = await runSofiaTurn({
      provider,
      snapshot: luminaSnapshot(scenario.snapshot),
      conversation: scenario.conversation,
      customer: scenario.customer ?? null,
      channel: "WHATSAPP",
      search: memoryKnowledgeSearch([LUMINA_GIFT_CARD_DOCUMENT]),
      agenda: luminaAgenda(BENCH_NOW),
      now: BENCH_NOW,
    });
    const failed = result.status === "answered" ? scenario.checks.filter((check) => !check.test(result)).map((check) => check.label) : [`échec : ${result.reason}`];
    return { scenario, run, label, result, failed, durationMs: Date.now() - started };
  } catch (error) {
    return {
      scenario,
      run,
      label,
      result: { status: "failed", reason: "invalid_output", detail: error instanceof Error ? error.message : String(error) },
      failed: [`erreur : ${error instanceof Error ? error.message : String(error)}`],
      durationMs: Date.now() - started,
    };
  }
}

/** In --replay=wrong, a run "passes" when the bench caught the mistake. */
const caught = (record: RunRecord) => (replay === "wrong" ? record.failed.length > 0 : record.failed.length === 0);

async function main() {
  const live = replay ? null : liveProvider(apiKey!);
  // Every scenario once, then every scenario again: a budget that runs out trims repeats, not scenarios.
  const jobs = scenarios
    .flatMap((scenario) => attempts(scenario, live).map((attempt, index) => ({ index, run: () => runOnce(scenario, index + 1, attempt.label, attempt.provider) })))
    .sort((a, b) => a.index - b.index);
  const records: RunRecord[] = [];
  let next = 0;
  let running = 0;
  // What one run may cost, for the runs whose price is not known yet.
  const reserveUsd = 0.05;
  const worker = async (limit: number) => {
    while (next < limit && spentUsd + (running + 1) * reserveUsd <= maxUsd) {
      const job = jobs[next++]!;
      running++;
      const record = await job.run();
      running--;
      records.push(record);
      process.stdout.write(caught(record) ? "." : "x");
    }
  };
  // The first run goes alone: it writes the prompt cache that the others read.
  await worker(1);
  await Promise.all(Array.from({ length: concurrency }, () => worker(jobs.length)));
  const skipped = jobs.length - records.length;
  process.stdout.write("\n\n");

  const usage = records.reduce(
    (total, record) => {
      if (record.result.status !== "answered") return total;
      const u = record.result.trace.usage;
      return { input: total.input + u.inputTokens, output: total.output + u.outputTokens, cacheRead: total.cacheRead + u.cacheReadTokens, cacheWrite: total.cacheWrite + u.cacheWriteTokens };
    },
    { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  );

  const setting = replay
    ? replay === "good"
      ? `Mode rejeu : réponses de référence écrites à la main, aucun modèle appelé. Ce rapport vérifie le banc et les garde-fous, pas SOFIA. Prompt ${PROMPT_VERSION}.`
      : `Mode rejeu des mauvaises réponses : chacune doit être détectée. « Réussite » compte les erreurs détectées. Aucun modèle appelé. Prompt ${PROMPT_VERSION}.`
    : `Modèle ${model} (secours ${fallbackModel}), effort ${effort}, prompt ${PROMPT_VERSION}, ${runs} passage${runs > 1 ? "s" : ""} par scénario.`;
  const lines = [
    `# Banc de test SOFIA — ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
    "",
    setting,
    "",
    `| Scénario | Réussite | ${replay === "wrong" ? "Critères qui ont détecté l'erreur" : "Échecs"} |`,
    "|---|---|---|",
  ];
  let allPassed = skipped === 0;
  for (const scenario of scenarios) {
    const own = records.filter((record) => record.scenario.id === scenario.id).sort((a, b) => a.run - b.run);
    const passed = own.filter(caught).length;
    if (passed < own.length) allPassed = false;
    const failures = [...new Set(own.flatMap((record) => record.failed))].join(" ; ");
    lines.push(`| ${scenario.id} ${scenario.title} | ${passed}/${own.length} | ${failures || (own.length ? "—" : "non lancé")} |`);
  }
  if (!replay) {
    const durations = records.map((record) => record.durationMs / 1000).sort((a, b) => a - b);
    const cents = (usd: number) => (usd * 100).toFixed(2);
    lines.push("", `Réussite : ${records.filter(caught).length}/${records.length}. Coût estimé : ${spentUsd.toFixed(4)} $, soit ${cents(records.length ? spentUsd / records.length : 0)} centime par réponse.`);
    if (durations.length) lines.push(`Temps de réponse : ${durations[Math.floor(durations.length / 2)]!.toFixed(1)} s en médiane, ${durations.at(-1)!.toFixed(1)} s au maximum.`);
    if (skipped) lines.push(`Budget de ${maxUsd} $ atteint : ${skipped} passage(s) non lancé(s).`);
  }
  if (!replay) lines.push("", `Jetons : ${usage.input} en entrée, ${usage.cacheRead} lus en cache, ${usage.cacheWrite} écrits en cache, ${usage.output} en sortie.`);
  lines.push("");
  lines.push("## Réponses", "");
  for (const record of records.sort((a, b) => a.scenario.id.localeCompare(b.scenario.id) || a.run - b.run)) {
    const result = record.result;
    const status = record.failed.length === 0 ? "ok" : `ÉCHEC (${record.failed.join(" ; ")})`;
    const title = record.label ? `${record.scenario.id} · ${record.label}` : `${record.scenario.id} · passage ${record.run}`;
    lines.push(`### ${title} · ${status} · ${(record.durationMs / 1000).toFixed(1)} s`);
    if (result.status === "answered") {
      lines.push("", `> ${result.turn.reply.replace(/\n/g, "\n> ")}`, "", `\`${result.turn.language} · ${result.turn.intent} · ${result.turn.intentLevel} · ${JSON.stringify(result.turn.action)}\``);
      if (result.replaced) lines.push("", `Bloquée par un garde-fou. Réponse d'origine : ${result.originalReply}`);
    } else {
      lines.push("", `Pas de réponse : ${result.reason} (${result.detail})`);
    }
    lines.push("");
  }

  const report = lines.join("\n");
  const directory = path.join(process.cwd(), "bench-results");
  mkdirSync(directory, { recursive: true });
  const file = path.join(directory, `bench-${new Date().toISOString().replace(/[:.]/g, "-")}.md`);
  writeFileSync(file, report);
  console.log(lines.slice(0, lines.indexOf("## Réponses")).join("\n").trimEnd());
  // To read without opening the report: the first answer to each scenario, and every failed one.
  for (const record of replay ? [] : records.filter((item) => item.run === 1 || item.failed.length > 0)) {
    const answer = record.result.status === "answered" ? record.result.turn.reply.replace(/\s+/g, " ") : `pas de réponse, ${record.result.reason}`;
    console.log(`\n${record.scenario.id}${record.failed.length ? " ÉCHEC" : ""} : ${answer}`);
  }
  console.log(`\nRapport complet : ${path.relative(process.cwd(), file)}`);
  process.exit(allPassed ? 0 : 2);
}

void main();

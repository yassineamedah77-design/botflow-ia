import type { LlmProvider, LlmRequest, LlmResult } from "@/server/ai/provider";
import type { SofiaTurn } from "@/server/ai/reply";

/** Answers what the test prepared, after the tool calls it asks for. */
export class PreparedProvider implements LlmProvider {
  readonly name = "prepared";
  readonly requests: Array<LlmRequest<unknown>> = [];
  readonly toolAnswers: string[] = [];
  constructor(
    private readonly turn: Partial<SofiaTurn>,
    private readonly lookup: unknown = null,
  ) {}
  async generate<T>(request: LlmRequest<T>): Promise<LlmResult<T>> {
    this.requests.push(request as LlmRequest<unknown>);
    if (this.lookup) {
      const tool = request.tools.find((candidate) => candidate.name === "find_free_slots")!;
      const parsed = tool.parseInput(this.lookup);
      if (!parsed.success) throw new Error(parsed.error);
      this.toolAnswers.push(await tool.run(parsed.data));
    }
    return {
      output: request.output.parse({ reply: "À bientôt !", language: "fr", intent: "BOOKING_REQUEST", intentLevel: "READY_TO_BOOK", action: { type: "none" }, ...this.turn }),
      provider: this.name,
      model: "prepared-model",
      usedFallback: false,
      usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
      toolCalls: [],
      latencyMs: 1,
    };
  }
}

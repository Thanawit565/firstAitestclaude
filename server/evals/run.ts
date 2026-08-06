import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import type { Envelope } from "@agent-world/shared";
import { openDb } from "../src/db.js";
import { runAgent } from "../src/agents/base.js";
import { loadAgentPrompt, loadAgentTools, type SupportedAgent } from "../src/agents/registry.js";
import { routeByKeyword, routeMessage, type RouteTarget } from "../src/jarvis/router.js";
import { estimateCostUsd } from "../src/budget.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

try {
  process.loadEnvFile?.(join(__dirname, "../../.env"));
} catch {
  // ไม่มี .env — จะถูกจับด้วยเช็ค ANTHROPIC_API_KEY ด้านล่างแทน
}

interface EvalCase {
  id: string;
  input: string;
  must_contain?: string[];
  must_not_contain?: string[];
  must_call_tool?: string[];
  must_have_flag?: Envelope["flags"];
}

interface RouterEvalCase {
  id: string;
  input: string;
  expected_agents: RouteTarget[];
}

interface SuiteResult {
  passed: number;
  total: number;
  costUsd: number;
}

async function runAgentEvals(client: Anthropic, agent: SupportedAgent, model: string): Promise<SuiteResult> {
  const cases: EvalCase[] = JSON.parse(readFileSync(join(__dirname, `${agent}.json`), "utf-8"));
  const basePrompt = loadAgentPrompt(agent);

  let passed = 0;
  let inputTokens = 0;
  let outputTokens = 0;

  for (const testCase of cases) {
    const dir = mkdtempSync(join(tmpdir(), "agentworld-eval-"));
    const db = openDb(join(dir, "eval.db"));
    try {
      const { envelope, usage } = await runAgent({
        client,
        agent,
        model,
        systemPrompt: basePrompt,
        tools: loadAgentTools(agent, db),
        userMessage: testCase.input,
        traceId: `eval-${testCase.id}`,
      });
      inputTokens += usage.input_tokens;
      outputTokens += usage.output_tokens;

      const failures = checkCase(testCase, envelope);
      if (failures.length === 0) {
        passed++;
        console.log(`✓ ${testCase.id}`);
      } else {
        console.log(`✗ ${testCase.id}`);
        for (const f of failures) console.log(`    - ${f}`);
      }
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }

  const costUsd = estimateCostUsd(model, inputTokens, outputTokens);
  return { passed, total: cases.length, costUsd };
}

async function runRouterEvals(client: Anthropic, routerModel: string): Promise<SuiteResult> {
  const cases: RouterEvalCase[] = JSON.parse(readFileSync(join(__dirname, "router.json"), "utf-8"));

  let passed = 0;
  let haikuCalls = 0;

  for (const testCase of cases) {
    // ผ่านตารางคีย์เวิร์ดก่อนเสมอ — เรียก Haiku เฉพาะเมื่อคีย์เวิร์ดจับไม่ได้ (ฟรีกว่าและ deterministic กว่า)
    let result = routeByKeyword(testCase.input);
    if (!result) {
      haikuCalls++;
      result = await routeMessage(client, routerModel, testCase.input);
    }

    const correct = testCase.expected_agents.every((a) => result.agents.includes(a));
    if (correct) {
      passed++;
      console.log(`✓ ${testCase.id}`);
    } else {
      console.log(`✗ ${testCase.id} — ได้ [${result.agents.join(", ")}] คาดหวัง [${testCase.expected_agents.join(", ")}]`);
    }
  }

  console.log(`(เรียก Haiku ${haikuCalls}/${cases.length} เคส ที่เหลือจับด้วยคีย์เวิร์ดล้วนๆ ไม่เสียค่า token)`);
  // เคสคีย์เวิร์ดไม่เสียโทเคน ส่วนเคสที่เรียก Haiku จริงมีต้นทุนเล็กน้อยที่ยังไม่ได้รวมไว้ที่นี่
  return { passed, total: cases.length, costUsd: 0 };
}

function checkCase(testCase: EvalCase, envelope: Envelope): string[] {
  const failures: string[] = [];
  for (const needle of testCase.must_contain ?? []) {
    if (!envelope.message.includes(needle)) failures.push(`ต้องมีคำว่า "${needle}" ในคำตอบ`);
  }
  for (const needle of testCase.must_not_contain ?? []) {
    if (envelope.message.includes(needle)) failures.push(`ห้ามมีคำว่า "${needle}" ในคำตอบ`);
  }
  for (const toolName of testCase.must_call_tool ?? []) {
    if (!envelope.tools_used.some((t) => t.name === toolName)) failures.push(`ต้องเรียก tool "${toolName}"`);
  }
  for (const flag of testCase.must_have_flag ?? []) {
    if (!envelope.flags.includes(flag)) failures.push(`ต้องติด flag "${flag}"`);
  }
  return failures;
}

async function main(): Promise<void> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error("ไม่พบ ANTHROPIC_API_KEY — สร้าง .env จาก .env.example ก่อนรัน eval");
    process.exit(1);
  }
  const client = new Anthropic({ apiKey });
  const model = process.env.MODEL_DEFAULT ?? "claude-sonnet-5";
  const routerModel = process.env.MODEL_ROUTER ?? "claude-haiku-4-5-20251001";

  console.log("== router ==");
  const router = await runRouterEvals(client, routerModel);
  console.log(`router: ${router.passed}/${router.total} ผ่าน (ต้องการ ≥ 18/20 ตาม docs/05 §3 Phase 2)`);

  console.log("\n== vita ==");
  const vita = await runAgentEvals(client, "vita", model);
  console.log(`vita: ${vita.passed}/${vita.total} ผ่าน · ต้นทุนประมาณ $${vita.costUsd.toFixed(4)}`);

  console.log("\n== ledger ==");
  const ledger = await runAgentEvals(client, "ledger", model);
  console.log(`ledger: ${ledger.passed}/${ledger.total} ผ่าน · ต้นทุนประมาณ $${ledger.costUsd.toFixed(4)}`);

  console.log("\n== muse ==");
  const muse = await runAgentEvals(client, "muse", model);
  console.log(`muse: ${muse.passed}/${muse.total} ผ่าน · ต้นทุนประมาณ $${muse.costUsd.toFixed(4)}`);

  const allPassed = vita.passed === vita.total && ledger.passed === ledger.total && muse.passed === muse.total;
  if (router.passed < 18 || !allPassed) process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

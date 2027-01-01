import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const folder = mkdtempSync(join(tmpdir(), "evals-"));

/** Asks Claude through the Claude Code command, so it needs no key of ours. */
export async function askClaude<T>(
  model: string,
  system: string,
  prompt: string,
  schema: object,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const run = Bun.spawn(
      [
        ...["claude", "-p", "--model", model, "--system-prompt", system, "--tools", ""],
        ...["--setting-sources", "", "--strict-mcp-config", "--no-session-persistence"],
        ...["--output-format", "json", "--json-schema", JSON.stringify(schema)],
      ],
      { cwd: folder, stdin: new Blob([prompt]), stderr: "ignore" },
    );
    const text = await new Response(run.stdout).text();
    try {
      const { structured_output } = JSON.parse(text);
      if (structured_output) return structured_output;
    } catch {}
    if (attempt === 3) throw new Error(`Claude gave no answer: ${text.slice(0, 300)}`);
    await Bun.sleep(5000 * attempt);
  }
}

const ANSWER = {
  type: "object",
  // The calls come first: else the model writes an answer before it thinks of a tool.
  properties: {
    calls: {
      type: "array",
      description: "The tools to call now. Empty when the answer is complete",
      items: {
        type: "object",
        properties: { name: { type: "string" }, arguments: { type: "object" } },
        required: ["name", "arguments"],
      },
    },
    text: { type: "string", description: "What the person reads. May be empty before a tool call" },
  },
  required: ["calls", "text"],
};

type Request = {
  messages: { role: string; content: string }[];
  tools?: object[];
  tool_choice?: string;
  stream?: boolean;
};

/** Answers a request for OpenRouter with Claude, so that the real chat code runs around it. */
export async function claudeAsOpenRouter(model: string, request: Request): Promise<Response> {
  const [system, ...messages] = request.messages;
  const tools = request.tool_choice === "none" ? [] : (request.tools ?? []);
  const { text, calls } = await askClaude<{
    text: string;
    calls: { name: string; arguments: object }[];
  }>(
    model,
    `${system!.content}

---
${
  tools.length
    ? `These tools work now. To call one, add it to "calls": you get its result and then write on. ${JSON.stringify(tools)}`
    : "You cannot call tools in this step. Write the answer."
}`,
    `The chat so far as JSON. Write the next assistant message.\n${JSON.stringify(messages)}`,
    ANSWER,
  );
  if (!request.stream) return Response.json({ choices: [{ message: { content: text } }] });
  const tool_calls = (tools.length ? calls : []).map((call, index) => ({
    index,
    id: crypto.randomUUID(),
    function: { name: call.name, arguments: JSON.stringify(call.arguments) },
  }));
  const choices = [{ delta: { content: text, tool_calls }, finish_reason: "stop" }];
  return new Response(`data: ${JSON.stringify({ choices })}\n\n`);
}

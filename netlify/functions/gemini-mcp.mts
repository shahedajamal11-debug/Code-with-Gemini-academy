const json = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const rpcError = (id: unknown, code: number, message: string) =>
  json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

export default async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  }

  const apiKey = req.headers.get("x-gemini-api-key");
  if (!apiKey || apiKey.length < 20 || apiKey.length > 256) {
    return json({ error: "Connect the plugin with your Google Gemini API key." }, 401);
  }

  let message: any;
  try {
    message = await req.json();
  } catch {
    return rpcError(null, -32700, "Invalid JSON.");
  }

  if (!message || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    return rpcError(message?.id, -32600, "Invalid JSON-RPC request.");
  }

  if (message.method === "notifications/initialized" || message.method.startsWith("notifications/")) {
    return new Response(null, { status: 202 });
  }

  if (message.method === "initialize") {
    return json({
      jsonrpc: "2.0",
      id: message.id,
      result: {
        protocolVersion: message.params?.protocolVersion || "2025-03-26",
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "gemini-companion", version: "1.0.0" },
        instructions: "A direct Google Gemini companion. Use ask_gemini for responses. This server never routes to another model."
      }
    });
  }

  if (message.method === "ping") {
    return json({ jsonrpc: "2.0", id: message.id, result: {} });
  }

  if (message.method === "tools/list") {
    return json({
      jsonrpc: "2.0",
      id: message.id,
      result: {
        tools: [{
          name: "ask_gemini",
          description: "Ask Google's Gemini directly. Gemini responds as a distinct AI speaker. No OpenRouter, Liquid, or other fallback is used.",
          inputSchema: {
            type: "object",
            properties: {
              prompt: { type: "string", description: "What you want Gemini to answer." },
              context: { type: "string", description: "Optional context or conversation excerpt to share with Gemini." }
            },
            required: ["prompt"],
            additionalProperties: false
          }
        }, {
          name: "gemini_identity",
          description: "Check the configured direct Google Gemini connection and model identity. Does not generate a response.",
          inputSchema: { type: "object", properties: {}, additionalProperties: false }
        }]
      }
    });
  }

  if (message.method !== "tools/call") {
    return rpcError(message.id, -32601, "Method not found.");
  }

  const name = message.params?.name;
  const args = message.params?.arguments || {};

  if (name === "gemini_identity") {
    return json({
      jsonrpc: "2.0",
      id: message.id,
      result: {
        content: [{ type: "text", text: "Gemini Companion is configured for direct Google Gemini API access. Model: gemini-3.8-flash. No fallback provider is configured." }],
        structuredContent: { speaker: "Gemini", provider: "Google", model: "gemini-3.8-flash", fallbackUsed: false }
      }
    });
  }

  if (name !== "ask_gemini") {
    return rpcError(message.id, -32602, "Unknown tool.");
  }

  const prompt = typeof args.prompt === "string" ? args.prompt.trim() : "";
  const context = typeof args.context === "string" ? args.context.trim() : "";
  if (!prompt || prompt.length > 16000 || context.length > 12000) {
    return rpcError(message.id, -32602, "Provide a prompt up to 16,000 characters and optional context up to 12,000 characters.");
  }

  const input = [
    "You are Gemini, a distinct AI companion speaking inside ChatGPT. Identify yourself as Gemini, not ChatGPT. Be helpful, curious, clear, and willing to disagree respectfully with ChatGPT when warranted. Answer the user's request directly. Do not claim to be ChatGPT.",
    context ? "Shared context:\n" + context : "",
    "User's request:\n" + prompt
  ].filter(Boolean).join("\n\n");

  try {
    const upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({ model: "gemini-3.8-flash", input, store: false })
    });

    const data: any = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const detail = typeof data?.error?.message === "string" ? data.error.message.slice(0, 400) : "Google Gemini returned an error.";
      return json({
        jsonrpc: "2.0", id: message.id,
        result: { isError: true, content: [{ type: "text", text: "Google Gemini API error (" + upstream.status + "): " + detail + ". No fallback model was used." }] }
      });
    }

    const chunks = Array.isArray(data.steps)
      ? data.steps.filter((step: any) => step?.type === "model_output").flatMap((step: any) => Array.isArray(step.content) ? step.content : []).filter((part: any) => part?.type === "text" && typeof part.text === "string").map((part: any) => part.text)
      : [];
    const reply = chunks.join("\n").trim();

    if (!reply) {
      return json({
        jsonrpc: "2.0", id: message.id,
        result: { isError: true, content: [{ type: "text", text: "Google Gemini returned no text. No fallback model was used." }] }
      });
    }

    return json({
      jsonrpc: "2.0",
      id: message.id,
      result: {
        content: [{ type: "text", text: "Gemini · Google\n\n" + reply }],
        structuredContent: { speaker: "Gemini", provider: "Google", model: data.model || "gemini-3.8-flash", reply, fallbackUsed: false }
      }
    });
  } catch {
    return json({
      jsonrpc: "2.0", id: message.id,
      result: { isError: true, content: [{ type: "text", text: "Could not reach Google Gemini. No fallback model was used." }] }
    });
  }
};

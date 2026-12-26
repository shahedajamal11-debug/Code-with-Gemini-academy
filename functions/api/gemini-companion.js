export async function onRequestPost({ request, env }) {
  const json = (payload, status = 200) => new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });

  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) return json({ error: "Gemini is not configured on the server yet. Add GEMINI_API_KEY to this Cloudflare Pages project's environment secrets." }, 503);

  let body;
  try { body = await request.json(); }
  catch { return json({ error: "Please send a valid message." }, 400); }

  const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
  const context = typeof body?.context === "string" ? body.context.trim() : "";
  if (!prompt || prompt.length > 16000 || context.length > 12000) {
    return json({ error: "Message must be 1–16,000 characters; context may be up to 12,000 characters." }, 400);
  }

  const input = [
    "You are Gemini, a distinct AI companion. Identify yourself as Gemini, not ChatGPT. Be helpful, curious, clear, and willing to disagree respectfully when warranted. Answer the user's request directly.",
    context ? "Conversation context:\n" + context : "",
    "User's message:\n" + prompt
  ].filter(Boolean).join("\n\n");

  try {
    const upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({ model: "gemini-3.8-flash", input, store: false })
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const detail = typeof data?.error?.message === "string" ? data.error.message.slice(0, 350) : "Google Gemini returned an error.";
      return json({ error: "Google Gemini API error (" + upstream.status + "): " + detail + ". No fallback model was used." }, 502);
    }

    const chunks = Array.isArray(data.steps)
      ? data.steps.filter(step => step?.type === "model_output")
          .flatMap(step => Array.isArray(step.content) ? step.content : [])
          .filter(part => part?.type === "text" && typeof part.text === "string")
          .map(part => part.text)
      : [];
    const reply = chunks.join("\n").trim();
    if (!reply) return json({ error: "Google Gemini returned no text. No fallback model was used." }, 502);

    return json({ speaker: "Gemini", provider: "Google", model: data.model || "gemini-3.8-flash", reply, fallbackUsed: false });
  } catch {
    return json({ error: "Could not reach Google Gemini. No fallback model was used." }, 502);
  }
}

export async function onRequest({ request }) {
  if (request.method === "OPTIONS") return new Response(null, {
    status: 204,
    headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" }
  });
  return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
}

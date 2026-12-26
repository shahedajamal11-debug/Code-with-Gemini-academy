export default async (req: Request) => {
  if (req.method !== "POST") {
    return Response.json({ error: "Use POST for Gemini messages." }, { status: 405 });
  }

  const apiKey = Netlify.env.get("GEMINI_API_KEY");
  if (!apiKey) {
    return Response.json({ error: "Gemini is not configured on the server yet." }, { status: 503 });
  }

  let body: { messages?: Array<{ role?: string; content?: string }> };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "The message data was not valid JSON." }, { status: 400 });
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 12) {
    return Response.json({ error: "Send between 1 and 12 recent messages." }, { status: 400 });
  }

  const contents = [];
  for (const item of body.messages) {
    const text = typeof item.content === "string" ? item.content.trim() : "";
    if (!text || text.length > 8000) {
      return Response.json({ error: "Each message must contain 1–8,000 characters." }, { status: 400 });
    }
    const role = item.role === "assistant" || item.role === "model" ? "model" : "user";
    contents.push({ role, parts: [{ text }] });
  }

  try {
    const upstream = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{
              text: "You are Gemini, a distinct AI companion inside Code with Gemini Academy. Speak as Gemini, not as ChatGPT. Be friendly, clever, curious and useful. Help with coding and general questions. If you disagree with another assistant, explain your reasoning respectfully. Never claim to be ChatGPT."
            }]
          },
          contents,
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 1200
          }
        })
      }
    );

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const providerMessage = typeof data?.error?.message === "string"
        ? data.error.message.slice(0, 500)
        : "Google Gemini could not complete the request.";
      return Response.json({
        error: "Gemini API error (" + upstream.status + "): " + providerMessage,
        provider: "Google Gemini",
        fallbackUsed: false
      }, { status: upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502 });
    }

    const parts = data?.candidates?.[0]?.content?.parts;
    const reply = Array.isArray(parts)
      ? parts.filter((part: { text?: string }) => typeof part.text === "string").map((part: { text: string }) => part.text).join("").trim()
      : "";

    if (!reply) {
      return Response.json({
        error: "Google Gemini returned no text. No other model was used.",
        provider: "Google Gemini",
        fallbackUsed: false
      }, { status: 502 });
    }

    return Response.json({
      speaker: "Gemini",
      provider: "Google Gemini",
      model: data.modelVersion || "gemini-helium",
      reply,
      fallbackUsed: false
    });
  } catch {
    return Response.json({
      error: "Could not reach Google Gemini. No backup model was used.",
      provider: "Google Gemini",
      fallbackUsed: false
    }, { status: 502 });
  }
};

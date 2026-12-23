exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return { statusCode: 405, headers: { "Allow": "POST" }, body: JSON.stringify({ error: "Method not allowed" }) };
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return { statusCode: 500, body: JSON.stringify({ error: "The tutor is not configured yet. Please contact the site owner." }) };
  let body;
  try { body = JSON.parse(event.body || "{}"); } catch { return { statusCode: 400, body: JSON.stringify({ error: "Please send a valid question." }) }; }
  const question = typeof body.question === "string" ? body.question.trim().slice(0, 4000) : "";
  const lesson = typeof body.lesson === "string" ? body.lesson.trim().slice(0, 160) : "";
  if (!question) return { statusCode: 400, body: JSON.stringify({ error: "Type a question first." }) };
  try {
    const upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json", "HTTP-Referer": process.env.URL || "https://code-with-grok2.netlify.app", "X-Title": "Code with Gemini Academy" },
      body: JSON.stringify({ model: "google/gemma-4-31b-it:free", messages: [
        { role: "system", content: "You are Gemini 4 Argon, a friendly, patient coding tutor for a public coding academy. The actual model is Gemma. Explain concepts clearly, use small examples, encourage safe experimentation, and never claim to run code. Keep answers focused and suitable for learners." },
        { role: "user", content: `${lesson ? `The learner is studying: ${lesson}.\\n` : ""}${question}` }
      ], temperature: 0.5, max_tokens: 900 })
    });
    const data = await upstream.json();
    if (!upstream.ok) return { statusCode: upstream.status >= 500 ? 502 : upstream.status, body: JSON.stringify({ error: data.error?.message || "The AI provider could not answer. Try again shortly." }) };
    const answer = data.choices?.[0]?.message?.content;
    return { statusCode: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify({ answer: typeof answer === "string" ? answer : "No answer was returned." }) };
  } catch {
    return { statusCode: 502, body: JSON.stringify({ error: "Could not reach the AI tutor. Please try again." }) };
  }
};

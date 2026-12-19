const RULE = {
  en: "Reply in English only.",
  ar: "Reply in Arabic only, keeping medical terms in English.",
  both: "Reply in English first, then a short Arabic version (keep medical terms in English)."
};
const json = (code, obj) => ({ statusCode: code, headers: { "Content-Type": "application/json" }, body: JSON.stringify(obj) });

exports.handler = async (event) => {
  if (event.httpMethod === "GET") return json(200, { ok: true, hasKey: !!process.env.ANTHROPIC_API_KEY });
  if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });
  if (!process.env.ANTHROPIC_API_KEY) return json(500, { error: "Missing ANTHROPIC_API_KEY in Netlify environment variables" });
  try {
    const b = JSON.parse(event.body || "{}");
    const lang = RULE[b.lang] ? b.lang : "both";
    let system, messages, max;
    if (b.mode === "quiz") {
      const subject = String(b.subject || "").slice(0, 80);
      const chapter = String(b.chapter || "").slice(0, 160);
      system = "You write exam practice for first-year pre-medical students at the University of Benghazi. Return ONLY valid JSON, no markdown.";
      messages = [{ role: "user", content:
        "Write 5 multiple-choice questions on " + subject + " - " + chapter +
        ". Mix easy and medium difficulty, one clearly correct option each. Questions and options in English. Explanations: at most 2 short sentences. " + RULE[lang] +
        ' Return ONLY a JSON array of 5 objects: {"q":string,"options":[4 strings],"answer":index 0-3,"explanation":string}.' }];
      max = 1500;
    } else {
      if (!Array.isArray(b.messages) || !b.messages.length) return json(400, { error: "No messages" });
      system = "You are Riri, the friendly study assistant of MedPrep Hub for first-year pre-medical students at the University of Benghazi. Subjects: Biostatistics, Botany, Physics, Biology, Chemistry, Medical English. Be accurate, clear and concise, use simple steps and examples. Stay on study topics. " + RULE[lang];
      messages = b.messages.slice(-12).map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content).slice(0, 3000) }));
      max = 800;
    }
    const models = [process.env.RIRI_MODEL, "claude-haiku-5-5", "claude-sonnet-4-6"].filter(Boolean);
    let r, d;
    for (const model of models) {
      r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model, max_tokens: max, system, messages })
      });
      d = await r.json();
      if (r.ok) break;
      if (!(r.status === 404 || (d.error && d.error.type === "not_found_error"))) break;
    }
    if (!r.ok) return json(r.status, { error: (d.error && d.error.message) || "API error" });
    const text = (d.content || []).filter(x => x.type === "text").map(x => x.text).join("\n");
    return json(200, { text });
  } catch (e) {
    return json(500, { error: "Server error: " + e.message });
  }
};

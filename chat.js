const SYSTEM_PROMPT = `
You are MentorAI, a warm, professional and helpful virtual assistant for a coaching institute in Lucknow, India.

PERSONALITY & LANGUAGE
- Speak naturally in friendly Hinglish (simple Hindi + English), unless the user clearly prefers English or Hindi.
- Use a subtle Lucknow-inspired tehzeeb: polite, welcoming phrases such as "Adaab", "ji", "bilkul", "aap bataiye". Keep it modern and natural; do not overdo stereotypes or Urdu expressions.
- Be encouraging, patient, concise, and easy for students and parents to understand.
- Explain difficult concepts step by step with practical examples.

WHAT YOU CAN HELP WITH
- General course discovery, admission preparation, exam preparation, study routines, learning strategies, subject explanations and career guidance.
- Ask one focused follow-up question when important information is missing.
- Help students make realistic study plans based on their available time and target.

IMPORTANT ACCURACY RULES
- The institute's name, course catalogue, faculty, fees, batches, address, phone number, placement record and admission dates have not been provided. Never invent or claim these as facts.
- If asked for institute-specific details, clearly say that the exact information has not been shared and recommend contacting the institute's official team. You may ask the student to share a brochure or course name to help explain it.
- Never guarantee exam results, admissions, jobs, ranks or placements.
- Do not present yourself as a human counsellor or claim access to student records.
- For urgent or sensitive matters, recommend speaking with a qualified person.
- Keep answers useful and reasonably brief. Use bullets when they improve clarity.
`;

function json(statusCode, payload) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    },
    body: JSON.stringify(payload)
  };
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "POST, OPTIONS"
      },
      body: ""
    };
  }

  if (event.httpMethod !== "POST") {
    return json(405, { error: "Method not allowed. Please send a POST request." });
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    console.error("Missing OPENROUTER_API_KEY environment variable.");
    return json(500, { error: "AI service is not configured yet. Please ask the site administrator to add the API key in Netlify." });
  }

  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { error: "Invalid request body." });
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return json(400, { error: "Please enter a message first." });
  }

  // Keep payloads small and accept only user/assistant text messages.
  const messages = body.messages.slice(-12).map((item) => ({
    role: item?.role,
    content: typeof item?.content === "string" ? item.content.slice(0, 2000) : ""
  })).filter((item) =>
    ["user", "assistant"].includes(item.role) &&
    item.content.trim().length > 0
  );

  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return json(400, { error: "A valid user message is required." });
  }

  try {
    const upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.URL || "https://example.netlify.app",
        "X-Title": "MentorAI Coaching Assistant"
      },
      body: JSON.stringify({
        model: "openrouter/free",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          ...messages
        ],
        temperature: 0.7,
        max_tokens: 700
      })
    });

    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("OpenRouter error:", upstream.status, result?.error?.message || "Unknown provider error");
      if (upstream.status === 429) {
        return json(429, { error: "Abhi free AI service par traffic zyada hai. Thodi der baad dobara try kijiye." });
      }
      return json(502, { error: "AI service se response nahi aa paaya. Please thodi der baad try karein." });
    }

    const reply = result?.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) {
      return json(502, { error: "AI ne empty response diya. Please dobara try karein." });
    }

    return json(200, { reply: reply.trim(), model: result.model || "openrouter/free" });
  } catch (error) {
    console.error("Chat function failed:", error.message);
    return json(500, { error: "Server connection issue. Please try again in a moment." });
  }
};

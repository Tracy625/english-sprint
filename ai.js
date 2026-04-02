// ai.js — AI text generation (Gemini or MiniMax, auto-detected)
// Exports: window.AI

const AI = (() => {
  // Best models for each provider
  const GEMINI_MODEL = 'gemini-2.5-pro';
  const MINIMAX_MODEL = 'MiniMax-M2.7';

  function getKeys() {
    return {
      gemini: localStorage.getItem('es_gemini_key') || '',
      minimax: localStorage.getItem('es_minimax_key') || ''
    };
  }

  // Auto-select provider: prefer Gemini if both available
  function getProvider() {
    const keys = getKeys();
    if (keys.gemini) return 'gemini';
    if (keys.minimax) return 'minimax';
    return null;
  }

  // ─── Gemini ────────────────────────────────────────────────────────────────
  async function callGemini({ systemPrompt, messages, temperature = 0.7 }) {
    const key = getKeys().gemini;
    if (!key) throw new Error('NO_GEMINI_KEY');

    // messages: [{role:'user'|'ai', text:'...'}]
    const contents = messages.map(m => ({
      role: m.role === 'ai' ? 'model' : 'user',
      parts: [{ text: m.text }]
    }));

    const body = {
      system_instruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
      contents,
      generationConfig: { temperature, maxOutputTokens: 8192 }
    };

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${key}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const msg = err?.error?.message || `HTTP ${res.status}`;
      if (res.status === 401 || (res.status === 400 && msg.includes('API_KEY'))) throw new Error('INVALID_KEY');
      if (res.status === 429) throw new Error('QUOTA_EXCEEDED');
      throw new Error(msg);
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Empty response from Gemini');
    return text;
  }

  // ─── MiniMax ───────────────────────────────────────────────────────────────
  async function callMinimax({ systemPrompt, messages, temperature = 0.7 }) {
    const key = getKeys().minimax;
    if (!key) throw new Error('NO_MINIMAX_KEY');

    const msgs = [];
    if (systemPrompt) msgs.push({ role: 'system', content: systemPrompt });
    messages.forEach(m => {
      msgs.push({ role: m.role === 'ai' ? 'assistant' : 'user', content: m.text });
    });

    const body = {
      model: MINIMAX_MODEL,
      messages: msgs,
      temperature,
      max_tokens: 8192,
      stream: false
    };

    const res = await fetch('https://api.minimax.io/v1/text/chatcompletion_v2', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const msg = err?.base_resp?.status_msg || `HTTP ${res.status}`;
      if (res.status === 401) throw new Error('INVALID_KEY');
      if (res.status === 429) throw new Error('QUOTA_EXCEEDED');
      throw new Error(msg);
    }
    const data = await res.json();
    if (data?.base_resp?.status_code && data.base_resp.status_code !== 0) {
      throw new Error(data.base_resp.status_msg || 'MiniMax error');
    }
    const text = data?.choices?.[0]?.message?.content;
    if (!text) throw new Error('Empty response from MiniMax');
    return text;
  }

  // ─── Unified call ──────────────────────────────────────────────────────────
  async function call(opts) {
    const provider = getProvider();
    if (!provider) throw new Error('NO_KEY');
    return provider === 'gemini' ? callGemini(opts) : callMinimax(opts);
  }

  // ─── Parse JSON from response ──────────────────────────────────────────────
  function extractJson(text) {
    let s = text.trim();
    const fence = s.match(/```(?:json)?\s*([\s\S]+?)\s*```/);
    if (fence) s = fence[1].trim();
    const start = s.indexOf('{');
    if (start !== -1) s = s.slice(start);
    const end = s.lastIndexOf('}');
    if (end !== -1) s = s.slice(0, end + 1);

    // Try direct parse first
    try { return JSON.parse(s); } catch (_) {}

    // Truncated JSON repair: close unclosed arrays/objects
    s = repairJson(s);
    return JSON.parse(s);
  }

  function repairJson(s) {
    // Remove trailing incomplete value (last comma or partial string)
    s = s.replace(/,\s*$/, '');
    s = s.replace(/,\s*([\]}])/, '$1');

    // Count unclosed braces/brackets and close them
    const stack = [];
    let inStr = false, escape = false;
    for (const ch of s) {
      if (escape) { escape = false; continue; }
      if (ch === '\\' && inStr) { escape = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (ch === '{') stack.push('}');
      else if (ch === '[') stack.push(']');
      else if (ch === '}' || ch === ']') stack.pop();
    }
    // Close any unclosed string
    if (inStr) s += '"';
    // Close unclosed containers in reverse
    return s + stack.reverse().join('');
  }

  // ─── Chat (scenario collection) ───────────────────────────────────────────
  const CHAT_SYSTEM = `You are an English training course designer. You are helping a Chinese professional prepare for an important English-speaking scenario.

Your job in this phase is to gather enough information to design a personalized 7-day English crash course. Ask 3-5 rounds of questions in Chinese (because the user is Chinese), be conversational and friendly, not interrogative. Ask one main question per turn with maybe a brief sub-question.

After gathering enough info (you need: scenario, user role, counterpart, meeting format, english level, main concerns, key topics, and prep days), respond ONLY with a JSON object in this exact format:
{
  "ready": true,
  "summary": {
    "scenario": "场景描述",
    "user_role": "用户角色",
    "counterpart": "对方角色",
    "meeting_format": "线上/线下",
    "english_level": "水平评估",
    "concerns": ["担心点1", "担心点2"],
    "key_topics": ["必聊话题1", "话题2"],
    "prep_days": 7,
    "industry_context": "行业背景"
  }
}

Before you have enough info, respond normally in Chinese with your next question. Do NOT output JSON until you have enough detail (minimum 3 exchanges). Start by warmly greeting the user and asking them to describe their scenario.`;

  async function chat(history) {
    const text = await call({ systemPrompt: CHAT_SYSTEM, messages: history });

    // Try to extract JSON summary
    const jsonMatch = text.match(/\{[\s\S]*"ready"\s*:\s*true[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed.ready && parsed.summary) return { ready: true, summary: parsed.summary };
      } catch {}
    }
    // Try full-text parse
    if (text.trim().startsWith('{')) {
      try {
        const parsed = extractJson(text);
        if (parsed.ready && parsed.summary) return { ready: true, summary: parsed.summary };
      } catch {}
    }
    return { ready: false, text };
  }

  // ─── Course generation ─────────────────────────────────────────────────────
  const DAY_THEMES = [
    'Greetings, self-introduction, small talk & ice-breaking for this specific scenario',
    'Introducing yourself / your company / your background in context',
    'Core domain vocabulary and technical terms specific to the scenario',
    'The main discussion / negotiation / presentation content',
    'Deep-dive into technical details, Q&A handling, responding to difficult questions',
    'Wrapping up, action items, follow-ups, polite closings',
    'Full simulation + review of all vocabulary + handling curveball questions'
  ];

  function buildDayPrompt(day, summary) {
    return `You are designing Day ${day} of a 7-day English crash course.

User profile: ${JSON.stringify(summary, null, 2)}

Day ${day} theme: ${DAY_THEMES[day - 1]}

Generate Day ${day} content in this EXACT JSON format (return ONLY the JSON, no markdown fences, no explanation):
{
  "day": ${day},
  "title_zh": "中文标题（简洁，8字以内）",
  "title_en": "English Title",
  "description": "本日训练目标描述（中文，2-3句）",
  "vocab": [
    {"en": "word/phrase", "phonetic": "/phonetic/", "zh": "中文释义", "example": "Example sentence in context"}
  ],
  "dialogues": [
    {
      "title": "场景对话标题",
      "lines": [
        {"role": "user", "en": "English line with **key phrases** bolded", "zh": "中文翻译"},
        {"role": "other", "en": "Response line", "zh": "中文翻译"}
      ]
    }
  ],
  "phrases": [
    {"en": "Useful phrase", "zh": "中文翻译"}
  ],
  "practice": {
    "duration": "40分钟",
    "steps": ["练习步骤1（具体时间分配）", "练习步骤2", "练习步骤3"]
  },
  "tip": "文化/沟通提示（中文，实用建议）",
  "checklist": ["自检项1", "自检项2", "自检项3", "自检项4"]
}

STRICT limits to keep output short:
- Return ONLY valid JSON. No markdown, no explanation.
- vocab: exactly 4 items, example sentence max 15 words
- dialogues: exactly 1 section, exactly 6 turns, each line max 20 words
- phrases: exactly 4 items
- practice.steps: exactly 3 items, each max 15 words
- tip: max 30 words
- checklist: exactly 3 items
- Use actual role names from summary in dialogue
- All content specific to user's scenario
- Mark key phrases with **double asterisks**`;
  }

  async function generateDay(day, summary) {
    const systemPrompt = buildDayPrompt(day, summary);
    const opts = {
      systemPrompt,
      messages: [{ role: 'user', text: `Generate Day ${day} content.` }],
      temperature: 0.7
    };
    // Retry once on JSON parse failure
    for (let attempt = 1; attempt <= 2; attempt++) {
      const text = await call(opts);
      try {
        return extractJson(text);
      } catch (e) {
        if (attempt === 2) throw e;
        // Second attempt: ask to be more concise
        opts.messages = [{ role: 'user', text: `Generate Day ${day} content. Keep responses concise to fit in one response. Return valid complete JSON.` }];
        opts.temperature = 0.5;
      }
    }
  }

  async function generateQuickTopics(summary) {
    const prompt = `Based on this scenario profile, generate 8 specific practice topic suggestions as a JSON array of strings (in Chinese). Each should be a specific conversational situation the user might face.

Profile: ${JSON.stringify(summary)}

Return ONLY a JSON array: ["话题1", "话题2", ...]`;

    const text = await call({ messages: [{ role: 'user', text: prompt }], temperature: 0.8 });
    const match = text.match(/\[[\s\S]*\]/);
    if (match) return JSON.parse(match[0]);
    return [];
  }

  async function generateCustomDialogue(topic, summary) {
    const prompt = `Generate a short English practice section for this topic: "${topic}"

User scenario: ${JSON.stringify(summary)}

Return ONLY valid JSON:
{
  "topic_zh": "话题标题",
  "dialogue": {
    "title": "对话场景",
    "lines": [
      {"role": "user", "en": "line with **key phrases** bolded", "zh": "中文翻译"},
      {"role": "other", "en": "response", "zh": "中文翻译"}
    ]
  },
  "phrases": [{"en": "useful phrase", "zh": "中文翻译"}],
  "tips": "实用建议（中文）"
}

Requirements: 6-10 dialogue turns, 3-5 phrases, specific to user's scenario.`;

    const text = await call({ messages: [{ role: 'user', text: prompt }], temperature: 0.8 });
    return extractJson(text);
  }

  return { chat, generateDay, generateQuickTopics, generateCustomDialogue, getProvider };
})();

window.AI = AI;

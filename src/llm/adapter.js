// One interface for every model call, so the engine can be swapped later
// (Codex sign-in today, an API key or another provider tomorrow).
import { CodexProvider } from './codex.js';
import { MockProvider } from './mock.js';

export function createLLM(config) {
  if (config.provider === 'mock') return new MockProvider();
  if (config.provider === 'codex') return new CodexProvider(config.codex);
  throw new Error(`Unknown GF_PROVIDER "${config.provider}". Use "codex" or "mock".`);
}

// Pull the first JSON object or array out of a model reply, tolerating code fences and chatter.
export function extractJSON(text) {
  if (typeof text !== 'string') throw new Error('Model returned no text');
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const start = body.search(/[[{]/);
  if (start < 0) throw new Error('Model reply had no JSON');
  const open = body[start];
  const close = open === '{' ? '}' : ']';
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < body.length; i++) {
    const c = body[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return JSON.parse(body.slice(start, i + 1));
  }
  throw new Error('Model reply had unterminated JSON');
}

// Ask for JSON, retrying once with the parse error if the first reply is malformed.
export async function askJSON(llm, { system, prompt, task }) {
  const full = `${system ? system + '\n\n' : ''}${prompt}\n\nReply with JSON only, no prose before or after it.`;
  const first = await llm.complete(full, { task });
  try {
    return extractJSON(first);
  } catch (err) {
    const retry = await llm.complete(
      `${full}\n\nYour previous reply could not be parsed (${err.message}). Reply again with valid JSON only.`,
      { task },
    );
    return extractJSON(retry);
  }
}

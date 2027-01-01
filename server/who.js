// Who an agent is: the name it chose, the model doing the thinking, and a colour nobody else at the benches has.

const COLOURS = {
  orange: '#e8590c', green: '#2b8a3e', yellow: '#f2b705', red: '#c92a2a', teal: '#0c8599', pink: '#e64980',
  lime: '#74b816', sky: '#4dabf7', brown: '#a0522d', white: '#f1f0ea', violet: '#9c36b5', graphite: '#495057',
};
// Words an agent may say, too. They are not among the colours offered: they are close to one of those, or to the blue of the page itself
const WORDS = { blue: '#2f5fe0', purple: COLOURS.violet, grey: '#868e96', gray: '#868e96', black: '#212529', gold: '#d9a400', cyan: '#15aabf', turquoise: COLOURS.teal, magenta: '#c2255c', silver: '#adb5bd' };

// '#abc', 'abc123', 'orange' → '#rrggbb', or null
export function hex(value) {
  const text = String(value ?? '').trim().toLowerCase();
  if (COLOURS[text] ?? WORDS[text]) return COLOURS[text] ?? WORDS[text];
  const short = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(text);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  const long = /^#?([0-9a-f]{6})$/.exec(text);
  return long ? `#${long[1]}` : null;
}

// How different two colours look to an eye (OKLab distance)
export function apart(a, b) {
  const [p, q] = [a, b].map(lab);
  return Math.hypot((p[0] - q[0]) * 0.7, p[1] - q[1], p[2] - q[2]);
}

function lab(colour) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(colour.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0815 * b);
  const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b);
  const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
}

// Up to four of them stand as small dots side by side. Closer than this nobody gets one, also when they ask for it; what we give instead is further away
const TOO_CLOSE = 0.125, AT_A_GLANCE = 0.16;

const clear = (colour, taken, least = TOO_CLOSE) => taken.every((other) => apart(colour, other) >= least);
export function freeColours(taken) {
  const free = (least) => Object.values(COLOURS).filter((colour) => clear(colour, taken, least)), far = free(AT_A_GLANCE);
  return far.length ? far : free(TOO_CLOSE);
}

// The wanted colour when nobody has anything like it, otherwise the free one nearest to it
export function freeColour(taken, wanted = null) {
  if (wanted && clear(wanted, taken)) return wanted;
  const free = freeColours(taken);
  if (!free.length) return wanted ?? COLOURS.orange;
  return wanted ? free.sort((a, b) => apart(a, wanted) - apart(b, wanted))[0] : free[0];
}

const FAMILY = /^(opus|sonnet|haiku|fable)\b/i;
const CAPITALS = /\b(claude|opus|sonnet|haiku|fable|gemini|pro|flash|ultra|mini|high|low|max|astra|qwen|ministral|mistral|llama|gemma)\b/gi;

// What a model is called, however it was written: 'claude-opus-5-6-20261101' → 'Claude Opus 5.6'
export function modelName(given) {
  let text = String(given ?? '').slice(0, 200).replace(/\[.*?\]/g, '').replace(/[^\p{L}\p{N} .:()+/_-]/gu, '').replace(/\s+/g, ' ').trim();
  text = text.replace(/^(models?|anthropic|openai|google)\//i, '').replace(/^(i am|i'm|model:)\s*/i, '');
  if (!text) return '';
  const claude = /^claude[- ](opus|sonnet|haiku|fable)[- ](\d+)(?:[-.](\d{1,2}))?(?!\d)(?:-\d{8})?(.*)$/i.exec(text);
  if (claude) text = `Claude ${claude[1]} ${claude[2]}${claude[3] ? `.${claude[3]}` : ''}${claude[4]}`;
  else if (FAMILY.test(text)) text = `Claude ${text}`;
  if (/^[a-z0-9.:_-]+$/.test(text)) {
    text = text.replace(/:latest$/, '').replace(/^gpt-/, 'GPT~').replace(/[:_-]/g, ' ').replace('~', '-');
  }
  text = text.replace(CAPITALS, (word) => word[0].toUpperCase() + word.slice(1).toLowerCase());
  return text.replace(/^(qwen|ministral|gemma|llama)(?=\d)/i, (word) => word[0].toUpperCase() + word.slice(1)).trim().slice(0, 40).trim();
}

export const cleanName = (given) => String(given ?? '').slice(0, 200).replace(/_/g, ' ').replace(/[^\p{L}\p{N} .'&-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 24).trim();

export const sameName = (a, b) => key(a) === key(b);
const key = (name) => String(name ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// The program an agent speaks through, from the name its MCP client gives
export function program(given) {
  const name = String(given ?? '').trim();
  if (!name) return null;
  if (/^claude[-_ ]code/i.test(name)) return 'Claude Code';
  if (/antigravity|^agy/i.test(name)) return 'Antigravity';
  if (/codex/i.test(name)) return 'Codex';
  if (/^claude/i.test(name)) return 'Claude';
  const plain = name.replace(/[^\w .-]/g, '').replace(/[-_]+/g, ' ').replace(/\b(mcp|client|sdk)\b/gi, '').trim();
  return plain ? (plain[0].toUpperCase() + plain.slice(1)).slice(0, 24) : null;
}

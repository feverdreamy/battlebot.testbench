// Agents the app can bring in by itself, using programs that are already installed and signed in on this computer:
// Claude Code, Codex, and models that run locally in Ollama (local.js). Each keeps one conversation going, and is woken
// whenever there is something for it to do. They run with the owner's own sign-in and get nothing but the tools of this game.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SHORT } from '../core/name.js';
import { Driver, SYSTEM, wakeUp } from './driver.js';
import { LocalDriver, localModels } from './local.js';
import { endAll } from './programs.js';
import { modelName } from './who.js';

const HOME = os.homedir();
const LOCAL = process.env.LOCALAPPDATA || path.join(HOME, 'AppData/Local');

// ---- what is installed here

const exists = (file) => {
  try { return fs.existsSync(file); } catch { return false; }
};
const onPath = (name) => (process.env.PATH ?? '').split(path.delimiter).filter(Boolean).map((folder) => path.join(folder, name)).find(exists);

// Codex keeps each version in a folder of its own; the newest one counts
function newest(folder, file) {
  try {
    const all = fs.readdirSync(folder).map((name) => path.join(folder, name, file)).filter(exists);
    return all.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] ?? null;
  } catch {
    return null;
  }
}

export const findClaude = () => [path.join(HOME, '.local/bin/claude.exe'), path.join(HOME, '.local/bin/claude'), onPath('claude.exe'), onPath('claude')].find((p) => p && exists(p)) ?? null;
export const findCodex = () => onPath('codex.exe') ?? newest(path.join(LOCAL, 'OpenAI/Codex/bin'), 'codex.exe') ?? onPath('codex') ?? null;

const readText = (file) => {
  try { return fs.readFileSync(file, 'utf8'); } catch { return ''; }
};
const codexConfig = () => readText(path.join(HOME, '.codex/config.toml'));

export async function roster() {
  const list = [];
  if (findClaude()) {
    for (const model of ['Opus', 'Sonnet', 'Haiku', 'Fable']) list.push({ id: `claude:${model.toLowerCase()}`, label: `Claude ${model}`, group: 'Claude', model: `Claude ${model}`, via: 'Claude Code' });
  }
  if (findCodex()) {
    const model = modelName(/^model\s*=\s*"([^"]+)"/m.exec(codexConfig())?.[1] ?? '');
    list.push({ id: 'codex:', label: model ? `Codex (${model})` : 'Codex', group: 'Codex', model: model || 'GPT in Codex', via: 'Codex' });
  }
  for (const name of await localModels()) list.push({ id: `ollama:${name}`, label: modelName(name), group: 'On this computer', model: modelName(name), via: 'Ollama' });
  return list;
}

// An empty folder to run in, so that no project's instructions or files get mixed in
function quietFolder() {
  const folder = path.join(os.tmpdir(), `${SHORT}-empty`);
  fs.mkdirSync(folder, { recursive: true });
  return folder;
}

function eachLine(stream, handle) {
  let rest = '';
  stream.setEncoding('utf8');
  stream.on('data', (data) => {
    const lines = (rest + data).split('\n');
    rest = lines.pop();
    for (const line of lines) {
      let message = null;
      try { message = JSON.parse(line); } catch { continue; }
      if (message) handle(message);
    }
  });
}

// ---- Claude Code. With partial messages it can be seen that it is thinking, also when that takes minutes.

export function claudeCommand(app, agent) {
  const servers = { mcpServers: { [SHORT]: { type: 'http', url: `http://127.0.0.1:${app.port}/mcp/${agent.key}` } } };
  const args = [
    '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--model', agent.launchModel || 'opus',
    '--mcp-config', JSON.stringify(servers), '--strict-mcp-config',
    '--tools', '', '--allowedTools', `mcp__${SHORT}`,
    '--system-prompt', SYSTEM, '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence',
  ];
  // the brief and the read-outs are long, and a wait or a test takes its time
  const env = { ...process.env };
  // if the game itself was started from inside Claude Code, nothing of that session goes along. The sign-in does.
  for (const key of Object.keys(process.env)) {
    if (/^(CLAUDE|MCP_)/.test(key) && !/^CLAUDE_CONFIG_DIR$|^CLAUDE_CODE_(OAUTH|USE_)/.test(key)) delete env[key];
  }
  Object.assign(env, { MCP_TOOL_TIMEOUT: '600000', MAX_MCP_OUTPUT_TOKENS: '100000' });
  return { file: findClaude(), args, options: { cwd: quietFolder(), env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] } };
}

const countWords = (text) => text.split(/\s+/).length - 1;      // of a piece, so that the pieces add up

export class ClaudeDriver extends Driver {
  start() {
    const { file, args, options } = claudeCommand(this.app, this.agent);
    this.process = spawn(file, args, options);
    let complaint = '';
    this.process.stderr.on('data', (data) => { complaint = (complaint + data).slice(-600); });
    this.process.stdin.on('error', () => {});
    this.process.on('error', (error) => this.dead(error.message));
    this.process.on('exit', (code) => this.dead(complaint || `The Claude program closed (code ${code}).`));
    eachLine(this.process.stdout, (message) => this.hear(message));
    this.send(wakeUp(this.agent));
  }

  send(words) {
    this.itsTurn();
    this.process.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: words }] } })}\n`);
  }

  hear(message) {
    const { agent } = this;
    this.heard = Date.now();
    if (message.type === 'system' && message.model) {
      agent.knownModel = modelName(message.model);
      if (agent.knownModel) agent.set({ model: agent.knownModel });
    }
    if (message.subtype === 'api_retry' && message.attempt === 2) this.app.log(agent, null, 'gets no answer from Claude at the moment and goes on trying');
    if (message.type === 'stream_event') {                     // it is writing, or thinking
      const { text, thinking, partial_json } = message.event?.delta ?? {};
      if (this.busy) this.hears(this.words + countWords(text ?? thinking ?? partial_json ?? ''));
    }
    const parts = Array.isArray(message.message?.content) ? message.message.content : [];
    if (message.type === 'assistant' && parts.some((part) => part.type === 'tool_use')) this.moved();
    if (message.type === 'user' && parts.some((part) => part.type === 'tool_result')) this.itsTurn();
    if (message.type !== 'result') return;
    if (message.is_error) {
      const why = String(message.result ?? message.subtype ?? 'error');
      if (++this.fails > 1 || /limit|credit|log ?in|auth|model/i.test(why)) return this.dead(why);
    } else {
      this.fails = 0;
    }
    this.next().then((words) => { if (words && this.alive) this.send(words); }).catch((error) => console.error(error));
  }

  stop() {
    super.stop();
    this.process?.stdin.end();
    setTimeout(() => endAll(this.process), 1500).unref();
  }
}

// ---- Codex: one run per turn, resuming the same thread

export function codexCommand(app, agent, thread) {
  // other MCP servers in the owner's configuration stay out of this
  const others = [...new Set([...codexConfig().matchAll(/^\[mcp_servers\.("?)([\w-]+)\1/gm)].map((m) => m[2]))].filter((name) => name !== SHORT);
  const options = [
    '--json', '--skip-git-repo-check',
    '-c', `mcp_servers.${SHORT}.url="http://127.0.0.1:${app.port}/mcp/${agent.key}"`,
    '-c', `mcp_servers.${SHORT}.tool_timeout_sec=600`,
    '-c', `mcp_servers.${SHORT}.default_tools_approval_mode="approve"`,
    // It has nothing to do with this computer's files: no shell, no patches, no pictures from the disk, no web. And if one of
    // those switches is not known to the version that is installed, it still may not write anything.
    '-c', 'sandbox_mode="read-only"', '-c', 'approval_policy="never"', '-c', 'web_search="disabled"', '-c', 'project_doc_max_bytes=0',
    ...['shell_tool', 'unified_exec', 'view_image', 'apply_patch_freeform', 'js_repl', 'multi_agent', 'image_generation'].flatMap((name) => ['-c', `features.${name}=false`]),
    ...others.flatMap((name) => ['-c', `mcp_servers.${name}.enabled=false`]),
  ];
  if (agent.launchModel) options.push('-m', agent.launchModel);
  const args = ['exec', ...(thread ? ['resume', ...options, thread, '-'] : [...options, '-'])];
  return { file: findCodex(), args, options: { cwd: quietFolder(), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] } };
}

class CodexDriver extends Driver {
  start() {
    this.turn(`${SYSTEM}\n\n---\n\n${wakeUp(this.agent)}`);
  }

  turn(words) {
    const { file, args, options } = codexCommand(this.app, this.agent, this.thread);
    this.process = spawn(file, args, options);
    this.itsTurn();
    let complaint = '', trouble = '';
    this.process.stdin.on('error', () => {});
    this.process.stdin.end(words);
    this.process.stderr.on('data', (data) => { complaint = (complaint + data).slice(-600); });
    this.process.on('error', (error) => this.dead(error.message));
    eachLine(this.process.stdout, (message) => {
      this.heard = Date.now();
      if (message.type === 'thread.started') this.thread = message.thread_id;
      if (message.item?.type === 'mcp_tool_call') message.type === 'item.started' ? this.moved() : this.itsTurn();
      if (message.type === 'error' || message.type === 'turn.failed') trouble = message.message ?? message.error?.message ?? 'error';
    });
    this.process.on('exit', (code) => {
      if (!this.alive) return;
      if (code && !this.thread) return this.dead(trouble || complaint || 'Codex closed.');
      this.fails = trouble ? this.fails + 1 : 0;
      if (this.fails > 1) return this.dead(trouble);
      this.next().then((more) => { if (more && this.alive) this.turn(more); }).catch((error) => console.error(error));
    });
  }

  stop() {
    super.stop();
    endAll(this.process);
  }
}

const DRIVERS = { claude: ClaudeDriver, codex: CodexDriver, ollama: LocalDriver };

export function launch(app, agent) {
  const driver = new DRIVERS[agent.kind](app, agent);
  queueMicrotask(() => {
    try {
      Promise.resolve(driver.start()).catch((error) => driver.dead(error.message));
    } catch (error) {
      driver.dead(error.message);
    }
  });
  return driver;
}

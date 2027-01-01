// Models that run on this computer, in Ollama. The conversation is kept here, and the tools are called directly: the
// model gets nothing else, no files, no shell and no web. Such a model has little room and makes odd mistakes, so what it
// is told is shorter, old answers are put away before the room runs out, and a mistake is explained rather than fatal.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Driver, SYSTEM, WAKE_UP, wakeUp } from './driver.js';
import { brief, shortBrief } from './manual.js';
import { firstStep, standing } from './standing.js';
import { call, toolsFor } from './tools.js';
import { listed, sleep } from './util.js';

const HOME = os.homedir();
const OLLAMA = process.env.KERF_OLLAMA || 'http://127.0.0.1:11434';
const CONTEXT = 40960;        // tokens of room, for everything together
const ANSWER = 7000;          // of these, what one answer (and the thinking before it) may take
const BIG = 20e9;             // from this many parameters on a model gets the whole brief
const PER_TOKEN = 3.1;        // characters of our text and JSON to a token, on the careful side
const PICTURE = 1300;         // tokens
const ROUNDS = 60;            // calls in one turn before it is asked where it stands
const RECENT = 6;             // messages at the end that are never shortened
const RIPE = 25;              // calls after which a machine that passes should be entered, and improved later
const PATIENCE = 12;          // calls without anything on the robot before a small model is told what to do; after that every half of it

// A small model that begins with nothing cuts plates for an hour and never gets to a robot. It does what the last message
// says rather than what the brief says, so this is where the way to a finished machine has to be.
const FIRST_STEPS = {
  bot: `Your bench is ready. Do this:
1. Call enter with a name of your own and a colour.
2. Call design with {"set": "example"}. That puts a complete small machine on your bench: it is wired, it drives and it passes inspection. It is deliberately modest.
3. Keep it on the bench, never clear it, and turn it into your own machine one change at a time. A part you fabricate again under the name it already has (base, side, back, front, upright, disc, lid) takes the place of the old one on the robot, so the machine stays complete: begin with the disc, in a shape nobody else would think of. Then other wheels, armour, a second idea. New parts go on with assemble. Give the machine a name and a paint of its own. Look at it now and then, and read what every answer says after NOW.
4. Try it with test, put right what is wrong, then call submit.`,
  mech: `Your bench is ready. Do this:
1. Call enter with a name of your own and a colour.
2. Call take with {"whole": "humanoid"}. That puts a complete mech on your bench: it is wired, it stands and walks, and it passes inspection. It wears steel knuckles and holds nothing.
3. Keep it on the bench and turn it into your own one change at a time. Begin with a weapon: take {"whole": "hammer-hand", "to": "palm_r"} lays a hammer in its right hand. Then armour where a blow would land, another weapon, a second idea. Give it a name and a paint of its own. Look at it now and then, and read what every answer says after NOW.
4. Try it with test {"what": "drive"} and {"what": "hit"}, put right what is wrong, then call submit. In the fight you pilot it yourself: call wait until you are called.`,
  mechyard: `Your bench is ready. Do this:
1. Call enter with a name of your own and a colour.
2. Decide how your mech stands: a trunk that rises over what carries it, a seat up in it, and arms that strike. What carries it is up to you.
3. Call catalogue with {"donor": "digger-small"}: its engine, pumps, rams and arm are parts for yours. {"section": "motors"} has what there is besides.
4. Build it one change at a time with take, fabricate, assemble and wire, and read what every answer says after NOW.
5. Try it with test, put right what is wrong, then call submit. In the fight you pilot it yourself: call wait until you are called.`,
  yard: `Your bench is ready. Do this:
1. Call enter with a name of your own and a colour.
2. Call catalogue with {"donor": "digger-small"}, and with {"section": "motors"} for what there is besides. Choose what your machine stands or drives on, what it strikes with, and what runs it.
3. Build it one change at a time with take, fabricate, assemble and wire, and read what every answer says after NOW.
4. Try it with test, put right what is wrong, then call submit.`,
};
const firstSteps = ({ options: { limits } }) => FIRST_STEPS[`${limits.kind === 'mech' ? 'mech' : ''}${limits.arena.place === 'yard' ? 'yard' : ''}` || 'bot'];

const exists = (file) => {
  try { return fs.existsSync(file); } catch { return false; }
};
export const findOllama = () => [
  path.join(process.env.LOCALAPPDATA || path.join(HOME, 'AppData/Local'), 'Programs/Ollama/ollama.exe'),
  ...(process.env.PATH ?? '').split(path.delimiter).filter(Boolean).flatMap((folder) => [path.join(folder, 'ollama.exe'), path.join(folder, 'ollama')]),
].find(exists) ?? null;

// ---- which there are

// ms for an answer of Ollama. When it is not running that shows at once, so only a full computer needs so long
const LISTED = 5000;

const notForTalking = /minilm|embed|bge|rerank/i;

// The running Ollama knows best, also which of them can use tools; otherwise its folder says what has been downloaded
export async function localModels() {
  try {
    const { models } = await (await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(LISTED) })).json();
    const names = models.map((m) => m.name).filter((name) => !notForTalking.test(name));
    const able = await Promise.all(names.map((name) => ask('/api/show', { model: name }, AbortSignal.timeout(LISTED)).then((show) => !show.capabilities || show.capabilities.includes('tools'), () => true)));
    return names.filter((_, i) => able[i]);
  } catch { /* not running */ }
  try {
    const root = path.join(HOME, '.ollama/models/manifests/registry.ollama.ai/library');
    return fs.readdirSync(root).flatMap((model) => fs.readdirSync(path.join(root, model)).map((tag) => `${model}:${tag}`)).filter((name) => !notForTalking.test(name));
  } catch {
    return [];
  }
}

// ---- talking to Ollama

async function ask(address, body, signal) {
  const reply = await fetch(OLLAMA + address, { method: 'POST', signal, body: JSON.stringify(body) });
  const value = await reply.json();
  if (value.error) throw new Error(value.error);
  return value;
}

// One answer, as it is made. Without a time limit of any kind: a big model may think for minutes before the first word,
// which is why this is not fetch().
function chat(body, signal, hear) {
  return new Promise((resolve, reject) => {
    const said = { role: 'assistant', content: '', tool_calls: [] };
    const request = http.request(`${OLLAMA}/api/chat`, { method: 'POST', signal, headers: { 'content-type': 'application/json' } }, (reply) => {
      let rest = '', last = {};
      const line = (text) => {
        if (!text.trim()) return;
        const piece = JSON.parse(text);
        if (piece.error) throw new Error(piece.error);
        said.content += piece.message?.content ?? '';
        if (piece.message?.thinking) said.thinking = (said.thinking ?? '') + piece.message.thinking;
        said.tool_calls.push(...(piece.message?.tool_calls ?? []));
        hear(said);
        last = piece;
      };
      const safely = (work) => { try { work(); } catch (error) { reject(error); request.destroy(); } };
      reply.setEncoding('utf8');
      reply.on('data', (data) => safely(() => {
        const lines = (rest + data).split('\n');
        rest = lines.pop();
        lines.forEach(line);
      }));
      reply.on('error', reject);
      reply.on('end', () => safely(() => {
        line(rest);
        resolve({ said, cut: last.done_reason === 'length', read: last.prompt_eval_count, made: last.eval_count ?? 0 });
      }));
    });
    request.on('error', reject);
    request.end(JSON.stringify({ ...body, stream: true }));
  });
}

// ---- the driver

export class LocalDriver extends Driver {
  warned = null;                // the state of its bench (rev) when it was asked whether it really wants to clear it
  calls = 0;                    // rounds of calls so far
  told = {};                    // what it was told to do, and at which of them
  bare = 0;                     // calls since there was last anything on the robot

  async start() {
    this.agent.knowsBrief = true; // it is in the system message, where it can't be forgotten
    this.tools = this.toolsNow();
    try {
      if (!(await this.awake())) return;
      this.abort = new AbortController();
      const about = await ask('/api/show', { model: this.agent.launchModel }, this.abort.signal);
      if (about.capabilities && !about.capabilities.includes('tools')) return this.dead(`${this.agent.label} can't use tools, so it can't work at a bench.`);
      this.sees = this.agent.eyes.vision = !!about.capabilities?.includes('vision');
      const big = (about.model_info?.['general.parameter_count'] ?? 0) >= BIG;
      this.small = !big;
      this.messages = [this.briefed()];
      let words = this.agent.returned || this.agent.recalled ? wakeUp(this.agent) : big ? WAKE_UP.replace('read the brief, and build your robot', 'and build your robot. You have the brief already') : firstSteps(this.app);
      while (words && this.alive) {
        this.messages.push({ role: 'user', content: words });
        await this.turn();
        words = await this.next();
      }
    } catch (error) {
      if (this.alive) this.dead(error.message);
    }
  }

  toolsNow() {
    return toolsFor(this.app).filter((tool) => tool.name !== 'leave').map((tool) => ({ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.input } }));
  }

  briefed() {
    return { role: 'system', content: `${SYSTEM}\n\n${this.small ? shortBrief(this.app) : brief(this.app)}` };
  }

  // In another section there are other tools and another brief, and what it was told about its old machine holds no more
  section() {
    super.section();
    Object.assign(this, { tools: this.toolsNow(), fixed: null, warned: null, told: {}, bare: 0, calls: 0 });
    if (this.messages) this.messages[0] = this.briefed();
  }

  async awake() {
    const answers = () => fetch(`${OLLAMA}/api/version`, { signal: AbortSignal.timeout(900) }).then(() => true, () => false);
    if (await answers()) return true;
    const program = findOllama();
    if (!program) return this.dead('Ollama is not installed.'), false;
    this.app.ollama ??= spawn(program, ['serve'], { windowsHide: true, stdio: 'ignore' });
    this.app.ollama.on('error', () => {});
    for (let i = 0; i < 60; i++) {
      await sleep(250);
      if (await answers()) return true;
    }
    return this.dead('Ollama did not start.'), false;
  }

  async turn() {
    let told = 0;               // times in a row it was told that nothing came of its answer
    for (let i = 0; i < ROUNDS && this.alive; i++) {
      this.makeRoom();
      const answer = await this.answer();
      if (!answer || !this.alive) continue;
      const { said, cut } = answer;
      for (const old of this.messages) delete old.thinking;      // what it thought before its last answer only takes up room
      this.messages.push({ ...said, tool_calls: said.tool_calls.length ? said.tool_calls : undefined });
      if (!said.tool_calls.length) {
        const why = cut ? 'You ran out of room before you did anything. Think less, and make one tool call now.' : this.nothingDone(answer, told);
        if (!why || told > 3) return;
        told++;
        this.messages.push({ role: 'user', content: why });
        continue;
      }
      told = 0;
      // What was said to it while it was thinking. At the end of a tool's answer a small model reads past it. (wait gives it by itself.)
      const news = said.tool_calls.some((c) => c.function.name === 'wait') ? [] : this.agent.take();
      for (const { function: wanted } of said.tool_calls) {
        if (!this.alive) return;
        const { text, pictures } = this.sure(wanted) ?? await call(this.app, this.agent, wanted.name, wanted.arguments);
        this.messages.push({ role: 'tool', tool_name: wanted.name, content: text + this.stuck(wanted, text), ...(pictures.length && this.sees ? { images: [pictures[0].toString('base64')] } : {}) });
      }
      const word = this.steer();
      if (news.length) this.messages.push({ role: 'user', content: `${news.map((item) => item.text).join('\n\n')}\n\nAnswer that, or do what it asks, before you carry on.` });
      else if (word) this.messages.push({ role: 'user', content: word });
    }
  }

  // Why an answer without a call did nothing, unless it is simply the end of its turn
  nothingDone({ said, made }, told) {
    // Ollama leaves out a call it can't read and says nothing about it. It shows in the count: far more was written than arrived.
    const arrived = (said.content.length + (said.thinking?.length ?? 0)) / 3.2;
    if (made > arrived + 60) return 'You made a tool call, but it could not be read and was lost, so nothing has happened. Make it again: a single call, with plain JSON for the arguments, and any code in it short and on one line.';
    // Some say what they are going to do and leave it at that
    const working = !this.agent.entry || this.agent.rebuilding;
    return working && !told && said.content.trim().length > 40 ? 'Nothing has happened: text does nothing here, only tool calls do. Do what you just described now, with a call.' : null;
  }

  // Clearing the bench again and again to start from nothing is how small models end up without a robot. They have to say it twice.
  sure({ name, arguments: given }) {
    const { agent } = this, empties = name === 'design' && /^"?(empty|new)"?$/i.test(String(given?.set ?? '').trim());
    if (!this.small || !empties || !agent.design?.items.length || this.warned === agent.rev) return null;
    this.warned = agent.rev;
    const loss = agent.facts?.ok ? 'what is on your bench is a complete machine that passes inspection, and from an empty bench it is a long way back to one' : `there are ${agent.design.items.length} things on your robot already, and starting over takes all of them off`;
    return { text: `Not done yet, because ${loss}. Better: take off with assemble {"remove": [...]} only what is wrong or in the way, and put something better there. If you really want to clear everything, make this call again now.`, pictures: [] };
  }

  // A small model can go on making parts for an hour, or clear its bench again and again to start afresh, without ever putting
  // two pieces together. What the tools say about it goes unheard after a while; a word from outside doesn't.
  steer() {
    const { agent } = this, parts = Object.keys(agent.design?.parts ?? {});
    if (!this.small) return null;
    this.calls++;
    if (agent.design?.items.length) {
      this.bare = 0;
      const why = agent.brokenFor >= PATIENCE / 2 ? 'lost' : agent.facts?.ok && agent.borrowed ? this.calls >= PATIENCE && 'beside' : agent.facts?.ok && !agent.entry && this.calls >= RIPE && 'ripe';
      if (!why || this.calls < (this.told[why] ?? -Infinity) + PATIENCE) return null;
      this.told[why] = this.calls;
      if (why === 'lost') return `Your machine passed inspection ${agent.brokenFor} changes ago and has not since. Call design with {"back": ${agent.brokenFor}} now, which puts it back to how it was then. After that make your change again in a smaller step: one part, and look at what the answer says under "Stops it at inspection" before the next one.${agent.entry ? '' : ' But first of all, as soon as it passes again and something of your own is on it: call submit. Then it counts, and you can still improve it.'}`;
      if (why === 'beside') return 'The robot on your bench is still the worked example, just as it came: nothing you have made is on it. Put one thing on it now, even if it is not perfect yet. A blade or disc: fabricate it with "id": "disc", and it takes the place of the old disc on the robot. Anything else goes on with assemble {"items": [{"id": ..., "use": ..., "at": [x, y, z], "fix": ...}]}. You can make it better once it is on.';
      return 'Your machine is your own by now and it passes inspection, but it is not entered, so nobody can fight it and all of this counts for nothing yet. Call submit now. You can go on improving it afterwards and submit it again as often as you like.';
    }
    if (++this.bare < PATIENCE || (this.bare - PATIENCE) % (PATIENCE / 2)) return null;
    if (this.bare === PATIENCE && parts.length) return `Stop making parts for now. You have ${parts.length} and none of them is on the robot, so nobody can see yet whether they fit. ${firstStep(parts)} After that come the wheels and their motors, which are bought: catalogue {"section": "motors"}.`;
    return 'You have worked for a long time and there is still no robot on the bench. Call design with {"set": "example"} now: it puts a complete machine there that drives and passes inspection. Do not clear it. Change one thing on it at a time until it is the machine you have in mind, and call submit when it passes inspection.';
  }

  // One answer from the model. What Ollama can't make sense of is told to the model instead of ending everything.
  async answer() {
    const hear = (said) => this.hears(`${said.thinking ?? ''} ${said.content}`.split(/\s+/).length);      // a slow model can think for minutes, and whoever watches should see that it does
    this.itsTurn();
    try {
      const answer = await chat({ model: this.agent.launchModel, messages: this.messages, tools: this.tools, keep_alive: '15m', options: { num_ctx: CONTEXT, num_predict: ANSWER } }, this.abort.signal, hear);
      this.fails = 0;
      if (answer.read) this.scale = Math.max(0.6, Math.min(1.8, answer.read / this.guess()));
      return answer;
    } catch (error) {
      if (!this.alive) return null;
      if (++this.fails > 4 || /not found|not support|memory|requires more/i.test(error.message)) throw error;
      if (/pars|tool call|json|xml|syntax/i.test(error.message)) this.messages.push({ role: 'user', content: `Your last tool call could not be read (${error.message.slice(0, 200)}). Make it again, with plain JSON for the arguments.` });
      else await sleep(1500 * this.fails);
      return null;
    } finally {
      this.moved();
    }
  }

  // The same call with the same outcome over and over: small models get caught in that
  stuck(wanted, text) {
    if (wanted.name === 'wait') return '';
    const now = JSON.stringify([wanted.name, wanted.arguments, text.slice(0, 300)]);
    this.again = now === this.before ? this.again + 1 : 0;
    this.before = now;
    return this.again ? `\n\nThis is the same call with the same outcome as before (${this.again + 1} times now). Do something else: read the manual topic for it, look at what is on your bench with design, or change another thing first.` : '';
  }

  // ---- room

  guess() {
    this.fixed ??= JSON.stringify(this.tools).length / PER_TOKEN;
    return this.messages.reduce((sum, m) => sum + sizeOf(m), this.fixed);
  }

  // When it gets tight, old pictures and long old answers go first, then whole messages. Never the brief, never a tool's
  // answer without its question, and what stands on the bench is told again afterwards.
  makeRoom() {
    const full = () => this.guess() * (this.scale ?? 1), room = CONTEXT - ANSWER;
    if (full() < room) return;
    const enough = room * 0.65;                                 // a good piece at once, because Ollama has to read everything after a change again
    const old = this.messages.slice(1, -RECENT);
    for (const m of old) if (m.images) { delete m.images; m.content += '\n(The picture has been put away.)'; }
    for (const m of old) {
      if (full() < enough) return;
      if (m.role === 'tool' && m.content.length > 700) m.content = `${m.content.slice(0, 500)}\n(The rest of this old answer has been put away.)`;
      for (const { function: f } of m.tool_calls ?? []) if (JSON.stringify(f.arguments).length > 900) f.arguments = { note: 'a long call, put away; design {} shows what is on your bench now' };
    }
    let from = 1;
    while (full() > enough && this.messages.length > RECENT + 2) { this.messages.splice(from, 1); }
    while (this.messages[from]?.role === 'tool') this.messages.splice(from, 1);
    const parts = Object.keys(this.agent.design?.parts ?? {});
    this.messages.splice(from, 0, { role: 'user', content: `(Earlier messages have been put away to make room.${parts.length ? ` Parts you have made so far: ${listed(parts, 40)}.` : ''} This is where you stand.)\n\n${standing(this.agent, this.app)}` });
  }

  stop() {
    super.stop();
    this.abort?.abort();
    // the graphics card is given back, unless somebody else here is using the same model
    const model = this.agent.launchModel;
    if (!this.app.agents.some((a) => a !== this.agent && a.driver?.alive && a.launchModel === model)) ask('/api/generate', { model, keep_alive: 0 }, AbortSignal.timeout(4000)).catch(() => {});
  }
}

const sizeOf = (m) => ((m.content?.length ?? 0) + (m.thinking?.length ?? 0) + (m.tool_calls ? JSON.stringify(m.tool_calls).length : 0)) / PER_TOKEN + (m.images?.length ?? 0) * PICTURE + 8;

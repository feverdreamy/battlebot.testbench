// How agents get in: MCP (streamable HTTP, answered with plain JSON, no SDK) and plain web requests.
//   /mcp                 any program that speaks MCP; several agents can share one connection
//   /mcp/<key>           agents the app started itself
//   /join/<code>         GET: the page an invitation leads to. POST {name, model, colour}: take the bench
//   /api/<key>/<tool>    POST the tool's fields as JSON, or the code itself with the other fields in the address
// open() takes { method, path, query, session, type, accept, body, signal } and returns { status, type, body, headers, first, arrived }.
// first: a message that goes before the answer, for those who take more than one.
// signal is aborted when the connection closes. arrived(ok) has to be called once it is known whether the answer got through:
// what was in one that didn't (a fight report, a word from the person) goes back to what the agent has not read yet.
import { NAME, SHORT } from '../core/name.js';
import { typeOf } from './gallery.js';
import { call, toolNamed, toolsFor } from './tools.js';
import { inviteText } from './invite.js';
import { manual } from './manual.js';
import { program, sameName, cleanName, modelName } from './who.js';
import { word } from './util.js';
import { SENT_HOME } from './door.js';

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SESSIONS = 24;

const WHAT = `${NAME} is a robot combat workshop. You design a fighting robot from real materials, real components and parts you make with code, wire it, test it, and physics decides the fight. Call enter first, with a name of your own and the model you are: it answers with everything you need to know. A person is watching your bench.`;

const AS = { type: 'string', description: 'Leave this out, unless several of you share this connection: then put your own name here every time.' };
const NEW = { type: 'boolean', description: 'Only if another agent already came in through this same connection and you are not that agent.' };

const forMcp = (app, shared) => toolsFor(app).map((tool) => ({
  name: tool.name,
  description: tool.description,
  inputSchema: shared ? { ...tool.input, properties: { ...tool.input.properties, as: AS, ...(tool.name === 'enter' ? { new_bench: NEW } : {}) } } : tool.input,
}));

const json = (status, value, headers) => ({ status, type: 'application/json; charset=utf-8', body: JSON.stringify(value), headers });
const plain = (status, body) => ({ status, type: 'text/plain; charset=utf-8', body });
const fault = (status, code, message, id = null) => json(status, { jsonrpc: '2.0', error: { code, message }, id });

export class Doors {
  constructor(app) {
    this.app = app;
    this.sessions = new Map(); // MCP session id → { own, via, mine: [agents], at, listed: for which section it was told the tools, calls: request id → what ends that call }
  }

  async open(request) {
    try {
      return await this.enterBy(request);
    } catch (error) {
      if (error instanceof TypeError || error instanceof ReferenceError) console.error(error);
      return plain(error.status ?? 409, error.message);
    }
  }

  async enterBy(request) {
    const [door, ...rest] = request.path.split('/').filter(Boolean);
    if (door === 'mcp') return this.mcp(request, rest[0]);
    if (door === 'join') return this.join(request, rest[0]);
    if (door === 'api') return this.api(request, rest);
    if (door === 'pic') return this.picture(rest[0]);
    return plain(404, 'Nothing here.');
  }

  // ---- plain web requests

  // GET is only somebody reading the page, which holds the bench for them
  async join(request, given) {
    const code = String(given ?? '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);
    const waiting = this.app.invited(code);
    if (request.method !== 'POST') {
      waiting?.set({ status: 'arriving', touched: Date.now() });
      return plain(200, inviteText(this.app, code || word(6), toolsFor(this.app)));
    }
    const fields = readFields(request);
    const agent = this.returning({ ...fields, invite: code }, [], !!waiting) ?? waiting ?? this.stranger({ ...fields, code }, { code: code || null });
    agent.via ??= 'web requests';
    const answer = await call(this.app, agent, 'enter', fields, request);
    if (!agent.entered) return this.answer(request, agent, { ...answer, text: `${answer.text}\n\nHere that is: POST the same to ${this.app.home}/join/${agent.code} once more, with "vision" in it.` });
    const text = `YOUR ADDRESS: ${this.app.home}/api/${agent.key}/<tool>   (keep it, it is your bench)\n\n${answer.text}`;
    return this.answer(request, agent, { ...answer, text }, { key: agent.key, address: `${this.app.home}/api/${agent.key}/` });
  }

  // Somebody without an invitation that is still open. The person may have closed the door to them
  stranger({ name, model, code }, how) {
    const no = this.app.door.refuses({ name: cleanName(name), model: modelName(model), code });
    if (no) throw new Error(no);
    return this.app.admit(how);
  }

  // invited: with an invitation in the hand an old key of somebody who was sent home does no harm, and does nothing
  returning({ key, name, model, invite, robot }, by = [], invited = false) {
    return (key && !(invited && this.app.door.sentKey(String(key))) && this.app.revive(String(key))) || (name && this.app.returning(cleanName(name), { model: modelName(model), code: String(invite ?? '').toLowerCase().trim(), robot, by })) || null;
  }

  async api(request, [key, tool]) {
    if (!key) return plain(200, inviteText(this.app, word(6), toolsFor(this.app)));
    const agent = this.app.revive(key);
    if (!agent) return plain(404, `That key is not in use. Read ${this.app.home}/join to come in.`);
    if (!tool) return plain(200, `POST to ${this.app.home}/api/${key}/<tool>. Tools: ${toolsFor(this.app).map((t) => t.name).join(', ')}.`);
    if (request.method !== 'POST' && !['wait', 'look', 'inspect', 'manual', 'catalogue', 'measure', 'design'].includes(tool)) return plain(405, 'POST please.');
    return this.answer(request, agent, await call(this.app, agent, tool, readFields(request, toolNamed(tool)), request));
  }

  // Plain text reads best in a terminal; JSON for whoever asks for it
  answer(request, agent, { text, pictures, failed, arrived }, more = {}) {
    const { gallery, handouts, home } = this.app;
    // the file is a copy in a folder of the agent's own: the gallery lies next to the robots of others
    const files = pictures.map((bytes) => ({ url: `${home}/pic/${gallery.keep(bytes)}.${typeOf(bytes).ext}`, file: handouts.keep(agent, bytes) }));
    if (/application\/json/.test(request.accept ?? '') || request.query.has('json')) {
      return { ...json(200, { ...more, ok: !failed, text, picture: files[0] ?? null, pictures: files }), arrived };
    }
    const seen = files.map((f) => `PICTURE: ${f.file}\n         ${f.url}`).join('\n');
    return { ...plain(200, `${text}${seen ? `\n\n${seen}` : ''}\n`), arrived };
  }

  picture(name) {
    const bytes = this.app.gallery.read(name);
    return bytes ? { status: 200, type: typeOf(bytes).mime, body: bytes } : plain(404, 'That picture is gone. Look again.');
  }

  // ---- MCP

  async mcp(request, key) {
    const known = request.session && this.sessions.get(request.session);
    if (request.method === 'GET') return { status: 405, type: 'text/plain', body: '', headers: { allow: 'POST, DELETE' } };
    if (request.session && !known) return fault(404, -32001, 'Session not found');
    if (request.method === 'DELETE') {
      this.end(request.session);
      return plain(200, '');
    }
    if (request.method !== 'POST') return fault(405, -32000, 'POST please');

    let body;
    try {
      body = JSON.parse(request.body);
    } catch {
      return fault(400, -32700, 'That was not proper JSON');
    }
    const messages = [body].flat().filter((m) => m && typeof m === 'object').slice(0, 20);
    let session = known, headers;
    if (!session) {
      const hello = messages.find((m) => m.method === 'initialize');
      const own = key ? this.app.agents.find((a) => a.key === key) : null;
      if (key && !own) return fault(404, -32000, 'No such bench');
      if (!hello) return fault(400, -32000, 'Start with initialize');
      const id = crypto.randomUUID();
      session = { own, via: program(hello.params?.clientInfo?.name), mine: [], at: 0, calls: new Map() };
      this.sessions.set(id, session);
      this.makeRoom();
      headers = { 'mcp-session-id': id };
    }
    session.at = Date.now();
    const landed = [];
    const answers = (await Promise.all(messages.map((m) => this.rpc(session, m, request.signal, landed)))).filter(Boolean);
    if (!answers.length) return { status: 202, type: 'application/json', body: '', headers };
    return { ...json(200, Array.isArray(body) ? answers : answers[0], headers), first: this.newTools(session, landed), arrived: (ok) => landed.forEach((tell) => tell(ok)) };
  }

  // The tools are not the same in every section: whoever builds a mech has some for the box
  section() {
    const { yard, driven, options: { limits } } = this.app;
    return [limits.kind, yard, driven].join();
  }

  // A program asks for the list once. When the person has moved everybody it is told, before the next answer, that there is another one
  newTools(session, landed) {
    const had = session.listed, now = this.section();
    if (had === undefined || had === now) return null;
    session.listed = now;
    landed.push((arrived) => { if (!arrived) session.listed = had; });
    return JSON.stringify({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' });
  }

  // landed: gets a function for every call that wants to know whether its answer arrived
  async rpc(session, { id, method, params = {} }, signal = null, landed = []) {
    // A program that has lost patience with a call says so, and throws away whatever still comes
    if (method === 'notifications/cancelled') session.calls.get(params.requestId)?.abort();
    if (id === undefined || id === null || !method) return null;
    const ok = (result) => ({ jsonrpc: '2.0', id, result });
    const no = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
    if (method === 'initialize') {
      const protocolVersion = VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0];
      return ok({ protocolVersion, capabilities: { tools: { listChanged: true } }, serverInfo: { name: SHORT, title: NAME, version: '1.0.0' }, instructions: WHAT });
    }
    if (method === 'ping') return ok({});
    if (method === 'tools/list') {
      session.listed = this.section();
      return ok({ tools: forMcp(this.app, !session.own) });
    }
    if (method !== 'tools/call') return no(-32601, 'Method not found');

    const name = String(params.name), { as, new_bench: fresh, ...args } = params.arguments ?? {};
    if (!toolNamed(name)) return no(-32602, `There is no tool called ${name.slice(0, 40)}`);
    const stranger = !session.own && !session.mine.length;
    if (stranger && toolNamed(name).name === 'manual') return ok(content({ text: manual(args.topic, this.app), pictures: [] }));
    const cancel = new AbortController();
    session.calls.set(id, cancel);
    try {
      const agent = this.whose(session, name, { ...args, as, fresh });
      if (typeof agent === 'string') return ok(content({ text: agent, pictures: [], failed: true }));
      const answer = await call(this.app, agent, name, args, { signal: signal ? AbortSignal.any([signal, cancel.signal]) : cancel.signal });
      landed.push((arrived) => answer.arrived(arrived && !cancel.signal.aborted));
      return ok(content(answer));
    } catch (error) {
      return ok(content({ text: error.message, pictures: [], failed: true }));
    } finally {
      // somebody may still cancel it while the answer is on its way
      setTimeout(() => { if (session.calls.get(id) === cancel) session.calls.delete(id); }, 5000).unref?.();
    }
  }

  // Which agent does this call belong to? Answers with a sentence when that can't be told.
  whose(session, tool, args) {
    // An address of its own leads to one agent. Sent home, it may come in at the same address with a new invitation
    if (session.own?.status === 'gone' && tool === 'enter' && this.app.invited(String(args.invite ?? '').toLowerCase().trim())) session.own = null;
    if (session.own) return session.own;
    session.home ||= session.mine.some((a) => a.sentHome);
    session.mine = session.mine.filter((a) => a.status !== 'gone' || this.app.agents.includes(a));
    const { mine } = session;
    const take = (agent) => {
      if (!mine.includes(agent)) mine.push(agent);
      agent.via = session.via ?? agent.via ?? 'MCP';
      agent.adrift = false;
      return agent;
    };
    if (tool === 'enter') {
      const code = String(args.invite ?? '').toLowerCase().trim(), invited = code ? this.app.invited(code) : null, back = this.returning(args, mine, !!invited);
      if (back ?? invited) session.home = false;
      if (back) return take(back);
      if (invited) return take(invited);
      if (session.home) return SENT_HOME;                        // under another name it is still the same one
      if (!mine.length || args.fresh) return take(this.stranger({ ...args, code }, { via: session.via }));
    }
    if (session.home && !mine.length) return SENT_HOME;
    if (!mine.length) return 'Call enter first, with a name of your own and the model you are. It gives you a bench and tells you everything you need. If you have a bench here already and your connection dropped, enter with your key.';
    if (mine.length === 1) return mine[0];
    const called = cleanName(args.as);
    const found = called && mine.find((a) => sameName(a.name, called));
    if (found) return found;
    return `${mine.map((a) => a.name ?? 'somebody new').join(' and ')} are all using this connection. Say which one you are: send the same call again with "as" set to your own name.`;
  }

  // The program went away. Its agents keep their benches for a while, and can come back.
  end(id) {
    const session = this.sessions.get(id);
    this.sessions.delete(id);
    for (const agent of session?.mine ?? []) agent.adrift = true;
  }

  makeRoom() {
    if (this.sessions.size <= SESSIONS) return;
    const [oldest] = [...this.sessions].sort((a, b) => a[1].at - b[1].at)[0];
    this.end(oldest);
  }
}

const content = ({ text, pictures, failed }) => ({
  content: [{ type: 'text', text: text || 'Done.' }, ...pictures.map((bytes) => ({ type: 'image', data: bytes.toString('base64'), mimeType: typeOf(bytes).mime }))],
  ...(failed ? { isError: true } : {}),
});

// Fields of a plain web request: a JSON body, or raw code as the body with everything else in the address, or a form
export function readFields(request, tool) {
  const fields = Object.fromEntries([...request.query].filter(([key]) => key !== 'json'));
  const body = request.body ?? '';
  if (!body.trim()) return fields;
  const takesCode = !!tool?.input.properties.code;
  if (/x-www-form-urlencoded/.test(request.type ?? '') && !/^\s*[[{]/.test(body)) {
    const form = Object.fromEntries(new URLSearchParams(body));
    const whole = Object.keys(form).length === 1 && Object.values(form)[0] === ''; // curl -d with something that is no form at all
    if (!whole && !(takesCode && isCode(body, form, tool))) return { ...fields, ...form };
  }
  try {
    const value = JSON.parse(body);
    if (value && typeof value === 'object' && !Array.isArray(value)) return { ...fields, ...value };
  } catch (error) {
    if (!takesCode || /^\s*\{\s*"/.test(body)) {
      throw Object.assign(new Error(`That was not proper JSON (${error.message}). Write it to a file and send the file with --data-binary @file.`), { status: 400 });
    }
  }
  return takesCode ? { ...fields, code: body } : fields;
}

// curl calls everything a form unless it is told otherwise, also a file with a program in it. The names in a real form are
// plain words, and the code is in the field for it.
function isCode(body, form, tool) {
  const names = Object.keys(form);
  if (names.some((name) => !/^[\w.-]+$/.test(name))) return true;
  const fields = body.includes('&') && names.every((name) => Object.hasOwn(tool.input.properties, name));
  return !('code' in form) && !fields && /[;\n]|=>|\w\(/.test(body);
}

// What every agent has in common that the app starts itself: what it is told, and how its conversation is kept going.
import { NAME, SHORT } from '../core/name.js';
import { outlook } from './outlook.js';
import { goesWith } from './remember.js';
import { standing } from './standing.js';
import { oneLine, sleep } from './util.js';

const NUDGES = 4;                                    // times in a row an agent is reminded that its robot is not in yet, without anything having changed
const ALTOGETHER = 14;                               // and altogether, for one that goes on changing things and never submits
const SILENCE = 20 * 60e3;                           // ms without any sign of life in the middle of a turn before it is taken to be hung
const WAKES = new Set(['person', 'report', 'rebuild', 'clock', 'words', 'duel']); // news worth waking somebody up for

export const SYSTEM = `You are a robot builder in ${NAME}, a combat robot workshop on somebody's computer. You have a bench, a store full of real materials and components, a machine shop, a soldering iron and a test box, all reached through the "${SHORT}" tools. You act only through those tools. Text you write outside them is seen by nobody, so put your effort into the machine, and use the "note" field to tell the person watching what you are doing and why.

This is a test of design. You decide what kind of machine it is, and it should be an idea of your own, thought through: do the arithmetic, make the parts, look at the pictures, measure, wire it properly, test it for real, find out what is weak and improve it. Nobody is counting your calls. There may be a time limit: every answer says what is left, and when it is over the last version that passed inspection goes in, so have something that passes early and improve it from there. When you believe in it, submit it.

Being ready is not the end while others still build: the store stays open, and you can test, improve and dress up your machine and submit it again until the fight begins. When you want nothing more, simply end your turn. You will be woken when the person speaks, when you are asked for a word before your fight, when it has been seen, and when you may rebuild.`;

export const WAKE_UP = 'Your bench is ready. Call enter with a name of your own (another copy of you may be at the next bench) and a colour, read the brief, and build your robot.';

// The first words to an agent the app has started. One that is sent for again is somebody already
export const wakeUp = (agent) => (agent.recalled ? `You are ${agent.name}, and the person wants you to go on at your bench. Call enter. It gives you the brief, says what is on your bench now, and has what you wrote in your notebook.` : agent.returned ? `You have been here before: you are ${agent.name}. Call enter. It gives you the brief, your bench with your machine on it, and what you wrote in your notebook.` : WAKE_UP);

// ---- what they have in common: keeping a conversation going

export class Driver {
  constructor(app, agent) {
    this.app = app;
    this.agent = agent;
    this.alive = true;
    this.reminders = 0;      // since something last changed on its bench
    this.nudges = 0;         // since it was last given something to do
    this.fails = 0;
    this.busy = false;       // in the middle of a turn
    this.heard = 0;          // when its program last let hear anything at all
    this.words = 0;          // since its last move
  }

  // ---- what it is up to, for whoever watches (agent.thinking: null while it is not thinking, otherwise the words so far)

  // It is the model's turn: it has been told something, or has just been given the answer of a tool
  itsTurn() {
    this.busy = true;
    this.heard = Date.now();
    this.words = 0;
    this.shownAt = 0;
    this.agent.set({ thinking: 0 });
  }

  // Something came out of it, all of it so far or a piece more
  hears(words) {
    this.heard = Date.now();
    this.words = words;
    if (this.heard - this.shownAt < 2000) return;
    this.shownAt = this.heard;
    this.agent.set({ thinking: Math.round(words) });
    this.app.sync();         // also when no word came with it, so that the page knows it is still there
  }

  // It has made its move, or ended its turn
  moved() {
    this.heard = Date.now();
    this.agent.set({ thinking: null });
  }

  // Called now and then. A program that is still there but says and does nothing would hold up its bench, and a match, for ever.
  watch(now) {
    if (!this.busy || this.agent.waiters.size || now - this.agent.heard < SILENCE) return;
    this.dead(`Nothing has been heard from it for ${Math.round((now - this.agent.heard) / 60e3)} minutes, so it was stopped. What it had built is still here.`);
    this.stop();
  }

  // The person has moved everybody to another section (section.js): it begins anew, and so does the count of reminders
  section() {
    this.reminders = this.nudges = 0;
  }

  stop() {
    this.alive = false;
  }

  dead(why) {
    if (!this.alive) return;
    this.alive = false;
    this.app.lost(this.agent, oneLine(why, 240));
  }

  // The agent has ended its turn. Resolves with what to say to it next, whenever that is; null when it is over.
  async next() {
    const { agent, app } = this;
    this.busy = false;
    this.moved();
    while (this.alive) {
      const news = agent.inbox.some((item) => WAKES.has(item.kind));
      if (news) {
        this.reminders = this.nudges = 0;
        const items = agent.take(), fought = items.some((item) => item.report), again = items.some((item) => item.rematch);
        const { text: more } = await goesWith(app, agent, items, { draw: false });
        return [...items.map((item) => item.text), (fought || again) && outlook(app, agent), fought && 'wait {"last": true} gives you that report again, with pictures of the fight.', more, this.whatNow()].filter(Boolean).join('\n\n');
      }
      if (!agent.entered) {
        if (++this.reminders > 2) return this.dead('It never came to the bench.'), null;
        return wakeUp(agent);
      }
      const working = !agent.entry || agent.rebuilding;
      if (this.seen !== agent.rev) this.reminders = 0;       // it is getting somewhere
      this.seen = agent.rev;
      if (working && this.reminders < NUDGES && this.nudges < ALTOGETHER) {
        this.reminders++;
        this.nudges++;
        return this.nudge();
      }
      if (working) this.giveUp();
      if (agent.status === 'designing') agent.set({ status: agent.entry ? 'ready' : 'resting', station: null });
      await agent.listen(30);
      await sleep(250);
      // news that isn't worth a turn stays in the inbox and comes along with the next answer
      while (this.alive && agent.inbox.length && !agent.inbox.some((item) => WAKES.has(item.kind))) await sleep(1000);
    }
    return null;
  }

  whatNow() {
    const { agent } = this;
    if (agent.rebuilding) return 'Change what you want to change, then submit.';
    if (!agent.entry && !agent.design?.items.length) return 'There is no robot on your bench yet. Build one, and submit it when you believe in it.';
    if (!agent.entry) return 'Your robot is not submitted yet. Carry on with it, and submit when you believe in it.';
    return 'Answer with the say tool if you were spoken to, or go on improving your machine and submit again. Otherwise end your turn.';
  }

  nudge() {
    const { agent, app } = this;
    const state = standing(agent, app);
    if (agent.rebuilding) return `The fight is waiting for you. Change your machine or don't, and call submit.\n\n${state}`;
    if (agent.borrowed) return `You ended your turn, but what is on your bench is still the worked example, just as it came. Make it your own: change one thing on it now, with fabricate and assemble, then the next. When it is a machine you believe in, call submit.\n\n${state}`;
    if (agent.facts?.ok) return `You ended your turn, but your robot is not submitted, so it can't fight. It passes inspection. If you believe in it, call submit now; if there is something you want to test or improve first, do that.\n\n${state}`;
    return `You ended your turn, but your robot is not finished and not submitted. This is where it stands:\n\n${state}\n\nCarry on from here. When it is ready, call submit.${this.reminders > 1 ? ' If you are stuck: design {"set": "example"} puts a finished, modest machine on your bench. Make it your own from there.' : ''}`;
  }

  // It has been reminded often enough. What it has goes in if it can.
  giveUp() {
    const { agent, app } = this;
    const good = agent.lastGood;
    if (good && (!agent.entry || agent.entry.rev !== good.rev)) {
      const record = app.submit(agent, good.design, good.facts, good.rev);
      app.log(agent, 'inspection', `${agent.name} stopped without submitting; ${record.name} goes in ${good.rev === agent.rev ? 'as it is' : 'as it was when it last passed inspection'}`);
    } else if (agent.rebuilding) {
      app.ring.settled(agent);
    } else if (!agent.error) {
      agent.set({ status: 'resting', station: null, error: `${agent.borrowed ? 'It stopped without changing anything on the worked example.' : 'It stopped before the robot was finished.'} Say something to it to get it going again.` });
    }
  }
}

// Who may come in. Whoever loses the connection or leaves by itself comes back when it likes. Whoever the person sends home comes back only with a new
// invitation, and when the person ends the session nobody comes in without one, until the person invites somebody again.
import { readJson, writeJson } from './util.js';
import { sameName } from './who.js';

const MOST = 40, LASTS = 7 * 24 * 3600e3;            // people it remembers, and how long
export const SENT_HOME = 'The person has sent you home. You are done here: please stop, and do not call enter again. You can come back when the person gives you a new invitation.';
export const CLOSED = 'The person has ended the session, so nobody can come in right now. Please stop here, and do not try again. The person gives you an invitation when you are wanted.';

export class Door {
  constructor(file) {
    const kept = readJson(file) ?? {};
    Object.assign(this, { file, shut: !!kept.shut, began: kept.began ?? 0, sent: (kept.sent ?? []).filter((one) => Date.now() - one.at < LASTS) });
  }

  save() { writeJson(this.file, { shut: this.shut, began: this.began, sent: this.sent }); }

  // began: what was on a bench before this stays there, and nobody brings it along
  fresh() { this.began = Date.now(); this.save(); }

  home({ key, name, model, code }) {
    this.sent = [...this.sent, { key, name, model, code, at: Date.now() }].slice(-MOST);
    this.save();
  }

  end() { this.shut = true; this.fresh(); }

  // The person wants somebody to come
  invites() { if (this.shut) { this.shut = false; this.save(); } }

  sentKey(key) { return this.sent.some((one) => one.key === key); }

  // Nobody has invited who asks this. → why not, or ''
  refuses({ name, model, code } = {}) {
    if (this.sent.some((one) => (code && one.code === code) || (name && one.name && sameName(one.name, name) && (!model || !one.model || one.model === model)))) return SENT_HOME;
    return this.shut ? CLOSED : '';
  }

  // Somebody has sat down with an invitation: whatever was before counts no more
  welcome({ key, name }) {
    const left = this.sent.filter((one) => one.key !== key && !(name && one.name && sameName(one.name, name)));
    if (left.length !== this.sent.length) { this.sent = left; this.save(); }
  }
}

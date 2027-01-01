// Runs one machine on the audio thread. In: { set: {…} }, { park: true } while nobody can hear it.
import { dice } from './dsp.js';
import { machine } from './runs.js';

class KerfRun extends AudioWorkletProcessor {
  constructor({ processorOptions: { name, told } }) {
    super();
    this.run = machine(name, sampleRate, dice(), told); this.told = false; this.gone = false; this.parked = false;
    this.port.onmessage = ({ data }) => {
      if (data.set) { this.run.set(data.set); this.told = false; }
      if (data.park !== undefined) this.parked = data.park;
      if (data.gone) this.gone = true;
    };
  }

  process(_, [[out]]) {
    if (this.gone) return false;
    if (this.parked || !out) return true;
    this.run.fill(out, out.length);
    if (this.run.over && !this.told) { this.told = true; this.port.postMessage('over'); }                  // it has run down
    return true;
  }
}

registerProcessor('kerf-run', KerfRun);

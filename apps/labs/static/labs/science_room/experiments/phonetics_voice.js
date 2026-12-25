// Saitlərin səsi — WebAudio sintezi: mişardişi dalğa (səs telləri + dodaq şüalanması, −6 dB/oktava)
// ardıcıl dörd rezonatordan (F1…F4) keçir. Aşağı keçirən ikinci tərtib süzgəc = bir formant.
import {BW} from "./phonetics_model.js";
const q = (f, i) => 20 * Math.log10(f / BW[i]);                 // WebAudio-da aşağı keçirənin Q-sü dB ilədir
export function buildVoice(ac, out, f0, F) {
    const osc = ac.createOscillator(), lfo = ac.createOscillator(), depth = ac.createGain(), pre = ac.createGain(); osc.type = "sawtooth"; osc.frequency.value = f0; lfo.frequency.value = 5; depth.gain.value = f0 * 0.008; pre.gain.value = 0.1;
    lfo.connect(depth); depth.connect(osc.frequency); osc.connect(pre);
    const filters = F.map((f, i) => { const b = ac.createBiquadFilter(); b.type = "lowpass"; b.frequency.value = f; b.Q.value = q(f, i); return b; });
    let last = pre; for (const b of filters) { last.connect(b); last = b; }
    const lim = ac.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 8; last.connect(lim); lim.connect(out);
    osc.start(); lfo.start();
    return {nodes: [osc, lfo], tune(pitch, G) { const t = ac.currentTime; osc.frequency.setTargetAtTime(pitch, t, 0.03); depth.gain.setTargetAtTime(pitch * 0.008, t, 0.03); filters.forEach((b, i) => { b.frequency.setTargetAtTime(G[i], t, 0.03); b.Q.setTargetAtTime(q(G[i], i), t, 0.03); }); }};
}

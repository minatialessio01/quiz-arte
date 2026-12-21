// Segnali discreti dopo la risposta: un suono pacato (giusta o sbagliata) e, solo per l'errore,
// una vibrazione brevissima. I suoni sono sintetizzati (nessun file da scaricare).

let ctx = null;
// Le scelte di Impostazioni (suoni, vibrazione): si legge l'oggetto vivo state.settings.
let prefs = { sound: true, vibration: true };
export function useSettings(settings) { prefs = settings; }

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    // Su iPhone «ambient» rispetta l'interruttore del silenzioso e non ferma la musica.
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch (e) { /* non supportato */ }
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

/** Una nota morbida: attacco breve, coda che si spegne piano. */
function note(ac, freq, start, { gain = 0.05, decay = 0.5, type = 'sine' } = {}) {
  const osc = ac.createOscillator();
  const g = ac.createGain();
  const lp = ac.createBiquadFilter();
  osc.type = type;
  osc.frequency.value = freq;
  lp.type = 'lowpass';
  lp.frequency.value = 2200;
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(gain, start + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, start + decay);
  osc.connect(lp).connect(g).connect(ac.destination);
  osc.start(start);
  osc.stop(start + decay + 0.05);
}

export function playCorrect() {
  if (prefs.sound === false) return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.01;
  note(ac, 659.25, t, { gain: 0.045, decay: 0.45 });         // mi
  note(ac, 987.77, t + 0.09, { gain: 0.035, decay: 0.6 });   // si, sopra
}

export function playWrong() {
  if (prefs.sound === false) return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.01;
  note(ac, 220, t, { gain: 0.06, decay: 0.38, type: 'triangle' });       // la basso
  note(ac, 207.65, t + 0.12, { gain: 0.05, decay: 0.45, type: 'triangle' }); // un semitono sotto
}

// iPhone non ha navigator.vibrate: Safari (iOS 18) dà un piccolo tocco aptico quando si
// attiva un interruttore <input switch>; lo si usa come ripiego, nascosto.
let hapticLabel = null;
function iosHaptic() {
  if (!hapticLabel) {
    hapticLabel = document.createElement('label');
    hapticLabel.setAttribute('aria-hidden', 'true');
    hapticLabel.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    hapticLabel.appendChild(input);
    document.body.appendChild(hapticLabel);
  }
  hapticLabel.click();
}

export function vibrateWrong() {
  if (prefs.vibration === false) return;
  if (navigator.vibrate) navigator.vibrate(18);
  else iosHaptic();
}

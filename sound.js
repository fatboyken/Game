/* ============================================================
   sound.js — WebAudio 合成音效（无外部素材）+ 静音开关
   ============================================================ */

const SFX = {
  ctx: null,
  master: null,
  muted: localStorage.getItem('jinyong_mute') === '1',

  ensure(){
    if(!this.ctx){
      try{
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.5;
        this.master.connect(this.ctx.destination);
      }catch(e){ return false; }
    }
    if(this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  },

  toggleMute(){
    this.muted = !this.muted;
    localStorage.setItem('jinyong_mute', this.muted ? '1' : '0');
    return this.muted;
  },

  // 基础音：振荡器 + 包络
  tone(freq, dur, type, vol, slideTo, delay){
    if(this.muted || !this.ensure()) return;
    const t = this.ctx.currentTime + (delay || 0);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    if(slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol || 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  },

  // 噪声音（打击/挥空）
  noise(dur, vol, filterFreq, delay){
    if(this.muted || !this.ensure()) return;
    const t = this.ctx.currentTime + (delay || 0);
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for(let i = 0; i < len; i++) data[i] = (Math.random()*2-1) * (1 - i/len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = filterFreq || 1200;
    const g = this.ctx.createGain();
    g.gain.value = vol || 0.2;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t);
  },

  play(name){
    if(this.muted) return;
    switch(name){
      case 'hit':      this.noise(0.08, 0.25, 900); this.tone(160, 0.08, 'square', 0.12, 90); break;
      case 'crit':     this.noise(0.12, 0.3, 1400); this.tone(220, 0.14, 'sawtooth', 0.15, 80); break;
      case 'miss':     this.noise(0.12, 0.12, 2600); break;
      case 'hurt':     this.tone(200, 0.15, 'sawtooth', 0.18, 110); break;
      case 'dodge':    this.noise(0.06, 0.1, 3200); break;
      case 'die':      this.tone(300, 0.5, 'sawtooth', 0.2, 60); this.noise(0.4, 0.15, 400, 0.05); break;
      case 'coin':     this.tone(880, 0.06, 'square', 0.12); this.tone(1320, 0.1, 'square', 0.12, null, 0.06); break;
      case 'drop':     this.tone(660, 0.07, 'triangle', 0.15); this.tone(990, 0.1, 'triangle', 0.15, null, 0.07); break;
      case 'levelup':  [523,659,784,1047].forEach((f,i)=>this.tone(f, 0.12, 'triangle', 0.15, null, i*0.09)); break;
      case 'unlock':   [392,523,659,880].forEach((f,i)=>this.tone(f, 0.14, 'square', 0.1, null, i*0.1)); break;
      case 'ui':       this.tone(500, 0.05, 'sine', 0.1); break;
      case 'meditate': this.tone(330, 0.4, 'sine', 0.12); this.tone(495, 0.5, 'sine', 0.08, null, 0.15); break;
      case 'teleport': this.noise(0.3, 0.15, 1800); this.tone(600, 0.3, 'sine', 0.12, 1400); break;
      case 'boss':     this.tone(90, 0.6, 'sawtooth', 0.25, 50); this.noise(0.5, 0.2, 300, 0.1); break;
      case 'win':      [523,659,784,1047,1319].forEach((f,i)=>this.tone(f, 0.16, 'triangle', 0.15, null, i*0.11)); break;
    }
  }
};

window.SFX = SFX;

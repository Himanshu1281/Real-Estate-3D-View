/** Sea, wind, rain and thunder, synthesised so no recordings are needed. */
export class Ambience {
  private ctx?: AudioContext; private out!: GainNode; private rain!: GainNode; private sea!: GainNode; private wind!: GainNode; private windF!: BiquadFilterNode; private noise!: AudioBuffer
  set(on: boolean) {
    if (on && !this.ctx) this.start()
    if (this.ctx) { if (on) void this.ctx.resume(); this.out.gain.setTargetAtTime(on ? .5 : 0, this.ctx.currentTime, .4) }
  }
  private start() {
    const c = this.ctx = new AudioContext(), len = c.sampleRate * 4; this.out = c.createGain(); this.out.gain.value = 0; this.out.connect(c.destination)
    this.noise = c.createBuffer(1, len, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    const voice = (type: BiquadFilterType, f: number, q: number) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(this.out); s.start(0, Math.random() * 3); return [g, b] as const }
    this.rain = voice('highpass', 1700, .3)[0]; this.sea = voice('lowpass', 420, .4)[0]; [this.wind, this.windF] = voice('bandpass', 320, 1.4)
  }
  update(t: number, rain: number, wind: number, wave: number, outdoors: number) {
    if (!this.ctx) return; const n = this.ctx.currentTime, k = .22 + .78 * outdoors
    this.rain.gain.setTargetAtTime(rain * .34 * k, n, .3); this.sea.gain.setTargetAtTime((.16 + .08 * wave) * (.55 + .45 * Math.sin(t * .7)) * k, n, .3)
    this.wind.gain.setTargetAtTime(Math.min(1, wind / 55) * (.6 + .4 * Math.sin(t * .43)) * k, n, .4); this.windF.frequency.setTargetAtTime(260 + 160 * Math.sin(t * .31), n, .5)
  }
  thunder() {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + .4 + Math.random() * 1.6, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(260, t); f.frequency.exponentialRampToValueAtTime(50, t + 3); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1.6, t + .06); g.gain.exponentialRampToValueAtTime(.001, t + 3.6); s.connect(f).connect(g).connect(this.out); s.start(t); s.stop(t + 3.8)
  }
}

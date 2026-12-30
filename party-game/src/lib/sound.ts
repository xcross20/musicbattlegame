// Optional, short original UI sound effects. No music, recordings or external assets.
let context: AudioContext | undefined
export function unlockEffects() {
  try {
    context ??= new AudioContext()
    if (context.state === 'suspended') void context.resume().catch(() => {})
  } catch { /* Audio is unavailable */ }
}
export function playEffect(kind: 'click' | 'reveal' | 'victory') {
  if (!context || context.state !== 'running') return
  const ctx = context
  const duration = kind === 'victory' ? .38 : kind === 'reveal' ? .20 : .065
  const samples = Math.floor(ctx.sampleRate * duration)
  const buffer = ctx.createBuffer(1, samples, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < samples; i++) data[i] = (Math.random()*2-1) * Math.pow(1-i/samples, 2)
  const source = ctx.createBufferSource()
  source.buffer = buffer
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = kind === 'victory' ? 1400 : kind === 'reveal' ? 500 : 2300
  const volume = ctx.createGain()
  volume.gain.value = .12
  source.connect(filter).connect(volume).connect(ctx.destination)
  source.start()
}

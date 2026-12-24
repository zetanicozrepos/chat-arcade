import type { ThemeCue, ThemeSound } from 'claude-code'

// Each game has its own music and its own effects. The app plays them from these numbers:
// there are no audio files.

type Wave = 'sine' | 'triangle' | 'square' | 'saw' | 'bell'

type Score = {
  /** Held chord, and the wave that plays it. */
  pad: readonly string[]
  padWave: Wave
  /** The filter on the chord opens from the first value to the second and back. */
  open: readonly [number, number]
  bass: string
  /** Beats a second. */
  beat: number
  /** Melody: played in order, one note each `step` seconds. */
  tune: readonly (string | 0)[]
  tuneWave: Wave
  step: number
  /** Notes that ring at random over the rest. */
  bells: readonly string[]
  /** What the place itself sounds like. */
  air: { wave: 'white' | 'pink' | 'brown'; hz: number; to: number; gain: number }
  room: number
}

const SCORES: Record<string, Score> = {
  horizon: {
    pad: ['A2', 'E3', 'B3', 'C4'], padWave: 'saw', open: [260, 1100], bass: 'A1', beat: 1.8,
    tune: ['A4', 'C5', 'E5', 'B4', 'G4', 'E5'], tuneWave: 'triangle', step: 0.28, bells: ['E6', 'B5', 'A5'],
    air: { wave: 'pink', hz: 240, to: 900, gain: 0.1 }, room: 0.6,
  },
  rain: {
    pad: ['F2', 'C3', 'Ab3', 'Eb4'], padWave: 'saw', open: [300, 1500], bass: 'F1', beat: 2,
    tune: ['F4', 'Ab4', 'C5', 'Eb5', 'C5', 'Ab4', 'G4'], tuneWave: 'square', step: 0.25, bells: ['C6', 'G5', 'Eb6'],
    air: { wave: 'white', hz: 3200, to: 5200, gain: 0.09 }, room: 0.45,
  },
  orbit: {
    pad: ['D3', 'A3', 'C#4', 'F#4'], padWave: 'sine', open: [500, 1600], bass: 'D2', beat: 0.8,
    tune: ['D5', 0, 'A5', 'F#5', 0, 'E5'], tuneWave: 'sine', step: 0.36, bells: ['C#6', 'A6', 'E6', 'F#6'],
    air: { wave: 'brown', hz: 180, to: 420, gain: 0.12 }, room: 0.8,
  },
  slash: {
    pad: ['D3', 'G3', 'A3'], padWave: 'triangle', open: [400, 900], bass: 'D2', beat: 1.2,
    tune: ['D5', 'Eb5', 'G5', 'A5', 'G5', 'Eb5'], tuneWave: 'triangle', step: 0.22, bells: ['D6', 'A5', 'Bb5'],
    air: { wave: 'pink', hz: 500, to: 1400, gain: 0.07 }, room: 0.55,
  },
  dunes: {
    pad: ['E3', 'B3', 'D4', 'G4'], padWave: 'triangle', open: [420, 1300], bass: 'E2', beat: 1.4,
    tune: ['E5', 'F#5', 'G5', 'B5', 'D6', 'B5', 'A5'], tuneWave: 'triangle', step: 0.24, bells: ['G5', 'B5', 'E6'],
    air: { wave: 'pink', hz: 420, to: 1700, gain: 0.14 }, room: 0.5,
  },
  swarm: {
    pad: ['C2', 'G2', 'Eb3', 'Bb3'], padWave: 'saw', open: [240, 1300], bass: 'C1', beat: 2.2,
    tune: ['C4', 'Eb4', 'G4', 'Bb4', 'G4', 'F4', 'Eb4'], tuneWave: 'square', step: 0.22, bells: ['G5', 'C6'],
    air: { wave: 'brown', hz: 160, to: 500, gain: 0.1 }, room: 0.35,
  },
  crystals: {
    pad: ['G3', 'D4', 'F#4', 'A4'], padWave: 'sine', open: [600, 2200], bass: 'G2', beat: 1,
    tune: ['G5', 'B5', 'D6', 'F#6', 'D6'], tuneWave: 'bell', step: 0.2, bells: ['A6', 'D6', 'G6', 'B6'],
    air: { wave: 'white', hz: 5200, to: 7600, gain: 0.03 }, room: 0.75,
  },
  serpent: {
    pad: ['B2', 'F#3', 'A3', 'C#4'], padWave: 'triangle', open: [220, 800], bass: 'B1', beat: 0.7,
    tune: ['B4', 'D5', 'F#5', 'E5', 'C#5'], tuneWave: 'sine', step: 0.34, bells: ['F#5', 'A5', 'C#6'],
    air: { wave: 'brown', hz: 260, to: 700, gain: 0.2 }, room: 0.7,
  },
  vortex: {
    pad: ['E2', 'B2', 'G3', 'D4'], padWave: 'saw', open: [280, 1900], bass: 'E1', beat: 2.4,
    tune: ['E4', 'G4', 'B4', 'E5', 'D5', 'B4', 'G4', 'A4'], tuneWave: 'saw', step: 0.2, bells: ['B5', 'E6'],
    air: { wave: 'pink', hz: 300, to: 2400, gain: 0.1 }, room: 0.4,
  },
  tower: {
    pad: ['F3', 'C4', 'E4', 'A4'], padWave: 'sine', open: [500, 1500], bass: 'F2', beat: 0.9,
    tune: ['F5', 'A5', 'C6', 'E6', 'C6'], tuneWave: 'triangle', step: 0.3, bells: ['A5', 'E6', 'G6'],
    air: { wave: 'pink', hz: 350, to: 1100, gain: 0.09 }, room: 0.7,
  },
}

const music = (s: Score, loud: number): NonNullable<ThemeSound['ambience']> => ({
  reverb: s.room,
  layers: [
    { wave: s.padWave, notes: s.pad, drone: true, gain: 0.2 * loud, filter: { type: 'lowpass', hz: s.open[0], to: s.open[1] } },
    { wave: 'triangle', notes: [s.bass], drone: true, gain: 0.42 * loud, filter: { type: 'lowpass', hz: 420 }, tremolo: { hz: s.beat, depth: 0.75 } },
    { wave: s.tuneWave, notes: s.tune, step: s.step, scatter: 0.16, attack: 0.012, release: 0.6, gain: 0.17 * loud, pan: -0.3, filter: { type: 'lowpass', hz: 2400 } },
    { wave: 'bell', notes: s.bells, scatter: 0.22, attack: 0.006, release: 1.6, gain: 0.1 * loud, pan: 0.4 },
    { wave: s.air.wave, drone: true, gain: s.air.gain * loud, filter: { type: 'bandpass', hz: s.air.hz, to: s.air.to } },
  ],
})

// What a click on the open background sounds like in each game.
const click = (game: string, s: Score, g: number): ThemeCue => {
  const notes = s.tune.filter((n): n is string => n !== 0)
  if (game === 'horizon' || game === 'swarm') {
    return { reverb: 0.25, layers: [
      { wave: 'saw', notes, glide: -14, release: 0.2, gain: 0.32 * g, filter: { type: 'lowpass', hz: 3600, to: 500 } },
      { wave: 'white', release: 0.09, gain: 0.16 * g, filter: { type: 'highpass', hz: 2600 } },
    ] }
  }
  if (game === 'slash') {
    return { reverb: 0.4, layers: [
      { wave: 'white', attack: 0.02, release: 0.22, gain: 0.34 * g, filter: { type: 'bandpass', hz: 6500, to: 1400 } },
      { wave: 'bell', notes, release: 0.9, gain: 0.2 * g },
    ] }
  }
  if (game === 'tower') {
    return { reverb: 0.3, layers: [
      { wave: 'sine', notes: ['F2'], glide: -7, release: 0.24, gain: 0.6 * g },
      { wave: 'bell', notes, release: 0.8, gain: 0.24 * g },
    ] }
  }
  if (game === 'rain' || game === 'dunes' || game === 'orbit') {
    return { reverb: 0.4, layers: [
      { wave: 'pink', attack: 0.05, release: 0.7, gain: 0.4 * g, filter: { type: 'bandpass', hz: 500, to: 2600 } },
      { wave: 'triangle', notes, glide: 7, release: 0.5, gain: 0.26 * g },
    ] }
  }
  return { reverb: 0.5, layers: [{ wave: 'bell', notes, release: 0.9, gain: 0.34 * g }] }
}

const effects = (game: string, s: Score, g: number): NonNullable<ThemeSound['cues']> => {
  const [a, b, c] = s.bells
  const low = s.pad.at(-1)!
  return {
    send: { reverb: 0.3, layers: [
      { wave: 'triangle', notes: [low, a!], step: 0.07, release: 0.3, gain: 0.3 * g },
      { wave: 'pink', attack: 0.03, release: 0.22, gain: 0.12 * g, filter: { type: 'bandpass', hz: 700, to: 3000 } },
    ] },
    tool: { layers: [{ wave: 'sine', notes: [low], release: 0.12, gain: 0.12 * g }] },
    done: { reverb: 0.55, layers: [{ wave: 'bell', notes: [low, b!, c ?? a!], step: 0.11, release: 1.1, gain: 0.3 * g }] },
    ask: { reverb: 0.4, layers: [{ wave: 'bell', notes: [b!, a!], step: 0.16, release: 0.8, gain: 0.32 * g }] },
    error: { reverb: 0.2, layers: [{ wave: 'triangle', notes: [low, s.pad[0]!], step: 0.14, glide: -2, release: 0.4, gain: 0.32 * g }] },
    compact: { reverb: 0.5, layers: [{ wave: 'pink', attack: 0.2, release: 0.9, gain: 0.22 * g, filter: { type: 'lowpass', hz: 2400, to: 200 } }] },
    click: click(game, s, g),
  }
}

/** The sound of one game, or nothing when both volumes are at zero. Volumes run from 0 to 5. */
export const soundOf = (game: string, musicLevel: number, effectsLevel: number): ThemeSound | undefined => {
  const s = SCORES[game]
  if (s === undefined || (musicLevel <= 0 && effectsLevel <= 0)) return undefined
  return {
    ...(musicLevel > 0 ? { ambience: music(s, musicLevel / 5) } : {}),
    ...(effectsLevel > 0 ? { cues: effects(game, s, effectsLevel / 5) } : {}),
  }
}

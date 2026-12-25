import { type Buffer, abs, atan, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, log, max, min, mix, mod, normalize, picture, pointers, pow, res, shader, shapes, sin, size, smoothstep, sqrt, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Slash: gems leap out of the mist of a moonlit bamboo grove, the mouse is the blade. Spare the dark ones.
// Lengths are heights of the window, x = 0 is its middle, y goes up from 0 to 1.
const TAU = 6.2831853
const SHORE = 0.25
const BIG = 0.073

const sq = (x: number): number => {
  return x * x
}

const ratio = (): number => {
  return size.x / size.y
}

const noise = (a: number, b: number): number => {
  const x = fract(a * 0.1031)
  const y = fract(b * 0.1031)
  const more = x * (y + 33.33) + y * (x + 33.33) + x * (x + 33.33)
  return fract((x + y + more * 2) * (x + more))
}

// From lengths to the -1 to 1 of a shape.
const place = (x: number, y: number): vec2 => {
  return vec2(x / ratio() * 2, y * 2 - 1)
}

// The part of the window that holds the chat, without the sidebar: its middle and its width.
const field = (): vec2 => {
  const mid = composer.z > 0.1 ? (composer.x + composer.z) * 0.5 : 0.5
  const left = clamp(mid * 2 - 1, 0, 0.4)
  return vec2(left * 0.5 * ratio(), (1 - left) * ratio())
}

// How hard it has become: 0 at the start, towards 1 as the score grows.
const hard = (): number => {
  const points = game.at(vec2(0, 0)).x
  return points / (points + 260)
}

// How long the halves of a cut stone are seen: shorter when many fly.
const lasts = (): number => {
  return 1.4 - 0.75 * hard()
}

// ---------------------------------------------------------------- light and colour

// Five nights, one every 50 points: jade, snow, maples, plum blossom, dark gold. The state keeps the mix of now in its row 6.
const paletteOf = (i: number): vec4 => {
  const n = mod(game.at(vec2(1, 0)).x, 5)
  const a = floor(n)
  const b = mod(a + 1, 5)
  const nights = [vec3(0.004, 0.014, 0.017), vec3(0.005, 0.012, 0.026), vec3(0.018, 0.008, 0.01), vec3(0.013, 0.011, 0.019), vec3(0.014, 0.011, 0.006)]
  const hazes = [vec3(0.034, 0.093, 0.087), vec3(0.045, 0.078, 0.135), vec3(0.125, 0.05, 0.036), vec3(0.092, 0.073, 0.112), vec3(0.108, 0.078, 0.031)]
  const moons = [vec3(1, 0.95, 0.84), vec3(0.88, 0.95, 1), vec3(1, 0.8, 0.56), vec3(1, 0.9, 0.93), vec3(1, 0.86, 0.58)]
  const leaves = [vec3(0.055, 0.12, 0.075), vec3(0.12, 0.16, 0.19), vec3(0.15, 0.07, 0.045), vec3(0.1, 0.095, 0.105), vec3(0.14, 0.11, 0.045)]
  const fires = [vec3(1, 0.47, 0.14), vec3(1, 0.5, 0.17), vec3(1, 0.42, 0.11), vec3(1, 0.42, 0.24), vec3(1, 0.5, 0.13)]
  const falls = [vec3(0.16, 0.34, 0.2), vec3(0.75, 0.85, 1), vec3(0.85, 0.09, 0.035), vec3(1, 0.68, 0.79), vec3(0.8, 0.5, 0.12)]
  const glints = [vec3(0.09, 0.26, 0.17), vec3(0.75, 0.85, 1), vec3(0.95, 0.33, 0.05), vec3(1, 0.8, 0.86), vec3(0.95, 0.68, 0.22)]
  const cools = [vec3(0.55, 1, 0.82), vec3(0.6, 0.82, 1), vec3(1, 0.62, 0.36), vec3(1, 0.7, 0.86), vec3(1, 0.8, 0.4)]
  const t = smoothstep(0, 1, fract(n))
  if (i < 0.5) {
    return vec4(mix(nights[a]!, nights[b]!, t), 0)
  }
  if (i < 1.5) {
    return vec4(mix(hazes[a]!, hazes[b]!, t), 0)
  }
  if (i < 2.5) {
    return vec4(mix(moons[a]!, moons[b]!, t), 0)
  }
  if (i < 3.5) {
    return vec4(mix(leaves[a]!, leaves[b]!, t), 0)
  }
  if (i < 4.5) {
    return vec4(mix(fires[a]!, fires[b]!, t), 0)
  }
  if (i < 5.5) {
    return vec4(mix(falls[a]!, falls[b]!, t), 0)
  }
  return vec4(i < 6.5 ? mix(glints[a]!, glints[b]!, t) : mix(cools[a]!, cools[b]!, t), 0)
}

const night = (): vec3 => {
  return vec3(game.at(vec2(0, 6)).rgb)
}

const haze = (): vec3 => {
  return vec3(game.at(vec2(1, 6)).rgb)
}

const pale = (): vec3 => {
  return vec3(game.at(vec2(2, 6)).rgb)
}

const jade = (): vec3 => {
  return vec3(game.at(vec2(3, 6)).rgb)
}

const fire = (): vec3 => {
  return vec3(game.at(vec2(4, 6)).rgb)
}

const cool = (): vec3 => {
  return vec3(game.at(vec2(7, 6)).rgb)
}

// The lanterns sink for a moment after a wrong cut.
const flame = (): number => {
  return 1 - 0.78 * game.at(vec2(1, 0)).z
}

// ---------------------------------------------------------------- the game

// Row 0: 0 points, combo, combo time, best. 1 which night, a wrong cut, the same but softer, a good cut.
//        2 where the eye is, xy, and how long a frame takes.
// Row 1: the last 25 places of the blade: xy, speed, when.
// Rows 2-5: nine stones. 2 place and speed. 3 seed, state (0 waits, 1 flies, 2 cut, 3 missed), age, angle of the cut.
//           4 the plane of the cut in the stone's own space. 5 kind, age when it was cut, size.
// Row 6: colours.
const mouse = (): vec3 => {
  let spot = vec3(0, 0.5, 0)
  for (const q of pointers) {
    if (q.gone <= 0) {
      spot = vec3((q.where.x - 0.5) * ratio(), q.where.y, 1)
    }
  }
  return spot
}

// The screen's right (axis 0) or up (axis 1) as seen from inside a stone. Stones turn slowly, their flat top towards us.
const axisOf = (axis: number, seed: number, kind: number, age: number): vec3 => {
  const drop = step(2.5, kind) * step(kind, 3.5)
  const rough = step(5.5, kind)
  const spin = seed * 1.7 + age * (0.5 + 0.35 * noise(seed, 5)) * (noise(seed, 6) < 0.5 ? -1 : 1) * (1 + rough * 0.4)
  const pitch = mix(0.92 + 0.3 * sin(age * 0.9 + seed), 0.1 + 0.3 * sin(age * 0.8 + seed), max(drop, rough))
  const roll = 0.35 * sin(age * 0.7 + seed * 2.3) + (noise(seed, 7) - 0.5) * 0.9
  const a = vec3(cos(spin), 0, sin(spin))
  const b = vec3(sin(spin) * sin(pitch), cos(pitch), -cos(spin) * sin(pitch))
  return vec3(axis < 0.5 ? a * cos(roll) + b * sin(roll) : b * cos(roll) - a * sin(roll))
}

const bladeOf = (i: number): vec4 => {
  const now = game.at(vec2(0, 1))
  if (i > 0.5) {
    return game.at(vec2(i - 1, 1))
  }
  const m = mouse()
  let to = vec2(m.xy)
  if (m.z < 0.5) {
    // Nobody at the mouse: the blade goes through the nearest stone that has risen, some early and some late. Then it rests a moment.
    const f = field()
    const old = game.at(vec2(1, 1))
    let goal = vec2(f.x + sin(time * 0.7) * f.y * 0.2, 0.52 + 0.12 * cos(time * 0.9))
    if (now.w <= 0) {
      return vec4(goal, 0, time + 0.0001)
    }
    let pull = 5
    let best = game.at(vec2(1, 0)).w < 0.35 ? 9 : 0
    for (let k = 0; k < 9; k++) {
      const g = game.at(vec2(k, 2))
      const s = game.at(vec2(k, 3))
      const d = length(vec2(g.xy - now.xy))
      if (s.y > 0.5 && s.y < 1.5 && game.at(vec2(k, 5)).x < 5.5 && g.y + g.w * 0.15 > 0.44 + 0.2 * noise(s.x, 17) && d < best) {
        best = d
        goal = vec2(g.xy + g.zw * 0.05 + (g.xy - now.xy) / max(d, 0.02) * 0.26)
        pull = 17
      }
    }
    const speed = vec2((now.xy - old.xy) * step(0.00001, old.w) / max(now.w - old.w, 0.004))
    const next = vec2(speed + ((goal - now.xy) * pull * pull - speed * pull * 1.5) * min(dt, 0.03))
    to = vec2(now.xy + next * dt)
  }
  if (now.w <= 0) {
    return vec4(to, 0, time + 0.0001)
  }
  return vec4(to, mix(now.z, length(vec2(to - now.xy)) / max(dt, 0.004), 0.5), time + 0.0001)
}

const stoneOf = (i: number, row: number): vec4 => {
  const g = game.at(vec2(i, 2))
  const s = game.at(vec2(i, 3))
  const k = game.at(vec2(i, 5))
  const age = min(s.z + max(dt, 0.001), 20)
  if (s.y < 0.5 || s.y > 2.5) {
    const seed = mod(s.x + 13 + i, 900) + 1
    const f = field()
    // Of five places it takes the one with the most room.
    let spot = fract(seed * 0.618)
    let widest = s.x < 0.5 ? 9 : 0
    let others = 0
    let darks = 0
    for (let j = 0; j < 9; j++) {
      const state = game.at(vec2(j, 3)).y
      const flies = state > 0.5 && state < 1.5 ? 1 : 0
      others += flies
      darks += flies * step(5.5, game.at(vec2(j, 5)).x)
    }
    for (let c = 0; c < 5; c++) {
      const here = fract(seed * 0.618 + c * 0.2)
      let room = 8
      for (let j = 0; j < 9; j++) {
        const state = game.at(vec2(j, 3)).y
        const o = game.at(vec2(j, 2))
        room = state > 0.5 && state < 2.5 ? min(room, abs(o.x + o.z * 0.3 - f.x + 0.1 * hard() * f.y - (here - 0.5) * f.y * (0.73 - 0.18 * hard()))) : room
      }
      if (room > widest) {
        widest = room
        spot = here
      }
    }
    // The first ones come at once, two of them are on their way when the picture opens. Later one at a time, so that each
    // sees where the others are; it hurries while the air is nearly empty and waits a little longer when there is no room.
    const first = s.x < 0.5 ? i * 0.42 - 0.9 : 0
    const wait = s.x < 0.5 ? max(first, 0) : (0.25 + noise(i, s.x) * (1.5 - hard() * 0.9)) * (others < 1.5 ? 0.35 : others < 2.5 ? 0.7 : 1) + (widest < min(0.21, f.y * 0.15) - 0.07 * hard() ? 1 : 0)
    const turn = s.x < 0.5 || floor(fract(time * 2) * 9) == i
    if (age < wait || !turn || i > 4.5 + hard() * 4.5) {
      return row < 2.5 ? g : row < 3.5 ? vec4(s.x, s.y, age, 0) : game.at(vec2(i, row))
    }
    // Never so many dark ones at once that the bright ones are missing: none before 24 points, then one, two from 260 on.
    const dark = step(noise(seed, 4), 0.08 + hard() * 0.24) * step(0.5, s.x) * step(darks, hard() * 2.4 - 0.2)
    // The more there are, the more they keep to the middle: before the bright moon they would flicker.
    const mid = f.x - 0.1 * hard() * f.y
    const from = mid + (spot - 0.5) * f.y * (0.8 - 0.2 * hard())
    const to = mid + (mix(noise(seed, 2), spot, 0.65) - 0.5) * f.y * (0.66 - 0.16 * hard())
    const early = max(-first, 0) * 0.8
    if (row < 2.5) {
      const over = (to - from) * 0.6
      const up = sqrt(1.5 * (0.72 + noise(seed, 3) * 0.24))
      return vec4(from + over * early, (up - 0.375 * early) * early - 0.12, over, up - 0.75 * early)
    }
    if (row < 3.5) {
      return vec4(seed, 1, early, 0)
    }
    if (row < 4.5) {
      return vec4(0, 0, 0, 9)
    }
    // Of the five colours it takes one that is not in the air, if there is one.
    const rare = noise(seed, 8)
    let kind = floor(rare / 0.94 * 5)
    for (let c = 0; c < 4; c++) {
      let seen = 0
      for (let j = 0; j < 9; j++) {
        const state = game.at(vec2(j, 3)).y
        seen = state > 0.5 && state < 2.5 && game.at(vec2(j, 5)).x == kind ? 1 : seen
      }
      kind = seen > 0.5 ? mod(kind + 1, 5) : kind
    }
    return vec4(dark > 0.5 ? 6 : rare > 0.94 ? 5 : kind, 0, BIG * (0.92 + 0.16 * noise(seed, 9)) * (1 - 0.14 * hard()), 0)
  }
  const pace = dt * (0.8 + hard() * 0.5)
  const moved = vec4(g.x + g.z * pace, g.y + g.w * pace, g.z, g.w - (s.y > 1.5 ? 1.05 : 0.75) * pace)
  if (s.y > 1.5) {
    return row < 2.5 ? moved : row < 3.5 ? (age > (k.x > 5.5 ? 1.4 : lasts()) ? vec4(s.x, 0, 0, 0) : vec4(s.x, 2, age, s.w)) : game.at(vec2(i, row))
  }
  if (moved.y < -0.16 && moved.w < 0) {
    return row < 2.5 ? moved : row < 3.5 ? vec4(s.x, 3, 0, 0) : game.at(vec2(i, row))
  }
  // The stroke is the line between the last two places of the blade.
  const a = game.at(vec2(0, 1))
  const b = game.at(vec2(1, 1))
  const go = vec2(a.xy - b.xy)
  const t = clamp(dot(vec2(g.xy - b.xy), go) / max(dot(go, go), 0.000001), 0, 1)
  const gap = length(vec2(g.xy - b.xy - go * t))
  const spare = step(mouse().z, 0.5) * step(5.5, k.x)
  if (gap < 0.075 && a.z > 0.55 && spare < 0.5 && g.y > 0) {
    const turned = atan(go.y, go.x)
    if (row < 2.5) {
      return vec4(moved.x, moved.y, g.z * 0.5, max(g.w * 0.4, 0.12))
    }
    if (row < 3.5) {
      return vec4(s.x, 2, 0, turned)
    }
    if (row > 4.5) {
      return vec4(k.x, s.z, k.z, 0)
    }
    const n = vec2(-sin(turned), cos(turned))
    return vec4(vec3(axisOf(0, s.x, k.x, s.z) * n.x + axisOf(1, s.x, k.x, s.z) * n.y), clamp(dot(vec2(b.xy - g.xy), n) / k.z, -0.45, 0.45))
  }
  return row < 2.5 ? moved : row < 3.5 ? vec4(s.x, 1, age, 0) : game.at(vec2(i, row))
}

const game: Buffer = buffer({ size: [25, 7], float: 32, filter: 'nearest' }, p => {
  const i = p.cell.x
  const row = p.cell.y
  if (row > 5.5) {
    return paletteOf(i)
  }
  if (row > 1.5) {
    return i < 8.5 ? stoneOf(i, row) : vec4(0, 0, 0, 0)
  }
  if (row > 0.5) {
    return bladeOf(i)
  }
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  if (i > 1.5) {
    const eye = game.at(vec2(2, 0))
    const m = mouse()
    const goal = m.z > 0.5 ? vec2(m.x * 0.02, (m.y - 0.5) * 0.016) : vec2(0.016 * sin(time * 0.21), 0.005 * sin(time * 0.29))
    return vec4(mix(eye.xy, goal, 1 - exp(-dt * 1.3)), eye.z <= 0 ? 0.0167 : mix(eye.z, clamp(dt, 0.004, 0.05), 0.1), 0)
  }
  let points = now.x
  let combo = now.y
  let left = max(now.z - dt, 0)
  let hurt = 0
  let joy = 0
  if (left <= 0) {
    combo = max(combo - dt * 4, 0)
  }
  for (let k = 0; k < 9; k++) {
    const s = game.at(vec2(k, 3))
    const dark = game.at(vec2(k, 5)).x > 5.5
    if (s.z <= 0) {
      if (s.y > 2.5 && !dark) {
        combo = 0
        points = max(points - 1, 0)
      }
      if (s.y > 1.5 && s.y < 2.5) {
        if (dark) {
          hurt = 1
          combo = 0
          points = max(points - 20, 0)
        } else {
          points += 1 + floor(combo / 3)
          combo = min(combo + 1, 10)
          left = 3.2
          joy = 1
        }
      }
    }
  }
  if (i < 0.5) {
    return vec4(min(points, 9999), combo, left, max(now.w, min(points, 9999)))
  }
  const goal = floor(points / 50)
  const which = abs(goal - mood.x) > 1.6 ? goal : mix(mood.x, goal, 1 - exp(-dt * 0.7))
  return vec4(which, max(hurt, mood.y * exp(-dt * 1.5)), mix(mood.z, mood.y, 1 - exp(-dt * 9)), max(joy, mood.w * exp(-dt * 3)))
})

// ---------------------------------------------------------------- made once: twigs, a lantern, numbers, cloth of noise

const line = (x: number, y: number, ax: number, ay: number, bx: number, by: number): number => {
  const ux = bx - ax
  const uy = by - ay
  const t = clamp(((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy), 0, 1)
  return length(vec2(x - ax - ux * t, y - ay - uy * t))
}

// Part of a ring, from one angle to another, in turns.
const arc = (x: number, y: number, r: number, from: number, to: number): number => {
  const a = mod(atan(y, x) / TAU - from, 1)
  if (a <= to - from) {
    return abs(length(vec2(x, y)) - r)
  }
  return min(length(vec2(x - r * cos(from * TAU), y - r * sin(from * TAU))), length(vec2(x - r * cos(to * TAU), y - r * sin(to * TAU))))
}

const glyph = (n: number, x: number, y: number): number => {
  if (n < 0.5) {
    return abs(length(vec2(x, max(abs(y) - 0.2, 0))) - 0.28)
  }
  if (n < 1.5) {
    return min(line(x, y, 0.06, -0.48, 0.06, 0.48), line(x, y, 0.06, 0.48, -0.16, 0.32))
  }
  if (n < 2.5) {
    return min(arc(x, y - 0.21, 0.27, -0.11, 0.46), min(line(x, y, 0.21, 0.04, -0.27, -0.48), line(x, y, -0.27, -0.48, 0.28, -0.48)))
  }
  if (n < 3.5) {
    return min(arc(x, y - 0.24, 0.24, -0.25, 0.42), arc(x, y + 0.22, 0.26, -0.42, 0.25))
  }
  if (n < 4.5) {
    return min(line(x, y, 0.1, 0.48, -0.3, -0.2), min(line(x, y, -0.3, -0.2, 0.32, -0.2), line(x, y, 0.14, 0.1, 0.14, -0.48)))
  }
  if (n < 5.5) {
    return min(arc(x, y + 0.19, 0.29, -0.4, 0.34), min(line(x, y, -0.17, 0.48, 0.24, 0.48), line(x, y, -0.17, 0.48, -0.2, 0.04)))
  }
  if (n < 6.5) {
    return min(abs(length(vec2(x, y + 0.2)) - 0.28), line(x, y, -0.25, -0.08, 0.1, 0.48))
  }
  if (n < 7.5) {
    return min(line(x, y, -0.28, 0.48, 0.28, 0.48), line(x, y, 0.28, 0.48, -0.1, -0.48))
  }
  if (n < 8.5) {
    return min(abs(length(vec2(x, y - 0.26)) - 0.22), abs(length(vec2(x, y + 0.22)) - 0.26))
  }
  return min(abs(length(vec2(x, y - 0.2)) - 0.28), line(x, y, 0.25, 0.08, -0.1, -0.48))
}

// Half the width of a soft edge in a painted tile.
const EDGE = 0.0013

// Soft noise that repeats every (wx, wy) steps.
const tile = (x: number, y: number, wx: number, wy: number): number => {
  const i = floor(x)
  const j = floor(y)
  const u = smoothstep(0, 1, x - i)
  const v = smoothstep(0, 1, y - j)
  const a = noise(mod(i, wx) + 3, mod(j, wy) + 7)
  const b = noise(mod(i + 1, wx) + 3, mod(j, wy) + 7)
  const c = noise(mod(i, wx) + 3, mod(j + 1, wy) + 7)
  const d = noise(mod(i + 1, wx) + 3, mod(j + 1, wy) + 7)
  return mix(mix(a, b, u), mix(c, d, u), v)
}

// Cracks in glass: distance to a net of straight, broken lines. (Lines of equal height on ground made of flat triangles.)
const cracks = (x: number, y: number): number => {
  const i = floor(x)
  const j = floor(y)
  const u = x - i
  const v = y - j
  const b = noise(i + 1, j)
  const c = noise(i, j + 1)
  const near = u + v < 1
  const a = near ? noise(i, j) : noise(i + 1, j + 1)
  const s = near ? u : 1 - u
  const t = near ? v : 1 - v
  const p = near ? b - a : c - a
  const q = near ? c - a : b - a
  return abs(a + p * s + q * t - 0.5) / max(length(vec2(p, q)), 0.2)
}

// Distance to a line from a to b that gets thinner: w0 at the start, w1 at the end. Positive inside.
const twig = (x: number, y: number, ax: number, ay: number, bx: number, by: number, w0: number, w1: number): number => {
  const ux = bx - ax
  const uy = by - ay
  const t = clamp(((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy), 0, 1)
  return mix(w0, w1, t) - length(vec2(x - ax - ux * t, y - ay - uy * t))
}

// A narrow leaf from (ax, ay), turned by an angle, that droops: x how far inside, y its light, z its upper edge.
const leaf = (x: number, y: number, ax: number, ay: number, turned: number, long: number, fat: number, droop: number): vec3 => {
  const u = ((x - ax) * cos(turned) + (y - ay) * sin(turned)) / long
  const v = ((y - ay) * cos(turned) - (x - ax) * sin(turned)) / long + droop * u * u
  const t = clamp(u, 0, 1)
  const wide = fat * sqrt(t) * (1 - t) * (1.9 + t)
  const side = clamp(v / max(wide, 0.0001), -1, 1)
  const fold = mix(0.42, 1, smoothstep(-0.2, 0.2, side)) + 0.2 * exp(-side * side * 60)
  return vec3((wide - abs(v) - abs(u - t)) * long, fold * (0.75 + 0.25 * t), smoothstep(0.35, 0.8, side))
}

const lay = (c: vec4, ink: vec3, cover: number): vec4 => {
  return vec4(mix(c, vec4(ink, 1), cover))
}

// A twig of bamboo with its leaves: moonlight, tone, upper edges, cover.
const bamboo = (x: number, y: number, seed: number): vec4 => {
  let c = vec4(0, 0, 0, 0)
  const bend = 0.1 + 0.16 * noise(seed, 2)
  for (let m = 0; m < 8; m++) {
    const t = (m + 1.4) / 8.6
    const ax = 0.02 + 0.74 * t
    const ay = 0.7 + 0.24 * t - (0.3 + bend) * t * t
    const t0 = (m + 0.4) / 8.6
    const joint = twig(x, y, 0.02 + 0.74 * max(t0, 0), 0.7 + 0.24 * t0 - (0.3 + bend) * t0 * t0, ax, ay, 0.0052 - 0.0026 * t0, 0.0052 - 0.0026 * t)
    c = lay(c, vec3(0.35, 0.5, 0.3), smoothstep(-EDGE, EDGE, joint))
    const flip = mod(m, 2) < 0.5 ? 1 : -1
    const way = 0.1 - t * 0.9 + flip * (0.55 + 0.5 * noise(m, seed)) - 0.35
    const reach = 0.1 + 0.05 * noise(m, seed + 1)
    c = lay(c, vec3(0.3, 0.45, 0.3), smoothstep(-EDGE, EDGE, twig(x, y, ax, ay, ax + cos(way) * reach, ay + sin(way) * reach, 0.0026, 0.0014)))
    for (let k = 0; k < 7; k++) {
      const span = reach * (0.35 + 0.65 * k / 6)
      const other = mod(k, 2) < 0.5 ? 1 : -1
      const r1 = noise(m * 9 + k, seed + 3)
      const r2 = noise(m * 9 + k, seed + 4)
      const turned = way + other * (0.62 - 0.08 * k) * (0.7 + 0.6 * r1) - 0.28
      const long = (0.15 + 0.1 * r2) * (1 - 0.35 * step(r1, 0.2))
      const f = leaf(x, y, ax + cos(way) * span, ay + sin(way) * span, turned, long, 0.052 + 0.02 * r1, 0.05 + 0.14 * r2)
      // A dark line under each leaf parts it from the ones behind.
      c = vec4(c.rgb * (1 - 0.5 * smoothstep(-0.012, 0, f.x)), c.a)
      c = lay(c, vec3(f.y * (0.25 + 0.75 * r1 * r1), 0.45 + 0.55 * r2 * f.y, f.z), smoothstep(-EDGE, EDGE, f.x))
    }
  }
  return c
}

// A leaf of seven fingers, in its own size: how far inside, and its light.
const hand = (x: number, y: number): vec2 => {
  let best = 0.12 - length(vec2(x, y))
  let light = 0.6
  for (let k = 0; k < 7; k++) {
    const n = abs(k - 3)
    const f = leaf(x, y, 0, 0, (k - 3) * 0.66, 1 - 0.07 * n * n, 0.17 - 0.01 * n, 0)
    if (f.x > best) {
      best = f.x
      light = f.y
    }
  }
  return vec2(best, light)
}

// Light below 0.1 is wood, above it leaves.
const maple = (x: number, y: number, seed: number): vec4 => {
  let c = vec4(0, 0, 0, 0)
  for (let m = 0; m < 7; m++) {
    const t0 = m / 7
    const t1 = (m + 1) / 7
    const y0 = 0.72 + 0.1 * t0 - 0.34 * t0 * t0 + 0.03 * noise(m, seed)
    const y1 = 0.72 + 0.1 * t1 - 0.34 * t1 * t1 + 0.03 * noise(m + 1, seed)
    c = lay(c, vec3(0.06, 0.3, 0), smoothstep(-EDGE, EDGE, twig(x, y, 0.01 + 0.8 * t0, y0, 0.01 + 0.8 * t1, y1, 0.0085 - 0.006 * t0, 0.0085 - 0.006 * t1)))
    for (let k = 0; k < 3; k++) {
      const r1 = noise(m * 5 + k, seed + 3)
      const r2 = noise(m * 5 + k, seed + 5)
      const way = (mod(m + k, 2) < 0.5 ? 0.9 : -1.2) + (r1 - 0.5) * 1.2
      const reach = 0.05 + 0.1 * r2
      const cx = clamp(0.01 + 0.8 * t1 + cos(way) * reach, 0.1, 0.88)
      const cy = clamp(y1 + sin(way) * reach, 0.16, 0.9)
      c = lay(c, vec3(0.3, 0.3, 0.2), smoothstep(-EDGE, EDGE, twig(x, y, 0.01 + 0.8 * t1, y1, cx, cy, 0.0024, 0.0016)))
      const turned = way * 0.4 - 1.1 + (r2 - 0.5) * 1.6
      const big = 0.072 + 0.04 * noise(m * 5 + k, seed + 7)
      const px = ((x - cx) * cos(turned) + (y - cy) * sin(turned)) / big
      const py = ((y - cy) * cos(turned) - (x - cx) * sin(turned)) / big / (0.62 + 0.38 * r1)
      const f = hand(px + 0.12, py)
      c = vec4(c.rgb * (1 - 0.45 * smoothstep(-0.012, 0, f.x * big)), c.a)
      c = lay(c, vec3(max(f.y * (0.3 + 0.7 * r2 * r2), 0.22), 0.4 + 0.6 * f.y * r1, noise(m * 5 + k, seed + 9)), smoothstep(-EDGE, EDGE, f.x * big))
    }
  }
  return c
}

// Five round petals: how far inside, light, and how red the heart is.
const flower = (x: number, y: number): vec3 => {
  const r = length(vec2(x, y))
  const a = (fract(atan(y, x) / TAU * 5) - 0.5) * TAU / 5
  const petal = 0.46 - length(vec2(r * cos(a) - 0.54, r * sin(a) * 1.02))
  // Petals lie over each other: a shadow at the seams, a bright round middle.
  const seam = r * sin(TAU / 10 - abs(a))
  const cup = smoothstep(0, 0.22, seam)
  const ray = abs(fract(atan(y, x) / TAU * 13) - 0.5)
  const spokes = smoothstep(0.2, 0.06, ray) * smoothstep(0.5, 0.42, r) * smoothstep(0.1, 0.18, r)
  const dots = smoothstep(0.07, 0.03, length(vec2(r - 0.5, ray * 0.24)))
  const light = (0.42 + 0.34 * smoothstep(0.2, 0.85, r) + 0.24 * cup) * (1 - 0.45 * smoothstep(0.07, 0, seam) * smoothstep(0.2, 0.4, r))
  return vec3(petal, max(light, dots), max(smoothstep(0.3, 0.06, r), spokes * 0.75) * (1 - dots))
}

// Wood below 0.1 again, then blossoms: along the branch, along its twigs, and buds at their ends.
const plum = (x: number, y: number, seed: number): vec4 => {
  let c = vec4(0, 0, 0, 0)
  for (let m = 0; m < 6; m++) {
    const x0 = 0.01 + 0.155 * m
    const y0 = 0.6 + 0.09 * (noise(m, seed) - 0.5) + 0.05 * m - 0.013 * m * m
    const y1 = 0.6 + 0.09 * (noise(m + 1, seed) - 0.5) + 0.05 * (m + 1) - 0.013 * (m + 1) * (m + 1)
    const old = 0.02 - 0.0031 * m
    const d = twig(x, y, x0, y0, x0 + 0.155, y1, old, old - 0.003) + 0.004 * (tile(x * 70, y * 70, 99, 99) - 0.5)
    const top = smoothstep(0.012, 0, d) * step(0, y - mix(y0, y1, (x - x0) / 0.155))
    c = lay(c, vec3(0.015 + 0.03 * tile(x * 40, y * 160, 99, 199) + 0.045 * top, 0.3, 0), smoothstep(-EDGE, EDGE, d))
    const up = mod(m, 2) < 0.5 ? 1 : -1
    const tx = x0 + 0.2 + 0.14 * noise(m, seed + 2)
    const ty = y1 + up * (0.09 + 0.12 * noise(m, seed + 3))
    c = lay(c, vec3(0.04, 0.35, 0), smoothstep(-EDGE, EDGE, twig(x, y, x0 + 0.1, mix(y0, y1, 0.65), tx, ty, 0.0055, 0.002)))
    for (let k = 0; k < 7; k++) {
      const r1 = noise(m * 7 + k, seed + 5)
      const r2 = noise(m * 7 + k, seed + 6)
      const bud = k > 4.5
      const t = k < 1.5 ? 0 : bud ? 0.62 + 0.42 * (k - 5) : k < 3.5 ? 0.42 : 0.86
      const loose = k < 1.5 ? 0.14 : bud ? 0.03 : 0.1
      const cx = clamp(mix(x0 + 0.1, tx, t) + (r1 - 0.5) * loose, 0.06, 0.94)
      const cy = clamp(mix(mix(y0, y1, 0.65), ty, t) + (r2 - 0.5) * loose * 0.8, 0.06, 0.94)
      const big = bud ? 0.012 : 0.028 + 0.028 * r1 * r1
      const turned = r2 * 37
      const px = ((x - cx) * cos(turned) + (y - cy) * sin(turned)) / big
      const py = ((y - cy) * cos(turned) - (x - cx) * sin(turned)) / big / (0.6 + 0.4 * r1)
      const f = flower(px, py)
      const inside = bud ? 1 - length(vec2(px, py)) : f.x
      c = vec4(c.rgb * (1 - 0.4 * smoothstep(-0.01, 0, inside * big)), c.a)
      c = lay(c, bud ? vec3(0.42, 0.6, 0.45) : vec3(max(f.y * (0.62 + 0.38 * r2) * (1 - 0.55 * f.z), 0.26), 0.55 + 0.45 * f.y, 1 - 0.75 * f.z), smoothstep(-EDGE, EDGE, inside * big))
    }
  }
  return c
}

// A paper lantern: light through the paper, tone of what is dark, wet edges, cover.
const lantern = (x: number, y: number): vec4 => {
  const u = (x - 0.5) / 0.3
  const v = (y - 0.52) / 0.33
  let c = vec4(0, 0, 0, 0)
  // The cord, the ring and the tassel.
  c = lay(c, vec3(0, 0.25, 0.3), smoothstep(-0.002, 0.002, 0.004 - abs(x - 0.5)) * step(0.88, y))
  c = lay(c, vec3(0, 0.3, 0.4), smoothstep(-0.002, 0.002, 0.005 - abs(length(vec2(x - 0.5, y - 0.915)) - 0.02)))
  const thread = 0.5 + 0.5 * sin(x * 900)
  c = lay(c, vec3(0.1, 0.35 + 0.4 * thread, 0.1), smoothstep(-0.002, 0.002, 0.015 - 0.05 * max(0.12 - y, 0) - abs(x - 0.5)) * step(y, 0.14) * step(0.03 + 0.012 * tile(x * 160, 1, 999, 9), y))
  const barrel = 1 - pow(pow(abs(u), 2.5) + pow(abs(v), 3), 0.38)
  if (barrel > -0.05) {
    const z = sqrt(max(1 - u * u * 0.98, 0.02))
    // Hoops of bamboo under the paper; they bend with the round body.
    const rib = v * 7.5 + (1 - z) * v * 1.3 + 0.5
    const f = fract(rib) - 0.5
    const hoop = exp(-sq(f * 11))
    const fibre = tile(x * 26, y * 210, 99, 999) * 0.5 + tile(x * 120 + 7, y * 60, 999, 999) * 0.5
    const wick = exp(-(u * u * 1.5 + sq(v + 0.18) * 1.7))
    let glow = (0.16 + 0.84 * wick) * (0.45 + 0.55 * z) * (0.9 + 0.2 * fibre)
    glow = glow * (1 - 0.34 * hoop) * (1 - 0.5 * sq(f) * 1.6 + 0.08 * sin(f * TAU))
    // A brushed ring, as calligraphers draw it.
    const ex = atan(u, z) * 0.95
    const ey = v * 1.1
    const er = length(vec2(ex, ey))
    const turned = fract(atan(ey, ex) / TAU + 0.62)
    const brush = 0.055 + 0.075 * sq(1 - turned) + 0.02 * tile(turned * 30, er * 24, 99, 99)
    const ink = smoothstep(0.02, -0.02, abs(er - 0.46 - 0.03 * turned) - brush) * smoothstep(0, 0.03, turned) * smoothstep(1, 0.9, turned) * (0.72 + 0.28 * tile(turned * 14, er * 70, 99, 999))
    glow = glow * (1 - 0.8 * ink)
    c = lay(c, vec3(glow, 0.35 + 0.3 * z, 0.1 * hoop), smoothstep(-0.006, 0.006, barrel))
  }
  // Black caps, wet.
  const cap = max(abs(u) - 0.42 - 0.05 * step(abs(v), 1), abs(abs(v) - 1.0) - 0.075)
  const shine = exp(-sq((u - 0.2) * 5)) * 0.8 + 0.5 * exp(-sq((abs(v) - 1.055) * 60))
  c = lay(c, vec3(0.05 * exp(-abs(v) * 0.5), 0.16, shine), smoothstep(0.006, -0.006, cap))
  return c
}

// Four small things that fall: a long leaf, a leaf of seven fingers, a petal, a flake.
const crumb = (x: number, y: number, kind: number): vec4 => {
  let f = vec3(0, 0, 0)
  if (kind < 0.5) {
    f = leaf(x, y, 0.06, 0.5, 0, 0.88, 0.1, 0.06)
  } else if (kind < 1.5) {
    const h = hand((x - 0.36) / 0.52, (y - 0.5) / 0.52)
    f = vec3(h.x * 0.52, h.y, 0)
  } else if (kind < 2.5) {
    const px = (x - 0.1) / 0.8
    const wide = 0.42 * pow(clamp(px, 0, 1), 0.62) * pow(1 - pow(clamp(px, 0, 1), 5), 0.5)
    f = vec3(min((wide - abs(y - 0.5)) * 0.8, 0.8 - abs(px - 0.5) * 1.6), 0.6 + 0.4 * px + 0.12 * sin((y - 0.5) * 60) * px, 0)
  } else {
    const lump = smoothstep(1, 0.15, length(vec2(x - 0.5, (y - 0.5) * 1.1)) * 2.2)
    return vec4(vec3(lump, lump, lump), lump)
  }
  return lay(vec4(0, 0, 0, 0), vec3(f.y, 0.5 + 0.5 * f.y, f.z), smoothstep(-EDGE * 2, EDGE * 2, f.x))
}

// Twigs to paint with: three of bamboo, two of maple, one of plum blossom.
const atlas = buffer({ size: [1536, 1024], once: true, filter: 'mipmap' }, p => {
  const col = floor(p.uv.x * 3)
  const x = fract(p.uv.x * 3)
  const y = fract(p.uv.y * 2)
  if (p.uv.y < 0.5) {
    return bamboo(x, y, col + 1)
  }
  return col < 1.5 ? maple(x, y, col + 5) : plum(x, y, 3)
})

// Small things, few enough to be read from shapes that move: a lantern, ten digits as distances to their lines, four things that fall.
const small = buffer({ size: [512, 256], once: true, filter: 'mipmap' }, p => {
  const x = p.uv.x * 2
  const y = p.uv.y
  if (x < 1) {
    return lantern(x, y)
  }
  if (y < 0.75) {
    const col = (x - 1) * 5
    const row = y / 0.375
    return vec4(glyph(floor(col) + 5 * floor(row), (fract(col) - 0.5) * 1.05, (fract(row) - 0.5) * 1.4), 0, 0, 1)
  }
  return crumb(fract(x * 4), y * 4 - 3, floor(x * 4 - 4))
})

// The moon: x from the middle of the window, y, radius. In heights of the window.
const moon = (): vec3 => {
  const wide = clamp((ratio() - 0.7) / 1.08, 0, 1)
  return vec3(0.38 * ratio() * wide, 0.715, 0.12 + 0.07 * wide)
}

// Six lanterns: x and y of the middle, size.
const lamp = (i: number): vec3 => {
  const all = [vec3(-0.205, 0.6, 0.066), vec3(-0.262, 0.425, 0.034), vec3(-0.12, 0.45, 0.024), vec3(0.07, 0.4, 0.015), vec3(0.345, 0.37, 0.032), vec3(0.458, 0.435, 0.046)]
  const me = all[floor(i)]!
  return vec3(me.x * ratio(), me.y, me.z)
}

// Mist (rgb: clouds, wisps, fine) and the face of the moon (a).
const cloth = buffer({ size: [512, 512], once: true, filter: 'mipmap', wrap: 'repeat' }, p => {
  const x = p.uv.x
  const y = p.uv.y
  const warp = tile(x * 4, y * 4, 4, 4) - 0.5
  let cloud = 0
  let wisp = 0
  let fine = 0
  let a = 0.5
  let f = 1
  for (let i = 0; i < 6; i++) {
    cloud += a * tile(x * 4 * f + 11 * i + warp * 0.6, y * 4 * f + warp * 0.5, 4 * f, 4 * f)
    wisp += a * tile(x * 3 * f + 5 * i, y * 11 * f + 3 + warp * 2, 3 * f, 11 * f)
    fine += a * tile(x * 24 * f + 7 * i, y * 24 * f + 9, 24 * f, 24 * f)
    a = a * 0.55
    f = f * 2
  }
  // The real seas of the moon: place, size, how dark.
  const mx = (x - 0.5) / 0.46
  const my = (y - 0.5) / 0.46
  const seas = [vec4(-0.27, 0.53, 0.32, 1), vec4(0.27, 0.46, 0.19, 1), vec4(0.45, 0.15, 0.24, 1), vec4(0.8, 0.29, 0.1, 1), vec4(0.74, -0.1, 0.16, 0.85), vec4(0.52, -0.27, 0.1, 0.8),
    vec4(-0.68, 0.3, 0.27, 0.9), vec4(-0.62, 0.02, 0.24, 0.75), vec4(-0.6, -0.4, 0.12, 0.95), vec4(-0.27, -0.35, 0.19, 0.8), vec4(-0.4, -0.12, 0.17, 0.75), vec4(0.06, 0.22, 0.1, 0.6)]
  let dark = 0
  for (let i = 0; i < 12; i++) {
    const s = seas[i]!
    const d = length(vec2(mx - s.x, my - s.y)) / s.z + (cloud - 0.5) * 0.75 + (fine - 0.5) * 0.5
    dark = 1 - (1 - dark) * (1 - s.w * smoothstep(1.25, 0.75, d) * 0.9)
  }
  // Young craters with their rays, then many small ones.
  let bright = 0
  const pits = [vec3(-0.12, -0.68, 1), vec3(-0.33, 0.17, 0.7), vec3(-0.61, 0.14, 0.5), vec3(-0.7, 0.4, 0.5)]
  for (let i = 0; i < 4; i++) {
    const c = pits[i]!
    const d = length(vec2(mx - c.x, my - c.y))
    const streaks = tile(atan(my - c.y, mx - c.x) / TAU * 17 + 34, 3 + i, 17, 99) * 0.6 + tile(atan(my - c.y, mx - c.x) / TAU * 41 + 82, 9 + i, 41, 99) * 0.4
    bright += c.z * (0.5 * exp(-d * 30) + 0.4 * exp(-d * 3) * smoothstep(0.35, 0.85, streaks))
  }
  let pock = 0
  for (let i = 0; i < 64; i++) {
    const cr = 0.01 + 0.055 * pow(noise(i, 61), 5)
    const q = vec2(mx - (noise(i, 62) * 2 - 1) * 0.9, my - (noise(i, 63) * 1.5 - 1) * 0.9)
    const d = length(q) / cr
    pock += (exp(-sq((d - 1) * 4)) * (q.x + q.y) / cr * 0.09 - 0.05 * smoothstep(1, 0.7, d)) * smoothstep(1.7, 1.3, d)
  }
  const face = (0.86 - 0.5 * dark + 0.12 * (fine - 0.5) + 0.1 * (cloud - 0.5) + 0.3 * bright * (1 - 0.4 * dark) + pock) * (1 - 0.18 * pow(min(length(vec2(mx, my)), 1), 4))
  return vec4(smoothstep(0.2, 0.8, cloud), smoothstep(0.2, 0.8, wisp), smoothstep(0.2, 0.8, fine), clamp(face, 0, 1))
})

// ---------------------------------------------------------------- the forest, painted once

// How a cane stands: x at its foot, how it leans, how it bends at the top.
const stand = (id: number, grid: number, row: number): vec3 => {
  const luck = noise(id, row)
  return vec3((id + 0.18 + luck * 0.64) / grid, (fract(luck * 61.7) - 0.5) * 0.11, (fract(luck * 173.3) - 0.5) * 0.1)
}

const stem = (k: vec3, y: number): number => {
  return k.x + k.y * (y - 0.3) + k.z * y * y
}

// Light of the lanterns on something at (x, y) with a slope.
const warmth = (x: number, y: number, n: vec3): number => {
  let sum = 0
  for (let i = 0; i < 6; i++) {
    const l = lamp(i)
    const to = vec3(l.x - x, l.y - y, 0.07)
    const gap = dot(to, to)
    sum += max(dot(n, to) / sqrt(gap) + 0.15, 0) * l.z * l.z / (gap + l.z * l.z)
  }
  return sum
}

// One cane: moonlight, lantern light, tone, cover. `at` is its middle, `wide` half its width.
const cane = (x: number, y: number, at: number, wide: number, seed: number, soft: number): vec4 => {
  if (abs(x - at) > wide * 1.3 + soft) {
    return vec4(0, 0, 0, 0)
  }
  const seg = y / (wide * 9.5) + seed * 7
  const f = fract(seg)
  const near = (f > 0.5 ? f - 1 : f) * 9.5
  const swell = 0.1 * exp(-near * near * 7)
  const w = wide * (1 + swell - 0.03 * sin(f * 3.1416))
  const u = clamp((x - at) / w, -1, 1)
  const z = sqrt(1 - u * u)
  // The ring at a knot bends with the round cane: up above the eye, down below it.
  const q = near - (y - 0.4) * 0.9 * z
  const ridge = exp(-sq(q * 7)) + 0.6 * exp(-sq((q - 0.42) * 6))
  const groove = exp(-sq((q - 0.2) * 11)) + 0.5 * exp(-sq((q + 0.2) * 9))
  const powder = smoothstep(-2.2, -0.1, q) * step(q, 0)
  const streak = tile(u * 5 + seed * 40, y * 7, 999, 999) * 0.55 + tile(u * 13 + seed * 90, y * 24, 999, 999) * 0.45
  const n = normalize(vec3(u, q > 0 ? 0.25 * ridge : -0.25 * ridge, z + 0.05))
  const m = moon()
  const to = normalize(vec3(m.x - x, (m.y - y) * 0.7, -0.24))
  const rim = max(dot(n, to), 0)
  const mid = normalize(vec3(to + vec3(0, 0, 1)))
  const gloss = pow(max(dot(n, mid), 0), 60) * (0.35 + 0.65 * smoothstep(0.3, 0.7, streak))
  const bright = exp(-length(vec2(m.x - x, m.y - y)) * 1.1)
  const light = (rim * 0.75 + gloss * 0.8 + 0.25 * pow(1 - z, 3)) * (0.35 + 0.9 * bright) * (0.8 + 0.4 * ridge)
  const body = (0.24 + 0.5 * z) * (0.72 + 0.5 * streak) * (1 + 0.7 * powder + 0.5 * ridge) * (1 - 0.6 * groove)
  const cover = smoothstep(w + soft, w - soft, abs(x - at))
  return vec4(vec3(clamp(light * (1 - 0.5 * groove), 0, 1), clamp(warmth(x, y, n) * (0.7 + 0.5 * streak) * (1 - 0.5 * groove) * 2, 0, 1), clamp(body, 0, 1)) * cover, cover)
}

// Few leaves hang before the moon and before the largest lantern.
const clear = (x: number, y: number): number => {
  const m = moon()
  const l = lamp(0)
  return (1 - 0.93 * exp(-sq(length(vec2(x - m.x, y - m.y)) / m.z * 0.78))) * (1 - 0.95 * exp(-sq(length(vec2(x - l.x, y - l.y)) / 0.14)))
}

const onto = (c: vec4, top: vec4): vec4 => {
  return vec4(c * (1 - top.a) + top)
}

// A twig that starts at (0, 0), seen as a tile of the atlas: `flip` -1 grows to the left.
const along = (x: number, y: number, turned: number, big: number, flip: number): vec2 => {
  const c = cos(turned)
  const n = sin(turned)
  return vec2((x * flip * c + y * n) / big + 0.02, (y * c - x * flip * n) / big + 0.7)
}

// Twigs of bamboo fill only a slanting band of their tile.
const touches = (t: vec2): boolean => {
  return t.x > 0.01 && t.x < 0.99 && t.y > max(0.01, 0.6 - 1.05 * t.x) && t.y < 1.03 - 0.35 * t.x
}

// Reads a twig: its place in the tile and its number, below 0 for none. Light, tone and cover as the atlas keeps them.
const spray = (t: vec4, blur: number): vec4 => {
  return vec4(atlas.sample(vec2((mod(t.z, 3) + clamp(t.x, 0.004, 0.996)) / 3, (floor(t.z / 3) + clamp(t.y, 0.004, 0.996)) / 2), blur) * step(0, t.z))
}

// Rows of canes far away. Each row is a little darker than the mist behind it: x and z how dark, y and w how lit, for two depths.
const far = buffer({ scale: 0.5, once: true }, p => {
  const x = (p.uv.x - 0.5) * ratio() * 1.04
  const y = p.uv.y
  const side = moon().x > x ? 0.8 : -0.8
  let out = vec4(0, 0, 0, 0)
  for (let g = 0; g < 2; g++) {
    let d = 0
    let l = 0
    // The five nearest twigs over this spot: place in the tile, number, how dark.
    let t1 = vec4(0, 0, -1, 0)
    let t2 = t1
    let t3 = t1
    let t4 = t1
    let t5 = t1
    for (let r = 0; r < 4; r++) {
      const row = g * 40 + r * 9 + 11
      const grid = 15 - r * 1.3 - g * 4.5
      const wide = 0.0021 + 0.0007 * r + g * 0.0032
      const seen = 0.12 + 0.09 * r + g * 0.36
      const soft = 0.0022 - 0.0003 * r
      const lane = floor(x * grid)
      for (let j = -2; j < 3; j++) {
        const id = lane + j
        const luck = noise(id, row + 3)
        const k = stand(id, grid, row)
        const w = wide * (0.7 + 0.6 * fract(luck * 91.3))
        const at = stem(k, y)
        // A thinner one beside it, without leaves.
        const twigAt = at + (0.3 + 0.4 * fract(luck * 37.1)) / grid - k.y * y * 1.6
        const cover = smoothstep(w + soft, w - soft, abs(x - at)) * step(0.15, luck)
        const twigCover = smoothstep(w * 0.7 + soft, w * 0.7 - soft, abs(x - twigAt)) * 0.8
        const ring = 1 - 0.35 * smoothstep(0.93, 0.99, abs(fract(y / (w * 11) + luck) - 0.5) * 2)
        d = mix(mix(d, seen * 0.9, twigCover), seen * ring, cover)
        l = mix(l, seen * exp(-sq((x - at) / w - side) * 5), cover)
        for (let n = 0; n < 4; n++) {
          const a = noise(id * 5 + n, row + 5)
          const top = 0.44 + 0.17 * n + 0.13 * fract(a * 57.31)
          const root = stem(k, top)
          const t = along(x - root, y - top, 0.45 - 0.7 * fract(a * 211.9), 0.15 + 0.05 * g + 0.02 * r, a < 0.5 ? -1 : 1)
          if (touches(t) && fract(a * 131.7) < smoothstep(0.3, 0.95, top) * 0.9 * (0.4 + 0.6 * clear(root, top))) {
            t5 = t4
            t4 = t3
            t3 = t2
            t2 = t1
            t1 = vec4(t, floor(fract(a * 17.3) * 3), seen)
          }
        }
      }
    }
    for (let i = 0; i < 5; i++) {
      const t = i < 0.5 ? t5 : i < 1.5 ? t4 : i < 2.5 ? t3 : i < 3.5 ? t2 : t1
      const s = spray(t, 2.6 - g * 0.6)
      d = d * (1 - s.a) + s.a * t.w
      l = l * (1 - s.a) + s.r * t.w * 0.7
    }
    // Grass on the bank.
    const tuft = SHORE + 0.012 + g * 0.012 + 0.03 * tile(x * 9 + g * 7, 3, 999, 9) * tile(x * 160, 5 + g, 9999, 9)
    d = mix(d, 0.45 + g * 0.25, smoothstep(tuft + 0.004, tuft - 0.004, y))
    out = vec4(g < 0.5 ? vec4(d, l, 0, 0) : vec4(out.xy, d, l))
  }
  return out
})

// Canes at the edge of the pond: moonlight, lantern light, tone, cover.
const middle = buffer({ once: true }, p => {
  const x = (p.uv.x - 0.5) * ratio() * 1.05
  const y = p.uv.y
  const soft = 1 / res.y
  const glow = exp(-length(vec2(moon().x - x, moon().y - y)) * 1.5)
  const warm = clamp(warmth(x, y, vec3(0, 0, 1)) * 1.6, 0, 1)
  let c = vec4(0, 0, 0, 0)
  let t1 = vec4(0, 0, -1, 0)
  let t2 = t1
  let t3 = t1
  let t4 = t1
  let t5 = t1
  for (let r = 0; r < 2; r++) {
    const row = 91 + r * 13
    const grid = 7.6 - r * 1.4
    const lane = floor(x * grid)
    for (let j = -2; j < 3; j++) {
      const id = lane + j
      const luck = noise(id, row + 3)
      const k = stand(id, grid, row)
      // Fewer in the middle: the view opens there.
      if (luck > 0.2 + 0.5 * exp(-sq((k.x / ratio() - 0.05) * 4.5))) {
        const w = (0.0052 + 0.0028 * r) * (0.75 + 0.5 * fract(luck * 71.3))
        c = onto(c, cane(x, y, stem(k, y), w * (1.08 - 0.22 * y), fract(luck * 191.7), soft))
        for (let n = 0; n < 5; n++) {
          const a = noise(id * 7 + n, row + 6)
          const top = 0.46 + 0.115 * n + 0.09 * fract(a * 57.31)
          const root = stem(k, top)
          const flip = a < 0.5 ? -1 : 1
          const t = along(x - root, y - top, 0.5 - 0.8 * fract(a * 211.9), 0.2 + 0.09 * fract(a * 91.1), flip)
          if (touches(t) && fract(a * 131.7) < smoothstep(0.42, 0.95, top) * clear(root + flip * 0.12, top - 0.04)) {
            t5 = t4
            t4 = t3
            t3 = t2
            t2 = t1
            t1 = vec4(t, floor(fract(a * 17.3) * 3), 0)
          }
        }
      }
    }
  }
  const lod = max(log(512 / (0.245 * res.y)) * 1.4427 + 0.3, 0)
  for (let i = 0; i < 5; i++) {
    const s = spray(i < 0.5 ? t5 : i < 1.5 ? t4 : i < 2.5 ? t3 : i < 3.5 ? t2 : t1, lod)
    c = onto(c, vec4(s.r * (0.2 + 0.8 * glow), warm * s.g, s.g * 0.6, s.a))
  }
  const tuft = SHORE + 0.008 + 0.035 * tile(x * 7 + 3, 3, 999, 9) * tile(x * 130, 5, 9999, 9)
  const grass = smoothstep(tuft + 0.002, tuft - 0.002, y)
  return onto(c, vec4(0.1 * grass * smoothstep(tuft - 0.01, tuft, y), 0, 0.2 * grass, grass))
})

// Height of a wet stone above its middle, 0 outside: k is its place and size.
const boulder = (px: number, py: number, k: vec4, i: number): number => {
  const qx = px / k.z
  const qy = py / k.w
  let rough = 0
  let a = 0.5
  let f = 7
  for (let n = 0; n < 4; n++) {
    rough += a * (tile(px * f + 30 + i * 7 + n * 5, py * f * 1.3 + 40, 9999, 9999) - 0.5)
    a = a * 0.36
    f = f * 2.2
  }
  const r = 1 - pow(pow(abs(qx), 2.3) + pow(abs(qy), 2), 0.9) + rough * 0.5
  return sqrt(max(r, 0)) * k.w * 0.8 + rough * 0.03 * step(0, r)
}

// A plume of pampas grass on a stem that starts at (x0, y0) and bows to one side: silver hair and stem, then cover.
const plume = (x: number, y: number, x0: number, y0: number, high: number, bow: number, seed: number): vec2 => {
  if (abs(x - x0 - bow * high * 0.5) > high * 0.75 || y > y0 + high * 1.1) {
    return vec2(0, 0)
  }
  let px = x0
  let py = y0
  let lean = 1.5708 - bow * 0.12
  let best = 9
  let s = 0
  let v = 0
  for (let n = 0; n < 9; n++) {
    const ax = cos(lean)
    const ay = sin(lean)
    const long = high * 0.125
    const u = clamp(((x - px) * ax + (y - py) * ay) / long, 0, 1)
    const d = length(vec2(x - px - ax * u * long, y - py - ay * u * long))
    if (d < best) {
      best = d
      s = (n + u) / 9
      v = (y - py) * ax - (x - px) * ay
    }
    px += ax * long
    py += ay * long
    lean -= bow * (0.03 + 0.055 * n)
  }
  // Hair on the upper half, longer below the bow; every thread leaves the stem at a small angle.
  const t = (s - 0.45) * 1.82
  const fat = high * 0.066 * smoothstep(0, 0.4, t) * smoothstep(1.02, 0.45, t) * (v * bow > 0 ? 0.7 : 1.3)
  const run = t * high * 0.6 - abs(v) * 3.4 + seed
  const threads = tile(run * 330 + 40, (v > 0 ? 9 : 3) + run * 30, 9999, 9999) * 0.6 + tile(run * 760 + 40, (v > 0 ? 9 : 3) + run * 50, 9999, 9999) * 0.4
  const hair = t < 0 || fat < 0.0001 ? 0 : smoothstep(1, 0.1, best / fat) * (0.12 + 1.1 * threads * threads + 0.25 * smoothstep(0.35, 0, best / fat))
  const stem = smoothstep(0.0017, 0.0004, best) * (1 - 0.5 * s)
  return vec2(max(hair, stem * 0.35), max(min(hair * 1.4, 1), stem))
}

// Thick canes close to us, wet stones and grass: moonlight, lantern light, tone, cover.
const close = buffer({ once: true, filter: 'mipmap' }, p => {
  const x = (p.uv.x - 0.5) * ratio() * 1.08
  const y = p.uv.y
  const soft = 1 / res.y
  const m = moon()
  const glow = exp(-length(vec2(m.x - x, m.y - y)) * 1.5)
  const warm = clamp(warmth(x, y, vec3(0, 0, 1)) * 1.6, 0, 1)
  let c = vec4(0, 0, 0, 0)
  // Place across, lean, half width, seed.
  const all = [vec4(-0.452, 0.05, 0.021, 0.31), vec4(-0.287, -0.03, 0.0165, 0.62), vec4(-0.158, 0.045, 0.0195, 0.17), vec4(0.292, 0.035, 0.0115, 0.83), vec4(0.418, -0.045, 0.0165, 0.45), vec4(0.49, 0.02, 0.023, 0.71)]
  let t1 = vec4(0, 0, -1, 0)
  let t2 = t1
  let t3 = t1
  let t4 = t1
  let t5 = t1
  // A narrow window has room for four of them, and for fewer leaves.
  const room = smoothstep(0.8, 1.3, ratio())
  for (let i = 0; i < 6; i++) {
    const k = all[i]!
    const foot = k.x * ratio() + (room < 0.5 && (i == 2 || i == 4) ? 9 : 0)
    c = onto(c, cane(x, y, foot + k.y * (y - 0.3) + 0.03 * (k.w - 0.5) * y * y, k.z * (1.1 - 0.2 * y), k.w, soft))
    for (let n = 0; n < 7; n++) {
      const a = noise(n, i + 13)
      const top = 0.55 + 0.085 * n + 0.05 * fract(a * 57.31)
      const flip = fract(a * 23.7) < 0.5 ? -1 : 1
      const t = along(x - foot - k.y * (top - 0.3) - 0.03 * (k.w - 0.5) * top * top, y - top, 0.5 - 0.9 * fract(a * 211.9), 0.3 + 0.12 * fract(a * 91.1), flip)
      if (touches(t) && a < smoothstep(0.4, 0.95, top) * clear(foot + flip * 0.16, top - 0.05) * (0.6 + 0.4 * room)) {
        t5 = t4
        t4 = t3
        t3 = t2
        t2 = t1
        t1 = vec4(t, floor(fract(a * 17.3) * 3), 0)
      }
    }
  }
  const lod = max(log(512 / (0.36 * res.y)) * 1.4427 + 0.3, 0)
  for (let i = 0; i < 5; i++) {
    const s = spray(i < 0.5 ? t5 : i < 1.5 ? t4 : i < 2.5 ? t3 : i < 3.5 ? t2 : t1, lod)
    c = onto(c, vec4(s.r * s.r * (0.12 + 0.6 * glow), warm * s.g, s.g * 0.5, s.a))
  }
  // Wet stones: place, size.
  const rocks = [vec4(-0.5, 0.05, 0.2, 0.085), vec4(-0.33, 0.012, 0.13, 0.05), vec4(-0.235, 0.075, 0.055, 0.026), vec4(0.43, 0.02, 0.1, 0.045), vec4(0.53, 0.07, 0.17, 0.085), vec4(0.365, 0.11, 0.045, 0.02), vec4(-0.4, 0.14, 0.05, 0.022)]
  for (let i = 0; i < 7; i++) {
    const k = rocks[i]!
    const px = x - k.x * ratio()
    // Below its waterline, that bends around it, a stone is seen again, upside down and dim.
    const low = k.y - k.w * (0.3 + 0.24 * sqrt(max(1 - sq(px / k.z), 0)))
    const sunk = step(y, low)
    const py = (sunk > 0.5 ? low * 2 - y : y) - k.y
    const z0 = boulder(px, py, k, i)
    if (z0 > 0) {
      const o = 0.0024
      const n = normalize(vec3((z0 - boulder(px + o, py, k, i)) / o, (z0 - boulder(px, py + o, k, i)) / o, 0.95))
      const to = normalize(vec3(m.x - x, m.y - y, -0.1))
      const lit = max(dot(n, to), 0)
      const wet = pow(max(dot(n, normalize(vec3(to + vec3(0, 0, 1)))), 0), 34)
      const moss = smoothstep(0.42, 0.72, tile(x * 26, y * 34, 999, 999) * 0.7 + 0.3 * n.y)
      const grit = 0.75 + 0.5 * tile(x * 190, y * 190, 9999, 9999)
      const dim = 1 - 0.72 * sunk
      const cover = smoothstep(0, 0.012, z0) * (1 - sunk * smoothstep(0, k.w * 0.7, low - y))
      c = onto(c, vec4(vec4(clamp(lit * lit * (0.34 + 0.16 * moss * grit) + wet * 0.34, 0, 1) * dim, clamp(warmth(x, y, n) * 1.7 * grit, 0, 1) * dim, (0.1 + 0.34 * moss * grit + 0.1 * n.z) * dim, 1) * cover))
      c = onto(c, vec4(vec4(0.24, 0.05, 0.2, 0.3) * (exp(-sq((y - low) * 420)) * smoothstep(0, 0.03, z0) * tile(x * 50, 3, 999, 9))))
    }
  }
  // Grass that hangs over, in tufts.
  for (let i = 0; i < 36; i++) {
    const side = mod(i, 2) * 2 - 1
    const tuft = floor(i / 12)
    const gx = side * ((0.47 - 0.075 * tuft) * ratio() + 0.05 * (noise(i, 71) - 0.5))
    const high = (0.1 + 0.1 * noise(i, 72)) * (1 - 0.2 * tuft)
    const way = noise(i, 73) - 0.5
    const f = leaf(x, y, gx, -0.02, 1.5708 - way * 1.1, high, 0.03, way * 1.3)
    c = onto(c, vec4(vec4(f.y * 0.16 * noise(i, 75) + f.z * 0.3 * f.y, clamp(warmth(x, y, vec3(0, 0.3, 1)), 0, 1), 0.26 * f.y, 1) * smoothstep(-0.0012, 0.0012, f.x)))
  }
  // Pampas grass on both banks: foot from the side of the window, height, bow.
  const reeds = [vec4(0.03, 0, 0.36, -1), vec4(0.075, -0.03, 0.29, -0.8), vec4(-0.015, 0.02, 0.44, -0.85), vec4(0.115, -0.04, 0.22, -1.1), vec4(-0.275, -0.05, 0.27, 0.9), vec4(-0.3, -0.04, 0.33, 0.7), vec4(-0.245, -0.06, 0.2, 1.15)]
  for (let i = 0; i < 7; i++) {
    const k = reeds[i]!
    const p = plume(x, y, (k.w < 0 ? 0.5 * ratio() : -0.5 * ratio()) - k.x, k.y, k.z, k.w, i)
    c = onto(c, vec4(p.x * (0.4 + 0.5 * glow), p.x * warm, 0, p.y))
  }
  return c
})

// Branches that hang into the picture when their season comes. Maple: light and cover in x and y; plum blossom in z and w.
const branch = buffer({ once: true }, p => {
  const x = (p.uv.x - 0.5) * ratio()
  let one = vec4(0, 0, 0, 0)
  let two = vec4(0, 0, 0, 0)
  // Where they start, from the side of the window; size, turn. The first three come from the right.
  const all = [vec4(0.02, 1.02, 0.62, 0.02), vec4(0.03, 0.8, 0.5, 0.3), vec4(-0.32, 1.09, 0.46, -0.35), vec4(0.04, 1.03, 0.52, -0.05), vec4(-0.2, 1.1, 0.42, -0.4)]
  for (let i = 0; i < 5; i++) {
    const k = all[i]!
    const flip = i < 2.5 ? -1 : 1
    const px = x + flip * (ratio() * 0.5 + k.x)
    const a = along(px, p.uv.y - k.y, k.w, k.z, flip)
    const b = along(px, p.uv.y - k.y + 0.02, k.w + 0.12, k.z * 1.08, flip)
    one = onto(one, spray(vec4(a, abs(a.x - 0.5) < 0.5 && abs(a.y - 0.5) < 0.5 ? 3 + mod(i, 2) : -1, 0), 0))
    two = onto(two, spray(vec4(b, abs(b.x - 0.5) < 0.5 && abs(b.y - 0.5) < 0.5 ? 5 : -1, 0), 0))
  }
  return vec4(one.r, one.a, two.r, two.a)
})

// ---------------------------------------------------------------- the stones

// A cut stone: a flat face on top (y) and three rings of eight faces around it, traced as real glass.
// Kinds: 0 ruby, 1 emerald, 2 sapphire, 3 amethyst, 4 topaz, 5 diamond, 6 a dark one.
// How far a stone reaches from its axis, in four directions 45 degrees apart. The other four are the same.
const reachOf = (kind: number): vec4 => {
  const all = [vec4(0.94, 1.03, 0.94, 1.03), vec4(1.02, 0.99, 0.72, 0.99), vec4(0.98, 0.98, 0.98, 0.98), vec4(0.64, 0.64, 0.64, 0.64), vec4(0.95, 0.95, 0.95, 0.95), vec4(1, 1, 1, 1), vec4(0.52, 0.64, 0.6, 0.5)]
  return vec4(all[floor(kind)]!)
}

// How high its flat face lies; the amethyst has it below, a dark one has none.
const topOf = (kind: number): number => {
  const all = [0.36, 0.34, 0.33, -0.62, 0.36, 0.33, 3]
  return all[floor(kind)]!
}

// Its rings: sine and cosine of the tilt, part of the reach, height.
const upperOf = (kind: number): vec4 => {
  const all = [vec4(0.659, 0.752, 0.659, 0), vec4(0.745, 0.667, 0.745, 0.013), vec4(0.581, 0.814, 0.581, 0), vec4(0.928, 0.372, 0, 0.42), vec4(0.717, 0.697, 0.717, 0.014), vec4(0.565, 0.825, 0.565, 0), vec4(0.94, 0.342, 0, 0.385)]
  return vec4(all[floor(kind)]!)
}

const middleOf = (kind: number): vec4 => {
  const all = [vec4(0.389, 0.921, 0.257, 0.267), vec4(0.498, -0.867, 0.249, 0.451), vec4(0.352, 0.936, 0.218, 0.262), vec4(0.989, -0.149, 0.989, 0), vec4(0.408, 0.913, 0.294, 0.247), vec4(0.689, 0.725, 0.689, 0), vec4(0.995, 0.1, 0.995, 0)]
  return vec4(all[floor(kind)]!)
}

const lowerOf = (kind: number): vec4 => {
  const all = [vec4(0.69, -0.724, 0.69, 0), vec4(0.808, -0.589, 0.808, 0.012), vec4(0.675, -0.737, 0.675, 0), vec4(0.675, -0.737, 0.54, 0.275), vec4(0.675, -0.737, 0.675, 0.015), vec4(0.66, -0.751, 0.66, 0), vec4(0.9, -0.436, 0, 0.49)]
  return vec4(all[floor(kind)]!)
}

// Cosines (0) and sines (1) of the four directions. The middle ring of most cuts is turned by half a face.
const turnOf = (kind: number, r: number, which: number): vec4 => {
  if (r > 0.5 && r < 1.5 && abs(kind - 2.5) != 1.5) {
    return which < 0.5 ? vec4(0.924, 0.383, -0.383, -0.924) : vec4(0.383, 0.924, 0.924, 0.383)
  }
  return which < 0.5 ? vec4(1, 0.707, 0, -0.707) : vec4(0, 0.707, 1, 0.707)
}

// The normal of a ring from the weights of its faces, those on one side and those across.
const lean = (g: vec4, c: vec4, n: vec4, near: vec4, across: vec4): vec3 => {
  const all = dot(vec4(near + across), vec4(1, 1, 1, 1))
  const more = vec4(near - across)
  return vec3(vec3(g.x * dot(more, c), g.y * all, g.x * dot(more, n)) / all)
}

const most = (a: vec4, b: vec4): number => {
  const c = vec4(max(a, b))
  return max(max(c.x, c.y), max(c.z, c.w))
}

// The nearest way out from a place inside the stone: the face there and how far. Its normal gets shorter near an edge, as wide as `soft`.
const leave = (o: vec3, w: vec3, kind: number, cut: vec4, soft: number): vec4 => {
  const top = topOf(kind)
  const reach = reachOf(kind)
  const one = upperOf(kind)
  const two = middleOf(kind)
  const three = lowerOf(kind)
  // `best` is one over the way: the largest wins, and faces that we go away from fall below 0. `pace`: how straight we meet that face.
  const down = top > 0 ? 1 : -1
  let pace = max(w.y * down, 0.02)
  let best = max(w.y * down / max((top - o.y) * down, 0.0001), 0.01)
  let n = vec3(0, down, 0)
  const v0 = dot(w, cut.xyz)
  const b0 = v0 / max(cut.w - dot(o, cut.xyz), 0.0001)
  if (b0 > best) {
    best = b0
    pace = v0
    n = vec3(cut.xyz)
  }
  for (let r = 0; r < 3; r++) {
    const g = r < 0.5 ? one : r < 1.5 ? two : three
    const c = turnOf(kind, r, 0)
    const d = turnOf(kind, r, 1)
    const a = vec4((c * w.x + d * w.z) * g.x)
    const b = vec4((c * o.x + d * o.z) * g.x)
    const room = vec4(reach * g.z + g.w - g.y * o.y)
    const d1 = vec4(max(room - b, vec4(0.0001, 0.0001, 0.0001, 0.0001)))
    const d2 = vec4(max(room + b, vec4(0.0001, 0.0001, 0.0001, 0.0001)))
    const v1 = vec4(g.y * w.y + a)
    const v2 = vec4(g.y * w.y - a)
    const q1 = vec4(v1 / d1)
    const q2 = vec4(v2 / d2)
    const m = most(q1, q2)
    if (m > 0.01) {
      const v = dot(vec4(step(m, q1)), v1) + dot(vec4(step(m, q2)), v2)
      const k = 1 / (m * soft)
      const f = clamp(0.5 + 0.5 * (m - best) / best * (m > best ? pace : v) * k, 0, 1)
      n = vec3(mix(n, lean(g, c, d, vec4(max(1 - (m - q1) * d1 * k, vec4(0, 0, 0, 0))), vec4(max(1 - (m - q2) * d2 * k, vec4(0, 0, 0, 0)))), f))
      pace = m > best ? v : pace
      best = max(best, m)
    }
  }
  return vec4(n, 1 / best)
}

// The light of the mist as a stone shows it: almost without colour, so that its own stays pure.
const softHaze = (): vec3 => {
  const c = haze()
  return vec3(mix(c, vec3(1, 1, 1) * dot(c, vec3(0.3, 0.5, 0.2)), 0.85))
}

// The night as a stone sees it: moon behind, lanterns at both sides, pale light through leaves, much dark between.
const around = (d: vec3): vec3 => {
  const canes = smoothstep(-0.5, 0.5, sin(d.x * 19 + d.z * 7 + 1.3)) * smoothstep(-0.8, 0.1, sin(d.y * 11 + d.x * 5))
  const open = smoothstep(-0.5, 0.75, d.y * 0.8 + d.x * 0.35) * (0.12 + 0.88 * canes)
  const m = smoothstep(0.9, 0.965, dot(d, vec3(0.45, 0.42, -0.788))) * (0.35 + 0.65 * canes)
  const gold = smoothstep(0.9, 0.975, dot(d, vec3(-0.8, -0.1, -0.592)))
  const low = smoothstep(0.88, 0.97, dot(d, vec3(0.1, -0.72, -0.687)))
  return vec3(softHaze() * (0.1 + 2.2 * open) + pale() * (m * 4 + low * 1.6) + fire() * (gold * 3.4))
}

// What its faces mirror on the outside: the moon and two lanterns, small and sharp.
const mirrored = (d: vec3): vec3 => {
  const m = smoothstep(0.998, 0.999, dot(d, vec3(0.62, 0.6, 0.506))) + smoothstep(0.9987, 0.9994, dot(d, vec3(-0.36, 0.72, 0.593)))
  const l = exp((dot(d, vec3(-0.75, -0.12, 0.65)) - 1) * 600) + exp((dot(d, vec3(0.74, -0.35, 0.574)) - 1) * 600)
  return vec3(haze() * (0.35 + 0.65 * d.y) * 2 + pale() * (m * 26) + fire() * (l * 9))
}

// How a stone drinks light, per length.
const drink = (kind: number): vec3 => {
  const all = [vec3(0.16, 3.1, 2.3), vec3(2.7, 0.24, 1.5), vec3(2.7, 1.25, 0.14), vec3(0.85, 2.5, 0.32), vec3(0.12, 0.72, 2.7), vec3(0.1, 0.07, 0.05)]
  return vec3(all[floor(kind)]!)
}

// Colour of a kind of stone, for its splinters and its glow.
const tintOf = (kind: number): vec3 => {
  const all = [vec3(1, 0.05, 0.1), vec3(0.06, 0.85, 0.3), vec3(0.08, 0.32, 1), vec3(0.6, 0.16, 1), vec3(1, 0.58, 0.08), vec3(0.8, 0.92, 1), vec3(0.75, 0.07, 0.03)]
  return vec3(all[floor(kind)]!)
}

// `keen` 1: light and dark as they are. Less: the same faces with less between them, for a picture that must be calm.
const calmer = (c: vec3, keen: number): vec3 => {
  const y = dot(c, vec3(0.3, 0.6, 0.1)) + 0.0001
  const lit = 2.4 * (1 - exp(-y / 2.4)) / 0.08
  return vec3(c * (0.08 * pow(lit, 0.5 + 0.5 * keen) / y))
}

// A stone seen from the front: q runs a little beyond -1 and 1; r, u: the screen's right and up in the stone's own space.
const stone = (q: vec2, r: vec3, u: vec3, kind: number, cut: vec4, shift: vec3, heat: number, soft: number, keen: number): vec4 => {
  const f = vec3(r.y * u.z - r.z * u.y, r.z * u.x - r.x * u.z, r.x * u.y - r.y * u.x)
  const o = vec3(r * q.x + u * q.y + f * 3 + shift)
  const w = vec3(-f)
  // Where the ray comes in and goes out: again eight faces at a time.
  const top = topOf(kind)
  const reach = reachOf(kind)
  const one = upperOf(kind)
  const two = middleOf(kind)
  const three = lowerOf(kind)
  const slope = w.y + (w.y < 0 ? -0.00001 : 0.00001)
  let tin = -9
  let tout = 19
  let n = vec3(0, 1, 0)
  let fresh = 0
  // How straight the ray goes through the face in front and the one behind.
  let coming = max(abs(w.y), 0.02)
  let leaving = abs(w.y)
  if (top > 0 && w.y < 0) {
    tin = (top - o.y) / slope
  } else if (top < 0 && w.y < 0) {
    tout = (top - o.y) / slope
  } else if (top < 0) {
    tin = (top - o.y) / slope
    n = vec3(0, -1, 0)
  } else {
    tout = (top - o.y) / slope
  }
  for (let r = 0; r < 3; r++) {
    const g = r < 0.5 ? one : r < 1.5 ? two : three
    const c = turnOf(kind, r, 0)
    const d = turnOf(kind, r, 1)
    const a = vec4((c * w.x + d * w.z) * g.x)
    const b = vec4((c * o.x + d * o.z) * g.x)
    const room = vec4(reach * g.z + g.w - g.y * o.y)
    const v1 = vec4(g.y * w.y + a)
    const v2 = vec4(g.y * w.y - a)
    const s1 = vec4(step(0, v1))
    const s2 = vec4(step(0, v2))
    const h1 = vec4((room - b) / (v1 + s1 * 0.00002 - 0.00001))
    const h2 = vec4((room + b) / (v2 + s2 * 0.00002 - 0.00001))
    const i1 = vec4(mix(h1, vec4(-99, -99, -99, -99), s1))
    const i2 = vec4(mix(h2, vec4(-99, -99, -99, -99), s2))
    const m = most(i1, i2)
    const v = max(-dot(vec4(step(m, i1)), v1) - dot(vec4(step(m, i2)), v2), 0.02)
    const f = clamp(0.5 + 0.5 * (m - tin) * (m > tin ? coming : v) / (soft * 1.4), 0, 1)
    if (f > 0) {
      n = vec3(mix(n, lean(g, c, d, vec4(max(1 - (m - i1) * abs(v1) / (soft * 1.4), vec4(0, 0, 0, 0))), vec4(max(1 - (m - i2) * abs(v2) / (soft * 1.4), vec4(0, 0, 0, 0)))), f))
      coming = m > tin ? v : coming
      tin = max(tin, m)
    }
    const o1 = vec4(mix(vec4(-99, -99, -99, -99), -h1, s1))
    const o2 = vec4(mix(vec4(-99, -99, -99, -99), -h2, s2))
    const last = most(o1, o2)
    if (-last < tout) {
      tout = -last
      leaving = dot(vec4(step(last, o1)), v1) + dot(vec4(step(last, o2)), v2)
    }
  }
  const v0 = dot(w, cut.xyz)
  const h0 = (cut.w - dot(o, cut.xyz)) / (v0 + (v0 < 0 ? -0.00001 : 0.00001))
  if (v0 >= 0) {
    if (h0 < tout) {
      tout = h0
      leaving = v0
    }
  } else {
    fresh = clamp(0.5 - 0.5 * (h0 - tin) * v0 / (soft * 1.4), 0, 1)
    n = vec3(mix(n, cut.xyz, fresh))
    tin = max(tin, h0)
  }
  // Two faces that meet leave a shorter normal: there is an edge.
  const edge = clamp((1 - dot(n, n)) * 5, 0, 1)
  let nn = normalize(n)
  // How far inside its outline, in points of the screen.
  const steep = 1 / max(-dot(w, nn), 0.03) + 1 / max(leaving, 0.03) - 1.4
  const inside = (tout - tin) / (steep * soft)
  const cover = clamp(inside + 0.5, 0, 1)
  if (cover <= 0) {
    return vec4(0, 0, 0, 0)
  }
  const glass = kind > 4.5 ? 1 / 2.2 : 1 / 1.72
  const face = max(-dot(w, nn), 0)
  const fres = 0.06 + 0.94 * pow(1 - face, 5)
  // Mirror on the outside.
  const from = vec3(o + w * tin)
  // A fresh face is broken glass: shallow waves run over it from one corner, ever closer and fainter.
  const way0 = vec3(from - vec3(0.5, 0.35, -0.4))
  const far0 = length(way0)
  const wave = sin(far0 * (14 + 5 * far0)) * exp(-far0 * 0.7)
  nn = normalize(vec3(nn + way0 * (fresh * 0.17 * wave / max(far0, 0.05))))
  // Edges shine only where they look at the moon, sharp ones less: a gleam thinner than a point would break into dots.
  const moonward = max(dot(nn, r) * 0.66 + dot(nn, u) * 0.75, 0)
  const crest = moonward * moonward * moonward * dot(n, n)
  if (kind > 5.5) {
    // Black glass, broken: thin cracks with fire behind them.
    const px = from.x * 2.1 + from.z * 1.5 + 40
    const py = from.y * 1.7 - from.z * 1.3 + 40
    const c1 = cracks(px, py)
    const c2 = cracks(px * 2.3 + 9, py * 2.3)
    const turned = vec3(w - nn * (2 * dot(w, nn)))
    const wet = vec3(mirrored(vec3(dot(turned, r), dot(turned, u), dot(turned, f))) * (0.06 - 0.055 * min(edge * 6, 1)) + pale() * (crest * (0.04 + 0.5 * edge)))
    const beat = 0.8 + 0.2 * sin(time * 1.4 + from.y * 5)
    const vein = max(exp(-c1 * 34), 0.55 * exp(-c2 * 26 - c1 * 2.5))
    const embers = vec3(vec3(1, 0.07, 0.02) * (vein * 1.8 + 0.16 * exp(-c1 * 7)) + vec3(1, 0.5, 0.16) * (vein * vein * vein)) * beat
    return vec4(vec3(vec3(0.006, 0.006, 0.008) + wet + embers * (1 + fresh) + vec3(1, 0.16, 0.03) * (fresh * heat * (0.5 + 0.7 * wave))) * cover, cover)
  }
  // Each face is a little round, so a lamp is a small spot that wanders over it.
  const dome = normalize(vec3(nn + from * 0.3))
  const bounced = vec3(w - dome * (2 * dot(w, dome)))
  const shine = vec3(mirrored(vec3(dot(bounced, r), dot(bounced, u), dot(bounced, f))) * (min(fres, 0.35) * (1 - 0.9 * min(edge * 6, 1)) * smoothstep(0.05, 0.3, face) * (1 - fresh)))
  let light = vec3(0, 0, 0)
  // Then into the stone, and around in it.
  const k = 1 - glass * glass * (1 - face * face)
  let d = normalize(vec3(w * glass + nn * (glass * face - sqrt(max(k, 0)))))
  // It starts a point below the surface: at an edge it would leave at once by the next face.
  let at = vec3(from - nn * (soft * 2))
  let through = vec3(1, 1, 1) * ((1 - fres) * smoothstep(0.03, 0.16, face))
  const thirst = drink(kind)
  const rest = vec3(softHaze() * 0.42 + pale() * 0.03)
  const sparkle = step(4.5, kind)
  // Some colour even where it is thin.
  let way = 0.2 + 0.45 * fresh
  let thin = 0
  for (let b = 0; b < 3; b++) {
    const e = leave(at, d, kind, cut, soft * (1.4 - 0.5 * sparkle))
    way += e.w
    thin = b < 0.5 ? smoothstep(soft * 8, soft, e.w) : thin
    at = vec3(at + d * (e.w * 0.9995))
    // An edge would glitter: it gets the light of the whole wood instead.
    const bent = (1 - exp((dot(e.xyz, e.xyz) - 1) * 30)) * smoothstep(0, soft * 6, e.w)
    const now = vec3(through * exp(-thirst * way))
    light = vec3(light + now * bent * rest * (1 - 0.6 * sparkle))
    through = vec3(through * (1 - bent))
    const m = normalize(vec3(-e.xyz))
    const c = max(-dot(d, m), 0)
    const bend = (1 - c * c) / (glass * glass)
    const next = vec3(d + m * (2 * c))
    if (bend < 1) {
      const out = normalize(vec3(d / glass + m * (c / glass - sqrt(1 - bend))))
      const kept = 0.07 + 0.93 * pow(1 - sqrt(1 - bend), 5)
      // The world is near: from one end of a face to the other it changes.
      const wide = normalize(vec3(out + at * 0.42))
      const seen = vec3(around(vec3(dot(wide, r), dot(wide, u), dot(wide, f))) * (1 - kept))
      // A diamond parts the colours, but only here and there.
      const way1 = dot(wide, r) * 17 + dot(wide, u) * 9
      const parted = vec3(1 + sparkle * 0.75 * smoothstep(0.72, 1, sin(way1 * 0.37 + b * 2)) * cos(vec3(0, 2.1, 4.2) + way1))
      light = vec3(light + now * (1 - bent) * seen * parted * (1 + 1.4 * sparkle))
      through = vec3(through * kept)
    }
    d = next
  }
  light = vec3(light + through * exp(-thirst * way) * rest * (0.3 + 1.7 * sq(dot(vec3(d + at * 0.5), u))))
  // A diamond is all light and dark, as long as the picture is calm.
  const bold = sparkle * min(keen * 1.15, 1)
  light = vec3(light * mix(1, dot(light, vec3(0.3, 0.5, 0.2)) * 70 + 0.25, bold))
  // A little light stays in the stone, most on the side away from the moon. Edges and rim have one calm colour, or they would glitter.
  const tint = vec3(exp(-thirst * 0.55))
  const shade = clamp(0.5 - 0.42 * (q.x * 0.55 + q.y * 0.83), 0, 1)
  const plain = vec3(tint * (0.05 + 0.1 * (1 - shade)) + (pale() * 0.5 + tint * 0.6) * (crest * keen))
  const rim = 0.8 * keen * keen * keen * smoothstep(3, 0.5, inside) * smoothstep(0.4, 0.15, tout - tin)
  light = vec3(mix(vec3(light + tint * tint * ((0.012 + 0.09 * shade * shade) * (1 - 0.9 * bold))), plain, max(max(edge * 0.4, thin * 0.3), rim)) + shine)
  // The cut is hot at its border and along the waves of the break.
  const border = length(vec3(from - cut.xyz * cut.w))
  const hot = fresh * heat * (0.1 + 0.9 * border * border + 0.4 * wave * border)
  return vec4(vec3(calmer(light, keen) + (tint * 0.9 + 0.04) * hot) * cover, cover)
}

// ---------------------------------------------------------------- the place, live

// Where we stand: a little aside, after the mouse. The painted depths follow it only sideways, because pictures are
// read much faster while y stays that of the screen.
const eyeAt = (): vec2 => {
  return vec2(game.at(vec2(2, 0)).xy)
}

// How far it is to the middle of the moon.
const toMoon = (x: number, y: number): number => {
  const m = moon()
  return length(vec2(x - m.x, y - m.y))
}

// How much light hangs in the mist, d away from the moon and at a height y.
const glowAt = (d: number, y: number): number => {
  return 0.035 + 1.5 * exp(-d * 3.6) + 0.1 * exp(-max(y - SHORE, 0) * 6)
}

// 1 where something would stand before the moon: there it is black, with no light on our side.
const against = (d: number): number => {
  return smoothstep(1.35, 0.95, d / moon().z)
}

// Wind: a slow lean that grows with height, and trembling leaves.
const wind = (x: number, y: number, much: number): number => {
  return much * y * y * (sin(time * 0.55 + x * 2.3) + 0.5 * sin(time * 0.93 + x * 5.1 + 1)) + much * 0.1 * smoothstep(0.35, 0.8, y) * sin(time * 2.3 + x * 31 + y * 23)
}

const stage = buffer({ float: 16 })

// The sky, the moon and three depths of canes. Alpha says how much sky is seen: the rays start there.
const back = shapes({ count: 4, instances: 1, cover: 0.77, draw: 'strip', into: stage, blend: 'over', clear: true }, (v, i) => {
  return { at: vec2(mod(v, 2) * 2 - 1, v > 1.5 ? 1 : SHORE * 2 - 1.02), a: vec4(haze(), flame()), b: vec4(pale(), 0) }
}, s => {
  const x = (s.uv.x - 0.5) * ratio()
  const y = s.uv.y
  const e = eyeAt().x
  const m = moon()
  const d = toMoon(x, y)
  const glow = glowAt(d, y)
  const moonlight = vec3(s.b.rgb)
  const air = vec3(night() + s.a.rgb * glow)
  const leaves = jade()
  const face = cloth.sample(vec2(0.5 + clamp((x - m.x) / m.z, -1.05, 1.05) * 0.46, 0.5 + clamp((y - m.y) / m.z, -1.05, 1.05) * 0.46)).a
  const disc = smoothstep(m.z + 0.0012, m.z - 0.0012, d)
  let c = vec3(air + moonlight * (0.16 * exp(-max(d - m.z, 0) * 15) + 0.07 * exp(-max(d - m.z, 0) * 5)) * (1 - disc))
  c = vec3(mix(c, vec3(moonlight * moonlight * (0.07 + 1.42 * face * face * (0.3 + 0.7 * face)) + air * 0.25), disc))
  const blown = wind(x, y, 0.0032)
  const f = far.sample(vec2((x - e * 0.25 + blown * 0.4) / ratio() / 1.04 + 0.5, y))
  c = vec3(mix(c, vec3(air * 0.2), f.x * (1 - 0.75 * disc)) + moonlight * (f.y * 0.05 * glow))
  const nearer = far.sample(vec2((x - e * 0.55 + blown * 0.65) / ratio() / 1.04 + 0.5, y))
  c = vec3(mix(c, vec3(air * 0.12), nearer.z * (1 - 0.6 * disc)) + moonlight * (nearer.w * 0.08 * glow))
  const t = middle.sample(vec2((x - e + blown) / ratio() / 1.05 + 0.5, y))
  c = vec3(c * (1 - t.a) + (moonlight * leaves * (t.r * t.r * 4.5) + leaves * (0.22 * t.b)) * (1 - 0.93 * against(d)) + fire() * (t.g * t.g * 0.7 * s.a.w) + air * (0.1 * t.b))
  return vec4(c, (1 - f.x * 0.5) * (1 - nearer.z) * (1 - t.a))
})

// Lanterns swing about a point high above them.
const swingOf = (n: number): number => {
  return 0.035 * sin(time * (0.7 + n * 0.07) + n * 1.9) + 0.012 * sin(time * 1.9 + n)
}

// Lanterns and their cords.
const lamps = shapes({ count: 4, instances: 12, cover: 0.095, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const n = floor(i / 2)
  const cord = i - n * 2
  const l = lamp(n)
  const e = eyeAt()
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const deep = l.z / 0.066
  const swing = swingOf(n)
  const x = cord > 0.5 ? cx * 0.0011 : cx * l.z * 1.064
  const y = cord > 0.5 ? (cy > 0 ? 0.2 : l.z * 1.4 - 0.5) : cy * l.z * 1.52 - 0.5
  return { at: place(l.x + e.x * (0.4 + deep) + x * cos(swing) - y * sin(swing), l.y + e.y * (0.4 + deep) + 0.5 + x * sin(swing) + y * cos(swing)), a: vec4(cx, cy, cord, n), b: vec4(deep, 0, 0, 0) }
}, s => {
  const veil = clamp(1.05 - s.b.x, 0, 0.8) * 0.8
  if (s.a.z > 0.5) {
    return vec4(vec4(night() * 0.5, 1) * (smoothstep(1, 0.4, abs(s.a.x)) * (1 - veil)))
  }
  const beat = (0.94 + 0.06 * sin(time * 1.7 + s.a.w * 2.1)) * flame()
  const t = small.sample(vec2(0.25 + s.a.x * 0.175, 0.5 + s.a.y * 0.5))
  const heat = t.r / max(t.a, 0.01)
  const lit = vec3((fire() * vec3(1, 0.62, 0.34) * (0.55 * heat) + fire() * (0.75 * heat * heat) + vec3(1, 0.72, 0.34) * (0.75 * pow(heat, 6))) * (t.a * beat))
  return vec4(vec3(lit * (1 - veil * 0.5) + night() * t.g * 0.8 + pale() * (t.b * 0.07) + fire() * (t.g * 0.02)), t.a * (1 - veil * 0.5))
})

// The picture so far at a quarter of its size: what the pond mirrors (as a square root), and where the sky is open.
const still = buffer({ size: [480, 256] }, p => {
  const o = vec2(0.25 / res)
  const y = max(p.uv.y, SHORE + 0.004)
  const c = vec4((stage.sample(vec2(p.uv.x - o.x, y - o.y)) + stage.sample(vec2(p.uv.x + o.x, y - o.y)) + stage.sample(vec2(p.uv.x - o.x, y + o.y)) + stage.sample(vec2(p.uv.x + o.x, y + o.y))) * 0.25)
  const m = moon()
  const d = length(vec2((p.uv.x - 0.5) * ratio() - m.x, p.uv.y - m.y))
  const t = close.sample(vec2(((p.uv.x - 0.5) * ratio() - eyeAt().x * 1.9) / ratio() / 1.08 + 0.5, p.uv.y), 2).a
  return vec4(sqrt(vec3(clamp(c.rgb / 1.3, 0, 1))), clamp(c.a, 0, 1) * (1 - 0.8 * t) * exp(-sq(d / m.z) * 1.6))
})

// Light that hangs in the mist. x: shafts through the canes, how much of the moon is seen on the way to its middle.
// y, z, w: the glow of lanterns and stones, as a square root.
const rays = buffer({ scale: 0.15 }, p => {
  const m = moon()
  const here = vec2((p.uv.x - 0.5) * ratio(), p.uv.y)
  const to = vec2(here - m.xy)
  const off = length(to)
  const from = vec2(to * min(m.z * 1.5 / max(off, 0.001), 1))
  let sum = 0
  for (let i = 0; i < 40; i++) {
    const f = (i + 0.5) / 40
    sum += still.sample(vec2(0.5 + (m.x + from.x * f) / ratio(), m.y + from.y * f)).a
  }
  // Finer shafts: gaps between the leaves that we do not see.
  const turned = atan(to.y, to.x) / TAU
  const gaps = cloth.sample(vec2(turned * 3 + 0.013 * sin(time * 0.11), 0.31 + time * 0.002), 0).r * 0.6 + cloth.sample(vec2(turned * 8 - 0.02 * sin(time * 0.07), 0.77), 0).r * 0.4
  const seen = sum / 40
  const shaft = seen * (0.35 + 1.3 * seen) * mix(1, smoothstep(0.3, 0.75, gaps) * 1.9, smoothstep(m.z * 0.6, m.z * 1.8, off))
  const e = eyeAt()
  let glow = vec3(0, 0, 0)
  for (let n = 0; n < 6; n++) {
    const l = lamp(n)
    const deep = l.z / 0.066
    const r = length(vec2(here.x - l.x - e.x * (0.4 + deep) - 0.5 * sin(swingOf(n)), here.y - l.y - e.y * (0.4 + deep))) / l.z
    glow = vec3(glow + fire() * (exp(-r * 0.92) * (0.3 + 0.7 * smoothstep(0.5, 1.5, r)) * (0.08 + 0.12 * deep) * flame()))
  }
  const rest = 1 - 0.85 * calm.sample(p.uv).y
  for (let n = 0; n < 9; n++) {
    const g = game.at(vec2(n, 2))
    const s = game.at(vec2(n, 3))
    const k = game.at(vec2(n, 5))
    const r = length(vec2(here.x - g.x, here.y - g.y)) / k.z
    const lit = (s.y < 0.5 || s.y > 2.5 ? 0 : s.y < 1.5 ? 1 : exp(-s.z * 4)) * smoothstep(0, 0.25, g.y) * (k.x > 5.5 ? 0.4 : 1)
    glow = vec3(glow + tintOf(k.x) * (0.2 * exp(-r * r * 1.4) * lit * rest))
  }
  // Above the moon the shafts are soft: a hard shadow there would look like a stain.
  const flatness = to.y / max(off, 0.001)
  return vec4(clamp(mix(shaft, 0.17, smoothstep(-0.45, 0.1, flatness)) * 1.7 * exp(-off * 1.25), 0, 1), sqrt(glow))
})

// Light in the mist at a place, and how thick it is.
const mistAt = (x: number, y: number, d: number, beam: number, e: number, dark: vec3, air: vec3, moonlight: vec3): vec4 => {
  const one = cloth.sample(vec2(x * 0.35 - time * 0.011 - e * 0.5, y * 1.1 + 0.1)).r
  const two = cloth.sample(vec2(x * 0.62 + time * 0.007 - e * 1.1 + 0.4, y * 1.5 + time * 0.003)).g
  const thick = clamp(exp(-max(y - SHORE, 0) * 7) * (0.35 + 1.1 * one * two + 0.35 * one), 0, 0.9)
  // The shafts begin at the rim of the moon: its face stays clear.
  const shaft = beam * smoothstep(0.8, 1.5, d / moon().z)
  return vec4(vec3((dark + air * (glowAt(d, y) * 1.15 + 0.04)) * thick + air * moonlight * (shaft * (2 + 1.6 * one))), thick)
}

// The thick canes close to us, over what is behind them.
const before = (c: vec4, x: number, y: number, d: number, e: number, dark: vec3, moonlight: vec3, flames: number): vec4 => {
  const t = close.sample(vec2((x - e * 1.9 + wind(x, y, 0.004)) / ratio() / 1.08 + 0.5, y), 0)
  const leaves = jade()
  // Stones low down and the hair of the pampas grass (it has no tone of its own) shine like silver.
  const silver = smoothstep(0.12, 0.26, y) * smoothstep(0, 0.12, t.b)
  const light = vec3((moonlight * mix(vec3(0.075, 0.085, 0.09), leaves, silver) * (t.r * t.r * 7) + leaves * (0.3 * t.b)) * (1 - 0.93 * against(d)) + fire() * (t.g * t.g * 0.85 * flames) + dark * (0.1 * t.b))
  return vec4(c.rgb * (1 - t.a) + light, 1 - (1 - c.a) * (1 - t.a))
}

// The mist with its shafts of light, and the canes close to us.
const mist = shapes({ count: 4, instances: 1, cover: 0.77, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  return { at: vec2(mod(v, 2) * 2 - 1, v > 1.5 ? 1 : SHORE * 2 - 1), a: vec4(haze(), flame()), b: vec4(pale(), 0) }
}, s => {
  const x = (s.uv.x - 0.5) * ratio()
  const d = toMoon(x, s.uv.y)
  const dark = night()
  const e = eyeAt().x
  const light = rays.sample(s.uv)
  const c = mistAt(x, s.uv.y, d, light.x, e, dark, s.a.rgb, s.b.rgb)
  return before(vec4(c.rgb + light.yzw * light.yzw, c.a), x, s.uv.y, d, e, dark, s.b.rgb, s.a.w)
})

// Still water: the picture upside down, pressed flat, broken by slow ripples.
const pond = shapes({ count: 4, instances: 1, cover: 0.27, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  return { at: vec2(mod(v, 2) * 2 - 1, v > 1.5 ? SHORE * 2 - 1 : -1), a: vec4(haze(), flame()), b: vec4(pale(), 0) }
}, s => {
  const x = (s.uv.x - 0.5) * ratio()
  const d = toMoon(x, SHORE)
  const dark = night()
  const e = eyeAt().x
  const light = rays.sample(s.uv)
  const air = mistAt(x, SHORE, d, light.x, e, dark, s.a.rgb, s.b.rgb)
  const down = max(SHORE - s.uv.y, 0)
  const wx = x * (3 - 9 * down)
  const wy = sq(0.3 - down) * 20
  const wave = cloth.sample(vec2(wx * 0.6 + time * 0.006, wy + time * 0.012)).rg
  const chop = cloth.sample(vec2(wx * 1.7 - time * 0.008, wy * 2.7 - time * 0.02)).rg
  const fine = cloth.sample(vec2(wx * 0.45 + time * 0.005, wy * 2.6 - time * 0.016)).b
  const sx = (wave.r - 0.5) * 0.7 + (chop.r - 0.5) * 0.5
  const sy = (wave.g - 0.5) * 0.7 + (chop.g - 0.5) * 0.5 + (fine - 0.5) * 2.2
  const loose = 0.15 + down * 3.2
  const ux = clamp(s.uv.x + sx * 0.012 * loose, 0.002, 0.998)
  const uy = SHORE + 0.006 + down * 2.35 + sy * 0.045 * loose
  const m0 = still.sample(vec2(ux, uy)).rgb
  const m1 = still.sample(vec2(ux + 0.002, uy + 0.02 * loose)).rgb
  const m2 = still.sample(vec2(ux - 0.002, uy - 0.02 * loose)).rgb
  const mirror = vec3((m0 * m0 * 2 + m1 * m1 + m2 * m2) * 0.325)
  // Close to the bank the pond melts into the mist that lies on it.
  const over = exp(-down * 30)
  const water = vec3(dark * 0.5 + (mirror * (1 - air.a * exp(-down * 9)) + air.rgb * exp(-down * 7)) * (0.3 + 0.55 * exp(-down * 9)))
  // Lanterns and stones shine twice: in the mist and from the water.
  const glow = light.yzw
  const below = rays.sample(vec2(ux, uy)).yzw
  // The moon lays a path of short gleams over the water.
  const path = exp(-sq((x - moon().x) / (0.09 + 0.7 * down))) * smoothstep(0.42, 0.72, chop.g * 0.55 + wave.g * 0.45) * smoothstep(0, 0.05, down) * exp(-down * 12)
  const c = vec3(mix(water, vec3(air.rgb + mirror * (1 - air.a)), over) + s.a.rgb * (0.1 * exp(-down * 7) * wave.r * glowAt(d, SHORE)) + glow * glow + below * below * (1 - over) * (0.5 + 0.8 * wave.r) + s.b.rgb * (0.55 * path))
  return before(vec4(c, 1), x, s.uv.y, 9, e, dark, s.b.rgb, s.a.w)
})

// Nine stones; a cut one is drawn as two halves that open towards us. a.x holds the number of the half, ten apart.
const jewels = shapes({ count: 4, instances: 18, cover: 0.21, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const which = floor(i / 2)
  const g = game.at(vec2(which, 2))
  const s = game.at(vec2(which, 3))
  const k = game.at(vec2(which, 5))
  const plane = game.at(vec2(which, 4))
  // Drops and dark ones have long points.
  const wide = k.x == 3 || k.x == 6 ? 1.15 : 1.1
  const cx = (mod(v, 2) * 2 - 1) * wide
  const cy = (floor(v / 2) * 2 - 1) * wide
  const cut = step(1.5, s.y) * step(s.y, 2.5)
  const side = 1 - 2 * mod(i, 2)
  const age = mix(s.z, k.y, cut)
  const r0 = axisOf(0, s.x, k.x, age)
  const u0 = axisOf(1, s.x, k.x, age)
  const f0 = vec3(r0.y * u0.z - r0.z * u0.y, r0.z * u0.x - r0.x * u0.z, r0.x * u0.y - r0.y * u0.x)
  // The halves turn about the line of the stroke.
  const turned = cut * side * (1.5 * s.z + 0.5 * s.z * s.z)
  const c = cos(s.w)
  const n = sin(s.w)
  const one = 1 - cos(turned)
  const rx = vec3(1 - one + c * c * one, c * n * one, -n * sin(turned))
  const ux = vec3(c * n * one, 1 - one + n * n * one, c * sin(turned))
  const r = vec3(r0 * rx.x + u0 * rx.y + f0 * rx.z)
  const u = vec3(r0 * ux.x + u0 * ux.y + f0 * ux.z)
  const off = cut * side * (k.z * (0.32 + 0.5 * plane.w * side) + 0.004 + 0.2 * s.z)
  const mid = vec2(g.x - n * off + c * cut * side * 0.03 * s.z, g.y + c * off + n * cut * side * 0.03 * s.z)
  const on = s.y > 0.5 && s.y < 2.5 && (cut > 0.5 ? s.z < lasts() : side > 0) && mid.y > -0.13
  // At the end they fall away from us and get smaller.
  const big = k.z * (1 - 0.6 * cut * smoothstep(0.65, 1, s.z / lasts()))
  return { at: place(mid.x + cx * big, mid.y + cy * big), a: vec4(cx + 10 * (i + 18 * k.x), cy, r.x, r.y), b: vec4(r.z, u), hide: !on }
}, s => {
  const code = floor(s.a.x / 10 + 0.5)
  const kind = floor(code / 18 + 0.001)
  const i = code - kind * 18
  const which = floor(i / 2)
  const state = game.at(vec2(which, 3))
  const plane = game.at(vec2(which, 4))
  const k = game.at(vec2(which, 5))
  const side = 1 - 2 * mod(i, 2)
  const cut = step(1.5, state.y)
  const c = vec4(cut > 0.5 ? vec4(plane * -side) : vec4(0, 0, 0, 9))
  const mid = vec3(plane.xyz * (cut * side * (0.32 + 0.5 * plane.w * side)))
  // Where the picture is restless there is less light and dark between the faces.
  const busy = calm.sample(s.uv).y
  const g = stone(vec2(s.a.x - code * 10, s.a.y), vec3(s.a.zw, s.b.x), s.b.yzw, kind, c, mid, exp(-state.z * 7), 1.1 / (k.z * res.y), (0.92 - 0.3 * hard()) * (1 - 0.75 * busy))
  // Out of the mist, and back into it.
  const left = 1 - cut * smoothstep(0.8, 1, state.z / lasts())
  const shown = smoothstep(0, 0.17, s.uv.y) * left
  return vec4(vec4(g.rgb * (left * (0.9 + 0.25 * glowAt(toMoon((s.uv.x - 0.5) * ratio(), s.uv.y), s.uv.y))), g.a * shown) * shown)
})

// Where the blade was, h places ago, on a smooth curve. z is its speed.
const strokeAt = (h: number): vec3 => {
  const i = floor(max(h, 0))
  const f = max(h, 0) - i
  const e = 1 - f
  return vec3((game.at(vec2(max(i - 1, 0), 1)).xyz * (e * e * e) + game.at(vec2(i, 1)).xyz * (3 * f * f * f - 6 * f * f + 4) + game.at(vec2(i + 1, 1)).xyz * (3 * e * e * e - 6 * e * e + 4) + game.at(vec2(i + 2, 1)).xyz * (f * f * f)) / 6)
}

// Where the smoke of a dark stone is that left it a while ago: it stays behind and rises. h is 0 at the stone, 1 at the end.
const trailOf = (g: vec4, h: number): vec2 => {
  const lag = h * 0.62
  return vec2(g.x - g.z * lag, g.y - g.w * lag - 0.37 * lag * lag + 0.3 * lag)
}

// Which leaf falls and which twig hangs: 0 bamboo, 1 snow, 2 maple, 3 plum, 4 gold. y: how much of it is there, for the change.
const season = (): vec2 => {
  const n = mod(game.at(vec2(1, 0)).x + 0.5, 5)
  return vec2(floor(n), smoothstep(0, 0.3, 0.5 - abs(fract(n) - 0.5)))
}

// 0-27 fireflies. 28-147 what falls. 148-227 the blade and its glow. 228-273 its sparks. From 274, 26 for each stone:
// 5 of smoke, 12 splinters, 8 motes, a dull wave.
const lights = shapes({ count: 4, instances: 508, cover: 1.49, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const eye = eyeAt()
  if (i < 27.5) {
    const deep = noise(i, 11)
    const x = (noise(i, 12) - 0.5) * ratio() * 1.05 + 0.05 * sin(time * (0.21 + 0.2 * deep) + i * 2.1) + 0.02 * sin(time * 0.7 + i) + eye.x * (0.4 + 1.4 * deep)
    const y = 0.17 + 0.48 * sq(noise(i, 13)) + 0.035 * sin(time * (0.31 + 0.2 * noise(i, 14)) + i * 3.7) + eye.y
    const lit = smoothstep(-0.35, 0.9, sin(time * (0.5 + 0.5 * noise(i, 15)) + i * 1.7)) * (0.35 + 0.65 * deep)
    const r = 0.006 + 0.011 * deep
    return { at: place(x + cx * r, y + cy * r), a: vec4(cx, cy, 0, lit), b: vec4(1, 0.78, 0.26, 0.6), hide: lit < 0.01 }
  }
  if (i < 147.5) {
    // Leaves that turn as they fall. More of them when it snows.
    const w = season()
    const snow = step(0.5, w.x) * step(w.x, 1.5)
    const deep = pow(noise(i, 21), 1.6)
    const pace = (0.035 + 0.05 * deep) * (1 - 0.3 * snow)
    const run = time * pace / 1.3 + noise(i, 22)
    const lap = floor(run)
    const y = 1.12 - fract(run) * 1.3
    const swing = sin(time * (0.8 + noise(i, 23)) + i)
    const x = (noise(i, 24 + lap * 0.37) - 0.5) * ratio() * 1.2 + 0.05 * swing * (1 - 0.6 * snow) - 0.1 * fract(run) + eye.x * (0.5 + 2.2 * deep)
    const turned = time * (0.35 + 0.5 * noise(i, 25)) * (noise(i, 26) < 0.5 ? -1 : 1) + i + 0.5 * swing
    const flip = sin(time * (0.7 + 0.9 * noise(i, 27)) + i * 1.3)
    const big = (w.x < 0.5 || w.x > 3.5 ? 0.021 : snow > 0.5 ? 0.0085 : w.x > 2.5 ? 0.0105 : 0.017) * (0.45 + 0.9 * deep)
    const wide = cx * big
    const high = cy * big * mix(0.18 + 0.82 * abs(flip), 1, snow)
    const ink = vec3(mix(game.at(vec2(5, 6)).rgb, game.at(vec2(6, 6)).rgb, noise(i, 28)))
    const lit = 0.25 + 1.5 * glowAt(toMoon(x, y), y)
    const shade = lit * mix(0.45 + 0.55 * flip * flip, 0.8, snow) * (0.35 + 0.65 * deep)
    return { at: place(x + wide * cos(turned) - high * sin(turned), y + wide * sin(turned) + high * cos(turned)), a: vec4(cx, cy, 1, w.y * (0.45 + 0.55 * deep)), b: vec4(ink * shade, w.x), hide: snow < 0.5 && i > 58 }
  }
  if (i < 227.5) {
    // The stroke: a ribbon along the curve, sharp in front, thin behind.
    const soft = step(187.5, i)
    const part = (i - 148 - soft * 40 + floor(v / 2)) / 40
    const long = clamp(0.25 / max(game.at(vec2(2, 0)).z, 0.006), 5, 21)
    const here = strokeAt(part * long)
    const next = strokeAt(part * long + 0.35)
    const prior = strokeAt(part * long - 0.35)
    const go = vec2(normalize(vec2(prior.xy - next.xy + 0.000001)))
    const power = smoothstep(0.4, 1.2, here.z) * (1 - 0.85 * calm.sample(vec2(here.x / ratio() + 0.5, here.y)).y)
    const thin = (0.0085 + soft * 0.036) * smoothstep(0, 0.22, part + 0.015) * pow(1 - part, 1.2) * power
    // Never thinner than a point of the screen: it gets fainter instead.
    const wide = max(thin, 1.4 / size.y)
    return { at: place(here.x - go.y * cx * wide, here.y + go.x * cx * wide), a: vec4(cx, part, 2 + soft, power * min(thin / wide * 1.4, 1)), b: vec4(pale(), 0), hide: power < 0.01 }
  }
  if (i < 273.5) {
    const c = floor((i - 228) / 2)
    const n = i - 228 - c * 2
    const h = game.at(vec2(c + 1, 1))
    const id = fract(h.w * 7.13) * 100 + n * 31
    const age = time - h.w
    const live = step(noise(id, 1), 0.7) * smoothstep(0.8, 2, h.z) * smoothstep(0.42, 0.05, age)
    const a = noise(id, 2) * TAU
    const run = (0.05 + 0.2 * noise(id, 3)) * age
    const r = 0.0042 * live + 0.001
    return { at: place(h.x + cos(a) * run + cx * r, h.y + sin(a) * run - age * age * 0.25 + cy * r), a: vec4(cx, cy, 0, live * 1.2), b: vec4(1, 0.82, 0.5, 1), hide: live < 0.02 }
  }
  const which = floor((i - 274) / 26)
  const n = i - 274 - which * 26
  const g = game.at(vec2(which, 2))
  const s = game.at(vec2(which, 3))
  const k = game.at(vec2(which, 5))
  const cut = step(1.5, s.y) * step(s.y, 2.5)
  const flies = step(0.5, s.y) * step(s.y, 1.5)
  const dark = step(5.5, k.x)
  const ink = tintOf(k.x)
  const id = s.x + n * 3.7
  // Less of everything where the picture is restless.
  const rest = 1 - 0.85 * calm.sample(vec2(g.x / ratio() + 0.5, g.y)).y
  if (n < 4.5) {
    if (cut < 0.5) {
      // Smoke curls up from a dark one: a ribbon of five parts along the way it came.
      const h = (n + floor(v / 2)) / 5
      const here = trailOf(g, h)
      const go = vec2(trailOf(g, h + 0.05) - trailOf(g, h - 0.05))
      const long = max(length(go), 0.001)
      const r = 0.018 + 0.05 * h
      const live = dark * flies * smoothstep(0.02, 0.2, g.y)
      return { at: place(here.x - go.y / long * cx * r, here.y + go.x / long * cx * r), a: vec4(cx, h, 4, live), b: vec4(s.x, length(vec2(here - g.xy)) / k.z, 0, 0), hide: live < 0.01 }
    }
    // It bursts when it is cut.
    const a = (n + 0.5) / 5 * TAU + s.x
    const spread = (0.05 + 0.1 * noise(id, 2)) * (1 - exp(-s.z * 4))
    const r = 0.075 + (0.08 + 0.07 * noise(id, 3)) * (1 - exp(-s.z * 2.4))
    const live = dark * smoothstep(1.35, 0.25, s.z) * smoothstep(0, 0.08, s.z) * (0.4 + 0.5 * rest)
    return { at: place(g.x + cos(a) * spread + cx * r, g.y + sin(a) * spread + s.z * 0.09 + cy * r), a: vec4(cx, cy, 5, live), b: vec4(a, exp(-s.z * 4), s.x + n, 0), hide: live < 0.01 }
  }
  if (n < 24.5) {
    // Splinters of the same stone, then motes of light.
    const mote = step(16.5, n)
    const a = s.w + (noise(id, 1) < 0.5 ? 1.5708 : -1.5708) + (noise(id, 2) - 0.5) * 2.2
    const run = (0.06 + 0.24 * noise(id, 3)) * (1 - exp(-s.z * 2.8)) * (1 - 0.35 * mote)
    const off = (noise(id, 6) - 0.5) * k.z * 1.7
    const x = g.x + cos(s.w) * off + cos(a) * run
    const y = g.y + sin(s.w) * off + sin(a) * run - s.z * s.z * 0.2 * (1 - 0.8 * mote)
    const spin = a + s.z * (noise(id, 4) - 0.5) * 9
    const flip = cos(s.z * (3 + 5 * noise(id, 5)) + id)
    const live = cut * smoothstep(0.5 + 0.5 * noise(id, 7), 0.1, s.z / lasts()) * rest
    const r = mix(0.005 + 0.014 * pow(noise(id, 8), 3), 0.0035 + 0.003 * noise(id, 8), mote)
    const wx = cx * r * mix(0.8, 1, mote)
    const wy = cy * r * mix(0.25 + 0.75 * abs(flip), 1, mote)
    return { at: place(x + wx * cos(spin) - wy * sin(spin), y + wx * sin(spin) + wy * cos(spin)), a: vec4(cx, cy, mix(6, 0, mote), live * mix(1, 0.7 * (1 - dark), mote)), b: vec4(ink * (0.35 + 0.8 * flip * flip) + mote * 0.35, mix(flip, 1, mote)), hide: live < 0.01 }
  }
  const live = cut * dark * smoothstep(0.8, 0, s.z) * rest
  const r = 0.05 + 0.3 * (1 - exp(-s.z * 3.4))
  return { at: place(g.x + cx * r, g.y + cy * r), a: vec4(cx, cy, 7, live), b: vec4(ink, 0), hide: live < 0.01 }
}, s => {
  const kind = s.a.z
  const r = length(s.a.xy)
  if (kind < 0.5) {
    // A point of light.
    return vec4(s.b.rgb * ((exp(-r * r * 26) * 1.6 + exp(-r * 4.5) * 0.35 * s.b.w) * smoothstep(1, 0.55, r) * s.a.w), 0)
  }
  if (kind < 1.5) {
    const n = s.b.w < 0.5 || s.b.w > 3.5 ? 0 : s.b.w < 1.5 ? 3 : s.b.w < 2.5 ? 1 : 2
    const t = small.sample(vec2((n + 4.5 + s.a.x * 0.48) / 8, 0.875 + s.a.y * 0.12))
    return vec4(vec4(vec3(s.b.rgb * (t.r * 1.1 + t.g * 0.35)), t.a) * s.a.w)
  }
  if (kind < 2.5) {
    // Steel light: white inside, pale gold at its edges.
    const u = abs(s.a.x)
    const tail = (1 - s.a.y) * (1 - s.a.y)
    return vec4((vec3(1, 0.6, 0.2) * (smoothstep(1, 0.6, u) * 0.8) + s.b.rgb * (smoothstep(0.75, 0.2, u) * (0.6 + 0.9 * tail))) * (tail * s.a.w), 0)
  }
  if (kind < 3.5) {
    // Around it a veil of fine threads of light.
    const tail = 1 - s.a.y
    const threads = 0.55 + 0.45 * sin(s.a.x * 21) * sin(s.a.x * 13 + 1)
    return vec4(vec3(1, 0.72, 0.42) * (exp(-s.a.x * s.a.x * 5) * (1 - s.a.x * s.a.x) * threads * tail * tail * s.a.w * 0.07), 0)
  }
  if (kind < 4.5) {
    // Threads of smoke that wind around each other, red where they leave the stone.
    const h = s.a.y
    const t = time * 1.7 + s.b.x
    const one = s.a.x - 0.5 * sin(h * 7 - t) * h - 0.1 * sin(h * 17 - t * 1.6)
    const two = s.a.x + 0.45 * sin(h * 6 - t * 0.8 + 1) * h
    const thick = (exp(-one * one * (70 - 58 * h)) + 0.7 * exp(-two * two * (60 - 48 * h)) + 0.25 * exp(-s.a.x * s.a.x * 5)) * smoothstep(0.75, 1.3, s.b.y) * (1 - h) * (1 - h) * (1 - s.a.x * s.a.x) * s.a.w
    return vec4(vec3(haze() * 0.3 + vec3(0.5, 0.045, 0.015) * exp(-h * 3.4)) * thick, thick * 0.55)
  }
  if (kind < 5.5) {
    // The burst: black smoke that boils, with embers inside while it is young.
    const c = cos(s.b.x + time * 0.4)
    const n = sin(s.b.x + time * 0.4)
    const px = s.a.x * c - s.a.y * n + s.b.z * 3 + 40
    const py = s.a.x * n + s.a.y * c + 40
    const lump = tile(px * 1.7, py * 1.7, 999, 999) * 0.5 + tile(px * 4.1, py * 4.1, 999, 999) * 0.3 + tile(px * 9, py * 9, 999, 999) * 0.2
    const thick = smoothstep(0.3, 0.75, lump + 0.42 - r * 0.8) * smoothstep(1, 0.6, r) * s.a.w
    return vec4((night() * 0.6 + haze() * (0.22 * lump * lump) + vec3(1, 0.11, 0.02) * (s.b.y * sq(max(1 - lump - r * 0.6, 0)))) * thick, thick)
  }
  if (kind < 6.5) {
    // A splinter: a long, crooked triangle of two faces with a bright ridge. It flashes when it turns to the moon.
    const side = s.a.x - 0.28 * (0.2 - s.a.y)
    const wide = 0.62 * (1 - s.a.y) * 0.5
    const edge = min(wide - abs(side), (s.a.y + 0.9) * 0.6)
    const cover = smoothstep(0, 0.12, edge)
    const face = mix(0.35, 1.1, smoothstep(-0.06, 0.06, side + 0.12))
    const ridge = smoothstep(0.1, 0, abs(side + 0.12)) + smoothstep(0.16, 0.04, edge) * 0.5
    return vec4(vec3(s.b.rgb * (face * 0.6 + ridge * 0.5) + pale() * (pow(abs(s.b.w), 12) * 0.5 * face)) * (cover * s.a.w), cover * s.a.w * 0.6)
  }
  // A dull blow: torn shreds of a dark wave in the air.
  const torn = tile(s.a.x * 2.6 + 20, s.a.y * 2.6 + 20, 999, 999)
  const wave = exp(-sq((r + (torn - 0.5) * 0.45 - 0.72) * 8)) * smoothstep(0.3, 0.75, tile(s.a.x * 4 + 60, s.a.y * 4 + 20, 999, 999))
  return vec4(vec3(1, 0.12, 0.03) * (wave * s.a.w * 0.03), wave * s.a.w * 0.3 * smoothstep(1, 0.85, r))
})

// Branches of the season in the upper corners, and before all of it dark leaves out of focus. They follow the eye.
const front = shapes({ count: 4, instances: 30, cover: 0.59, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const w = season()
  if (i < 1.5) {
    const wide = (i < 0.5 ? 0.72 : 0.86) / ratio()
    return { at: vec2((i < 0.5 ? -1 : 1) * (1 - wide) + cx * wide, 0.67 + cy * 0.33), a: vec4(cx, cy, 0, step(2.5, w.x)), b: vec4(w.y, 0, 0, 0), hide: w.x < 1.5 || w.x > 3.5 }
  }
  // Three twigs of nine leaves: where they start from the side of the window, size, turn.
  const eye = eyeAt()
  const n = floor((i - 2) / 9)
  const k = i - 2 - n * 9
  const all = [vec4(0.03, 0.06, 0.24, 0.85), vec4(0.07, 0, 0.25, 0.95), vec4(0.06, 1.0, 0.24, -0.9)]
  const me = all[floor(n)]!
  const flip = n < 0.5 ? 1 : -1
  const sway = 0.04 * sin(time * (0.5 + n * 0.09) + n * 2) + 0.02 * sin(time * 1.3 + k)
  const t = (floor(k / 3) + 0.6) / 3
  const turned = me.w + sway + (mod(k, 3) - 1) * 0.62 + (noise(i, 51) - 0.5) * 0.3 - 0.3 * t
  const long = me.z * (0.42 + 0.2 * noise(i, 52))
  const px = me.z * 0.75 * t * cos(me.w + sway) + (cx * 0.5 + 0.5) * long * cos(turned) - cy * long * 0.13 * sin(turned)
  const py = me.z * 0.75 * t * sin(me.w + sway) + (cx * 0.5 + 0.5) * long * sin(turned) + cy * long * 0.13 * cos(turned)
  return { at: place(-flip * (ratio() * 0.5 + me.x) + flip * px + eye.x * 5, me.y + py + eye.y * 5), a: vec4(cx, cy, 1, n), b: vec4(0, 0, 0, 0) }
}, s => {
  const x = (s.uv.x - 0.5) * ratio()
  const y = s.uv.y
  if (s.a.z > 0.5) {
    const u = s.a.x * 0.5 + 0.5
    const wide = sqrt(u) * (1 - u) * 2.4
    const soft = smoothstep(wide + 0.3, wide - 0.45, abs(s.a.y)) * smoothstep(0, 0.12, u) * smoothstep(1, 0.8, u)
    return vec4(vec3(night() * 0.4 + haze() * (0.05 * glowAt(toMoon(x, y), y))) * soft, soft * 0.94)
  }
  const t = branch.sample(vec2(s.uv.x + wind(x, y, 0.005) / ratio(), y + 0.004 * sin(time * 0.8 + x * 3)))
  const cover = s.a.w < 0.5 ? t.y : t.w
  const light = (s.a.w < 0.5 ? t.x : t.z) / max(cover, 0.02)
  const glow = 0.12 + 0.75 * glowAt(toMoon(x, y), y)
  const one = vec3(game.at(vec2(5, 6)).rgb)
  const two = vec3(game.at(vec2(6, 6)).rgb)
  const bark = vec3((night() * 1.5 + pale() * (light * light * 9)) * (glow + 0.1))
  const maples = vec3(mix(one, two, light * light) * (light * light * 1.5 * glow + 0.06))
  // Petals are pale, their hearts deep red.
  const plums = vec3(mix(vec3(one * vec3(0.55, 0.12, 0.22)), two, smoothstep(0.25, 0.75, light)) * ((0.25 + 0.95 * light * light) * (glow + 0.05)))
  const paint = vec3(mix(bark, s.a.w < 0.5 ? maples : plums, smoothstep(0.09, 0.12, light)))
  return vec4(paint * (cover * s.b.x), cover * s.b.x)
})

// ---------------------------------------------------------------- numbers

const digit = (x: number, y: number, value: number, count: number): number => {
  const col = floor(x)
  if (col < 0 || col >= count || y < -0.2 || y > 1.2) {
    return 1
  }
  const n = mod(floor(value / pow(10, count - 1 - col) + 0.0005), 10)
  return small.sample(vec2(0.5 + (mod(n, 5) + clamp(fract(x), 0.02, 0.98)) / 10, (floor(n / 5) + clamp((y - 0.5) / 1.4 + 0.5, 0.01, 0.99)) * 0.375), 0).x
}

// Score to the right of the message box: points, combo, best and level.
const hud = shapes({ count: 4, instances: 1, cover: 0.028, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const from = composer.z > 0.1 ? composer.z : 0.8
  const tall = min(0.05, (1 - from) * ratio() * 0.24)
  const hx = (mod(v, 2) * 2 - 1) * 2.5
  const hy = floor(v / 2) * 3.2 - 1.2
  return { at: vec2(((from + 1) * 0.5 + hx * tall / ratio()) * 2 - 1, (max((composer.y + composer.w) * 0.5, 0.075) + hy * tall) * 2 - 1), a: vec4(hx, hy, 0.9 / (tall * size.y), 0) }
}, s => {
  const now = game.at(vec2(0, 0))
  const x = s.a.x
  const y = s.a.y
  const soft = s.a.z
  const accent = cool()
  const big = digit(x / 0.74 + 2, y, now.x, 4)
  const best = digit((x + 1.42) / 0.33, (y + 0.78) / 0.46, now.w, 4) * 0.46
  const level = digit((x - 0.86) / 0.33, (y + 0.78) / 0.46, min(1 + floor(now.x / 50), 99), 2) * 0.46
  const mark = min(line(x, y, 0.52, -0.62, 0.64, -0.46), line(x, y, 0.64, -0.46, 0.76, -0.62))
  const lit = smoothstep(0.062 + soft, 0.062 - soft, big)
  const thin = smoothstep(0.034 + soft, 0.034 - soft, best)
  const high = smoothstep(0.034 + soft, 0.034 - soft, min(level, mark))
  const bar = smoothstep(soft, -soft, max(abs(y - 1.36) - 0.028, abs(x) - 1.42)) * (0.16 + 0.84 * step(x, now.y * 0.284 - 1.42))
  const halo = exp(-max(big - 0.05, 0) * 15) * 0.3 * (1 + game.at(vec2(1, 0)).w) * smoothstep(-0.2, 0.05, y) * smoothstep(1.2, 0.95, y) * smoothstep(1.48, 1.3, abs(x))
  const plate = smoothstep(1.2, 0.1, length(vec2(x / 2.1, (y - 0.3) / 1.4)))
  const ink = vec3(vec3(mix(vec3(1, 1, 1), accent, 0.12)) * lit * 0.95 + accent * halo + vec3(0.5, 0.56, 0.66) * thin * 0.75 + accent * (high * 0.9 + bar * 0.8))
  const solid = clamp(lit + thin + high + bar, 0, 1)
  return vec4(ink * (0.55 + 0.45 * solid), max(plate * 0.75, solid))
})

// ---------------------------------------------------------------- the picture

// Darker where words have no box of their own: the sidebar and the message box.
const quiet = (uv: vec2): number => {
  const side = smoothstep(430, 170, uv.x * size.x) * step(900, size.x) * 0.66
  const q = vec2(abs(uv - (composer.xy + composer.zw) * 0.5) * size - (composer.zw - composer.xy) * 0.5 * size + 18)
  const boxed = step(0.1, composer.z) * smoothstep(1, -1, length(max(q, vec2(0, 0))) + min(max(q.x, q.y), 0) - 18) * 0.6
  return 1 - max(side, boxed)
}

// From light to what a screen can show.
const tone = (c: vec3): vec3 => {
  return vec3(clamp(c * (c * 2.51 + 0.03) / (c * (c * 2.43 + 0.59) + 0.14), 0, 1))
}

// What is bright enough to glow; w: all the light that is here.
const spark = buffer({ scale: 0.25, float: 16, filter: 'mipmap' }, p => {
  const o = vec2(0.25 / res)
  const all = vec3((stage.sample(vec2(p.uv - o)).rgb + stage.sample(vec2(p.uv + o)).rgb + stage.sample(vec2(p.uv.x + o.x, p.uv.y - o.y)).rgb + stage.sample(vec2(p.uv.x - o.x, p.uv.y + o.y)).rgb) * 0.25)
  return vec4(vec3(all * smoothstep(0.55, 1.7, max(all.x, max(all.y, all.z)))), dot(all, vec3(0.32, 0.55, 0.22)))
})

// Light spreads: ever wider and fainter. Alpha: how much darker the picture gets here, at its rim and behind words.
const bloom = buffer({ scale: 0.25, float: 16 }, p => {
  const rim = length(vec2((p.uv - 0.5) * vec2(1, 0.8)))
  let sum = vec3(0, 0, 0)
  for (let k = 0; k < 6; k++) {
    const w = pow(2, k) / size.y * 3.4
    const o = vec2(w / ratio(), w)
    sum = vec3(sum + (spark.sample(vec2(p.uv + o), k).rgb + spark.sample(vec2(p.uv - o), k).rgb + spark.sample(vec2(p.uv.x + o.x, p.uv.y - o.y), k).rgb + spark.sample(vec2(p.uv.x - o.x, p.uv.y + o.y), k).rgb) / (1.35 + k * 0.35))
  }
  return vec4(sum * 0.07, quiet(p.uv) * (1.12 - rim * rim * 0.9))
})

// The finished picture, as light. Where light changes from point to point its neighbours are mixed in: no steps in slanting lines.
const film = (uv: vec2): vec3 => {
  const o = vec2(0.5 / res)
  const here = stage.sample(uv).rgb
  const a = stage.sample(vec2(uv - o)).rgb
  const b = stage.sample(vec2(uv + o)).rgb
  const lum = vec3(0.3, 0.6, 0.1)
  const step2 = abs(dot(a - b, lum)) + abs(dot(a + b - here * 2, lum))
  const rough = clamp(step2 / (dot(here, lum) + 0.06) * 2.5 - 0.15, 0, 1)
  const soft = bloom.sample(uv)
  return tone(vec3((mix(here, (a + b) * 0.5, rough * 0.85) + soft.rgb) * soft.a))
}

// ---------------------------------------------------------------- the guard against flashing

// A large window shows the same flicker on more points, so there the guard acts earlier.
const early = (): number => {
  return clamp(1.27 - 0.27 * size.x * size.y / 1000000, 0.35, 1)
}

// How often each point swings between light and dark: x its last extreme, y direction and the swings of the last
// three half seconds (one digit each), z whether that is too often, w whether it begins to be.
const guard: Buffer = buffer({ scale: 0.125, float: 16, filter: 'mipmap' }, p => {
  const old = guard.at(p.cell)
  const soft = bloom.sample(p.uv)
  const y = (spark.sample(p.uv, 1).a + dot(soft.rgb, vec3(0.32, 0.55, 0.22))) * soft.a
  const v = tone(vec3(y, y, y)).x
  const way = old.y < 0 ? -1 : 1
  const swings = abs(old.x - v) > 0.07 && (old.x - v) * way > 0
  // Without the small step the start of a beat would fall on two pictures and count twice.
  const beat = fract(time * 2 + 0.01)
  const kept = floor(max(abs(old.y) - 0.5, 0))
  const all = beat < dt * 2 ? mod(kept, 100) * 10 : kept
  const next = swings && mod(all, 10) < 8.5 ? all + 1 : all
  const count = mod(next, 10) + mod(floor(next / 10), 10) + floor(next / 100) * (1 - beat)
  return vec4(swings ? v : way > 0 ? max(old.x, v) : min(old.x, v), (swings ? -way : way) * (1 + next), smoothstep(6, 9, count + (1 - early()) * 2), smoothstep(1.4 - 0.9 * hard(), 4.6 - 1.6 * hard(), count))
})

// x: only where a large patch flashes too often its brightest light is held back for a moment; the dark parts do not change.
// y: where that begins, the stones, their glow and their splinters become calmer.
const calm: Buffer = buffer({ scale: 0.0625, float: 16 }, p => {
  const old = calm.sample(p.uv).xy
  const o = vec2(48 / size)
  const here = (guard.sample(vec2(p.uv.x - o.x, p.uv.y - o.y), 3).z + guard.sample(vec2(p.uv.x + o.x, p.uv.y - o.y), 3).z + guard.sample(vec2(p.uv.x - o.x, p.uv.y + o.y), 3).z + guard.sample(vec2(p.uv.x + o.x, p.uv.y + o.y), 3).z) * 0.25
  const wide = early()
  const want = smoothstep(0.16 * wide, 0.32 * wide, guard.sample(p.uv, 4.5).z) * smoothstep(0, 0.22, here)
  const soon = smoothstep(0.03 * wide, 0.14 * wide, guard.sample(p.uv, 3.5).w)
  return vec4(mix(old.x, want, 1 - exp(-dt * (want > old.x ? 12 / wide : 2.2))), mix(old.y, soon, 1 - exp(-dt * (soon > old.y ? 18 : 2.6))), 0, 1)
})

export default shader({
  fps: 60,
  passes: [game, atlas, small, cloth, far, middle, close, branch, stage, back, lamps, still, rays, mist, pond, jewels, lights, front, hud, spark, bloom, guard, calm, picture(p => {
    const light = film(p.uv)
    const c = vec3(pow(vec3(light / (1 + calm.sample(p.uv).x * 6 * dot(light, vec3(0.3, 0.5, 0.2)))), vec3(0.4545, 0.4545, 0.4545)))
    // A little grain, against bands.
    return vec4(vec3(clamp(c + (fract(52.9829 * fract(p.pixel.x * 0.06711 + p.pixel.y * 0.00584)) - 0.5) * 0.008, 0, 1)), 1)
  })],
})

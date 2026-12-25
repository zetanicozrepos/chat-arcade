import { type Buffer, abs, atan, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, log, max, min, mix, mod, normalize, picture, pointers, pow, res, shader, shapes, sin, size, smoothstep, sqrt, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Serpent: an old sea dragon in a drowned temple. Eat the pearls, keep away from the jellyfish.
const TAU = 6.2831853
const SPAN = 0.0205
const LEAN = 0.4

const ratio = (): number => {
  return size.x / size.y
}

const sq = (x: number): number => {
  return x * x
}

// A number between 0 and 1 that looks like chance, the same on every graphics chip.
const noise = (a: number, b: number): number => {
  const p = vec3(fract(vec3(a, b, a) * 0.1031))
  const q = vec3(p + dot(p, vec3(p.y, p.z, p.x) + 33.33))
  return fract((q.x + q.y) * q.z)
}

// The dragon is smaller in a narrow window.
const big = (): number => {
  return clamp(ratio() * 0.55 + 0.25, 0.6, 1)
}

// Units of the game are window heights, with x = 0 in the middle.
const place = (x: number, y: number): vec2 => {
  return vec2(x / ratio() * 2, y * 2 - 1)
}

// Where we look: x counts from the middle of the hall. In a narrow window we look more to the right, where the statue is.
const pan = (): number => {
  return max(1.78 - ratio(), 0) * 0.36
}

const viewX = (u: number): number => {
  return (u - 0.5) * ratio() + pan()
}

// The part of the window that holds the chat, without the sidebar: x is its middle, y its width.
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

// How many links of the body are to be seen.
const extent = (): number => {
  return clamp(42 + game.at(vec2(0, 0)).x * 0.1, 42, 60)
}

// Every 50 points the sea changes: emerald, midnight, wine, abyss, amber. The game keeps the five colours of the moment in its first row.
// w is one thing more: how much the small life glows, how much the scales play in all colours, how much of the sea shines through the fins.
const colorOf = (n: number, mood: number): vec4 => {
  const light = [vec4(1.9, 1.25, 0.6, 0), vec4(0.95, 1.15, 1.5, 0), vec4(1.8, 0.95, 0.5, 0), vec4(0.8, 0.7, 1.4, 0), vec4(1.9, 1.2, 0.5, 0), vec4(1.9, 1.25, 0.6, 0)]
  const water = [vec4(0.04, 0.13, 0.12, 0.1), vec4(0.035, 0.07, 0.17, 0.3), vec4(0.11, 0.03, 0.058, 0.1), vec4(0.046, 0.036, 0.13, 1), vec4(0.15, 0.092, 0.036, 0.1), vec4(0.04, 0.13, 0.12, 0.1)]
  const scale = [vec4(0.05, 0.33, 0.2, 0.12), vec4(0.52, 0.47, 0.45, 0.35), vec4(0.5, 0.03, 0.03, 0.1), vec4(0.34, 0.42, 0.46, 1), vec4(0.034, 0.03, 0.029, 0.15), vec4(0.05, 0.33, 0.2, 0.12)]
  const gold = [vec4(0.86, 0.59, 0.18, 0), vec4(0.93, 0.89, 0.86, 0.6), vec4(0.95, 0.44, 0.16, 0.1), vec4(0.45, 0.9, 0.85, 0.2), vec4(0.95, 0.52, 0.12, 0.4), vec4(0.86, 0.59, 0.18, 0)]
  const sting = [vec4(1, 0.24, 0.36, 0), vec4(1, 0.46, 0.18, 0), vec4(0.5, 0.42, 1, 0), vec4(1, 0.42, 0.22, 0), vec4(1, 0.25, 0.28, 0), vec4(1, 0.24, 0.36, 0)]
  const k = floor(mod(mood, 5))
  const f = smoothstep(0, 1, fract(mood))
  if (n < 0.5) {
    return vec4(mix(light[k]!, light[k + 1]!, f))
  }
  if (n < 1.5) {
    return vec4(mix(water[k]!, water[k + 1]!, f))
  }
  if (n < 2.5) {
    return vec4(mix(scale[k]!, scale[k + 1]!, f))
  }
  return vec4(n < 3.5 ? mix(gold[k]!, gold[k + 1]!, f) : mix(sting[k]!, sting[k + 1]!, f))
}

// The sun as it shines through the water.
const sun = (): vec3 => {
  return game.at(vec2(4, 0)).rgb
}

// The light that comes from everywhere: the colour of the sea.
const calmLight = (): vec3 => {
  return game.at(vec2(5, 0)).rgb
}

// The dragon: its scales, and its gold.
const scaleInk = (): vec3 => {
  return game.at(vec2(6, 0)).rgb
}

const goldInk = (): vec3 => {
  return game.at(vec2(7, 0)).rgb
}

// The warning glow of the jellyfish.
const alarm = (): vec3 => {
  return game.at(vec2(8, 0)).rgb
}

// What the water itself looks like, far away: x and y from the middle of the window. The sun stands behind the open roof, high on the right.
const hazeAt = (x: number, y: number): vec3 => {
  const c = calmLight()
  return vec3(c * c * 0.9 + c * (0.62 * exp(-sq(x - 0.3) * 1.3 - sq(y - 0.2) * 1.6)))
}

const glareAt = (x: number, y: number): vec3 => {
  // Narrow windows look right into it.
  return vec3(sun() * vec3(1, 0.88, 0.6) * ((0.2 - 0.15 * pan()) * exp(-sq(x - 0.74) * 7 - sq(y - 0.6) * 8)))
}

// ---------------------------------------------------------------- the game

// Row 0: 0 points, combo, combo time, best. 1 light, hurt, -, joy. 2 how far the jaw is open, speed, swim. 3 the last four meals: seconds ago. 4-8 colours.
// Row 1: the body, a chain of 64 links: place xy, direction zw.
// Row 2: 0-10 pearls, 11 a golden one, 12-17 jellyfish: place xy, growth, seed. Row 3: what last happened to each: place, seconds ago, kind (1 pearl, 2 gold, 3 jellyfish).
const headOf = (me: vec4, run: vec4): vec4 => {
  let goal = vec2(me.xy + me.zw * 0.2)
  let wild = 1
  let push = vec2(0, 0)
  for (const q of pointers) {
    if (q.gone <= 0) {
      goal = vec2((q.where.x - 0.5) * ratio(), q.where.y)
      wild = 0
    }
  }
  if (wild > 0.5) {
    // Alone, it looks for the nearest pearl and swims around the jellyfish.
    let best = 9
    for (let k = 0; k < 18; k++) {
      const e = game.at(vec2(k, 2))
      const way = vec2(e.xy - me.xy)
      const far = length(way)
      const ahead = dot(way, me.zw) / max(far, 0.001)
      // A pearl beside its neck cannot be reached: it would swim round it for ever.
      const tight = far < 0.24 * sqrt(max(1 - ahead * ahead, 0)) || (ahead < 0 && far < 0.24) ? 2 : 0
      const cost = far + (1 - ahead) * 0.2 - step(10.5, k) * 0.15 + tight
      if (k < 11.5 && e.z > 0.6 && cost < best) {
        best = cost
        goal = vec2(e.xy)
      }
      if (k > 11.5 && e.z > 0.1) {
        push = vec2(push - way / max(far, 0.001) * smoothstep(0.2, 0.08, far) * 1.7)
      }
    }
  }
  // It turns softly and slows down as it arrives.
  const way = vec2(goal - me.xy)
  const far = length(way)
  const want = vec2(way / max(far, 0.0001) + push)
  const turn = 1 - exp(-dt * (9 - wild * 3.4) * smoothstep(0, 0.05, far))
  const now = normalize(vec2(mix(me.zw, want, turn) + vec2(0.0001, 0)))
  return vec4(vec2(me.xy + now * run.y * dt), now)
}

// Each link follows the one ahead, which has moved on in the meantime. The body is a little stiff, so it never folds.
const linkOf = (i: number): vec4 => {
  const me = game.at(vec2(i, 1))
  const run = game.at(vec2(2, 0))
  const f = field()
  if (abs(me.z) + abs(me.w) < 0.01) {
    return vec4(f.x + 0.12 - i * SPAN * big(), 0.52 + 0.07 * sin(i * 0.16), normalize(vec2(1, -0.4 * cos(i * 0.16))))
  }
  if (i < 0.5) {
    return headOf(me, run)
  }
  const lead = game.at(vec2(i - 1, 1))
  const to = vec2(lead.xy + lead.zw * run.y * dt)
  const way = vec2(to - me.xy)
  const far = max(length(way), 0.0001)
  const unit = normalize(vec2(mix(vec2(way / far), lead.zw, min(run.y * dt * 14, 0.2))))
  return vec4(vec2(to - unit * min(far, SPAN * big())), normalize(vec2(mix(me.zw, unit, 0.5) + vec2(0.0001, 0))))
}

const itemOf = (i: number, row: number): vec4 => {
  const me = game.at(vec2(i, 2))
  const last = game.at(vec2(i, 3))
  const head = game.at(vec2(0, 1))
  const f = field()
  const bad = step(11.5, i)
  const hit = step(length(vec2(me.xy - head.xy)), 0.042) * step(0.6, me.z)
  if (row > 2.5) {
    return hit > 0.5 ? vec4(me.xy, 0, 1 + bad * 2 + step(10.5, i) * (1 - bad)) : vec4(last.xy, min(last.z + max(dt, 0.001), 9), last.w)
  }
  if (me.w < 0.5 || hit > 0.5) {
    const seed = mod(me.w, 900) + 1
    const ready = me.w < 0.5 ? 1 - bad * 0.4 : -noise(i, seed) * 0.8 - bad
    // Side by side at first, each in its own column.
    const column = fract((i * 5 + seed * 7 + noise(i + 1, seed)) / 12)
    const x = f.x + (column - 0.5) * (f.y - 0.12)
    // Some lie low, in open shells on the sand, but not where the statue is.
    const high = max(noise(i + 31, seed * 1.7), step(0.42, x + pan()) * 0.2)
    return vec4(x, high < 0.2 ? 0.17 + high * 0.4 : 0.3 + (high - 0.2) * 0.78, ready, seed)
  }
  const a = noise(i, me.w) * TAU + time * 0.12
  // A pearl on the sand stays in its shell.
  const pace = dt * (0.012 * step(0.27, me.y + bad) + bad * (0.02 + hard() * 0.09))
  return vec4(clamp(me.x + cos(a) * pace, f.x - f.y * 0.5 + 0.04, f.x + f.y * 0.5 - 0.04), clamp(me.y + sin(a * 1.3) * pace, 0.08, 0.95), min(me.z + dt * 1.3, i > 14 + hard() * 5 ? 0 : 1), me.w)
}

const game: Buffer = buffer({ size: [64, 4], float: 32, filter: 'nearest' }, p => {
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  const run = game.at(vec2(2, 0))
  if (p.cell.y > 1.5) {
    return p.cell.x < 17.5 ? itemOf(p.cell.x, p.cell.y) : vec4(0, 0, 0, 0)
  }
  if (p.cell.y > 0.5) {
    return linkOf(p.cell.x)
  }
  let points = now.x
  let combo = now.y
  let left = max(now.z - dt, 0)
  let hurt = 0
  let joy = 0
  let near = 9
  const head = game.at(vec2(0, 1))
  if (left <= 0) {
    combo = 0
  }
  for (let i = 0; i < 18; i++) {
    const e = game.at(vec2(i, 3))
    const it = game.at(vec2(i, 2))
    if (i < 11.5 && it.z > 0.5) {
      near = min(near, length(vec2(it.xy - head.xy - head.zw * 0.03)))
    }
    if (e.z <= 0 && e.w > 0.5) {
      if (e.w > 2.5) {
        hurt = 1
        combo = 0
        points = floor(points * 0.7)
      } else {
        combo = min(combo + 1, 10)
        points += (1 + floor(combo / 3)) * (e.w > 1.5 ? 5 : 1)
        left = 4
        joy = 1
      }
    }
  }
  if (p.cell.x < 0.5) {
    return vec4(min(points, 9999), combo, left, max(now.w, min(points, 9999)))
  }
  if (p.cell.x < 1.5) {
    const goal = floor(points / 50)
    return vec4(abs(goal - mood.x) > 1.6 ? goal : mix(mood.x, goal, 1 - exp(-dt * 0.7)), max(hurt, mood.y * exp(-dt * 2.2)), 0, max(joy, mood.w * exp(-dt * 2.5)))
  }
  if (p.cell.x < 2.5) {
    let far = 0.35
    for (const q of pointers) {
      if (q.gone <= 0) {
        far = length(vec2((q.where.x - 0.5) * ratio() - head.x, q.where.y - head.y))
      }
    }
    const want = (0.42 + 0.18 * smoothstep(0.1, 0.4, far)) * (1 + hard() * 0.4) * smoothstep(0.004, 0.05, far) * (1 - mood.y * 0.35)
    const speed = mix(run.y, want, 1 - exp(-dt * 12))
    return vec4(mix(run.x, smoothstep(0.13, 0.06, near), 1 - exp(-dt * 14)), speed, mod(run.z + speed * dt * 0.4 / SPAN / big(), TAU * 20), 0)
  }
  if (p.cell.x < 3.5) {
    const old = vec4(min(game.at(vec2(3, 0)) + max(dt, 0.001), 9))
    return joy > 0.5 ? vec4(0, old.x, old.y, old.z) : old
  }
  return colorOf(p.cell.x - 4, mood.x)
})

// ---------------------------------------------------------------- made once

const stroke = (x: number, y: number, ax: number, ay: number, bx: number, by: number): number => {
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
    return min(stroke(x, y, 0.06, -0.48, 0.06, 0.48), stroke(x, y, 0.06, 0.48, -0.16, 0.32))
  }
  if (n < 2.5) {
    return min(arc(x, y - 0.21, 0.27, -0.11, 0.46), min(stroke(x, y, 0.21, 0.04, -0.27, -0.48), stroke(x, y, -0.27, -0.48, 0.28, -0.48)))
  }
  if (n < 3.5) {
    return min(arc(x, y - 0.24, 0.24, -0.25, 0.42), arc(x, y + 0.22, 0.26, -0.42, 0.25))
  }
  if (n < 4.5) {
    return min(stroke(x, y, 0.1, 0.48, -0.3, -0.2), min(stroke(x, y, -0.3, -0.2, 0.32, -0.2), stroke(x, y, 0.14, 0.1, 0.14, -0.48)))
  }
  if (n < 5.5) {
    return min(arc(x, y + 0.19, 0.29, -0.4, 0.34), min(stroke(x, y, -0.17, 0.48, 0.24, 0.48), stroke(x, y, -0.17, 0.48, -0.2, 0.04)))
  }
  if (n < 6.5) {
    return min(abs(length(vec2(x, y + 0.2)) - 0.28), stroke(x, y, -0.25, -0.08, 0.1, 0.48))
  }
  if (n < 7.5) {
    return min(stroke(x, y, -0.28, 0.48, 0.28, 0.48), stroke(x, y, 0.28, 0.48, -0.1, -0.48))
  }
  if (n < 8.5) {
    return min(abs(length(vec2(x, y - 0.26)) - 0.22), abs(length(vec2(x, y + 0.22)) - 0.26))
  }
  return min(abs(length(vec2(x, y - 0.2)) - 0.28), stroke(x, y, 0.25, 0.08, -0.1, -0.48))
}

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

// Ten digits, as distances to their lines.
const font = buffer({ size: [640, 96], once: true }, p => {
  const n = floor(p.uv.x * 10)
  return vec4(glyph(n, (fract(p.uv.x * 10) - 0.5) * 1.05, (p.uv.y - 0.5) * 1.4), 0, 0, 1)
})

// Rough stone: soft clouds, fine grain, cracks between uneven cells, pits.
const grain = buffer({ size: [224, 224], float: 16, once: true, filter: 'mipmap', wrap: 'repeat' }, p => {
  let cloud = 0
  let fine = 0
  let a = 0.5
  let f = 1
  for (let i = 0; i < 6; i++) {
    cloud += a * tile(p.uv.x * 4 * f + i * 5, p.uv.y * 4 * f, 4 * f, 4 * f)
    fine += a * tile(p.uv.x * 16 * f, p.uv.y * 16 * f + i * 3, 16 * f, 16 * f)
    a = a * 0.52
    f = f * 2
  }
  const wx = p.uv.x * 6 + (tile(p.uv.x * 12, p.uv.y * 12, 12, 12) - 0.5) * 0.9
  const wy = p.uv.y * 6 + (tile(p.uv.x * 12 + 5, p.uv.y * 12 + 3, 12, 12) - 0.5) * 0.9
  let one = 9
  let two = 9
  for (let i = -1; i < 2; i++) {
    for (let j = -1; j < 2; j++) {
      const cx = floor(wx) + i
      const cy = floor(wy) + j
      const d = length(vec2(cx + noise(mod(cx, 6), mod(cy, 6) + 11) - wx, cy + noise(mod(cx, 6) + 31, mod(cy, 6)) - wy))
      if (d < one) {
        two = one
        one = d
      } else if (d < two) {
        two = d
      }
    }
  }
  return vec4(cloud, fine, two - one, one)
})

const smin = (a: number, b: number, k: number): number => {
  const h = max(k - abs(a - b), 0) / k
  return min(a, b) - h * h * k * 0.25
}

const smax = (a: number, b: number, k: number): number => {
  const h = max(k - abs(a - b), 0) / k
  return max(a, b) + h * h * k * 0.25
}

// A ball with three radii; small is the smallest of them.
const egg = (x: number, y: number, z: number, small: number): number => {
  return (length(vec3(x, y, z)) - 1) * small
}

const rod = (p: vec3, a: vec3, b: vec3, ra: number, rb: number): number => {
  const pa = vec3(p - a)
  const ba = vec3(b - a)
  const h = clamp(dot(pa, ba) / dot(ba, ba), 0, 1)
  return length(vec3(pa - ba * h)) - mix(ra, rb, h)
}

// A giant stone face with closed eyes. It looks towards -z; the chin is at y -1.
const face = (q: vec3): number => {
  const x = abs(q.x)
  const y = q.y
  const z = q.z
  const front = smoothstep(0, -0.3, z)
  let d = smin(egg(x / 0.7, (y - 0.22) / 0.82, (z - 0.1) / 0.84, 0.72), egg(x / 0.62, (y + 0.34) / 0.68, (z + 0.07) / 0.67, 0.64), 0.25)
  // Cheeks and chin.
  d = smin(d, length(vec3(x - 0.34, y + 0.24, z + 0.5)) - 0.2, 0.28)
  d = smin(d, egg(x / 0.2, (y + 0.88) / 0.14, (z + 0.58) / 0.15, 0.15), 0.2)
  // The hollows of the eyes, the arched brows, then the closed lids with their lash line and fold.
  d = smax(d, -egg((x - 0.28) / 0.25, y / 0.15, (z + 0.82) / 0.165, 0.16), 0.12)
  const o = x - 0.285
  const bow = y - 0.215 + 1.55 * sq(x - 0.33)
  d -= 0.055 * front * exp(-sq(bow / 0.042) / (1 + 9.6 * sq(x - 0.33))) * smoothstep(0.7, 0.5, x)
  d = smin(d, egg(o / 0.195, (y + 0.015) / 0.115, (z + 0.585) / 0.13, 0.125), 0.03)
  d += (0.028 * exp(-sq((y + 0.062 - 0.9 * o * o) / 0.013)) + 0.014 * exp(-sq((y - 0.075 + 1.5 * o * o) / 0.013))) * smoothstep(0.23, 0.17, abs(o)) * front
  // The nose.
  d = smin(d, rod(vec3(x, y, z), vec3(0, 0.14, -0.73), vec3(0, -0.33, -0.9), 0.055, 0.095), 0.1)
  d = smin(d, egg((x - 0.115) / 0.075, (y + 0.38) / 0.07, (z + 0.8) / 0.09, 0.075), 0.06)
  // The mouth, with a faint smile.
  const smile = x * x * 0.55
  d = smin(d, egg((x - 0.075) / 0.18, (y + 0.575 - smile) / 0.056, (z + 0.725) / 0.1, 0.065), 0.045)
  d = smin(d, egg(x / 0.2, (y + 0.69 - smile) / 0.07, (z + 0.7) / 0.115, 0.08), 0.045)
  d += 0.035 * exp(-sq((y + 0.628 - smile) / 0.012)) * smoothstep(0.31, 0.22, x) * front
  // Long ears.
  d = smin(d, egg((x - 0.71) / 0.06, (y + 0.03) / 0.24, (z - 0.02) / 0.13, 0.07), 0.05)
  return smin(d, egg((x - 0.7) / 0.05, (y + 0.44) / 0.27, z / 0.08, 0.06), 0.05)
}

// The band around the forehead and the tall crown of petals.
const crown = (q: vec3): number => {
  const r = length(vec2(q.x / 0.7, (q.z - 0.1) / 0.84))
  const a = atan(q.x, 0.1 - q.z)
  const up = q.y - 0.5
  const bead = 0.03 * abs(cos(a * 13)) * smoothstep(0.085, 0.02, abs(up)) + 0.02 * smoothstep(0.03, 0.02, abs(abs(up) - 0.095))
  const band = max(abs(up) - 0.12, abs(r - 0.93) * 0.72 - 0.075) - bead
  const t = (q.y - 0.6) / 0.27
  const n = clamp(floor(t), 0, 4)
  const f = clamp(t - n, 0, 1)
  const petal = abs(cos(a * (9 - n) + n * 1.57))
  const cone = max((r - (0.97 - n * 0.155 + 0.05 * sin(f * 3.1416) + 0.05 * petal * f - 0.1 * f)) * 0.7, max(0.55 - q.y, q.y - 1.9))
  return min(band, cone) * 0.8
}

// Broken at the crown and worn by the sea.
const statue = (q: vec3): number => {
  const rough = grain.sample(vec2(q.x * 0.21 + q.z * 0.2 + 0.1, q.y * 0.2 + 0.6), 1)
  const whole = min(face(q), crown(q))
  const bite = 0.36 - length(vec3(q.x - 0.62, q.y - 1.12, q.z + 0.35)) + rough.x * 0.45
  return smax(whole, bite, 0.03) + (0.5 - rough.x) * 0.05 + 0.02 * smoothstep(0.05, 0, rough.z)
}

// ---------------------------------------------------------------- the drowned temple, made once

// The view: from low above the sand, a little upwards.
const EYE = 1.6
const LENS = 0.8

const lookAt = (x: number, y: number): vec3 => {
  return vec3(x * LENS, y * LENS + 0.1, 1)
}

const sunDir = (): vec3 => {
  return vec3(0.557, 0.658, -0.507)
}

// Beams of light come down through holes in the roof: where each meets the sand (x, z), how wide, and to which of three groups it belongs.
const beam = (p: vec3): vec3 => {
  const g = vec2(p.x - p.y * 0.838, p.z - p.y * 0.338)
  const holes = [vec4(1.9, 7.4, 1.35, 0), vec4(-1.4, 13, 0.8, 1), vec4(3.2, 17, 1.1, 2), vec4(-3.6, 18.5, 0.7, 0), vec4(0.4, 28, 1.8, 1), vec4(-5.4, 10.6, 0.6, 2), vec4(5, 25, 1.2, 1), vec4(-1, 38, 2.5, 0), vec4(-0.7, 16, 0.6, 2), vec4(-7, 24, 1.2, 1)]
  let sum = vec3(0, 0, 0)
  for (let i = 0; i < 10; i++) {
    const h = holes[i]!
    const lit = smoothstep(1.2, 0.5, length(vec2(g - h.xy)) / h.z)
    sum = vec3(sum + lit * vec3(h.w < 0.5 ? 1 : 0, abs(h.w - 1) < 0.5 ? 1 : 0, h.w > 1.5 ? 1 : 0))
  }
  return sum
}

// The sand, with banks of rubble along both sides.
const ground = (x: number, z: number): number => {
  const g = grain.sample(vec2(x * 0.031, z * 0.031), 0).xy
  const bank = smoothstep(2.6, 7, abs(x - 0.2))
  return (g.x - 0.5) * 0.7 + bank * (g.x * 2.2 - 0.35 + (g.y - 0.5) * 0.7)
}

// Two rows of columns, joined by arches. Some are broken, and of some arches only the ends are left.
const nave = (p: vec3): number => {
  const id = clamp(floor((p.z - 4) / 5.5), 0, 6)
  const z = p.z - 6.75 - id * 5.5
  const right = step(0.3, p.x)
  const x = abs(p.x - 0.3) - 5.4
  const tall = [9, 9, 3.4, 9, 9, 9, 9, 0.6, 4.6, 9, 2.4, 9, 9, 9]
  const gap = [vec2(0.1, 2.75), vec2(0.1, 2.2), vec2(0.75, 2.9), vec2(0.1, 1.75), vec2(9, 9), vec2(9, 9), vec2(9, 9)]
  const hole = gap[floor(id)]!
  const a = atan(z, x)
  const flute = 0.04 * abs(cos(a * 8)) * smoothstep(0.5, 0.9, p.y) * smoothstep(6.4, 6, p.y)
  const wide = 0.7 - p.y * 0.012 + 0.3 * smoothstep(0.75, 0.3, p.y) + 0.34 * smoothstep(6.3, 7, p.y)
  const slab = max(max(abs(x), abs(z)) - 1.12, abs(p.y - 7.2) - 0.2)
  const top = max(p.y - tall[floor(id + right * 7)]! - sin(a * 3 + id) * 0.25, p.y - 7.4)
  const pillar = max(min((length(vec2(x, z)) - wide + flute) * 0.8, slab), top)
  const v = p.y - 7.3
  const turned = atan(max(v, 0), p.x - 0.3)
  const ring = max(max(abs(length(vec2(p.x - 0.3, max(v, 0))) - 5.35) - 0.5, abs(z) - 0.55), max(-v, min(turned - hole.x, hole.y - turned) * 3.2))
  // The next ones are never nearer than this.
  return min(min(pillar, ring), abs(z) > 2.75 ? 9 : 4.38 - abs(z))
}

// Fallen blocks, half sunk in the sand.
const blocks = (p: vec3): number => {
  const c = vec2(floor(p.x / 2.6), floor(p.z / 3.4))
  const a = noise(c.x, c.y) * 6
  const x = p.x - (c.x + 0.3 + 0.4 * noise(c.x + 9, c.y)) * 2.6
  const z = p.z - (c.y + 0.3 + 0.4 * noise(c.x, c.y + 9)) * 3.4
  const wide = 0.16 + 0.34 * noise(c.x + 3, c.y + 5)
  const y = p.y - wide * 0.3
  const u = x * cos(a) + z * sin(a)
  const v = z * cos(a) - x * sin(a)
  const w = y * 0.94 + u * 0.34
  const k = u * 0.94 - y * 0.34
  return length(max(vec3(abs(k) - wide * 1.3, abs(v) - wide, abs(w) - wide * 0.7), vec3(0, 0, 0))) - 0.05 + step(0.6, noise(c.x + 20, c.y + 62)) * 5
}

const hallAt = (p: vec3): number => {
  return min(min(p.y - ground(p.x, p.z), nave(p)), blocks(p))
}

// Wind of the sea in the sand: long crests that wander.
const ripple = (x: number, z: number): number => {
  const g = grain.sample(vec2(x * 0.05, z * 0.05), 0).x
  return sin(z * 7.5 + x * 1.2 + g * 26)
}

// The hall: light from the sun, light from everywhere, distance, and how much weed grows there.
const hall = buffer({ float: 16, once: true }, p => {
  const d = lookAt(viewX(p.uv.x), p.uv.y - 0.5)
  const eye = vec3(0, EYE, 0)
  let t = 2
  for (let i = 0; i < 64; i++) {
    const h = hallAt(vec3(eye + d * t))
    if (h < 0.001 * t || t > 60) {
      break
    }
    t += h * 0.8
  }
  const q = vec3(eye + d * min(t, 60))
  const far = step(60, t)
  const e = 0.002 * t
  const f = hallAt(q)
  const flatN = normalize(vec3(hallAt(vec3(q.x + e, q.y, q.z)) - f, hallAt(vec3(q.x, q.y + e, q.z)) - f, hallAt(vec3(q.x, q.y, q.z + e)) - f))
  // Rough stone and ripples in the sand.
  const sand = smoothstep(0.03, 0.01, q.y - ground(q.x, q.z)) * smoothstep(0.75, 0.95, flatN.y)
  const at = vec2(q.x * 0.21 + q.z * 0.13, q.y * 0.17 + q.z * 0.21)
  const rough = grain.sample(at, 1)
  const side = grain.sample(vec2(at.x + 0.006, at.y), 1)
  const up = grain.sample(vec2(at.x, at.y + 0.006), 1)
  const stone = vec2(vec2(side.y - rough.y, up.y - rough.y) * 4 * (1 - sand * 0.7))
  const crest = (ripple(q.x, q.z + 0.05) - ripple(q.x, q.z)) * 0.6 * sand * smoothstep(17, 5, t)
  const n = normalize(vec3(flatN - vec3(stone.x, stone.y, stone.x * 0.5 + crest)))
  const l = sunDir()
  let shade = 1
  let u = 0.1
  for (let i = 0; i < 20; i++) {
    const h = hallAt(vec3(q + flatN * 0.03 + l * u))
    shade = min(shade, 7 * h / u)
    u += clamp(h, 0.1, 0.9)
  }
  let dark = 0
  for (let i = 1; i < 5; i++) {
    dark += max(i * 0.16 - hallAt(vec3(q + flatN * (i * 0.16))), 0) / i
  }
  const b = beam(q)
  const lit = min(b.x + b.y + b.z, 1.3)
  const paint = (0.45 + 0.8 * rough.x) * mix(mix(0.6, 1, smoothstep(0, 0.1, rough.z)), 0.85 + 0.12 * ripple(q.x, q.z) * smoothstep(17, 5, t), sand)
  const key = max(dot(n, l), 0) * smoothstep(0, 1, clamp(shade, 0, 1)) * (0.1 + lit) * paint
  const soft = clamp(1 - dark * 1.4, 0.05, 1) * (0.55 + 0.45 * n.y) * paint
  const weed = smoothstep(0.35, 0.8, n.y + (rough.x - 0.5) * 1.6) * (1 - sand)
  return vec4(key * (1 - far), soft * (1 - far), min(t, 60), weed)
})

// The statue: a head as high as a house, sunk into the sand on the right.
const HEADX = 4.55
const HEADY = 1.62
const HEADZ = 8.6

const idolAt = (p: vec3): number => {
  const v = vec3((p - vec3(HEADX, HEADY, HEADZ)) / 1.78)
  const q = vec3(dot(v, vec3(0.9112, -0.1676, -0.3764)), dot(v, vec3(0.2002, 0.9785, 0.049)), dot(v, vec3(0.3601, -0.12, 0.9252)))
  return min(statue(q) * 1.78, p.y - ground(p.x, p.z))
}

// The statue: light from the sun, light from everywhere, weed, and the distance, all of them less where it is not solid.
// The sand around it: how much of both lights the statue takes away, below zero.
const idol = buffer({ size: [704, 960], float: 16, once: true }, p => {
  const d = lookAt(p.uv.x * 0.7333 + 0.24, p.uv.y - 0.5)
  const eye = vec3(0, EYE, 0)
  let t = 5
  let close = 1
  let edge = 5
  for (let i = 0; i < 48; i++) {
    const h = idolAt(vec3(eye + d * t))
    if (h / t < close) {
      close = h / t
      edge = t
    }
    if (h < 0.001 * t || t > 20) {
      break
    }
    t += h * 0.9
  }
  // Rays that only just pass by belong to its soft outline.
  t = edge
  const q = vec3(eye + d * t)
  const e = 0.0015 * t
  const f = idolAt(q)
  const flatN = normalize(vec3(idolAt(vec3(q.x + e, q.y, q.z)) - f, idolAt(vec3(q.x, q.y + e, q.z)) - f, idolAt(vec3(q.x, q.y, q.z + e)) - f))
  const at = vec2(q.x * 0.23 + q.z * 0.17, q.y * 0.23)
  const rough = grain.sample(at, 0.5)
  const side = grain.sample(vec2(at.x + 0.005, at.y), 0.5)
  const up = grain.sample(vec2(at.x, at.y + 0.005), 0.5)
  const n = normalize(vec3(flatN - vec3((side.y - rough.y) * 4, (up.y - rough.y) * 4, 0)))
  const l = sunDir()
  let shade = 1
  let u = 0.06
  for (let i = 0; i < 20; i++) {
    const h = idolAt(vec3(q + flatN * 0.02 + l * u))
    shade = min(shade, 9 * h / u)
    u += clamp(h, 0.07, 0.6)
  }
  let dark = 0
  for (let i = 1; i < 5; i++) {
    dark += max(i * 0.13 - idolAt(vec3(q + flatN * (i * 0.13))), 0) / i
  }
  const sunny = smoothstep(0, 1, clamp(shade, 0, 1))
  const open = clamp(1 - dark * 1.7, 0.05, 1)
  const inside = smoothstep(0, 0.12, p.uv.x) * smoothstep(1, 0.94, p.uv.x)
  if (q.y - ground(q.x, q.z) < 0.02) {
    const near = smoothstep(3.6, 2, length(vec2(q.x - HEADX, q.z - HEADZ))) * inside
    return vec4((sunny - 1) * near, (open - 1) * near, 0, 0)
  }
  const b = beam(q)
  const lit = min(b.x + b.y + b.z, 1.3)
  const paint = (0.45 + 0.8 * rough.x) * mix(0.6, 1, smoothstep(0, 0.08, rough.z))
  const key = max(dot(n, l), 0) * sunny * (0.12 + lit) * paint
  const soft = open * (0.6 + 0.4 * n.y) * paint
  const weed = smoothstep(0.3, 0.9, n.y + (rough.x - 0.5) * 1.8)
  return vec4(vec4(key, soft, weed, t) * (smoothstep(0.0021, 0.0009, close) * inside))
})

// The statue in front of the hall: light from the sun, light from everywhere, distance, weed.
// Its picture is smoothed only here, after both are put together, or a dark line would show where the stone meets the sand.
const bothAt = (uv: vec2): vec4 => {
  const h = hall.sample(uv)
  const x = (viewX(uv.x) - 0.24) / 0.7333 * 704 - 0.5
  const y = uv.y * 960 - 0.5
  let sum = vec4(0, 0, 0, 0)
  for (let i = 0; i < 4; i++) {
    const right = mod(i, 2)
    const up = floor(i / 2)
    const g = idol.at(vec2(clamp(floor(x) + right, 0, 703), clamp(floor(y) + up, 0, 959)))
    const rest = 1 - min(g.w / 7, 1)
    const one = vec4(h.x * rest * (1 + min(g.x, 0)) + max(g.x, 0), h.y * rest * (1 + min(g.y, 0)) + max(g.y, 0), h.z * rest + g.w, h.w * rest + g.z * 0.9)
    sum = vec4(sum + one * (mix(1 - fract(x), fract(x), right) * mix(1 - fract(y), fract(y), up)))
  }
  return sum
}

const brightAt = (uv: vec2): number => {
  const m = bothAt(uv)
  return m.x + m.y + m.z * 0.04
}

// Both in one picture. Along every edge it is a little smoothed, so that no steps are to be seen.
const temple = buffer({ float: 16, once: true }, p => {
  const o = vec2(1 / size.x, 1 / size.y)
  const slope = vec2(brightAt(vec2(p.uv.x + o.x, p.uv.y)) - brightAt(vec2(p.uv.x - o.x, p.uv.y)), brightAt(vec2(p.uv.x, p.uv.y + o.y)) - brightAt(vec2(p.uv.x, p.uv.y - o.y)))
  const steep = length(slope)
  const along = vec2(vec2(-slope.y, slope.x) / (steep + 0.0001) * o)
  const plain = bothAt(p.uv)
  const near = vec4(bothAt(vec2(p.uv + along * 0.8)) + bothAt(vec2(p.uv - along * 0.8)))
  const wide = vec4(bothAt(vec2(p.uv + along * 2)) + bothAt(vec2(p.uv - along * 2)))
  return vec4(mix(plain, vec4(plain * 0.26 + near * 0.22 + wide * 0.15), smoothstep(0.06, 0.25, steep)))
})

// Beams of light in the water, in three groups that brighten and dim by turns. w is how clearly the stone behind is seen: 1 near, towards 0 far away.
const rays = buffer({ scale: 0.25, once: true }, p => {
  const d = lookAt(viewX(p.uv.x), p.uv.y - 0.5)
  let sum = vec3(0, 0, 0)
  let t = 2.5
  for (let i = 0; i < 60; i++) {
    const s = t * 0.045
    t += s
    const q = vec3(vec3(0, EYE, 0) + d * t)
    sum = vec3(sum + beam(q) * step(0, q.y) * s * exp(-t * 0.06))
  }
  return vec4(vec3(clamp(sum * 0.16, 0, 1)), exp(-temple.sample(p.uv).z * 0.066))
})

// ---------------------------------------------------------------- small pictures, made once

// Overlapping scales, 8 by 8: how high, and which one it is. x runs towards the tail, y around the body.
const scaleAt = (x: number, y: number): vec2 => {
  let best = vec2(-9, 0)
  for (let i = -2; i < 2; i++) {
    for (let j = -1; j < 2; j++) {
      const col = floor(x) + i
      const odd = mod(col, 2) * 0.5
      const row = floor(y - odd) + j
      const seed = noise(mod(col, 8) + 1, mod(row, 8) + 3)
      const dx = x - col - 0.06 * seed
      const dy = (y - odd - row - 0.5) * 2
      // A shield with a blunt point.
      const wide = 1.12 * sqrt(max(1 - sq(max(dx - 0.55, 0) / 1.02), 0)) * smoothstep(-0.35, 0.25, dx)
      const edge = min((wide - abs(dy)) * 0.5, 1.55 - dx - abs(dy) * 0.12)
      if (edge > 0) {
        const keel = exp(-sq(dy * 6)) * 0.07 * smoothstep(1.5, 0.6, dx)
        const h = 0.25 + 0.34 * dx + 0.12 * (1 - dy * dy) + keel - 0.17 * exp(-edge * 13) - 0.008 * sin(edge * 70) * smoothstep(0.5, 0.05, edge)
        if (h > best.x) {
          best = vec2(h, seed)
        }
      }
    }
  }
  return best
}

const skin = buffer({ size: [512, 512], once: true, filter: 'mipmap', wrap: 'repeat' }, p => {
  const x = p.uv.x * 8
  const y = p.uv.y * 8
  const h = scaleAt(x, y)
  const nx = scaleAt(x + 0.03, y).x - scaleAt(x - 0.03, y).x
  const ny = scaleAt(x, y + 0.03).x - scaleAt(x, y - 0.03).x
  return vec4(clamp(nx * 5 + 0.5, 0, 1), clamp(ny * 5 + 0.5, 0, 1), clamp(h.x, 0, 1), h.y)
})

// Where light that enters at a spot of the surface meets the floor.
const bent = (x: number, y: number): vec2 => {
  const waves = [vec3(3, 2, 0.74), vec3(-2, 3, 0.26), vec3(3, -1, 0.22), vec3(1, 1, 0.42), vec3(1, -3, 0.67), vec3(-2, 1, 0.77)]
  let gx = 0
  let gy = 0
  for (let i = 0; i < 6; i++) {
    const k = waves[i]!
    const s = cos(TAU * (k.x * x + k.y * y + k.z)) / (2 + k.x * k.x + k.y * k.y)
    gx += k.x * s
    gy += k.y * s
  }
  return vec2(x + gx * 0.055, y + gy * 0.055)
}

// The net of light on the floor of the sea, and soft clouds. Small, because other pictures say where to read it.
const web = buffer({ size: [192, 192], once: true, filter: 'mipmap', wrap: 'repeat' }, p => {
  let light = 0
  for (let i = 0; i < 30; i++) {
    for (let j = 0; j < 30; j++) {
      const a = vec2(bent(p.uv.x + (i - 14.5) * 0.0076, p.uv.y + (j - 14.5) * 0.0076) - p.uv)
      light += exp(-dot(a, a) * 7500)
    }
  }
  let cloud = 0
  let s = 0.5
  let f = 1
  for (let i = 0; i < 5; i++) {
    cloud += s * tile(p.uv.x * 4 * f + i * 5, p.uv.y * 4 * f, 4 * f, 4 * f)
    s = s * 0.5
    f = f * 2
  }
  return vec4(clamp(light * 0.045, 0, 1), cloud, 0, 1)
})

// The head of the dragon: x forward, y up, z to either side. The neck is at the left, the nose at x 0.6.
const lipAt = (x: number): number => {
  return -0.066 - 0.024 * sin(x * 13 - 0.6)
}

const hornAt = (p: vec3): number => {
  const ring = 0.0022 * sin(p.x * 130 + p.y * 60)
  let d = rod(p, vec3(-0.18, 0.165, 0.075), vec3(-0.42, 0.33, 0.14), 0.054, 0.036) + ring
  d = smin(d, rod(p, vec3(-0.42, 0.33, 0.14), vec3(-0.84, 0.35, 0.25), 0.036, 0.004) + ring, 0.02)
  d = smin(d, rod(p, vec3(-0.4, 0.32, 0.135), vec3(-0.55, 0.47, 0.18), 0.028, 0.003), 0.02)
  d = min(d, rod(p, vec3(-0.04, 0.17, 0.125), vec3(-0.37, 0.235, 0.24), 0.036, 0.003))
  d = min(d, rod(p, vec3(-0.22, -0.03, 0.15), vec3(-0.5, 0.02, 0.29), 0.036, 0.003))
  d = min(d, rod(p, vec3(-0.18, -0.12, 0.12), vec3(-0.42, -0.18, 0.23), 0.03, 0.003))
  // Two pairs of fangs, and a row of teeth along the lip.
  const one = step(p.x, 0.37)
  d = min(d, rod(vec3(p.x + one * 0.12, p.y, p.z - one * 0.017), vec3(0.44, -0.04, 0.052), vec3(0.425, -0.165 + one * 0.03, 0.06), 0.019, 0.002))
  const low = p.y - lipAt(p.x)
  const tooth = length(vec2(mod(p.x, 0.05) - 0.025, p.z - 0.08)) - 0.014 - low * 0.3
  return min(d, max(tooth * 0.9, max(abs(p.x - 0.13) - 0.15, low - 0.02)))
}

const skullAt = (q: vec3): number => {
  const p = vec3(q.x, q.y, abs(q.z))
  const x = p.x
  const y = p.y
  const z = p.z
  const lip = lipAt(x) - y
  // Neck, brain and cheeks; the upper jaw is flat below, with a wavy lip.
  let d = smin(rod(p, vec3(-0.25, 0, 0), vec3(-1.1, 0, 0), 0.15, 0.165), egg((x + 0.16) / 0.29, (y - 0.05) / 0.185, z / 0.175, 0.18), 0.12)
  const snout = smin(rod(vec3(x, y * 1.1, z), vec3(-0.02, 0.05, 0), vec3(0.46, 0.012, 0), 0.138, 0.08), egg((x - 0.51) / 0.088, (y - 0.035) / 0.07, z / 0.104, 0.07), 0.07)
  d = smin(d, smax(snout, lip, 0.02), 0.1)
  d = smin(d, egg((x + 0.16) / 0.18, (y + 0.05) / 0.115, (z - 0.1) / 0.09, 0.1), 0.06)
  // Nostrils, and folds over the nose.
  d = smin(d, length(vec3(x - 0.525, y - 0.074, z - 0.062)) - 0.032, 0.03)
  d = smax(d, 0.023 - length(vec3(x - 0.565, y - 0.08, z - 0.08)), 0.02)
  d -= 0.007 * sin(x * 66) * smoothstep(0.14, 0.24, x) * smoothstep(0.46, 0.38, x) * smoothstep(0, 0.07, y)
  // Eyes deep under heavy brows.
  d = smax(d, 0.064 - length(vec3(x - 0.075, y - 0.082, z - 0.165)), 0.05)
  d = min(d, length(vec3(x - 0.068, y - 0.082, z - 0.103)) - 0.05)
  d = smin(d, rod(p, vec3(0.24, 0.072, 0.07), vec3(-0.04, 0.17, 0.125), 0.012, 0.046), 0.05)
  return min(d, hornAt(p))
}

// The beard, three spikes that are one, and the lower teeth.
const thornAt = (p: vec3): number => {
  const spike = clamp(floor((p.x - p.y * 0.95) / 0.165 - 1.45), -1, 1) * 0.165
  const one = step(p.x, 0.32)
  return min(rod(vec3(p.x - spike, p.y, p.z), vec3(0.15, -0.16, 0), vec3(-0.01, -0.325, 0), 0.034, 0.002), rod(vec3(p.x + one * 0.135, p.y, p.z - one * 0.011), vec3(0.385, -0.1, 0.045), vec3(0.383, -0.005 - one * 0.02, 0.05), 0.016, 0.002))
}

// The lower jaw, closed.
const jawAt = (q: vec3): number => {
  const p = vec3(q.x, q.y, abs(q.z))
  let d = rod(p, vec3(-0.2, -0.115, 0.085), vec3(0.4, -0.13, 0.03), 0.058, 0.042)
  d = smin(d, egg((p.x - 0.42) / 0.075, (p.y + 0.135) / 0.05, p.z / 0.06, 0.05), 0.05)
  d = smax(d, p.y - lipAt(p.x) + 0.03, 0.015)
  return smin(d, thornAt(p), 0.012)
}

// Three pictures side by side, each from -1 to 1 across and 0 to 2 up: a sea fan, a branching coral, an open shell.
// x is the sunlight on it, y the light from all around, z a second colour, w how solid it is.

// A tree that forks again and again, no two forks alike: x is the distance to its nearest branch, y how far out that is,
// zw the way out of the branch, longer towards its edge. The first two forks are tried on both sides, so that no branch is cut in two.
const treeAt = (x: number, y: number, wide: number, spread: number, seed: number): vec4 => {
  let best = vec4(9, 0, 0, 0)
  for (let j = 0; j < 4; j++) {
    let px = x
    let py = y
    let s = 1
    let id = seed
    let tilt = 0
    for (let i = 0; i < 9; i++) {
      const t = clamp(py / 0.42, 0, 1)
      const ox = px + 0.1 * sin(t * 3.14) * (noise(id, 1) - 0.5)
      const oy = py - t * 0.42
      const thick = wide * (1 - 0.2 * t)
      const long = length(vec2(ox, oy))
      if ((long - thick) / s < best.x) {
        const c = cos(tilt) / thick
        const u = sin(tilt) / thick
        best = vec4((long - thick) / s, (i + t) / 9, ox * c + oy * u, oy * c - ox * u)
      }
      const right = i < 0.5 ? mod(j, 2) : i < 1.5 ? floor(j / 2) : step(0, px)
      id = mod(id * 2 + right, 997)
      const turn = spread * (0.62 + 0.76 * noise(id, 2)) * (right * 2 - 1)
      const grow = 1.2 + 0.16 * noise(id, 4)
      const qx = px
      const qy = py - 0.4
      px = (qx * cos(turn) - qy * sin(turn)) * grow
      py = (qy * cos(turn) + qx * sin(turn)) * grow
      s = s * grow
      tilt += turn
    }
  }
  return best
}

const reef = buffer({ size: [1536, 512], once: true, filter: 'mipmap' }, p => {
  const tileX = p.uv.x * 3
  const n = floor(tileX)
  const x = fract(tileX) * 2 - 1
  const y = p.uv.y * 2
  const edge = smoothstep(1, 0.96, abs(x)) * smoothstep(2, 1.95, y)
  const fine = 0.005
  // The sea fan: veins, and a fine net between them.
  const vein = treeAt(x, y, 0.034, 0.42, 3)
  const r = length(vec2(x * 0.98, y - 0.72))
  const wave = grain.sample(vec2(x * 0.35 + 0.2, y * 0.35)).x
  const rim = 0.86 + 0.3 * (wave - 0.5) - r
  const mesh = grain.sample(vec2(x * 3.6 + wave * 0.3, y * 3)).z
  const threads = smoothstep(0.2, 0.08, mesh) * smoothstep(0, 0.06, rim) * smoothstep(0.2, 0.55, y + abs(x) * 0.3)
  const fan = max(smoothstep(fine, -fine, vein.x) * smoothstep(-0.02, 0.05, rim + step(y, 0.5)), threads * 0.8)
  const fanLight = 0.35 + 0.5 * wave + 0.4 * smoothstep(0.35, 0, rim)
  // The coral: round branches, lit from the right, pale at the ends.
  const twig = treeAt(x, y, 0.085, 0.5, 11)
  const nz = sqrt(max(1 - dot(twig.zw, twig.zw), 0))
  const lit = max(twig.z * 0.557 + twig.w * 0.658 + nz * 0.507, 0)
  const pore = grain.sample(vec2(x * 2.2, y * 2.2)).w
  // The shell: a ribbed fan that stands open over a flat bowl.
  const sy = y - 0.62
  const angle = atan(x, sy + 0.12)
  const far = length(vec2(x, sy + 0.12))
  const rib = 0.5 + 0.5 * cos(angle * 15)
  const lidIn = smoothstep(0.012, -0.012, far - 0.96 - 0.035 * rib) * smoothstep(1.62, 1.55, abs(angle))
  const bowl = length(vec2(x * 1.02, (sy + 0.16) * 2.3 + 0.1 * x * x))
  const bowlRib = 0.5 + 0.5 * cos(atan(x, -(sy + 0.05) * 2) * 13)
  const lip = smoothstep(0.012, -0.012, bowl - 0.97 - 0.03 * bowlRib)
  const inner = smoothstep(0.9, 0.86, bowl)
  const lidLight = (0.3 + 0.7 * smoothstep(0.1, 0.8, far)) * mix(1, 0.66 + 0.34 * rib, smoothstep(0.3, 0.95, far)) * (0.78 + 0.32 * sin(angle + 0.9))
  const bowlLight = mix(0.75 + 0.25 * bowlRib, 0.4 + 0.45 * smoothstep(-0.5, 0.9, x - sy * 2) , inner)
  const shell = max(lidIn, lip)
  if (n < 0.5) {
    return vec4(fanLight, 0.4 + 0.6 * vein.y, smoothstep(fine, -fine, vein.x), fan * edge)
  }
  if (n < 1.5) {
    return vec4(lit * (0.75 + 0.35 * pore) * (0.45 + 0.55 * twig.y), (0.3 + 0.7 * twig.y) * (0.5 + 0.5 * nz), twig.y, smoothstep(fine, -fine, twig.x) * edge)
  }
  return vec4(mix(lidLight, bowlLight, lip), mix(0.5 + 0.5 * far, 0.8, lip), mix(1 - 0.75 * smoothstep(0.86, 0.98, far), inner, lip), shell)
})

// ---------------------------------------------------------------- the sea

// One light-valued picture. Everything is drawn into it: solid things with alpha 1, glowing ones with alpha 0 (they add up).
const stage = buffer({ float: 16 })

// The net of light moves: two layers of it slide over each other, and only what both have shows.
const net = (x: number, y: number): number => {
  const a = web.sample(vec2(x + time * 0.006, y + time * 0.004)).x
  const b = web.sample(vec2(x * 0.83 + y * 0.41 - time * 0.005, y * 0.83 - x * 0.41 + time * 0.003)).x
  return min(a, b)
}

// How much light the shafts bring to a spot of the window, and how clearly the stone there is seen.
const beams = (uv: vec2): vec2 => {
  const r = rays.sample(uv)
  return vec2(r.x * (1 + 0.22 * sin(time * 0.31)) + r.y * (0.85 + 0.25 * sin(time * 0.23 + 2)) + r.z * (0.85 + 0.25 * sin(time * 0.27 + 4)), r.w)
}

// How bright a colour looks.
const bright = (color: vec3): number => {
  return dot(color, vec3(0.3, 0.55, 0.2))
}

// The colour of the shafts: golden near the sun, deeper down that of the sea.
const shaftAt = (x: number, y: number): vec3 => {
  return vec3(mix(vec3(calmLight() * 1.8), vec3(sun() * vec3(0.66, 0.6, 0.45)), smoothstep(-0.3, 0.45, y + x * 0.5)))
}

// About how bright the sea is behind a spot of the game.
const behind = (x: number, y: number): number => {
  const u = x + pan()
  const v = y - 0.5
  const r = beams(vec2(x / ratio() + 0.5, y))
  const stone = vec3(sun() * 0.04 + calmLight() * 0.14)
  const haze = vec3(hazeAt(u, v) + glareAt(u, v) * sq(1 - r.y))
  return bright(vec3(stone * r.y + haze * (1 - r.y) + shaftAt(u, v) * (r.x * mix(0.42, 0.16, smoothstep(0.48, 0.63, r.y)))))
}

// Thin things let the light of the water through and only colour it: so they never flicker as they move.
const tinted = (tint: vec3, light: number): vec3 => {
  return vec3(tint * (light / (bright(tint) + 0.001)))
}

const back = shapes({ count: 4, instances: 1, cover: 1.02, draw: 'strip', into: stage, blend: 'over', clear: true }, (v, i) => {
  return { at: vec2(mod(v, 2) * 2 - 1, floor(v / 2) * 2 - 1) }
}, s => {
  const x = viewX(s.uv.x)
  const y = s.uv.y - 0.5
  // Far things sway a little, as seen through moving water.
  const far = smoothstep(0.62, 0.3, abs(x + 0.02)) * smoothstep(-0.32, -0.1, y)
  const h = temple.sample(vec2(s.uv.x + sin(y * 23 + time * 0.7) * 0.0011 * far, s.uv.y + sin(x * 19 - time * 0.55) * 0.0009 * far))
  // The net of light lies on all of it, along the way of the sun.
  const q = vec3(lookAt(x, y) * h.z + vec3(0, EYE, 0))
  const glint = net((q.x - q.y * 0.838) * 0.8, (q.z - q.y * 0.338) * 0.62)
  const light = vec3(sun() * (0.3 + glint * 5))
  const soft = vec3(calmLight() * (0.5 + glint * 2.6) + sun() * (glint * 0.07))
  const thin = exp(-h.z * 0.066)
  const haze = vec3(hazeAt(x, y) + glareAt(x, y) * sq(1 - thin))
  const stone = vec3(mix(vec3(0.62, 0.54, 0.41), vec3(0.17, 0.24, 0.12), h.w * 0.8))
  // Fine streaks run down inside the wide beams.
  const streak = web.sample(vec2((3.1 - x) / (3.57 - y) * 2.6 + time * 0.0025, time * 0.004)).y
  return vec4(vec3(stone * (light * h.x + soft * h.y) * thin + haze * (1 - thin) + shaftAt(x, y) * (beams(s.uv).x * (0.1 + 1.9 * streak) * mix(0.16, 0.42, smoothstep(7, 11, h.z)))), 1)
})

// ---------------------------------------------------------------- the dragon

const THICK = 0.038

// The middle of the body at a link, also between two: place xy and direction zw. It swings from side to side, more towards the tail.
const spine = (k: number): vec4 => {
  const i = floor(k)
  const t = k - i
  const s = 1 - t
  const a = game.at(vec2(max(i - 1, 0), 1)).xy
  const b = game.at(vec2(i, 1)).xy
  const c = game.at(vec2(i + 1, 1)).xy
  const d = game.at(vec2(i + 2, 1)).xy
  const at = vec2((a * s * s * s + b * (3 * t * t * t - 6 * t * t + 4) + c * (3 * s * s * s - 6 * s * s + 4) + d * t * t * t) / 6)
  const go = vec2((a - c) * s + (b - d) * t)
  const way = normalize(vec2(go + vec2(0.00001, 0)))
  const wide = 0.0065 * big() * smoothstep(1, 16, k) * (1 + k * 0.02)
  const turn = k * 0.4 - game.at(vec2(2, 0)).z
  const across = vec2(-way.y, way.x)
  return vec4(vec2(at + across * wide * sin(turn)), normalize(vec2(way * SPAN * big() - across * wide * 0.4 * cos(turn))))
}

// How thick it is: part runs from 0 at the neck to 1 at the end of the tail.
const girth = (part: number): number => {
  return (0.7 + 0.3 * smoothstep(0, 0.22, part)) * pow(max(1 - part * 0.96, 0), 0.72)
}

// How far the back leans to us: seen from the side when it swims level, from above when it swims up or down. x is to the left of its way, y to us.
const backOf = (way: vec2): vec2 => {
  return vec2(vec2(way.x, LEAN) / sqrt(way.x * way.x + LEAN * LEAN))
}

// The sunlight that reaches a spot of the window: its colour, and w how much the waves above gather it there.
const lightAt = (uv: vec2): vec4 => {
  return vec4(sun() * (0.5 + 1.5 * min(beams(uv).x, 0.8)), net((uv.x - 0.5) * ratio() * 1.6 - uv.y * 0.9, uv.y * 1.3))
}

// Something wet that faces n (x right, y up, z to us).
const shine = (n: vec3, paint: vec3, gloss: number, open: number, light: vec4, soft: vec3): vec3 => {
  const key = smoothstep(-0.3, 1, dot(n, vec3(0.557, 0.658, 0.507)))
  const spec = pow(max(dot(n, vec3(0.3207, 0.3788, 0.8676)), 0), 40)
  return vec3(paint * (light.xyz * (key * key * open * (0.75 + 1.3 * light.w * max(n.y, 0))) + soft * (open * (1.2 + 0.5 * n.y))) + light.xyz * (spec * gloss * open))
}

// Scales that play in all colours, like an opal: the more, the more the ink has of it.
const opal = (ink: vec3, turn: number): vec3 => {
  return vec3(ink * mix(vec3(1, 1, 1), vec3(1 + cos(vec3(0, 2.1, 4.2) + turn * 3)), game.at(vec2(6, 0)).w * 0.75))
}

// Fine detail may be only a little lighter or darker than the plain body, or it would flicker as it rushes by. Its colour stays.
const tame = (plain: vec3, detail: vec3): vec3 => {
  const own = bright(detail) + 0.0002
  const off = own - bright(plain)
  const most = off < 0 ? 0.015 : 0.02
  return vec3(detail * ((own - off + off * most / (most + abs(off))) / own))
}

// Strong light is held back softly, so that the dragon never flares up against the dark water as it swims.
const hushed = (color: vec3): vec3 => {
  return vec3(color * (1.9 / (1 + 4.4 * bright(color))))
}

// Some water lies between it and the eye: where the sea is bright, that veils it a little.
const veiled = (color: vec3, uv: vec2): vec3 => {
  const x = viewX(uv.x)
  const y = uv.y - 0.5
  const haze = vec3(hazeAt(x, y) + glareAt(x, y) * 0.8 + shaftAt(x, y) * (beams(uv).x * 0.3))
  return vec3(mix(color, haze, 0.2))
}

// About how bright the body is at a spot of the game.
const bodyAt = (x: number, y: number): number => {
  const sunny = 0.15 + 0.45 * min(beams(vec2(x / ratio() + 0.5, y)).x, 0.8)
  return bright(hushed(vec3(scaleInk() * (sun() * sunny + calmLight()))))
}

// The light of the last meals runs down the body.
const glowAt = (k: number): number => {
  const ago = game.at(vec2(3, 0))
  const a = vec4((k + 3 - ago * 40) / 3.5)
  const b = vec4(a * a)
  return min(exp(-b.x - ago.x) + exp(-b.y - ago.y) + exp(-b.z - ago.z) + exp(-b.w - ago.w), 1)
}

// A side fin, like a veil that hangs from link k and beats slowly: h from its root to its end, w across, and how wide it is there.
// near is 1 for the fin on our side, -1 for the other: left and right change places when the dragon turns round.
const finAt = (k: number, near: number, long: number, h: number, w: number): vec3 => {
  const c = spine(k)
  const back = backOf(c.zw)
  const left = near * (back.x < 0 ? -1 : 1)
  const flap = 0.8 + 0.5 * sin(game.at(vec2(2, 0)).z * 0.15 + time * 0.9 + k * 0.4 + left * 0.4 - h * 1.5)
  const out = -cos(flap) * back.x - left * sin(flap) * back.y
  const sweep = 0.75 + h * 0.5
  const across = vec2(-c.w, c.z)
  const axis = vec2(across * (out * cos(sweep)) - c.zw * sin(sweep))
  const side = vec2(c.zw * cos(sweep) + across * (out * sin(sweep)))
  const wide = long * (0.08 + 0.44 * smoothstep(0, 0.9, h))
  return vec3(c.xy + across * (out * girth(k / extent()) * THICK * 0.7 * big()) + (axis * (h * long) + side * (w * wide)) * big(), wide)
}

// The veil at the end of the tail.
const tailAt = (h: number, w: number): vec3 => {
  const long = extent()
  const c = spine(long - 0.6)
  const across = vec2(-c.w, c.z)
  const wave = h * h * 0.03 * sin(long * 0.4 + h * 3 - game.at(vec2(2, 0)).z)
  const wide = 0.004 + 0.07 * smoothstep(0, 0.8, h) * (1 - 0.15 * h)
  return vec3(c.xy + (across * (wave + w * wide) - c.zw * (h * (0.13 + 0.06 * w * w))) * big(), wide)
}

// A lock of the mane: it starts at the nape, stands up a little and then follows the neck. Lock j and lock 17 - j are left and right of a pair.
// The last number is 1 where it lies on the body, 0 where it floats in the water.
const lockAt = (j: number, h: number, w: number): vec4 => {
  const pair = min(j, 17 - j)
  const seed = noise(pair, 5)
  const long = 0.085 + 0.075 * noise(pair, 8)
  const c = spine(2.4 + seed * 3 + h * long / SPAN)
  const back = backOf(c.zw)
  const left = backOf(spine(3).zw).x < 0 ? -1 : 1
  const round = left * (j - 8.5) * 0.19
  const out = cos(round) * back.x - sin(round) * back.y
  const wave = 0.012 * h * sin(h * 5 - game.at(vec2(2, 0)).z * 0.25 - time * 1.4 + pair * 1.9)
  const wide = 0.0085 * pow(max(1 - h, 0.0001), 0.75) * (0.5 + 1.1 * smoothstep(0, 0.4, h))
  const off = out * (0.021 + long * 0.4 * sin(h * 2.1)) + wave * (0.4 + abs(out))
  return vec4(c.xy + vec2(-c.w, c.z) * ((off + w * wide) * big()), wide, smoothstep(0.032, 0.022, abs(off)))
}

// The colour of the thin things: from that of the scales to gold, with some of the sea that shines through them.
const finInk = (share: number): vec3 => {
  const sea = calmLight()
  return vec3(mix(scaleInk(), goldInk(), share) * mix(vec3(1, 1, 1), vec3(sea / (bright(sea) + 0.001)), game.at(vec2(7, 0)).w))
}

// ---------------------------------------------------------------- what grows and swims here

// A picture of the reef: which one (0 fan, 1 coral), where on it, how blurred. It sways when the caller moves its upper corners.
const reefAt = (n: number, x: number, y: number, blur: number): vec4 => {
  return vec4(reef.sample(vec2((n + clamp(x, -1, 1) * 0.5 + 0.5) / 3, y), blur) * step(abs(x), 1) * step(0, y))
}

// 0-23 the shadow of the dragon on the sand, 24-39 fans and corals, 40-51 kelp, 52-115 a shoal of small fish.
const life = shapes({ count: 20, instances: 116, cover: 1.02, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const side = mod(v, 2) * 2 - 1
  const up = min(floor(v / 2), 1)
  if (i < 23.5) {
    // The sun stands high behind us to the right, so shadows fall away to the left. The dragon swims eight steps from us.
    const k = (i + 0.5) / 24
    const c = spine(k * extent())
    const high = max((c.y - 0.12) * 6.4, 0)
    const z = 8 + high * 0.77
    const r = (0.014 + 0.05 * girth(k) + high * 0.006) * 8 / z
    return { at: place(((c.x + pan()) * 6.4 - high * 0.85) / z / 0.8 - pan() + side * r * 1.6, 0.375 - 2 / z + (up * 2 - 1) * r * 0.42), a: vec4(side, up * 2 - 1, 0, 0), b: vec4(0, 0.34 / (1 + high * 0.5), 0, 0) }
  }
  if (i < 39.5) {
    const n = i - 24
    const px = [-0.53, -0.44, -0.3, 0.255, 0.37, 0.485, 0.6, 0.735, -0.13, 0.13, -0.74, 0.47, -0.24, 0.06, -0.6, 0.68]
    const py = [0.165, 0.15, 0.235, 0.225, 0.262, 0.15, 0.115, 0.828, 0.275, 0.268, 0.1, 0.165, 0.27, 0.27, 0.2, 0.1]
    const tall = [0.26, 0.13, 0.12, 0.09, 0.14, 0.23, 0.1, 0.1, 0.06, 0.06, 0.22, 0.12, 0.07, 0.05, 0.12, 0.07]
    const air = [0.25, 0.2, 0.5, 0.4, 0.5, 0.2, 0.12, 0.15, 0.65, 0.65, 0.1, 0.2, 0.6, 0.65, 0.35, 0.1]
    const h = tall[n]!
    const sway = up * h * (0.06 * sin(time * 0.6 + n * 1.7) + 0.03 * sin(time * 1.1 + n))
    return { at: place(px[n]! - pan() + side * h * 0.5 + sway, py[n]! + up * h), a: vec4(side, up, mod(n, 2), n), b: vec4(1, air[n]!, h, 0) }
  }
  if (i < 51.5) {
    const n = i - 40
    const h = floor(v / 2) / 9
    const near = step(n, 6.5)
    const x = near > 0.5 ? -0.93 + n * 0.054 + 0.03 * noise(n, 1) : -0.28 + (n - 7) * 0.03 + 0.02 * noise(n, 1)
    const long = near > 0.5 ? 0.6 + 0.55 * noise(n, 2) : 0.2 + 0.2 * noise(n, 2)
    const wave = h * (0.05 * sin(time * 0.5 + n * 0.9 - h * 3) + 0.02 * sin(time * 0.9 + n * 2 - h * 6)) * (0.4 + long)
    const wide = mix(0.015, 0.027, near)
    return { at: place(x - pan() + wave + side * wide, mix(0.27, -0.04 - 0.05 * noise(n, 5), near) + h * long), a: vec4(side, h, long / wide, n), b: vec4(2, mix(0.62, 0.12, near), 0, 0) }
  }
  // They wander about together and turn as one.
  const n = i - 52
  const t = time * 0.16
  const seed = noise(n, 3)
  const gox = cos(t - 0.12 * seed) * 0.06 + cos(t * 0.43) * 0.02
  const goy = cos(t * 1.7 - 0.2 * seed) * 0.02
  const r = 0.0085 * (0.7 + 0.6 * seed)
  const turn = gox / (abs(gox) + 0.012)
  const x = -0.16 + 0.42 * sin(t) + 0.13 * sin(t * 0.43) + (noise(n, 7) - 0.5) * 0.3 + 0.012 * sin(time * 0.7 + n)
  const y = 0.62 + 0.07 * sin(t * 1.7) + (noise(n, 8) - 0.5) * 0.13 * (1.3 - abs(noise(n, 7) - 0.5) * 1.6) + 0.006 * sin(time * 0.9 + n * 2)
  // Far behind the statue and the near columns.
  const open = smoothstep(0.55, 0.48, beams(vec2(x / ratio() + 0.5, y)).y)
  return { at: place(x + side * r * turn, y + (up * 2 - 1) * r * 0.55 + side * r * goy * 6), a: vec4(side, up * 2 - 1, 0, 0), b: vec4(3, open, 0, 0) }
}, s => {
  const x = s.a.x
  const y = s.a.y
  if (s.b.x < 0.5) {
    return vec4(0, 0, 0, s.b.y * sq(max(1 - x * x - y * y, 0)))
  }
  const lit = min(beams(s.uv).x, 0.8)
  const haze = hazeAt(viewX(s.uv.x), s.uv.y - 0.5)
  if (s.b.x < 1.5) {
    const m = reefAt(s.a.z, x, y, 0)
    const tint = vec3(mix(vec3(alarm() * 0.5), vec3(goldInk() * 0.55), noise(s.a.w, 6)))
    const own = game.at(vec2(5, 0)).w * smoothstep(0.62, 0.98, m.y) * (0.6 + 0.4 * sin(time * 0.5 + s.a.w * 2 + x * 4))
    const color = vec3(tint * (sun() * (m.x * (0.16 + 1.1 * lit)) + calmLight() * (m.y * 1.5)) + goldInk() * (own * 0.3))
    // Its foot is in the sand.
    const a = m.w * smoothstep(0, 0.045, y + 0.01 * sin(x * 60))
    return vec4(vec3(mix(color, haze, s.b.y) * a), a)
  }
  if (s.b.x < 2.5) {
    // Kelp: a stalk with long leaves that point up, left and right in turn.
    const row = y * s.a.z * 0.36 + step(0, x) * 0.5
    const f = fract(row)
    const mid = pow(f, 0.75) * 0.95
    const leaf = smoothstep(0.02, 0.08, 0.17 * sin(f * 3.1416) + 0.02 - abs(abs(x) - mid)) * smoothstep(1, 0.96, y + f * 0.05)
    const stalk = smoothstep(0.07, 0.03, abs(x))
    const a = max(leaf, stalk)
    const color = vec3(mix(vec3(calmLight() * 0.5), vec3(goldInk() * calmLight() * 2), 0.4 * f) * (0.8 + 0.4 * y) + sun() * goldInk() * (leaf * lit * (0.1 + 0.25 * f)))
    return vec4(vec3(mix(color, haze, s.b.y) * a), a)
  }
  const body = 0.5 * sqrt(max(1 - sq((x - 0.25) / 0.75), 0)) * (0.55 + 0.45 * smoothstep(-0.6, 0.3, x))
  const tail = smoothstep(-0.35, -1, x) * 0.75
  const a = smoothstep(0, 0.25, max(body, tail) - abs(y)) * 0.75 * s.b.y
  return vec4(vec3((haze * 1.1 + sun() * (0.05 + 0.3 * lit) * (0.5 + 0.5 * y)) * a), a)
})

// ---------------------------------------------------------------- pearls and jellyfish

// One unit of a jellyfish is as wide as its bell from the middle to the edge. It squeezes together, then opens slowly.
const BELL = 0.05

const pumpOf = (seed: number): number => {
  const beat = time * (1.5 + 0.4 * noise(seed, 2)) + seed * 2.4
  return 0.5 + 0.5 * sin(beat + 0.7 * sin(beat))
}

// Instances 0-11 pearls, 12-101 six jellyfish of 15 pieces: 10 threads, 4 arms, then the bell in front of them.
const prey = shapes({ count: 20, instances: 102, cover: 0.57, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const me = i < 11.5 ? i : 12 + floor((i - 12) / 15)
  const it = game.at(vec2(me, 2))
  const grow = smoothstep(0, 1, it.z)
  if (it.z < 0.01) {
    return { hide: true }
  }
  if (i < 11.5) {
    // An open shell for those that lie on the sand, then the pearl.
    const w = v < 4.5 ? min(v, 3) : clamp(v, 6, 9) - 6
    const x = mod(w, 2) * 2 - 1
    const y = floor(w / 2) * 2 - 1
    if (v < 4.5) {
      const turn = (noise(me, it.w) - 0.5) * 0.7
      const r = (0.036 + 0.01 * noise(it.w, me)) * big() * step(it.y, 0.27)
      const sx = (x * cos(turn) - (y + 0.42) * sin(turn)) * r
      const sy = ((y + 0.42) * cos(turn) + x * sin(turn)) * r
      return { at: place(it.x + sx, it.y + sy), a: vec4(turn < 0 ? -x : x, y, 0, 0), b: vec4(3, 1, noise(me, it.w), 0) }
    }
    const r = (i > 10.5 ? 0.021 : 0.0165) * 3.2 * grow * big()
    return { at: place(it.x + x * r, it.y + y * r), a: vec4(x * 3.2, y * 3.2, step(10.5, i), 0), b: vec4(2, grow, noise(me, it.w), 0) }
  }
  const j = mod(i - 12, 15)
  const seed = me * 7.3
  const pump = pumpOf(seed)
  const wide = 1.04 - 0.15 * pump
  // It leans into its way, and everything that hangs from it trails behind.
  const lean = 0.12 * sin(time * 0.35 + seed) - cos(noise(me, it.w) * TAU + time * 0.12) * (0.25 + hard() * 0.9)
  const unit = BELL * grow * (0.75 + 0.25 * big())
  let x = 0
  let y = 0
  let a = vec4(0, 0, 0, 0)
  let kind = 1
  if (j > 13.5) {
    x = (mod(min(v, 3), 2) * 2 - 1) * 1.9
    y = (min(floor(v / 2), 1) * 2 - 1) * 1.9
    a = vec4(x / wide, y / (0.86 + 0.16 * pump), pump, seed)
    kind = 0
  } else {
    // Threads and arms hang from the edge and trail behind the beat.
    const h = floor(v / 2) / 9
    const arm = step(9.5, j)
    const from = arm > 0.5 ? (j - 11.5) * 0.17 : (j - 4.5) * 0.19 * wide
    const long = arm > 0.5 ? 2.1 + 0.6 * noise(j, seed) : 2.6 + 1.6 * noise(j, seed)
    const beat = time * 0.7 + seed - h * 3.4
    const w = (mod(v, 2) * 2 - 1) * (arm > 0.5 ? 0.17 * (1 - 0.75 * h) : 0.045)
    x = from * (1 + 0.25 * h) + h * (0.3 * sin(beat + j * 0.2) + 0.06 * sin(beat * 1.7 + j)) + w
    y = -0.3 + 0.16 * from * from - long * h * (1 + 0.1 * pump)
    a = vec4(mod(v, 2) * 2 - 1, h, arm, seed + j)
  }
  const atx = it.x + (x * cos(lean) - y * sin(lean)) * unit
  const aty = it.y + (y * cos(lean) + x * sin(lean)) * unit
  return { at: place(atx, aty), a: a, b: vec4(kind, grow, behind(atx, aty), 0) }
}, s => {
  const glow = alarm()
  const x = s.a.x
  const y = s.a.y
  if (s.b.x < 0.5) {
    // The bell: thin glass with a bright rim, fine canals from its top to its hem, and something that glows inside.
    const r = length(vec2(x, y < 0 ? y * 1.15 : y))
    const hem = -0.42 + 0.13 * x * x + 0.03 * abs(cos(x * 10))
    const inside = smoothstep(1, 0.97, r) * smoothstep(hem - 0.025, hem + 0.015, y)
    const z = sqrt(max(1 - r * r, 0))
    const rim = sq(1 - z)
    const long = x / sqrt(max(1 - y * y * 0.92, 0.04))
    const canal = smoothstep(0.75, 1, cos(long * 19)) * smoothstep(1, 0.4, r)
    // Four loops like a clover leaf, seen from the side.
    const u = x / 0.46
    const w = (y - 0.1 - 0.12 * x * x) / 0.21
    const far = length(vec2(u, w))
    const loop = sqrt(abs(cos(atan(w, u + 0.0001) * 2 + 0.75)))
    const lamp = 0.6 * exp(-sq((far - loop) * 5)) * smoothstep(0, 0.25, far) + 0.5 * smoothstep(1.25, 0.2, far)
    const under = smoothstep(0.35, 0, abs(length(vec2(x / 0.84, (y + 0.31) / 0.2)) - 1)) * step(hem, y)
    const band = exp(-sq((y - hem - 0.035) * 26))
    const sheen = smoothstep(0.25, 0.75, x * 0.6 + y * 0.75) * smoothstep(0.98, 0.8, r) * smoothstep(0.4, 0.85, r)
    const warm = vec3(mix(glow, vec3(1, 0.82, 0.62), 0.45))
    const deepInk = vec3(glow * glow)
    const color = vec3(deepInk * (0.07 + 0.13 * y) + glow * (0.34 * rim + 0.09 * canal + 0.08 * under + 0.2 * band) + warm * (lamp * 0.3 + rim * rim * 0.55) + sun() * (sheen * 0.11 + rim * 0.12 * smoothstep(-0.2, 0.8, x + y)))
    const halo = sq(max(1 - length(vec2(x, y * 0.9)) / 1.85, 0)) * 0.22
    const hold = inside * (0.24 + 0.35 * rim)
    return vec4(vec3((color * inside + glow * (halo * (1 - hold))) * s.b.y), hold * s.b.y)
  }
  if (s.b.x < 1.5) {
    // The arms have frilled edges.
    const edge = mix(1, 0.62 + 0.3 * sin(y * 40 + s.a.w + x) * sin(y * 17 + s.a.w * 2), s.a.z)
    const side = mix(exp(-x * x * 4), 0.35 + 0.65 * smoothstep(0.25, 0, abs(abs(x) - edge * 0.72)), s.a.z) * smoothstep(edge, edge - 0.25, abs(x))
    const fade = sq(1 - y) * smoothstep(0, 0.05, y)
    const a = side * fade * mix(0.9, 0.6, s.a.z) * s.b.y
    return vec4(vec3(tinted(vec3(mix(glow, vec3(1, 0.85, 0.7), 0.25)), s.b.z * 1.25 + 0.035) * a), a)
  }
  if (s.b.x > 2.5) {
    const m = reef.sample(vec2((x * 0.5 + 2.5) / 3, y * 0.5 + 0.5))
    const nacre = vec3(0.5 + 0.5 * cos(vec3(0.2, 2.1, 4) + m.x * 5))
    const paint = vec3(mix(vec3(0.5, 0.27, 0.18), vec3(vec3(0.46, 0.4, 0.37) + nacre * 0.24), m.z))
    const sunk = smoothstep(0.02, 0.2, y * 0.5 + 0.5)
    return vec4(vec3(paint * (sun() * (m.x * 0.21) + calmLight() * (m.y * 0.9)) * (m.w * (0.35 + 0.65 * sunk))), m.w)
  }
  // The pearl: soft light, a small mirror of the sun, colours that shift towards the edge.
  const r = length(vec2(x, y))
  const z = sqrt(max(1 - r * r, 0))
  const a = smoothstep(1.03, 0.95, r)
  const rich = s.a.z
  const wash = vec3(0.5 + 0.5 * cos(vec3(0, 2.1, 4.2) + z * 5 + x * 1.2 + s.b.z * 6))
  const paint = vec3(mix(vec3(vec3(0.8, 0.75, 0.7) + wash * 0.26), vec3(1.25, 0.62, 0.13), rich))
  const key = smoothstep(-0.5, 1, x * 0.557 + y * 0.658 + z * 0.507)
  const spot = exp(-(sq(x - 0.36) + sq(y - 0.42)) * 26)
  const ball = vec3(paint * (sun() * (key * key * 0.46) + calmLight() * (1.4 + 0.6 * y) + 0.05) + (0.75 + 0.4 * rich) * spot + paint * (sq(1 - z) * 0.18))
  const halo = exp(-r * r * 0.55) * (0.13 + 0.1 * rich)
  return vec4(vec3((ball * a + vec3(1, 0.85, 0.62) * (halo * (1 - a))) * s.b.y), a * s.b.y)
})

// 62 pieces from the tail to the neck, so that near parts lie over farther ones, then the 18 locks of the mane.
// A piece is a fin (where there is one), a band of skin and a bit of the comb on the back.
const dragon = shapes({ count: 36, instances: 80, cover: 0.51, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const run = game.at(vec2(2, 0)).z
  const long = extent()
  const w = v < 16.5 ? min(v, 15) : v < 26.5 ? clamp(v - 18, 0, 7) : clamp(v - 28, 0, 7)
  const side = mod(w, 2)
  const row = floor(w / 2)
  if (v < 16.5) {
    const h = row / 7
    const e = side * 2 - 1
    if (i > 61.5) {
      const spot = lockAt(i - 62, h, e)
      const water = behind(spot.x, spot.y)
      return { at: place(spot.x, spot.y), a: vec4(e * spot.z, h, noise(i, 3), spot.z), b: vec4(0, 3, 0, water + 0.8 * spot.w * (bodyAt(spot.x, spot.y) - water)) }
    }
    if (i < 0.5) {
      const spot = tailAt(h, e)
      return { at: place(spot.x, spot.y), a: vec4(e * spot.z, h, 5, spot.z), b: vec4(1, 2, glowAt(long + h * 8), behind(spot.x, spot.y)) }
    }
    // The far fins come before the body that covers them, the near ones after it.
    const k = (1 - i / 62) * long
    for (let j = 0; j < 4; j++) {
      const near = mod(j, 2) * 2 - 1
      const root = j < 1.5 ? 10 : long * 0.56
      const from = root + 2.5 - near * 4.5
      if (from <= k && from > k - long / 62) {
        const spot = finAt(root, near, j < 1.5 ? 0.125 : 0.09, h, e)
        return { at: place(spot.x, spot.y), a: vec4(e * spot.z, h, 3.5, spot.z), b: vec4(1, 2, glowAt(root), behind(spot.x, spot.y)) }
      }
    }
    return { hide: true }
  }
  if (i > 61.5) {
    return { hide: true }
  }
  const part = 1 - (i + row / 3) / 62
  const k = part * long
  let rows = 0
  for (let j = 0; j < 62; j++) {
    rows += clamp(part * 62 - j, 0, 1) / girth((j + 0.5) / 62)
  }
  rows = rows * long * SPAN / THICK * 0.041
  const thick = girth(part) * THICK * big()
  if (v > 26.5) {
    const tall = 0.036 * big() * smoothstep(0.04, 0.16, part) * (1 - part * 0.7) * smoothstep(1, 0.9, part)
    const c = spine(k + side * 2.4)
    const back = backOf(c.zw)
    const wave = side * 0.45 * sin(k * 0.4 - run)
    const out = (thick * 0.9 + side * tall) * (back.x * cos(wave) - back.y * sin(wave))
    return { at: place(c.x - c.w * out, c.y + c.z * out), a: vec4(side, k * 1.5, 0, 0), b: vec4(part, 1, glowAt(k), behind(c.x, c.y)) }
  }
  const c = spine(k)
  const e = (side * 2 - 1) * 1.45
  return { at: place(c.x - c.w * e * thick, c.y + c.z * e * thick), a: vec4(e, rows, c.zw), b: vec4(part, 0, glowAt(k), thick * size.y) }
}, s => {
  const gold = goldInk()
  const ink = scaleInk()
  if (s.b.y > 2.5) {
    // Hair: dark at the root, golden at the tip, in fine strands, with one lit edge.
    const e = s.a.x / s.a.w
    const a = smoothstep(1, 0.75, abs(e)) * smoothstep(0, 0.12, s.a.y) * (1 - 0.35 * s.a.y)
    const edge = smoothstep(0.35, 0.8, e * (s.a.z > 0.5 ? 1 : -1))
    const strand = sin(e * 8 + s.a.z * 30 + sin(s.a.y * 5 + s.a.z * 9) * 1.5)
    const tint = finInk(clamp(smoothstep(0, 0.6, s.a.y) + 0.15 * strand, 0, 1))
    return vec4(vec3(tinted(tint, s.b.w + 0.024 + 0.012 * strand + 0.03 * edge) * a), a)
  }
  if (s.b.y > 0.5) {
    // Fins: thin skin between thin bones. Light shines through them, most of all near their edge.
    const comb = step(s.b.y, 1.5)
    const h = mix(s.a.y, s.a.x, comb)
    const e = s.a.x / max(s.a.w, 0.001)
    const f = abs(fract(mix(e * s.a.z, s.a.y, comb)) - 0.5) * 2
    const end = mix(0.8 - 0.25 * e * e + 0.18 * f * f, 0.55 + 0.45 * f * f, comb)
    const thin = smoothstep(0, 0.75, h)
    const a = smoothstep(end, end - 0.05 - comb * 90 / size.y, h) * mix(smoothstep(1, 0.9, abs(e)) * smoothstep(0, 0.1, h), 1, comb) * mix(0.9, 0.65, thin)
    const bone = smoothstep(0.86, 1, f)
    const rim = smoothstep(end - 0.12, end - 0.03, h)
    const tint = finInk(0.1 + 0.4 * thin + 0.3 * rim)
    const light = s.b.w * (0.85 + 0.25 * thin) + 0.015 + (0.02 * bone + 0.03 * rim) * (1 - comb) + s.b.z * 0.03
    return vec4(vec3(tinted(tint, light) * a), a)
  }
  const e = clamp(s.a.x, -1, 1)
  const z = sqrt(max(1 - e * e, 0))
  const way = normalize(s.a.zw)
  const back = backOf(way)
  const across = vec2(-way.y, way.x)
  // Around the body: 0 on the back, half a turn at the belly.
  const round = atan(z * back.x - e * back.y, e * back.x + z * back.y)
  // Small scales are read blurred, most of all at the edge of the body.
  const fine = log(max(163 / s.b.w, 1)) * 1.4427 + 1.6 * (1 - z)
  const m = skin.sample(vec2(s.a.y / 8, round * 0.31831), fine)
  const belly = smoothstep(1.62, 1.7, abs(round))
  const plate = fract(s.a.y * 0.7 + abs(round) * 0.4)
  const bx = mix((0.5 - m.x) * 2.8, (plate - 0.5) * 0.9, belly)
  const by = (0.5 - m.y) * 2.8 * (1 - belly)
  const n = normalize(vec3(across * (e + z * by) - way * bx, z - e * by))
  const open = mix(0.3 + 0.7 * smoothstep(0.2, 0.75, m.z), 0.5 + 0.5 * smoothstep(0, 0.2, plate) * smoothstep(1, 0.92, plate), belly)
  const shade = 0.5 + 0.5 * z
  const side = smoothstep(1.1, 1.65, abs(round))
  const jade = vec3(opal(ink, m.w * 0.6 + round * 0.9 + s.b.x * 7) * (1 - 0.5 * smoothstep(1, 0, abs(round))))
  const plain = vec3(mix(vec3(mix(jade, gold, 0.1 + 0.4 * side)), vec3(gold * 0.6), belly))
  const paint = vec3(mix(vec3(mix(vec3(jade * vec3(0.7 + 0.6 * m.w, 1, 1.3 - 0.6 * m.w)), gold, 0.32 * smoothstep(0.6, 0.85, m.z) + 0.45 * side)), vec3(gold * 0.7), belly))
  const light = lightAt(s.uv)
  const soft = calmLight()
  const tube = vec3(across * e, z)
  const rim = sq(1 - z) * smoothstep(-0.2, 0.9, tube.x * 0.646 + tube.y * 0.763)
  const color = vec3(tame(shine(tube, plain, 0.2, 0.8 * shade, light, soft), shine(n, paint, 0.6, open * shade, light, soft)) + light.xyz * (rim * (0.4 + 0.9 * rim)) + gold * (s.b.z * z * (0.04 + 0.08 * m.z)))
  const a = smoothstep(1 + 1 / s.b.w, 1 - 1 / s.b.w, abs(s.a.x))
  // Around it lies a soft shadow, so that it stands out where it crosses itself.
  return vec4(vec3(veiled(hushed(color), s.uv) * a), a + (1 - a) * 0.4 * sq(smoothstep(1.45, 1, abs(s.a.x))))
})

// ---------------------------------------------------------------- its head, a solid thing looked at along the line of sight

// Window heights in one unit of the head.
const HEAD = 0.19

// Where the head is, between the eyes, and the way it looks.
const pose = (): vec4 => {
  const nose = spine(0)
  const nape = spine(4.4)
  return vec4(spine(1.3).xy, normalize(vec2(nose.xy - nape.xy)))
}

// How far the neck bends away from the straight line behind the head.
const bendOf = (at: vec4): number => {
  const nape = spine(6.4)
  return dot(vec2(nape.xy - at.xy), vec2(-at.w, at.z)) / HEAD / big()
}

// a forward, b across, z to us; lean as in backOf; jaw is the cosine and sine of its opening.
const headAt = (a: number, b: number, z: number, lean: vec2, jaw: vec2): number => {
  const p = vec3(a, b * lean.x + z * lean.y, z * lean.x - b * lean.y)
  const x = a + 0.2
  const y = p.y + 0.1
  return min(skullAt(p), jawAt(vec3(x * jaw.x - y * jaw.y - 0.2, y * jaw.x + x * jaw.y - 0.1, p.z)))
}

const neck = (a: number, bend: number): number => {
  return bend * sq(max(-0.2 - a, 0) / 0.35)
}

// A small rough picture first: how far a thick ray gets before it comes near the head. It saves the fine picture most of the way.
const sketch = buffer({ size: [72, 44], float: 16, filter: 'nearest' }, p => {
  const at = pose()
  const lean = backOf(at.zw)
  const open = game.at(vec2(2, 0)).x * 0.42
  const jaw = vec2(cos(open), sin(open))
  const a = p.uv.x * 1.58 - 0.92
  const b = (p.uv.y - 0.485) * (1 - 2 * step(lean.x, 0)) - neck(a, bendOf(at))
  let t = 0
  for (let i = 0; i < 40; i++) {
    const d = headAt(a, b, 0.42 - t, lean, jaw) - 0.017
    if (d < 0.002 || t > 0.85) {
      break
    }
    t += d * 0.9
  }
  return vec4(t, 0, 0, 1)
})

const head = shapes({ count: 4, instances: 1, cover: 0.04, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const at = pose()
  const lean = backOf(at.zw)
  const side = 1 - 2 * step(lean.x, 0)
  const u = mod(v, 2)
  const w = floor(v / 2)
  const a = u * 1.58 - 0.92
  const b = (w - 0.485) * side
  const spot = vec2(at.xy + (at.zw * a + vec2(-at.w, at.z) * b) * HEAD * big())
  return { at: place(spot.x, spot.y), a: vec4(a, b, u, w), b: vec4(at.zw, bendOf(at), game.at(vec2(2, 0)).x * 0.42) }
}, s => {
  const way = normalize(s.b.xy)
  const lean = backOf(way)
  const jaw = vec2(cos(s.b.w), sin(s.b.w))
  const a = s.a.x
  const b = s.a.y - neck(a, s.b.z)
  let t = sketch.sample(vec2(s.a.z, s.a.w)).x
  // A ray that only just passes by belongs to the soft outline: it shows what it was nearest to.
  let close = 1
  let there = t
  for (let i = 0; i < 12; i++) {
    const d = headAt(a, b, 0.42 - t, lean, jaw)
    if (d < close) {
      close = d
      there = t
    }
    if (d < 0.0008 || t > 0.85) {
      break
    }
    t += d * 0.9
  }
  const fine = 1 / (HEAD * big() * size.y)
  const alpha = smoothstep(fine, fine * 0.2, close) * smoothstep(-0.62, -0.46, a)
  const z = 0.42 - there
  const e = 0.0025
  const f = headAt(a, b, z, lean, jaw)
  const g = normalize(vec3(headAt(a + e, b, z, lean, jaw) - f, headAt(a, b + e, z, lean, jaw) - f, headAt(a, b, z + e, lean, jaw) - f))
  let dark = 0
  for (let i = 1; i < 4; i++) {
    dark += max(i * 0.025 - headAt(a + g.x * i * 0.025, b + g.y * i * 0.025, z + g.z * i * 0.025, lean, jaw), 0) / i
  }
  const open = clamp(1 - dark * 14, 0.1, 1)
  // The same spot and the same slope, seen by the head itself, and by its jaw.
  const p = vec3(a, b * lean.x + z * lean.y, abs(z * lean.x - b * lean.y))
  const m = vec3(g.x, g.y * lean.x + g.z * lean.y, abs(g.z * lean.x - g.y * lean.y))
  const jx = (p.x + 0.2) * jaw.x - (p.y + 0.1) * jaw.y - 0.2
  const jy = (p.y + 0.1) * jaw.x + (p.x + 0.2) * jaw.y - 0.1
  const horn = smoothstep(0.004, 0.001, hornAt(p))
  const thorn = smoothstep(0.004, 0.001, thornAt(vec3(jx, jy, p.z)))
  const bare = 1 - max(horn, thorn)
  // Scales, small on the nose.
  const gold = goldInk()
  const top = smoothstep(0.45, 0.75, m.y)
  const nose = smoothstep(0.1, 0.24, p.x)
  const grow = 2.3 + 1.7 * step(0.17, p.x)
  const flank = skin.sample(vec2(-p.x * grow, p.y * grow), 1.5)
  const crest = skin.sample(vec2(-p.x * grow, p.z * grow), 1.5)
  const plate = vec4(mix(flank, crest, top))
  const deepness = bare * (1.8 - nose) * smoothstep(0, 0.04, abs(p.x - 0.17))
  const bx = (0.5 - plate.x) * deepness
  const by = (0.5 - plate.y) * deepness
  const n0 = vec3(g.x - bx, g.y + by * mix(lean.x, -lean.y, top), g.z + by * mix(lean.y, lean.x, top))
  const n = normalize(vec3(way * n0.x + vec2(-way.y, way.x) * n0.y, n0.z))
  // Gold on the lips, over the eyes and along the nose; ivory teeth; a dark red throat.
  const lip = p.y - lipAt(p.x)
  const brow = rod(p, vec3(0.24, 0.072, 0.07), vec3(-0.04, 0.17, 0.125), 0.012, 0.046)
  const trim = smoothstep(-0.12, 0.02, p.x) * exp(-sq((lip - 0.017) / 0.013)) + smoothstep(0.014, 0, brow) + smoothstep(0.03, 0.018, p.z) * top * smoothstep(-0.4, -0.1, p.x)
  const mouth = bare * smoothstep(-0.16, -0.05, p.x) * max(smoothstep(0.004, -0.004, lip) * smoothstep(-0.1, -0.5, m.y), smoothstep(-0.05, -0.036, jy - lipAt(jx)) * smoothstep(0.1, 0.5, m.y) * step(lip, -0.004))
  const ink = vec3(opal(scaleInk(), plate.w * 0.6 + m.y * 0.9 - p.x * 1.4) * vec3(0.7 + 0.6 * plate.w, 1, 1.3 - 0.6 * plate.w) * (0.75 + 0.25 * m.y))
  const tooth = max(thorn * step(-0.1, jy), horn * step(-0.02, p.x))
  let paint = vec3(mix(ink, gold, clamp(trim * 0.75 + 0.2 * smoothstep(0.6, 0.85, plate.z), 0, 1)))
  paint = vec3(mix(vec3(mix(paint, vec3(gold * mix(0.3, 1, smoothstep(-0.12, -0.7, p.x))), horn)), vec3(0.75, 0.62, 0.42), tooth))
  paint = vec3(mix(vec3(mix(paint, gold, thorn * step(jy, -0.1))), vec3(0.16, 0.02, 0.02), mouth))
  const eye = vec3((p - vec3(0.068, 0.082, 0.103)) / 0.05)
  const lid = smoothstep(1.05, 1.01, length(eye))
  const from = length(vec2((eye.x - 0.36) * 0.95, eye.y))
  const slit = smoothstep(0.05, 0.13, abs(eye.x - 0.36) + eye.y * eye.y * 0.2)
  const look = vec3(gold * (smoothstep(0.62, 0.5, from) * slit * mix(2.6, 0.9, smoothstep(0, 0.55, from)) + 0.03))
  const n1 = vec3(way * g.x + vec2(-way.y, way.x) * g.y, g.z)
  const light = lightAt(s.uv)
  const soft = calmLight()
  const rim = sq(1 - max(g.z, 0)) * smoothstep(-0.2, 0.9, n1.x * 0.646 + n1.y * 0.763)
  const e1 = clamp(b / 0.25, -1, 1)
  const plain = shine(normalize(vec3(vec2(-way.y, way.x) * e1, sqrt(1 - e1 * e1) + 0.1)), vec3(scaleInk() * 0.7 + gold * 0.12), 0, 0.75, light, soft)
  const own = vec3(shine(n, paint, 0.45 * (1 - mouth), open, light, soft) + gold * (mouth * s.b.w * 0.25))
  const lit = vec3(mix(tame(plain, own), own, 0.6 * max(tooth, mouth)) + light.xyz * (rim * open * 0.2))
  const color = vec3(mix(veiled(hushed(lit), s.uv), look, lid))
  return vec4(color * alpha, alpha)
})

// ---------------------------------------------------------------- before the eye: whiskers, bubbles, gold dust, drifting specks, dark reefs

// A whisker: it starts beside the nose, swings out and streams back. h runs from its root to its tip.
const whiskerAt = (h: number, w: number, side: number): vec2 => {
  const at = pose()
  const lean = backOf(at.zw)
  const run = game.at(vec2(2, 0)).z
  const a = 0.47 - h * 1.25
  const back = spine(max((0.23 - a) * HEAD / SPAN, 0))
  const late = smoothstep(0.1, -0.5, a)
  const base = vec2(mix(vec2(at.xy + at.zw * (a * HEAD * big())), back.xy, late))
  const way = normalize(vec2(mix(at.zw, back.zw, late)))
  const out = (0.03 - 0.34 * h) * lean.x - side * (0.09 + 0.36 * sin(h * 2.2)) * lean.y
  const wave = h * (0.1 * sin(h * 5 - run * 0.2 - time * 1.3 + side) + 0.03 * sin(h * 11 - run * 0.4 - time * 1.7))
  return vec2(base + vec2(-way.y, way.x) * (((out + wave) * HEAD + w * (0.0008 + 0.0026 * (1 - h))) * big()))
}

// 0-1 whiskers, 2-35 bubbles from the mouth, 36-71 columns of bubbles, 72-251 dust of what was eaten, 252-315 drifting specks, 316-323 dark reefs before the eye.
const front = shapes({ count: 40, instances: 324, cover: 1.01, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const w = min(v, 3)
  const x = mod(v, 2) * 2 - 1
  const y = floor(w / 2) * 2 - 1
  if (i < 1.5) {
    const h = floor(v / 2) / 19
    const spot = whiskerAt(h, x, i * 2 - 1)
    return { at: place(spot.x, spot.y), a: vec4(x, h, 0, 0), b: vec4(0, behind(spot.x, spot.y), 0, 0) }
  }
  if (i > 315.5) {
    // Reefs right in front of the lens, out of focus, below and a little above.
    const n = i - 316
    const px = [-0.98, -0.8, 0.98, 0.8, -1.02, 1.08, -0.62, 0.62]
    const py = [-0.07, -0.13, -0.09, -0.16, 1.12, 1.14, -0.17, -0.2]
    const tall = [0.42, 0.3, 0.4, 0.3, -0.34, -0.26, 0.2, 0.2]
    const h = tall[n]!
    const up = y * 0.5 + 0.5
    const sway = up * abs(h) * 0.05 * sin(time * 0.45 + n * 1.3)
    return { at: place(px[n]! * ratio() * 0.5 + x * abs(h) * 0.5 + sway, py[n]! + up * h), a: vec4(x, up, mod(n, 2), n), b: vec4(3, 0, 0, 0) }
  }
  const run = game.at(vec2(2, 0))
  const one = noise(i, 1)
  const two = noise(i, 2)
  let at = vec2(0, 0)
  let r = 0
  let light = 0
  let kind = 1
  if (i < 35.5) {
    // The body lies where the head was: so that is where a bubble was born.
    const age = fract(time * 0.55 + i / 34) / 0.55
    const born = spine(min(age * run.y / SPAN / big(), 50))
    at = vec2(born.xy + vec2((one - 0.5) * 0.03 * (1 + age) + 0.006 * sin(age * 7 + i), age * (0.035 + 0.05 * two) + (two - 0.5) * 0.02))
    r = (0.0018 + 0.0045 * one * one) * (0.6 + 0.4 * age)
    light = smoothstep(0.4, 0.56, run.y) * smoothstep(0, 0.15, age) * smoothstep(1.8, 0.9, age)
  } else if (i < 71.5) {
    const n = floor((i - 36) / 12)
    const age = fract(time * 0.11 + noise(i, 3))
    const foot = [vec2(-0.36, 0.21), vec2(0.31, 0.2), vec2(0.66, 0.12), vec2(0, 0)]
    at = vec2(foot[n]! + vec2((one - 0.5) * (0.014 + 0.05 * age) + 0.007 * sin(age * 30 + i), age * 0.85))
    r = (0.0016 + 0.0034 * two * two) * (0.7 + 0.6 * age)
    light = smoothstep(0, 0.08, age) * smoothstep(1, 0.8, age) * 0.8
  } else if (i < 251.5) {
    // A little whirl of gold dust, or of sparks after a sting.
    const n = floor((i - 72) / 10)
    const e = game.at(vec2(n, 3))
    const age = e.z
    if (e.w < 0.5 || age > 1.3) {
      return { hide: true }
    }
    const turn = TAU * (one + mod(i, 10) / 10) + age * (3.5 - 1.5 * two)
    const out = 0.012 + (0.035 + 0.045 * two) * (1 - exp(-age * 3))
    at = vec2(e.xy + vec2(cos(turn), sin(turn) * 0.8 + age * 0.12) * out)
    r = (0.002 + 0.002 * two) * (e.w > 1.5 ? 1.35 : 1)
    light = sq(1 - age / 1.3) * smoothstep(0, 0.06, age) * (e.w > 2.5 ? -1 : 1)
    kind = 2
  } else {
    const t = time * (0.006 + 0.008 * two)
    at = vec2((fract(one + t + 0.02 * sin(time * 0.3 + i)) - 0.5) * ratio(), fract(noise(i, 4) + t * 0.6 + 0.015 * sin(time * 0.23 + i * 2)))
    r = (0.0014 + 0.0024 * two * two) * (1 + 0.5 * game.at(vec2(5, 0)).w)
    kind = 4
  }
  r = r * 1.6
  return { at: place(at.x + x * r, at.y + y * r), a: vec4(x * 1.6, y * 1.6, one, 0), b: vec4(kind, light, 0, 0) }
}, s => {
  const x = s.a.x
  const y = s.a.y
  const gold = goldInk()
  if (s.b.x < 0.5) {
    const a = exp(-x * x * 3) * smoothstep(1, 0.7, abs(x)) * smoothstep(1, 0.85, y)
    return vec4(vec3(tinted(finInk(1), s.b.y + 0.035) * a), a)
  }
  if (s.b.x > 2.5 && s.b.x < 3.5) {
    const o = 0.012
    const a = (reefAt(s.a.z, x - o, y - o, 2.6).w + reefAt(s.a.z, x + o, y - o, 2.6).w + reefAt(s.a.z, x - o, y + o, 2.6).w + reefAt(s.a.z, x + o, y + o, 2.6).w) * 0.24
    return vec4(vec3(calmLight() * calmLight() * (0.5 * a)), a)
  }
  const r = length(vec2(x, y))
  if (s.b.x < 1.5) {
    const ring = smoothstep(1.1, 0.95, r) * (0.05 + 0.4 * r * r * r)
    const spot = exp(-(sq(x - 0.35) + sq(y - 0.4)) * 9)
    return vec4(vec3((calmLight() * (ring * 1.2) + sun() * (ring * 0.04 + spot * 0.14)) * s.b.y), 0)
  }
  const soft = sq(max(1 - r / 1.6, 0))
  if (s.b.x < 2.5) {
    const tint = vec3(s.b.y < 0 ? alarm() : gold)
    return vec4(vec3(tint * (soft * 0.6 * abs(s.b.y))), 0)
  }
  const own = game.at(vec2(5, 0)).w * (0.5 + 0.5 * sin(time * 0.7 + s.a.z * 40))
  return vec4(vec3((calmLight() * 0.5 + sun() * (0.03 + 0.34 * min(beams(s.uv).x, 0.8)) + gold * (own * 0.9)) * soft), 0)
})

// ---------------------------------------------------------------- numbers

const digit = (x: number, y: number, value: number, count: number): number => {
  const col = floor(x)
  if (col < 0 || col >= count || y < -0.2 || y > 1.2) {
    return 1
  }
  const n = mod(floor(value / pow(10, count - 1 - col) + 0.0005), 10)
  return font.sample(vec2((n + clamp(fract(x), 0.02, 0.98)) / 10, clamp((y - 0.5) / 1.4 + 0.5, 0.01, 0.99))).x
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
  const cool = goldInk()
  const big = digit(x / 0.74 + 2, y, now.x, 4)
  const small = digit((x + 1.42) / 0.33, (y + 0.78) / 0.46, now.w, 4) * 0.46
  const level = digit((x - 0.86) / 0.33, (y + 0.78) / 0.46, min(1 + floor(now.x / 50), 99), 2) * 0.46
  const mark = min(stroke(x, y, 0.52, -0.62, 0.64, -0.46), stroke(x, y, 0.64, -0.46, 0.76, -0.62))
  const lit = smoothstep(0.062 + soft, 0.062 - soft, big)
  const thin = smoothstep(0.034 + soft, 0.034 - soft, small)
  const high = smoothstep(0.034 + soft, 0.034 - soft, min(level, mark))
  const bar = smoothstep(soft, -soft, max(abs(y - 1.36) - 0.028, abs(x) - 1.42)) * (0.16 + 0.84 * step(x, now.y * 0.284 - 1.42))
  const halo = exp(-max(big - 0.05, 0) * 15) * 0.3 * (1 + game.at(vec2(1, 0)).w) * smoothstep(-0.2, 0.05, y) * smoothstep(1.2, 0.95, y) * smoothstep(1.48, 1.3, abs(x))
  const plate = smoothstep(1.2, 0.1, length(vec2(x / 2.1, (y - 0.3) / 1.4)))
  const ink = vec3(vec3(mix(vec3(1, 1, 1), cool, 0.12)) * lit * 0.95 + cool * halo + vec3(0.5, 0.56, 0.66) * thin * 0.75 + cool * (high * 0.9 + bar * 0.8))
  const solid = clamp(lit + thin + high + bar, 0, 1)
  return vec4(ink * (0.55 + 0.45 * solid), max(plate * 0.45, solid))
})

// ---------------------------------------------------------------- the picture

const spark = buffer({ scale: 0.25, float: 16, filter: 'mipmap' }, p => {
  const o = vec2(0.25 / res)
  const all = vec3((stage.sample(vec2(p.uv - o)).rgb + stage.sample(vec2(p.uv + o)).rgb + stage.sample(vec2(p.uv.x + o.x, p.uv.y - o.y)).rgb + stage.sample(vec2(p.uv.x - o.x, p.uv.y + o.y)).rgb) * 0.25)
  return vec4(vec3(all * smoothstep(0.55, 1.7, max(all.x, max(all.y, all.z)))), 1)
})

// Light spreads: ever wider and fainter.
const bloom = buffer({ scale: 0.25, float: 16 }, p => {
  let sum = vec3(0, 0, 0)
  for (let k = 0; k < 6; k++) {
    const w = pow(2, k) / size.y * 3.4
    const o = vec2(w / ratio(), w)
    sum = vec3(sum + (spark.sample(vec2(p.uv + o), k).rgb + spark.sample(vec2(p.uv - o), k).rgb + spark.sample(vec2(p.uv.x + o.x, p.uv.y - o.y), k).rgb + spark.sample(vec2(p.uv.x - o.x, p.uv.y + o.y), k).rgb) / (1.35 + k * 0.35))
  }
  return vec4(sum * 0.07, 1)
})

// Darker where words have no box of their own: the sidebar and the message box.
const quiet = (uv: vec2): number => {
  const side = smoothstep(430, 170, uv.x * size.x) * step(900, size.x) * 0.66
  const q = vec2(abs(uv - (composer.xy + composer.zw) * 0.5) * size - (composer.zw - composer.xy) * 0.5 * size + 18)
  const boxed = step(0.1, composer.z) * smoothstep(1, -1, length(max(q, vec2(0, 0))) + min(max(q.x, q.y), 0) - 18) * 0.6
  return 1 - max(side, boxed)
}

// The finished picture, as light.
const film = (uv: vec2): vec3 => {
  const rim = length(vec2((uv - 0.5) * vec2(1, 0.8)))
  const hurt = game.at(vec2(1, 0)).y * 0.25 * smoothstep(0.3, 0.8, rim * 1.2)
  const color = vec3((stage.sample(uv).rgb + bloom.sample(uv).rgb + vec3(hurt, hurt * 0.03, hurt * 0.03)) * (quiet(uv) * (1.12 - rim * rim * 0.9)))
  return vec3(clamp(color * (color * 2.51 + 0.03) / (color * (color * 2.43 + 0.59) + 0.14), 0, 1))
}

// ---------------------------------------------------------------- the guard against flashing

// How often each point swings between light and dark: x its last extreme, y direction and the swings of the last
// three half seconds (one digit each), z whether that is too often, w whether this half second is an odd one.
const guard: Buffer = buffer({ scale: 0.125, float: 16, filter: 'mipmap' }, p => {
  const old = guard.at(p.cell)
  // The mean of a few points, as fine sparkle is no flash.
  const o = vec2(1 / size)
  const mean = vec3(film(vec2(p.uv - o)) + film(vec2(p.uv + o)) + film(vec2(p.uv.x + o.x, p.uv.y - o.y)) + film(vec2(p.uv.x - o.x, p.uv.y + o.y)))
  const v = dot(mean, vec3(0.08, 0.1375, 0.055))
  const way = old.y < 0 ? -1 : 1
  const swings = abs(old.x - v) > 0.075 && (old.x - v) * way > 0
  const beat = fract(time * 2)
  const odd = mod(floor(time * 2), 2)
  const kept = floor(max(abs(old.y) - 0.5, 0))
  const all = abs(old.w - odd) > 0.5 ? mod(kept, 100) * 10 : kept
  const next = swings && mod(all, 10) < 8.5 ? all + 1 : all
  const count = mod(next, 10) + mod(floor(next / 10), 10) + floor(next / 100) * (1 - beat)
  return vec4(swings ? v : way > 0 ? max(old.x, v) : min(old.x, v), (swings ? -way : way) * (1 + next), smoothstep(4.75, 6.25, count), odd)
})

// Only where a large patch flashes too often, its brightest light is held back for a moment. The picture stays sharp and the dark parts do not change.
const calm: Buffer = buffer({ scale: 0.0625, float: 16 }, p => {
  const old = calm.sample(p.uv).y
  const o = vec2(48 / size)
  const here = (guard.sample(vec2(p.uv.x - o.x, p.uv.y - o.y), 3).z + guard.sample(vec2(p.uv.x + o.x, p.uv.y - o.y), 3).z + guard.sample(vec2(p.uv.x - o.x, p.uv.y + o.y), 3).z + guard.sample(vec2(p.uv.x + o.x, p.uv.y + o.y), 3).z) * 0.25
  const want = smoothstep(0.065, 0.12, guard.sample(p.uv, 4.5).z) * smoothstep(0, 0.13, here)
  const held = mix(old, want, 1 - exp(-dt * (want > old ? 60 : 3.5)))
  // The score always stays clear.
  const from = composer.z > 0.1 ? composer.z : 0.8
  const tall = max(min(0.05, (1 - from) * size.x / size.y * 0.24), 0.01)
  const score = max(abs(p.uv.x - (from + 1) * 0.5) * size.x / size.y / 1.6, abs(p.uv.y - max((composer.y + composer.w) * 0.5, 0.075) - tall * 0.3) / 1.3) / tall
  return vec4(held * smoothstep(1, 1.35, score), held, 0, 1)
})

export default shader({
  fps: 60,
  passes: [game, font, grain, hall, idol, temple, rays, skin, web, reef, sketch, stage, back, life, prey, dragon, head, front, hud, spark, bloom, guard, calm, picture(p => {
    const light = film(p.uv)
    const c = vec3(pow(vec3(light / (1 + calm.sample(p.uv).x * 11 * dot(light, vec3(0.3, 0.5, 0.2)))), vec3(0.4545, 0.4545, 0.4545)))
    // A little grain, against bands.
    return vec4(vec3(clamp(c + (fract(52.9829 * fract(p.pixel.x * 0.06711 + p.pixel.y * 0.00584)) - 0.5) * 0.008, 0, 1)), 1)
  })],
})

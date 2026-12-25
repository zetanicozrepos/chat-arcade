import { type Buffer, abs, atan, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, log, max, min, mix, mod, normalize, picture, pointers, pow, res, shader, shapes, sign, sin, size, smoothstep, sqrt, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Horizon: skim a black sea towards a black hole.
// 16 things fly at you (0-8 cells of light, 9-11 rings, 12-15 mines).
const TAU = 6.2831853
const LOW = -2.7
const HOLE = 0.245
const RISE = 0.165
const CRIT = 2.598

// A square. (A power of a negative number would be 0.)
const sq = (x: number): number => {
  return x * x
}

const ratio = (): number => {
  return size.x / size.y
}

const noise = (a: number, b: number): number => {
  return fract(sin(a * 127.1 + b * 311.7) * 43758.5453)
}

const middle = (): vec2 => {
  return vec2(composer.z > 0.1 ? (composer.x + composer.z) * 0.5 : 0.56, 0.5)
}

// The hole sits high on the right, clear of the words; in a narrow window it is smaller and in the middle.
const hole = (): vec2 => {
  return vec2(0.43 * clamp((ratio() - 1) / 0.7, 0, 1), HOLE)
}

const span = (): number => {
  return 0.047 * clamp(ratio() * 0.8, 0.62, 1)
}

// How hard it has become: 0 at the start, towards 1 as the score grows.
const hard = (): number => {
  const points = game.at(vec2(0, 0)).x
  return points / (points + 260)
}

// Every 50 points the light of the disc changes.
const hot = (): vec3 => {
  const n = mod(game.at(vec2(1, 0)).x, 5)
  const ink = [vec3(1, 0.42, 0.11), vec3(0.3, 0.56, 1), vec3(1, 0.17, 0.08), vec3(0.16, 0.85, 0.55), vec3(0.62, 0.32, 1), vec3(1, 0.42, 0.11)]
  return vec3(mix(ink[floor(n)]!, ink[floor(n) + 1]!, smoothstep(0, 1, fract(n))))
}

const cold = (): vec3 => {
  const n = mod(game.at(vec2(1, 0)).x, 5)
  const ink = [vec3(0.22, 0.72, 1), vec3(1, 0.62, 0.22), vec3(0.35, 0.85, 1), vec3(1, 0.72, 0.3), vec3(0.3, 1, 0.8), vec3(0.22, 0.72, 1)]
  return vec3(mix(ink[floor(n)]!, ink[floor(n) + 1]!, smoothstep(0, 1, fract(n))))
}

const deep = (): vec3 => {
  const n = mod(game.at(vec2(1, 0)).x, 5)
  const ink = [vec3(0.006, 0.02, 0.03), vec3(0.006, 0.012, 0.036), vec3(0.026, 0.008, 0.012), vec3(0.003, 0.022, 0.02), vec3(0.014, 0.008, 0.032), vec3(0.006, 0.02, 0.03)]
  return vec3(mix(ink[floor(n)]!, ink[floor(n) + 1]!, smoothstep(0, 1, fract(n))))
}

// From the world to the screen: the view follows the ship and leans in a turn.
const project = (x: number, y: number, z: number, who: vec4): vec2 => {
  const far = max(z, 0.05)
  const a = (x - who.x) / far
  const b = (y - who.y) / far
  const c = middle()
  return vec2(c.x + (a * cos(who.z) - b * sin(who.z)) / ratio(), c.y + a * sin(who.z) + b * cos(who.z))
}

// From the screen to a direction (x, y, 1), without the lean.
const look = (uv: vec2, roll: number): vec2 => {
  const c = middle()
  const x = (uv.x - c.x) * ratio()
  const y = uv.y - c.y
  return vec2(x * cos(roll) + y * sin(roll), y * cos(roll) - x * sin(roll))
}

const unlook = (d: vec2, roll: number): vec2 => {
  const c = middle()
  return vec2(c.x + (d.x * cos(roll) - d.y * sin(roll)) / ratio(), c.y + d.x * sin(roll) + d.y * cos(roll))
}

// ---------------------------------------------------------------- the game

// Row 0: 0 points, combo, combo time, best. 1 light, hurt, turbo, joy. 2 the last shot (xy, age, on). 3 distance, speed.
//        4 the ship, place xy and speed zw (always at distance 3). 5 the view, place xy and lean z: it moves slowly.
// Row 1: 16 things: x, y, z, seed. Row 2: what last happened to each: where on the screen, how long ago, which.
// Events: 1 cell, 2 ring, 3 mine hit, 4 mine shot down.
const shipOf = (old: vec4, eye: vec4): vec4 => {
  const c = middle()
  let goal = vec2(sin(time * 0.5) * 2, -0.35 + cos(time * 0.37) * 0.55)
  for (const q of pointers) {
    if (q.gone <= 0) {
      goal = vec2(eye.x + (q.where.x - c.x) * ratio() * 3, eye.y + (q.where.y - c.y) * 3)
    }
  }
  goal = vec2(clamp(goal.x, -4, 4), clamp(goal.y, -1.75, 1.5))
  const next = vec2(mix(old.xy, goal, 1 - exp(-dt * 14)))
  const speed = vec2((next - old.xy) / max(dt, 0.004))
  return vec4(next, vec2(mix(old.zw, speed, 1 - exp(-dt * 7))))
}

const eyeOf = (old: vec4, eye: vec4): vec4 => {
  const slow = 1 - exp(-dt * 0.9)
  return vec4(mix(eye.x, old.x * 0.3, slow), mix(eye.y, old.y * 0.2, slow), mix(eye.z, clamp((old.x - eye.x) * -0.02, -0.08, 0.08), slow), 0)
}

const itemOf = (i: number, row: number): vec4 => {
  const me = game.at(vec2(i, 1))
  const last = game.at(vec2(i, 2))
  const who = game.at(vec2(4, 0))
  const eye = game.at(vec2(5, 0))
  const shot = game.at(vec2(2, 0))
  const run = game.at(vec2(3, 0))
  const mine = step(11.5, i)
  const gate = step(8.5, i) - mine
  const z = me.z - run.y * dt
  const away = vec2(who.xy - me.xy)
  const gap = length(away)
  const cross = step(3, me.z) * step(z, 3)
  const hit = cross * step(gap, 0.95 + gate * 0.45 - mine * 0.35)
  const seen = project(me.x, me.y, max(z, 0.5), eye)
  const off = length(vec2((seen.x - shot.x) * ratio(), seen.y - shot.y))
  const burst = mine * shot.w * step(shot.z, 0.2) * step(off, 0.11) * step(3, z) * step(z, 65)
  const taken = max(hit, burst)
  if (row > 1.5) {
    if (taken > 0.5) {
      return vec4(seen, 0, hit > 0.5 ? 1 + gate + mine * 2 : 4)
    }
    return vec4(last.xy, min(last.z + max(dt, 0.001), 9), last.w)
  }
  if (me.w < 0.5 || z < 0.7 || taken * (1 - gate) > 0.5) {
    const seed = mod(me.w, 900) + 1
    const start = me.w < 0.5 ? 14 + i * 5 : 62 + noise(i + 5, seed) * 14
    return vec4((noise(i + 1, seed) * 2 - 1) * (4 - gate * 0.6), -1.55 + 2.9 * noise(i + 31, seed * 1.7), start, seed)
  }
  const chase = mine * hard() * step(5, z) * step(z, 34) * dt * 0.55
  const pull = chase + (1 - mine) * (1 - gate) * step(z, 15) * step(gap, 2.2) * (1 - exp(-dt * 2.5))
  return vec4(me.x + away.x * pull, me.y + away.y * pull, z, me.w)
}

const game: Buffer = buffer({ size: [16, 3], float: 32, filter: 'nearest' }, p => {
  if (p.cell.y > 0.5) {
    return itemOf(p.cell.x, p.cell.y)
  }
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  const shot = game.at(vec2(2, 0))
  const run = game.at(vec2(3, 0))
  if (p.cell.x > 3.5) {
    const old = game.at(vec2(4, 0))
    const eye = game.at(vec2(5, 0))
    return vec4(p.cell.x < 4.5 ? shipOf(old, eye) : eyeOf(old, eye))
  }
  let points = now.x
  let combo = now.y
  let left = max(now.z - dt, 0)
  let hurt = 0
  let joy = 0
  let rush = 0
  if (left <= 0) {
    combo = 0
  }
  for (let i = 0; i < 16; i++) {
    const e = game.at(vec2(i, 2))
    if (e.z <= 0 && e.w > 0.5) {
      if (e.w < 2.5) {
        combo = min(combo + 1, 10)
        points += (1 + floor(combo / 3)) * (e.w > 1.5 ? 5 : 1)
        left = 6
        joy = 1
        rush = max(rush, e.w > 1.5 ? 1 : 0)
      } else if (e.w < 3.5) {
        combo = 0
        points = max(points - 10, 0)
        hurt = 1
      } else {
        points += 5
        joy = 1
      }
    }
  }
  if (p.cell.x < 0.5) {
    return vec4(min(points, 9999), combo, left, max(now.w, min(points, 9999)))
  }
  if (p.cell.x < 1.5) {
    const goal = floor(points / 50)
    const light = abs(goal - mood.x) > 1.6 ? goal : mix(mood.x, goal, 1 - exp(-dt * 0.7))
    return vec4(light, max(hurt, mood.y * exp(-dt * 2.2)), max(rush, mood.z * exp(-dt * 0.9)), max(joy, mood.w * exp(-dt * 4)))
  }
  if (p.cell.x < 2.5) {
    let next = vec4(shot.x, shot.y, min(shot.z + max(dt, 0.001), 9), shot.w)
    for (const q of pointers) {
      if (q.down > 0.5 && q.age <= 0 && shot.z > 0.4) {
        next = vec4(q.where.x, q.where.y, 0, 1)
      }
    }
    return next
  }
  const want = (8 + now.y * 0.2 + mood.z * 3 + hard() * 10) * (1 - mood.y * 0.6)
  const speed = mix(run.y, want, 1 - exp(-dt * 3))
  return vec4(mod(run.x + speed * dt, 10240), speed, 0, 0)
})

// ---------------------------------------------------------------- made once

// The table of bent light is finer close to the last ray that gets away.
const toB = (x: number): number => {
  const t = x * 2 - 1
  return CRIT + t * t * t * (t < 0 ? CRIT : 16)
}

const fromB = (b: number): number => {
  const t = b - CRIT
  return 0.5 + 0.5 * sign(t) * pow(abs(t) / (t < 0 ? CRIT : 16), 0.33333)
}

// How light bends around the hole: one over the distance from it, for a ray that passes at b, after an angle of up to three half turns.
const bend = buffer({ size: [256, 160], float: 16, once: true }, p => {
  const h = (p.pixel.y - 0.5) / 159 * 9.42478 / 256
  let u = 0
  let w = 1 / max(toB((p.pixel.x - 0.5) / 255), 0.02)
  for (let i = 0; i < 64; i++) {
    for (let k = 0; k < 4; k++) {
      if (u < 1.3 && u > -0.4) {
        w += h * (1.5 * u * u - u)
        u += h * w
      }
    }
  }
  return vec4(clamp(u, -0.5, 1.5), 0, 0, 1)
})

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

// Hot gas around the hole: across is the angle, up the distance. Small, because bent rays read it in any order.
const gas = buffer({ size: [256, 384], once: true, wrap: 'repeat' }, p => {
  const x = p.uv.x
  const y = p.uv.y
  const warp = tile(x * 5, y * 6, 5, 6) - 0.5
  let thin = 0
  let wide = 0
  let fine = 0
  let a = 0.5
  let f = 1
  for (let i = 0; i < 4; i++) {
    thin += a * tile(x * 4 * f + 11 * i, (y + warp * 0.05) * 22 * f, 4 * f, 22 * f)
    wide += a * tile(x * 7 * f + 5 * i, (y + warp * 0.09) * 9 * f + 3, 7 * f, 9 * f)
    fine += a * tile(x * 3 * f + 17 * i, (y + warp * 0.03) * 47 * f + 9, 3 * f, 47 * f)
    a = a * 0.52
    f = f * 2
  }
  return vec4(smoothstep(0.22, 0.72, thin), smoothstep(0.22, 0.72, wide), smoothstep(0.2, 0.75, fine), 1)
})

const swell = (x: number, y: number, seed: number, rough: number): vec2 => {
  let dx = 0
  let dz = 0
  for (let i = 0; i < 40; i++) {
    const big = 1 + 15 * pow(noise(i + seed, 3), rough)
    const way = (noise(i + seed, 5) - 0.5) * 2.6 + 1.57
    const kx = floor(cos(way) * big + 0.5)
    const kz = floor(sin(way) * big + 0.5)
    const at = TAU * (kx * x + kz * y + noise(i + seed, 9))
    const crest = exp(sin(at) - 1) * cos(at) / pow(max(length(vec2(kx, kz)), 1), 1.12)
    dx += kx * crest
    dz += kz * crest
  }
  return vec2(dx, dz)
}

// Slopes of the sea, from many small waves: two different patches.
const waves = buffer({ size: [256, 256], once: true, filter: 'mipmap', wrap: 'repeat' }, p => {
  return vec4(vec4(swell(p.uv.x, p.uv.y, 0, 1.7), swell(p.uv.x, p.uv.y, 50, 1)) / 14 + 0.5)
})

// Dust between the stars. Kept as a square root, so the dark parts stay smooth.
const dust = buffer({ size: [512, 192], once: true, wrap: 'repeat' }, p => {
  const x = p.uv.x
  const y = p.uv.y
  let cloud = 0
  let lane = 0
  let a = 0.5
  let f = 1
  for (let i = 0; i < 6; i++) {
    cloud += a * tile(x * 9 * f, y * 5 * f + i * 3, 9 * f, 5 * f)
    lane += a * abs(tile(x * 7 * f + 40, y * 4 * f + i * 7, 7 * f, 4 * f) * 2 - 1)
    a = a * 0.56
    f = f * 2
  }
  const band = exp(-sq((y - 0.5 - 0.09 * sin(x * TAU + 0.6)) * 2.7))
  const milk = band * smoothstep(0.4, 0.95, cloud) * smoothstep(0.05, 0.34, lane)
  return vec4(sqrt(vec3(vec3(0.018, 0.03, 0.062) * milk + vec3(0.1, 0.05, 0.034) * milk * milk * 1.2)), 1)
})

// ---------------------------------------------------------------- the sky

const stage = buffer({ float: 16 })

// Points of light. Those behind the hole slide around it, as their light does.
const stars = shapes({ count: 4, instances: 700, cover: 0.074, draw: 'strip', into: stage, blend: 'add', clear: true }, (v, i) => {
  const eye = game.at(vec2(5, 0))
  const c = hole()
  const k = span()
  const from = vec2(((noise(i, 1) - 0.5) * 2.7 + eye.x * 0.006 - c.x) / k, (noise(i, 2) * 0.8 - c.y) / k)
  const far = max(length(from), 0.01)
  const b = (far + sqrt(far * far + 68)) * 0.5
  const lum = noise(i, 3)
  const power = pow(lum, 7)
  const wide = 2.2 + 6 * power
  const at = unlook(vec2(c.x - eye.x * 0.006 + from.x / far * b * k, c.y + from.y / far * b * k), eye.z)
  const side = vec2(mod(v, 2) * 2 - 1, floor(v / 2) * 2 - 1)
  const up = c.y + from.y / far * b * k
  return { at: vec2(vec2(at + side * wide / res) * 2 - 1), a: vec4(side * wide, 1.5 - power * 0.9, (0.3 + 1.5 * power) * smoothstep(0.02, 0.2, up)), b: vec4(vec3(mix(vec3(0.62, 0.78, 1), vec3(1, 0.76, 0.5), smoothstep(0.4, 1, noise(i, 4)))), power) }
}, s => {
  const r = length(s.a.xy)
  const cross = exp(-min(abs(s.a.x), abs(s.a.y)) * 2.4) * exp(-r * 0.55) * s.b.w * 0.5
  return vec4(s.b.rgb * (exp(-r * r * s.a.z) + cross) * s.a.w, 1)
})

// Light of the gas at a spot on its plane; w is how much it covers.
const fire = (at: vec2, ink: vec3): vec4 => {
  const r = length(at)
  const depth = (r - 2.7) / 9.6
  if (depth < 0 || depth > 1) {
    return vec4(0, 0, 0, 0)
  }
  // The inner gas turns faster. Two pictures take turns, so the spiral never winds up.
  const round = atan(at.y, at.x) / TAU
  const pace = 14.7 / (r * sqrt(r))
  const one = fract(time * 0.055)
  const two = fract(time * 0.055 + 0.5)
  const g = vec3(mix(gas.sample(vec2(round + pace * (one - 0.5), depth * 0.9)).rgb, gas.sample(vec2(round + pace * (two - 0.5) + 0.37, depth * 0.9 + 0.31)).rgb, abs(one * 2 - 1)))
  const body = smoothstep(0, 0.045, depth) * (1 - depth) * (1 - depth * 0.4)
  const threads = 0.14 + (0.45 + 0.75 * g.y) * (g.x * 0.85 + g.z * 0.5)
  // The side that comes towards us is brighter.
  const boost = 1 / (1 - 0.72 * sqrt(0.5 / max(r - 1, 0.6)) * at.x / r)
  const heat = exp(-depth * 5.2)
  const color = vec3(mix(vec3(ink * vec3(0.9, 0.75, 0.7)), vec3(mix(ink, vec3(1, 0.93, 0.84), 0.72)), heat))
  return vec4(vec3(color * body * threads * boost * boost * sqrt(boost) * (0.32 + heat * 3.2)), clamp(body * threads * 1.5, 0, 0.94))
}

// Light that hangs over the horizon.
const airOf = (x: number): vec3 => {
  const near = x - hole().x
  return vec3(deep() * 1.6 + hot() * (0.03 + 0.1 * exp(-near * near * 3)))
}

// The sky, for a direction from the middle of the view: a hole in space, seen along bent rays. w is how much of the stars it hides.
const heaven = (d: vec2, eye: vec4): vec4 => {
  const ink = hot()
  const c = hole()
  const k = span()
  const q0 = vec2((d.x + eye.x * 0.006 - c.x) / k, (max(d.y, 0) - c.y) / k)
  const q = vec2(q0.x * 0.9737 + q0.y * 0.228, q0.y * 0.9737 - q0.x * 0.228)
  const b = max(length(q), 0.01)
  const free = smoothstep(CRIT - 0.02, CRIT + 0.05, b)
  const pushed = 1 - 17 / max(b * b + 0.5, 6.5)
  const haze = dust.sample(vec2(q0.x * pushed * 0.021 + 0.31, q0.y * pushed * 0.036 + 0.46)).rgb
  // A thin ring of light that went all the way around.
  const ring = (b - 2.62) / (0.012 + 0.6 / (k * res.y))
  let color = vec3(haze * haze * free + ink * vec3(1, 0.95, 0.9) * exp(-ring * ring) * (1.1 + 0.9 * q.x / b))
  let open = free
  const sa = q.y / b
  const start = atan(sin(RISE), -sa * cos(RISE))
  const row = (fromB(b) * 255 + 0.5) / 256
  for (let i = 0; i < 2; i++) {
    // Where this ray meets the plane of the gas: first the image that went around, then the plain one.
    const turned = start + (1 - i) * 3.14159265
    const r = 1 / max(bend.sample(vec2(row, (turned / 9.42478 * 159 + 0.5) / 160)).x, 0.035)
    const g = fire(vec2(vec2(sin(turned) * q.x / b, sin(turned) * sa * sin(RISE) - cos(turned) * cos(RISE)) * r), ink)
    color = vec3(color * (1 - g.w) + g.rgb)
    open = open * (1 - g.w)
  }
  // The glow of the gas in thin air.
  color = vec3(color + ink * (0.05 * (0.3 + 0.7 * free) * exp(-length(vec2(q.x * 0.5, q.y * 1.5)) * 0.34) + 0.13 * exp(-max(b - 2.6, 0) * 1.1) * free))
  const mist = exp(-max(d.y, 0) * 15)
  return vec4(vec3(color * (1 - mist * 0.75) + airOf(d.x) * mist), 1 - open * (1 - mist * 0.75))
}

// How high the horizon stands on the screen, for a place across it.
const line = (x: number, roll: number): number => {
  const c = middle()
  return c.y + (x - c.x) * ratio() * sin(roll) / cos(roll)
}

const sky = shapes({ count: 4, instances: 1, cover: 0.53, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const x = mod(v, 2)
  return { at: vec2(x * 2 - 1, v > 1.5 ? 1 : line(x, game.at(vec2(5, 0)).z) * 2 - 1.02) }
}, s => {
  const eye = game.at(vec2(5, 0))
  return heaven(look(s.uv, eye.z), eye)
})

const ridge = (x: number, near: number): number => {
  const y = near * 9 + 1
  const tall = tile(x * 2.7 + 19 + near * 21, y, 97, 7)
  return 0.006 - near * 0.018 + (0.05 + near * 0.06) * tall * tall * tall + 0.02 * tile(x * 12 + 40, y + 2, 97, 7) + 0.008 * tile(x * 47 + 120, y + 4, 297, 7) + 0.003 * tile(x * 131 + 120, y + 5, 797, 7)
}

// Two rows of far rocks on the horizon.
const rocks = shapes({ count: 402, instances: 2, cover: 0.27, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const eye = game.at(vec2(5, 0))
  const x = (floor(v / 2) / 200 - 0.5) * 2.8
  const high = ridge(x + eye.x * (0.006 + i * 0.014), i)
  const top = mod(v, 2)
  const y = top > 0.5 ? high + 1.5 / res.y : -0.02
  return { at: vec2(unlook(vec2(x, y), eye.z) * 2 - 1), a: vec4(top > 0.5 ? 1.5 : 1.5 - (high + 0.02) * res.y - 1.5, x, y, i) }
}, s => {
  const air = airOf(s.a.y)
  return vec4(vec4(vec3(mix(vec3(air * 0.5), vec3(air * (0.1 + 0.3 * exp(-max(s.a.z, 0) * 15))), s.a.w)), 1) * smoothstep(0.75, -0.75, s.a.x))
})

// The sky at a quarter of its size, folded at the horizon, for what mirrors it. Kept as a square root.
const fold = buffer({ scale: 0.25 }, p => {
  const roll = game.at(vec2(5, 0)).z
  const d = look(p.uv, roll)
  const at = unlook(vec2(d.x, max(abs(d.y), 0.004)), roll)
  const o = vec2(1 / res)
  const sum = vec3(stage.sample(vec2(at.x - o.x * 0.25, at.y - o.y * 0.25)).rgb + stage.sample(vec2(at.x + o.x * 0.25, at.y - o.y * 0.25)).rgb + stage.sample(vec2(at.x - o.x * 0.25, at.y + o.y * 0.25)).rgb + stage.sample(vec2(at.x + o.x * 0.25, at.y + o.y * 0.25)).rgb)
  return vec4(sqrt(vec3(clamp(sum / 16, 0, 1))), 1)
})

// ---------------------------------------------------------------- the sea

// Where a look below the horizon meets the water: slopes xy, distance z.
const seaAt = (d: vec2, eye: vec4, way: number): vec3 => {
  const z = (eye.y - LOW) / max(-d.y, 0.0008)
  const wx = eye.x + d.x * z
  // Far water is smoother, or it would sparkle.
  const foot = log(max(z * z / (2.7 * res.y) * 5.5, 1)) * 1.4427
  const one = waves.sample(vec2(wx / 46 + time * 0.006, (way + z) / 46), max(foot - 0.6, 0)).xy
  const two = waves.sample(vec2((way + z) / 14.6 + 0.3, wx / 14.6 - time * 0.02), foot + 1).zw
  return vec3(vec2((one - 0.5) * 0.27 + (two.yx - 0.5) * 0.19), z)
}

const sea = shapes({ count: 4, instances: 1, cover: 0.53, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const x = mod(v, 2)
  return { at: vec2(x * 2 - 1, v > 1.5 ? line(x, game.at(vec2(5, 0)).z) * 2 - 0.99 : -1), a: vec4(game.at(vec2(5, 0))), b: vec4(game.at(vec2(3, 0)).x * 0.13, 0, 0, 0) }
}, s => {
  const d = look(s.uv, s.a.z)
  const w = seaAt(d, s.a, s.b.x)
  const still2 = 1 / (1 + w.z * 0.004)
  const seen = unlook(vec2(d.x + w.x * still2 * 0.7, max(abs(-d.y + w.y * still2 * 1.5), 0.008)), s.a.z)
  const at = vec2(clamp(seen.x, 0.002, 0.998), min(seen.y, 0.985))
  const m0 = fold.sample(at).rgb
  const m1 = fold.sample(vec2(at.x, at.y + 0.02)).rgb
  const m2 = fold.sample(vec2(at.x, at.y - 0.02)).rgb
  const bare = vec3(m0 * m0 * 2 + m1 * m1 + m2 * m2)
  const mirror = vec3(bare * (0.72 / (1 + dot(bare, vec3(0.3, 0.5, 0.2)) * 0.7)))
  const flat = -d.y / sqrt(1 + d.y * d.y + d.x * d.x)
  const fresnel = 0.04 + 0.96 * pow(1 - flat, 3.6)
  const water = vec3(deep() * (0.7 + w.y * 1.5) + mirror * fresnel * 0.9)
  const edge = 1.2 / res.y
  return vec4(vec3(mix(water, airOf(d.x), exp(min(d.y, 0) * 40))) * smoothstep(edge, -edge, d.y), smoothstep(edge, -edge, d.y))
})

// ---------------------------------------------------------------- things that move

// Light of the things on the water: a broken path below each.
const paths = shapes({ count: 4, instances: 16, cover: 0.27, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const eye = game.at(vec2(5, 0))
  const me = game.at(vec2(i, 1))
  const mine = step(11.5, i)
  const gate = step(8.5, i) - mine
  const z = max(me.z, 0.7)
  const mid = project(me.x, LOW * 2 - me.y, z, eye)
  const wide = (0.42 + gate * 0.75) / z
  const mist = smoothstep(70, 30, z) * smoothstep(3, 11, z) * (1 - gate * 0.35)
  return { at: vec2((mid.x + cx * wide / ratio()) * 2 - 1, (mid.y + cy * (1.4 + gate) / z) * 2 - 1), a: vec4(cx, cy, gate, mist), b: vec4(vec3(mine > 0.5 ? vec3(1, 0.1, 0.06) : gate > 0.5 ? hot() : cold()), 0), hide: mist < 0.003 }
}, s => {
  const eye = game.at(vec2(5, 0))
  const d = look(s.uv, eye.z)
  const w = seaAt(vec2(d.x, min(d.y, -0.004)), eye, game.at(vec2(3, 0)).x * 0.13)
  const x = s.a.x + w.x * 10
  const column = mix(exp(-x * x * 7), exp(-sq((abs(x) - 0.55) * 5)) * 1.4, s.a.z)
  const broken = 0.12 + smoothstep(-0.002, 0.03, w.y)
  return vec4(s.b.rgb * column * broken * (1 - s.a.y * s.a.y) * smoothstep(1, 0.6, abs(s.a.x)) * s.a.w * 0.42 * step(d.y, 0), 0)
})

// A cell of light, a ring to fly through, or a mine: x and y from -1 to 1.
const thing = (x: number, y: number, kind: number, seed: number, soft: number): vec4 => {
  const d = length(vec2(x, y))
  if (kind < 0.5) {
    // A cell of light: a small core, threads that wander inside a thin shell, a glint across.
    const cool = cold()
    const r = d / 0.25
    const edge = smoothstep(1 + soft * 4, 1 - soft * 4, r)
    const bulge = 1 + r * r * 0.9
    const wx = x * bulge * 9 + sin(y * 11 + time * 1.7 + seed) * 1.3
    const wy = y * bulge * 9 + sin(x * 12 - time * 1.3 + seed * 2) * 1.3
    const threads = exp(-abs(sin(wx + time * 0.7)) * 9) + exp(-abs(sin(wy - time * 0.9)) * 9)
    const rim = pow(clamp(r, 0, 1), 9) * edge
    const core = exp(-r * r * 20)
    const glint = exp(-abs(y) * 70) * exp(-abs(x) * 5) * smoothstep(1, 0.5, abs(x)) * 0.3
    const halo = exp(-d * 7) * smoothstep(1, 0.5, d) * 0.4
    return vec4(vec3(cool * (halo + glint + edge * (0.34 * exp(-r * r * 2.4) + threads * 0.13 * (1 - r * 0.6)) + rim * 0.14) + vec3(mix(cool, vec3(1, 1, 1), 0.6)) * core * 1.5), edge * 0.25)
  }
  if (kind < 1.5) {
    // A ring: a bright tube, slow arcs outside, fine marks and a thin veil inside.
    const warm = hot()
    const tube = (d - 0.72) / (0.011 + soft * 0.5)
    const round = atan(y, x) / TAU
    const arcs = smoothstep(0.1, 0.13, abs(fract(round * 3 + time * 0.05) - 0.5))
    const outer = smoothstep(0.006 + soft, 0.006 - soft, abs(d - 0.82)) * arcs
    const ticks = smoothstep(0.014 + soft, 0.014 - soft, abs(d - 0.65)) * smoothstep(0.3, 0.38, abs(fract(round * 48) - 0.5)) * 0.06
    const veil = step(d, 0.72) * 0.14 * pow(d / 0.72, 7)
    const halo = exp(-abs(d - 0.72) * 17) * 0.12
    return vec4(vec3(warm * (halo + veil + ticks + outer * 0.09) + vec3(mix(warm, vec3(1, 0.94, 0.82), 0.4)) * exp(-tube * tube) * 2) * smoothstep(1, 0.92, d), 0)
  }
  // A mine: twelve dark faces around a red core.
  const a = time * 0.5 + seed * 2.4
  const cy = cos(a)
  const sy = sin(a)
  const cp = cos(a * 0.7 + 1)
  const sp = sin(a * 0.7 + 1)
  const zz = x * sy - 2 * cy
  const o = vec3(x * cy + 2 * sy, y * cp - zz * sp, y * sp + zz * cp)
  const w = vec3(-sy, -cy * sp, cy * cp)
  const axes = [vec3(0, 0.5257, 0.8507), vec3(0, 0.5257, -0.8507), vec3(0.8507, 0, 0.5257), vec3(-0.8507, 0, 0.5257), vec3(0.5257, 0.8507, 0), vec3(0.5257, -0.8507, 0)]
  let tin = -9
  let tout = 9
  let second = -9
  let n = vec3(0, 0, 0)
  for (let i = 0; i < 6; i++) {
    const ax = axes[i]!
    const v = dot(w, ax)
    const h = dot(o, ax)
    const inv = 1 / (abs(v) < 0.0001 ? 0.0001 : v)
    const t0 = min((-0.42 - h) * inv, (0.42 - h) * inv)
    if (t0 > tin) {
      second = tin
      tin = t0
      n = vec3(ax * -sign(v))
    } else {
      second = max(second, t0)
    }
    tout = min(tout, max((-0.42 - h) * inv, (0.42 - h) * inv))
  }
  const inside = smoothstep(0, 0.02 + soft * 2, tout - tin)
  const red = vec3(1, 0.07, 0.035)
  const up = n.y * cp + n.z * sp
  const face = vec3(vec3(0.012, 0.011, 0.014) + hot() * 0.16 * max(up, 0) + vec3(0.03, 0.036, 0.05) * (0.5 + 0.5 * up))
  const seam = exp(-(tin - second) * 40)
  return vec4(vec3((face + red * (seam * 0.8 + exp(-d * d * 7) * 0.3)) * inside + red * exp(-d * 5.5) * 0.3 * smoothstep(1, 0.6, d) * (1 - inside)), inside)
}

const things = shapes({ count: 4, instances: 16, cover: 2.64, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const eye = game.at(vec2(5, 0))
  const me = game.at(vec2(i, 1))
  const mine = step(11.5, i)
  const gate = step(8.5, i) - mine
  const z = max(me.z, 0.7)
  const big = 1.15 + gate * 0.95
  const mid = project(me.x, me.y, z, eye)
  const mist = smoothstep(74, 34, z) * mix(smoothstep(2.9, 9, z), smoothstep(2.6, 3.4 + gate * 0.6, z), max(gate, mine))
  return { at: vec2((mid.x + cx * big / z / ratio()) * 2 - 1, (mid.y + cy * big / z) * 2 - 1), a: vec4(cx, cy, gate + mine * 2, me.w + i), b: vec4(mist, 2 * z / (big * size.y), 0, 0), hide: mist < 0.003 }
}, s => {
  return vec4(thing(s.a.x, s.a.y, s.a.z, s.a.w, s.b.y) * s.b.x)
})

// 0-89 spray that rushes past. 90-95 the engines and the two bolts. 96-303 bursts, twelve sparks and a wave each.
const lights = shapes({ count: 4, instances: 304, cover: 0.96, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const side = mod(v, 2) * 2 - 1
  const end = floor(v / 2)
  const eye = game.at(vec2(5, 0))
  const mood = game.at(vec2(1, 0))
  if (i < 89.5) {
    const run = game.at(vec2(3, 0))
    const angle = noise(i, 3) * TAU
    const reach = 2.2 + noise(i, 8) * 13
    const z = mod(noise(i, 5) * 60 - run.x * 1.1, 60) + 1.5
    const x = cos(angle) * reach
    const y = max(sin(angle) * reach, LOW + 0.25 + noise(i, 9) * 0.6)
    const near = project(x, y, z, eye)
    const back = project(x, y, z + 0.5 + run.y * 0.07 + mood.z * 5, eye)
    const run2 = vec2((back.x - near.x) * ratio(), back.y - near.y)
    const unit = vec2(run2 / max(length(run2), 0.00001))
    const wide = 0.0009 + 0.0022 / (z + 1)
    const from = vec2(mix(near, back, end))
    const mist = smoothstep(58, 22, z) * smoothstep(1.5, 5, z) * (0.12 + mood.z * 0.25)
    return { at: vec2((from.x - unit.y * side * wide / ratio()) * 2 - 1, (from.y + unit.x * side * wide) * 2 - 1), a: vec4(side, end, mist, 0), b: vec4(vec3(mix(cold(), vec3(1, 1, 1), 0.5)), 0), hide: mist < 0.003 }
  }
  if (i < 95.5) {
    const n = i - 90
    const who = game.at(vec2(4, 0))
    const shot = game.at(vec2(2, 0))
    const bolt = step(3.5, n)
    const soft = step(1.5, n) - bolt
    const hand = mod(n, 2) * 2 - 1
    const bank = clamp(who.z * 0.09, -0.8, 0.8)
    const px2 = hand * mix(0.125, 0.4, bolt)
    const from = project(who.x + px2 * cos(bank), who.y - px2 * sin(bank) - 0.005, 2.72, eye)
    const tail = project(who.x + px2 * cos(bank) - who.z * 0.035, who.y - px2 * sin(bank) - who.w * 0.03 - 0.1, 2.4 - mood.z * 0.5 - 0.02 * sin(time * 3 + hand), eye)
    const goal = vec2(mix(tail, shot.xy, bolt))
    const run2 = vec2((goal.x - from.x) * ratio(), goal.y - from.y)
    const unit = vec2(run2 / max(length(run2), 0.00001))
    const wide = mix(mix(0.018, 0.055, soft), 0.006 * (1 - end * 0.6), bolt)
    const seat = vec2(mix(from, goal, end) - vec2(unit.x / ratio(), unit.y) * (1 - end) * (1 - bolt) * wide)
    const power = mix(mix(1, 0.3, soft), shot.w * smoothstep(0.24, 0.04, shot.z), bolt)
    return { at: vec2((seat.x - unit.y * side * wide / ratio()) * 2 - 1, (seat.y + unit.x * side * wide) * 2 - 1), a: vec4(side, end, power, 1 + bolt), b: vec4(cold(), 0), hide: power < 0.01 }
  }
  const which = floor((i - 96) / 13)
  const n = i - 96 - which * 13
  const e = game.at(vec2(which, 2))
  const me = game.at(vec2(which, 1))
  const small = step(0.5, e.w) * step(e.w, 1.5)
  const alive = step(0.5, e.w) * (1 - clamp(e.z / (0.9 - small * 0.5), 0, 1))
  const turned = n * 0.5236 + noise(n, me.w) * 0.5
  const wave = step(11.5, n)
  const reach = (0.05 + 0.26 * noise(n + 3, me.w)) * (1 - small * 0.6) * (1 - exp(-e.z * 3.4)) * (1 - wave)
  const len = mix(0.004 + 0.035 * alive * exp(-e.z * 3), 0.04 + 0.26 * (1 - exp(-e.z * 3.5)), wave)
  const thin = mix(0.0022, len, wave)
  const cy = end * 2 - 1
  const ox = cos(turned) * (reach + side * len) - sin(turned) * cy * thin
  const oy = sin(turned) * (reach + side * len) + cos(turned) * cy * thin - e.z * e.z * 0.12 * (1 - wave)
  return { at: vec2((e.x + ox / ratio()) * 2 - 1, (e.y + oy) * 2 - 1), a: vec4(side, cy, alive, 3 + wave), b: vec4(vec3(e.w > 2.5 ? vec3(1, 0.3, 0.12) : e.w > 1.5 ? hot() : cold()) * (1 - small * 0.75), 0), hide: alive < 0.01 }
}, s => {
  const e = s.a.x * s.a.x
  const ink = vec3(s.b.rgb)
  if (s.a.w < 0.5) {
    return vec4(ink * (1 - e) * (1 - s.a.y) * s.a.z, 0)
  }
  if (s.a.w < 1.5) {
    const fall = exp(-s.a.y * 3.4) * (1 - s.a.y) * smoothstep(0, 0.12, s.a.y)
    return vec4((ink * exp(-e * 5) * 0.9 + exp(-e * 26 - s.a.y * 5) * 1.8) * (1 - e) * fall * s.a.z, 0)
  }
  if (s.a.w < 2.5) {
    return vec4((ink * exp(-e * 4) * 0.5 + exp(-e * 40) * 1.4) * s.a.z, 0)
  }
  if (s.a.w > 3.5) {
    return vec4(ink * exp(-sq((length(s.a.xy) - 0.82) * 16)) * s.a.z * s.a.z * 0.2, 0)
  }
  return vec4((ink + 0.35) * exp(-s.a.y * s.a.y * 3) * smoothstep(1, 0.2, abs(s.a.x)) * s.a.z * 1.5, 0)
})

// ---------------------------------------------------------------- the ship

const smin = (a: number, b: number, k: number): number => {
  const h = max(k - abs(a - b), 0) / k
  return min(a, b) - h * h * k * 0.25
}

const egg = (x: number, y: number, z: number, rx: number, ry: number, rz: number): number => {
  const one = length(vec3(x / rx, y / ry, z / rz))
  const two = length(vec3(x / rx / rx, y / ry / ry, z / rz / rz))
  return one * (one - 1) / max(two, 0.0001)
}

// Distance to the ship. x is to the right, y up, z forward.
const craftAt = (q: vec3): number => {
  const x = abs(q.x)
  const body = smin(egg(x, q.y, q.z - 0.1, 0.105, 0.07, 0.92), egg(x, q.y - 0.052, q.z - 0.16, 0.062, 0.056, 0.3), 0.05)
  // Swept wings, thinner towards the tip, a little gull shaped.
  const lift = q.y + 0.012 - x * 0.1 + x * x * 0.09
  const lead = (x - 0.08) * 0.707 + (q.z - 0.34) * 0.707
  const trail = (x - 0.1) * -0.36 - (q.z + 0.4) * 0.933
  const plan = max(max(lead, trail), x - 0.98)
  const thick = abs(lift) - 0.02 * (1 - x * 0.7)
  const wing = length(vec2(max(plan, 0), max(thick, 0))) + min(max(plan, thick), 0) - 0.004
  // Fins that lean out.
  const fy = q.y - 0.12
  const fz = q.z + 0.42 + fy * 0.8
  const fin = max(max(abs(x - 0.36 - fy * 0.42) - 0.008, abs(fy) - 0.13), abs(fz) - 0.13 + fy * 0.4)
  // Two engines with open ends.
  const ex = length(vec2(x - 0.17, (q.y + 0.004) * 1.15))
  const pod = max(ex - 0.066 + 0.05 * sq(max(q.z + 0.1, 0) * 1.7), abs(q.z + 0.3) - 0.33)
  const open = max(ex - 0.05, q.z + 0.56)
  return min(smin(smin(body, wing, 0.06), max(pod, -open), 0.03), fin)
}

const craft = shapes({ count: 4, instances: 1, cover: 0.09, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const who = game.at(vec2(4, 0))
  const eye = game.at(vec2(5, 0))
  const mid = project(who.x, who.y, 3, eye)
  return { at: vec2((mid.x + (mod(v, 2) * 2 - 1) * 0.215 / ratio()) * 2 - 1, (mid.y + (floor(v / 2) * 2 - 1) * 0.115) * 2 - 1), a: vec4(clamp(who.z * 0.09, -0.8, 0.8), clamp(who.w * 0.06, -0.35, 0.35) - 0.3, clamp(who.z * 0.035, -0.35, 0.35), 0), b: vec4(who.x - eye.x, who.y - eye.y, eye.z, 0) }
}, s => {
  const d = normalize(vec3(look(s.uv, s.b.z), 1))
  // Into the ship's own space: yaw, then nose, then bank.
  const c1 = cos(s.a.z)
  const s1 = sin(s.a.z)
  const c2 = cos(s.a.y)
  const s2 = sin(s.a.y)
  const c3 = cos(s.a.x)
  const s3 = sin(s.a.x)
  const right = vec3(c1 * c3 - s1 * s2 * s3, -c2 * s3, -s1 * c3 - c1 * s2 * s3)
  const up = vec3(c1 * s3 + s1 * s2 * c3, c2 * c3, -s1 * s3 + c1 * s2 * c3)
  const ahead = vec3(s1 * c2, -s2, c1 * c2)
  const from = vec3(vec3(-s.b.x, -s.b.y, -3) * 1.85)
  const o = vec3(dot(from, right), dot(from, up), dot(from, ahead))
  const w = vec3(dot(d, right), dot(d, up), dot(d, ahead))
  let t = 4.55
  let gap = 1
  let closest = 1
  let near = 4.55
  for (let i = 0; i < 30; i++) {
    gap = craftAt(vec3(o + w * t))
    if (gap < closest) {
      closest = gap
      near = t
    }
    if (gap < 0.0016 || t > 6.8) {
      break
    }
    t += gap * 0.92
  }
  const cover = gap < 0.0016 ? 1 : smoothstep(0.007, 0.0016, closest)
  if (cover <= 0) {
    return vec4(0, 0, 0, 0)
  }
  const q = vec3(o + w * near)
  const f0 = craftAt(vec3(q + vec3(0.004, -0.004, -0.004)))
  const f1 = craftAt(vec3(q + vec3(-0.004, -0.004, 0.004)))
  const f2 = craftAt(vec3(q + vec3(-0.004, 0.004, -0.004)))
  const f3 = craftAt(vec3(q + vec3(0.004, 0.004, 0.004)))
  const n = normalize(vec3(f0 - f1 - f2 + f3, f2 + f3 - f0 - f1, f1 + f3 - f0 - f2))
  const m = vec3(right * n.x + up * n.y + ahead * n.z)
  const r = vec3(d - m * (2 * dot(d, m)))
  const warm = hot()
  const cool = cold()
  const fresnel = min(0.2 + 0.8 * pow(1 - clamp(-dot(d, m), 0, 1), 4), 0.55)
  // What the metal mirrors: the burning sky ahead, the dark one behind.
  const seen = unlook(vec2(r.xy / max(r.z, 0.25)), s.b.z)
  const f = fold.sample(vec2(clamp(seen.x, 0.01, 0.99), clamp(seen.y, 0.02, 0.98))).rgb
  const front = vec3(f * f * 4)
  const above = vec3(vec3(0.04, 0.055, 0.085) * (0.5 + 0.5 * r.y) + vec3(0.2, 0.25, 0.34) * smoothstep(0.6, 0.97, r.y))
  const mirror = vec3(mix(above, vec3(front * 1.6 + above * 0.3), smoothstep(-0.1, 0.25, r.z)))
  const x = abs(q.x)
  // Dark metal, fine seams, a thin line of light on each wing, black glass.
  const seams = smoothstep(0.0012, 0.004, abs(fract(q.z * 2.3 + x * 0.9) - 0.5) / 2.5) * smoothstep(0.0012, 0.004, abs(x - 0.36)) * smoothstep(0.0012, 0.004, abs(x - 0.62)) * smoothstep(0.0012, 0.004, abs(q.z + 0.12 + x * 0.35))
  const band = smoothstep(0.0055, 0.0025, abs(x + q.z * 0.2 - 0.76))
  const glass = smoothstep(0.004, -0.002, egg(x, q.y - 0.056, q.z - 0.19, 0.052, 0.055, 0.235)) * step(0.04, q.y)
  const plates = 0.86 + 0.28 * noise(floor(q.z * 2.3 + x * 0.9 + 0.5), step(0.36, x) + step(0.62, x) * 2)
  let paint = vec3(mix(vec3(0.008, 0.009, 0.011), vec3(0.03, 0.033, 0.041) * plates, seams) * 0.8)
  paint = vec3(mix(paint, vec3(0.003, 0.004, 0.006), glass))
  const key = max(dot(m, normalize(vec3(0.42, 0.4, 0.8))), 0)
  const top = max(dot(m, normalize(vec3(-0.45, 0.8, -0.4))), 0)
  const shine = pow(max(dot(r, normalize(vec3(0.3, 0.55, 0.78))), 0), 26)
  const jets = exp(-length(vec2(x - 0.17, q.y)) * 9) * exp(-max(q.z + 0.4, 0) * 8)
  // Almost black, so that it stands out against the bright water; only its edges catch the light of the disc.
  const sheen = vec3(mirror * fresnel)
  const lead = (x - 0.08 + q.z - 0.34) * 0.707
  const lit = smoothstep(-0.02, -0.004, lead) * smoothstep(0.12, 0.2, x) * step(abs(q.y + 0.012 - x * 0.1), 0.06)
  let color = vec3(paint * (warm * key * 2.4 + vec3(0.24, 0.3, 0.4) * (0.5 + 0.5 * m.y) + vec3(0.6, 0.68, 0.84) * top * 1.2 + cool * jets * 1.6))
  color = vec3(color + sheen * (0.2 * (1 + glass * 2) / (1 + dot(sheen, vec3(0.3, 0.5, 0.2)) * 0.2 * 5)) + vec3(warm + 0.25) * (lit * 0.6 + band * 0.4 + shine * 0.06))
  // Burning engines.
  const hollow = length(vec2(x - 0.17, (q.y + 0.004) * 1.15))
  const inner = smoothstep(0.056, 0.046, hollow) * step(q.z, -0.5)
  color = vec3(mix(color, vec3(cool * 0.8 + 0.8 * 1.6 * exp(-hollow * hollow * 1500)), inner))
  color = vec3(color + vec3(1, 0.05, 0.03) * game.at(vec2(1, 0)).y * 0.35)
  return vec4(color * cover, cover)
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
  const cool = cold()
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
// three half seconds (one digit each, and a thousand in the odd ones), z whether that is too often. Where a large
// patch does, w says how firmly the picture is held.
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
  const all = abs(step(999.5, kept) - odd) > 0.5 ? mod(kept, 100) * 10 : mod(kept, 1000)
  const next = swings && mod(all, 10) < 8.5 ? all + 1 : all
  const count = mod(next, 10) + mod(floor(next / 10), 10) + floor(next / 100) * (1 - beat)
  const far = vec2(48 / size)
  const here = (guard.sample(vec2(p.uv.x - far.x, p.uv.y - far.y), 3).z + guard.sample(vec2(p.uv.x + far.x, p.uv.y - far.y), 3).z + guard.sample(vec2(p.uv.x - far.x, p.uv.y + far.y), 3).z + guard.sample(vec2(p.uv.x + far.x, p.uv.y + far.y), 3).z) * 0.25
  // A large window shows the same flicker on more points, so there it acts earlier.
  const wide = clamp(1.27 - 0.27 * size.x * size.y / 1000000, 0.35, 1)
  const want = smoothstep(0.07 * wide, 0.13 * wide, guard.sample(p.uv, 4.5).z) * smoothstep(0, 0.15, here)
  // The score always stays clear.
  const from = composer.z > 0.1 ? composer.z : 0.8
  const tall = max(min(0.05, (1 - from) * size.x / size.y * 0.24), 0.01)
  const score = max(abs(p.uv.x - (from + 1) * 0.5) * size.x / size.y / 1.6, abs(p.uv.y - max((composer.y + composer.w) * 0.5, 0.075) - tall * 0.3) / 1.3) / tall
  return vec4(swings ? v : way > 0 ? max(old.x, v) : min(old.x, v), (swings ? -way : way) * (1 + next + odd * 1000), smoothstep(4.5, 5.75, count + (1 - wide) * 2), mix(old.w, want, 1 - exp(-dt * (want > old.w ? 60 : 3.5))) * smoothstep(1, 1.35, score))
})

// The usual light of every point, as in a long exposure.
const calm: Buffer = buffer({ scale: 0.33, float: 16 }, p => vec4(mix(calm.sample(p.uv).rgb, film(p.uv), (1 - exp(-dt * 2))), 1))

export default shader({
  fps: 60,
  passes: [game, bend, font, gas, waves, dust, stage, stars, sky, rocks, fold, sea, paths, things, lights, craft, hud, spark, bloom, guard, calm, picture(p => {
    const light = film(p.uv)
    // Where a large patch flashes too often, every point keeps near its usual light for a moment. What stands still does not change.
    const usual = calm.sample(p.uv).rgb
    const far = vec3(abs(light - usual) / vec3(0.04, 0.02, 0.055) * guard.sample(p.uv).w * smoothstep(0, 0.4, guard.sample(p.uv, 1).z))
    const c = vec3(pow(vec3(mix(usual, light, 1 / max(1, max(far.x, max(far.y, far.z))))), vec3(0.4545, 0.4545, 0.4545)))
    // A little grain, against bands.
    return vec4(vec3(clamp(c + (fract(52.9829 * fract(p.pixel.x * 0.06711 + p.pixel.y * 0.00584)) - 0.5) * 0.008, 0, 1)), 1)
  })],
})

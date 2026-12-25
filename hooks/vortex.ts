import { type Buffer, abs, atan, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, log, max, min, mix, mod, normalize, picture, pointers, pow, res, shader, shapes, sign, sin, size, smoothstep, sqrt, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Vortex: race through a tube of black chrome and slip through the gaps in the walls.
// Lengths are in tube radii: the ship is always SHIP ahead of the eye, walls stand GAP apart.
const TAU = 6.2831853
const SHIP = 2
const GAP = 9
const ORBIT = 0.8
const HOLE = 0.42
const SIDE = 0.7853982

const sq = (x: number): number => {
  return x * x
}

const ratio = (): number => {
  return size.x / size.y
}

// A straight way from 0 at a to 1 at b.
const ramp = (a: number, b: number, x: number): number => {
  return clamp((x - a) / (b - a), 0, 1)
}

const noise = (a: number, b: number): number => {
  return fract(sin(a * 127.1 + b * 311.7) * 43758.5453)
}

// The middle of the tube on the screen, and how large things are there.
const middle = (): vec2 => {
  return vec2(composer.z > 0.1 ? (composer.x + composer.z) * 0.5 : 0.56, 0.54)
}

const zoom = (): number => {
  return min(0.84, ratio() * 0.86)
}

// How hard it has become: 0 at the start, towards 1 as the score grows.
const hard = (): number => {
  const points = game.at(vec2(0, 0)).x
  return points / (points + 260)
}

// 0 in normal play, up to 1 when the mouse is shaken: then the lamps calm down, so that nothing flickers.
const wild = (): number => {
  return ramp(0.35, 0.9, game.at(vec2(4, 0)).z)
}

// 0 at the pace of the start, 1 at great speed: then everything that comes and goes grows calmer.
const rush = (): number => {
  return ramp(9, 13, game.at(vec2(3, 0)).y)
}

// 1 when the ship flies straight. In a quick turn, a spin or a shake its lights smear and grow faint, the sooner the faster it flies.
const poise = (): number => {
  const who = game.at(vec2(4, 0))
  const pace = rush()
  return sq(smoothstep(2.4 - pace, 0.3 - 0.1 * pace, abs(who.y) + who.w * 3)) * (1 - 0.4 * pace) * (1 - wild())
}

// Every 50 points the light changes: cells (6-9, 0) hold these colours, mixed once a frame.
const hot = (): vec3 => {
  return game.at(vec2(6, 0)).rgb
}

const cold = (): vec3 => {
  return game.at(vec2(7, 0)).rgb
}

const lacquer = (): vec3 => {
  return game.at(vec2(8, 0)).rgb
}

const metal = (): vec3 => {
  return game.at(vec2(9, 0)).rgb
}

// The direction of the light at the end of the tube.
const tail = (): vec2 => {
  return game.at(vec2(10, 0)).xy
}

// From the screen to a direction (x, y, 1), and back. The view leans a little in a turn.
const look = (uv: vec2, roll: number): vec2 => {
  const c = middle()
  const x = (uv.x - c.x) * ratio() / zoom()
  const y = (uv.y - c.y) / zoom()
  return vec2(x * cos(roll) + y * sin(roll), y * cos(roll) - x * sin(roll))
}

const unlook = (d: vec2, roll: number): vec2 => {
  const c = middle()
  return vec2(c.x + (d.x * cos(roll) - d.y * sin(roll)) * zoom() / ratio(), c.y + (d.x * sin(roll) + d.y * cos(roll)) * zoom())
}

// Where the tube points at depth z: it holds still beside you and bends further on. 10240 is where the distance starts again.
const bend = (z: number, run: number): vec2 => {
  const far = z * z / (z * z + 100)
  return vec2(sin(run * TAU * 64 / 10240 + z * 0.014 + 0.9) * 0.17 * far, cos(run * TAU * 47 / 10240 + z * 0.012 + 0.4) * 0.09 * far)
}

// How the tube is shaped at a place along it: x eight-sided, y with petals.
const form = (s: number): vec2 => {
  const m = sin(s * TAU * 32 / 10240 + 0.5)
  return vec2(smoothstep(0.05, 0.75, m), smoothstep(0.05, 0.75, -m))
}

// Its radius, for a place around it (u counts its eight sides).
const wide = (u: number, f: vec2): number => {
  const c = fract(u) - 0.5
  return mix(mix(1, 0.965 / cos(c * 0.7854), f.x), 0.97 + 0.05 * cos(c * TAU), f.y)
}

const turnGap = (a: number, b: number): number => {
  return abs(mod(a - b + TAU * 0.5, TAU) - TAU * 0.5)
}

// ---------------------------------------------------------------- the game

// Row 0: 0 points, combo, -, best. 1 light, hurt, hurt that swells softly, joy. 2 the last wall: what happened (1 passed, 2 hit), how long ago, the ship's angle, seed.
//        3 distance, speed, depth of the first wall. 4 the ship: angle, turning speed, restlessness, spin. 5 the eye: place xy, lean; the ship's lean.
//        6-9 colours. 10 the end of the tube. 11 what the eye follows; whether a hand steers.
// Row 1: the walls, nearest first: angle of the gap, its width, seed.
const shipOf = (): vec4 => {
  const old = game.at(vec2(4, 0))
  const run = game.at(vec2(3, 0))
  const last = game.at(vec2(2, 0))
  const c = middle()
  // By itself it swings from gap to gap in one long curve, and is there a moment before the wall; a hand steers it at once.
  const next = run.z > SHIP ? 0 : 1
  const way = clamp((1 - (run.z + next * GAP - SHIP) / GAP) * 1.6, 0, 0.98)
  let goal = game.at(vec2(next, 1)).x
  let quick = 9.6 * way / ((1 - way) * (1 + 2 * way)) * run.y / GAP
  for (const q of pointers) {
    if (q.gone <= 0) {
      goal = atan(q.where.y - c.y, (q.where.x - c.x) * ratio())
      quick = 11
    }
  }
  const lag = mod(goal - old.x + TAU * 0.5, TAU) - TAU * 0.5
  const go = clamp(lag * (1 - exp(-dt * quick)), -10 * dt, 10 * dt)
  const speed = go / max(dt, 0.004)
  // Restless is a ship that turns back again and again.
  const back = speed * old.y < 0 ? abs(speed - old.y) * dt * 1.2 : 0
  const spin = last.x > 1.5 && last.y <= 0 ? TAU : old.w * exp(-dt * 3.4)
  return vec4(mod(old.x + go, TAU), mix(old.y, speed, 1 - exp(-dt * 12)), old.z * exp(-dt * 1.2) + back, spin)
}

const wallOf = (i: number): vec4 => {
  const run = game.at(vec2(3, 0))
  if (run.y < 0.5) {
    return vec4(noise(i, 7) * 1.6 - 0.5 + i * 0.9, 1.9, i + 1, 0)
  }
  if (run.z - run.y * dt > 0.6) {
    return game.at(vec2(i, 1))
  }
  if (i < 5.5) {
    return game.at(vec2(i + 1, 1))
  }
  const before = game.at(vec2(6, 1))
  const seed = mod(before.z, 900) + 1
  return vec4(mod(before.x + (noise(seed, 3) - 0.5) * 3.6, TAU), 1.9 - hard() * 0.95, seed, 0)
}

const paint = (which: number): vec3 => {
  const n = mod(game.at(vec2(1, 0)).x, 5)
  const a = floor(n)
  const t = smoothstep(0.2, 0.8, fract(n))
  if (which < 0.5) {
    const list = [vec3(1, 0.25, 0.045), vec3(0.22, 0.6, 1), vec3(1, 0.42, 0.16), vec3(1, 0.62, 0.26), vec3(1, 0.07, 0.04), vec3(1, 0.25, 0.045)]
    return vec3(mix(list[a]!, list[a + 1]!, t))
  }
  if (which < 1.5) {
    const list = [vec3(0.84, 0.92, 1), vec3(1, 0.94, 0.86), vec3(0.62, 1, 0.94), vec3(1, 0.93, 0.8), vec3(0.95, 0.95, 1), vec3(0.84, 0.92, 1)]
    return vec3(mix(list[a]!, list[a + 1]!, t))
  }
  if (which < 2.5) {
    const list = [vec3(0.011, 0.012, 0.015), vec3(0.016, 0.02, 0.026), vec3(0.004, 0.016, 0.018), vec3(0.034, 0.005, 0.012), vec3(0.02, 0.02, 0.022), vec3(0.011, 0.012, 0.015)]
    return vec3(mix(list[a]!, list[a + 1]!, t))
  }
  const list = [vec3(1, 0.27, 0.05), vec3(0.16, 0.42, 0.8), vec3(0.05, 0.5, 0.48), vec3(0.75, 0.13, 0.2), vec3(0.85, 0.12, 0.08), vec3(1, 0.27, 0.05)]
  return vec3(mix(list[a]!, list[a + 1]!, t))
}

const game: Buffer = buffer({ size: [16, 2], float: 32, filter: 'nearest' }, p => {
  if (p.cell.y > 0.5) {
    return wallOf(p.cell.x)
  }
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  const last = game.at(vec2(2, 0))
  const run = game.at(vec2(3, 0))
  const who = game.at(vec2(4, 0))
  if (p.cell.x > 10.5) {
    // The ship's place and its turning, without quick shakes.
    const old = game.at(vec2(11, 0))
    const soft = 1 - exp(-dt * 2.6)
    let hand = old.w * exp(-dt)
    for (const q of pointers) {
      if (q.gone <= 0) {
        hand = 1
      }
    }
    return vec4(mix(old.x, cos(who.x) * 0.1, soft), mix(old.y, sin(who.x) * 0.1, soft), mix(old.z, clamp(who.y * -0.02, -0.06, 0.06), soft), hand)
  }
  if (p.cell.x > 9.5) {
    return vec4(bend(90, run.x), 0, 0)
  }
  if (p.cell.x > 5.5) {
    return vec4(paint(p.cell.x - 6), 1)
  }
  if (p.cell.x > 4.5) {
    // The eye follows the ship a little. A hit throws it aside, less at high speed, and it comes back softly.
    const eye = game.at(vec2(5, 0))
    const goal = game.at(vec2(11, 0))
    const soft = 1 - exp(-dt * 2.6)
    const kick = last.x > 1.5 && last.y <= 0 ? 0.25 + 0.75 * ramp(13, 8, run.y) : 0
    return vec4(mix(eye.x, goal.x, soft) - cos(who.x) * 0.05 * kick, mix(eye.y, goal.y, soft) - sin(who.x) * 0.05 * kick, mix(eye.z, goal.z, soft) + 0.025 * kick, mix(eye.w, clamp(who.y * 0.16, -1, 1), 1 - exp(-dt * 9)))
  }
  if (p.cell.x > 3.5) {
    return shipOf()
  }
  let points = now.x
  let combo = now.y
  let hurt = 0
  let joy = 0
  if (last.y <= 0 && last.x > 0.5) {
    if (last.x > 1.5) {
      points = max(points - 15, 0)
      combo = 0
      hurt = 1
    } else {
      combo = min(combo + 1, 10)
      points += 1 + floor(combo / 3)
      joy = 1
    }
  }
  if (p.cell.x < 0.5) {
    return vec4(min(points, 9999), combo, 0, max(now.w, min(points, 9999)))
  }
  if (p.cell.x < 1.5) {
    const goal = floor(points / 50)
    const light = abs(goal - mood.x) > 1.6 ? goal : mix(mood.x, goal, 1 - exp(-dt * 0.7))
    return vec4(light, max(hurt, mood.y * exp(-dt * 2)), mix(mood.z, mood.y, 1 - exp(-dt * 7)), max(joy, mood.w * exp(-dt * 3)))
  }
  if (p.cell.x < 2.5) {
    const w = game.at(vec2(0, 1))
    if (run.z > SHIP && run.z - run.y * dt <= SHIP) {
      return vec4(turnGap(who.x, w.x) < w.y * 0.5 ? 1 : 2, 0, who.x, w.z)
    }
    return vec4(last.x, min(last.y + max(dt, 0.001), 9), last.zw)
  }
  const want = (2.7 + min(now.y * 0.08, 0.8) + hard() * 2) * 2.6 * (1 - mood.y * 0.6)
  if (run.y < 0.5) {
    return vec4(0, want, 6.5, 0)
  }
  const z = run.z - run.y * dt
  return vec4(mod(run.x + run.y * dt, 10240), mix(run.y, want, 1 - exp(-dt * 2)), z > 0.6 ? z : z + GAP, 0)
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

// The lit sickle of the planet, unrolled: x from its dark side to the limb, y from tip to tip. x light on the clouds, y their colour.
const globe = buffer({ size: [192, 672], once: true, filter: 'mipmap' }, p => {
  const v = p.uv.y * 2 - 1
  const h = sqrt(max(1 - v * v, 0))
  const u = (0.4 + 0.6 * p.uv.x) * h
  const x = u * -0.878 + v * 0.479
  const y = u * -0.479 - v * 0.878
  const z = sqrt(max(1 - x * x - y * y, 0))
  const high = y * 0.97 + z * 0.243
  const round = atan(x, z * 0.97 - y * 0.243) / TAU
  let warp = 0
  let bands = 0
  let a = 0.5
  let f = 1
  for (let i = 0; i < 7; i++) {
    warp += a * (tile(round * 12 * f + 7 * i, high * 9 * f + 20, 12 * f, 97) - 0.5)
    a = a * 0.55
    f = f * 2
  }
  a = 0.5
  f = 1
  for (let i = 0; i < 7; i++) {
    bands += a * tile(round * 3 * f + warp * 2 + 9 * i, (high + warp * 0.11) * 8 * f + 40 + i * 5, 3 * f, 97)
    a = a * 0.62
    f = f * 1.9
  }
  const day = 0.752 * u - 0.66 * z + (bands - 0.6) * 0.09
  const lit = pow(clamp(day / 0.76, 0, 1), 0.9) * (0.12 + 1.5 * bands * bands * bands)
  return vec4(sqrt(clamp(lit, 0, 1)), bands, 0, 1)
})

// Distance to the nearest crack between plates, on a sheet that repeats every n cells.
const crack = (x: number, y: number, n: number, seed: number): number => {
  const i = floor(x)
  const j = floor(y)
  let closest = 9
  let second = 9
  for (let k = 0; k < 9; k++) {
    const cx = i + mod(k, 3) - 1
    const cy = j + floor(k / 3) - 1
    const ax = cx + 0.1 + 0.8 * noise(mod(cx, n) + seed, mod(cy, n) + 3)
    const ay = cy + 0.1 + 0.8 * noise(mod(cx, n) + 7, mod(cy, n) + seed)
    const far = length(vec2(x - ax, y - ay))
    if (far < closest) {
      second = closest
      closest = far
    } else {
      second = min(second, far)
    }
  }
  return second - closest
}

// Molten metal: rafts of dark skin with light between them. x heat, y the skin, z where it is hottest.
const lava = buffer({ size: [360, 360], once: true, filter: 'mipmap', wrap: 'repeat' }, p => {
  const x = p.uv.x
  const y = p.uv.y
  let wx = 0
  let wy = 0
  let skin = 0
  let a = 0.5
  let f = 1
  for (let i = 0; i < 6; i++) {
    wx += a * (tile(x * 5 * f + 3, y * 5 * f + i, 5 * f, 5 * f) - 0.5)
    wy += a * (tile(x * 5 * f + 50 + i, y * 5 * f + 9, 5 * f, 5 * f) - 0.5)
    skin += a * tile(x * 14 * f + i, y * 14 * f + 31, 14 * f, 14 * f)
    a = a * 0.55
    f = f * 2
  }
  const warm = smoothstep(0.3, 0.72, tile((x + wx * 0.2) * 4, (y + wy * 0.2) * 4, 4, 4))
  const big = crack((x + wx * 0.16) * 8, (y + wy * 0.16) * 8, 8, 1)
  const small = crack((x + wx * 0.12) * 22, (y + wy * 0.12) * 22, 22, 5)
  const open = exp(-big / (0.03 + 0.2 * warm)) + exp(-small / (0.02 + 0.16 * warm * warm)) * (0.15 + 0.7 * warm)
  return vec4(clamp(open, 0, 1), skin * (0.6 + 0.4 * smoothstep(0, 0.4, big)), warm, 1)
})

// Soft streaks, bands for the rings, clouds.
const grain = buffer({ size: [256, 256], once: true, filter: 'mipmap', wrap: 'repeat' }, p => {
  const x = p.uv.x
  const y = p.uv.y
  let ring = 0
  let cloud = 0
  let a = 0.5
  let f = 1
  for (let i = 0; i < 5; i++) {
    ring += a * tile(x * 9 * f + i * 13, 5, 9 * f, 97)
    cloud += a * tile(x * 4 * f + i * 5, y * 4 * f, 4 * f, 4 * f)
    a = a * 0.62
    f = f * 2
  }
  return vec4(tile(x * 256, y * 5, 256, 5) * 0.5 + tile(x * 64, y * 3 + 3, 64, 3) * 0.5, smoothstep(0.42, 0.85, ring), cloud, 1)
})

// ---------------------------------------------------------------- the world outside

const stage = buffer({ float: 16 })

// Where the planet hangs, and its size.
const seat = (): vec3 => {
  const k = zoom()
  return vec3(max(min((0.985 - middle().x) * ratio(), ratio() * 0.4) / k, 0.7), min(0.27 / k, 0.46), 0.46)
}

// What one sees through the glass, for a direction from the light at the end of the tube: a planet with rings over a sea of molten metal.
const outside = (o: vec2, run: number): vec3 => {
  const fire = metal()
  const lamp = cold()
  const g = seat()
  const y = o.y + 0.03
  // Planet space: its rings lie flat along x. The sun is behind it, to the lower left.
  const qx = (o.x - g.x) / g.z
  const qy = (o.y - g.y) / g.z
  const x1 = qx * 0.921 - qy * 0.3894
  const y1 = qy * 0.921 + qx * 0.3894
  const r = length(vec2(x1, y1))
  const u = x1 * -0.878 - y1 * 0.479
  const v = x1 * 0.479 - y1 * 0.878
  const soft = 1.2 / (zoom() * g.z * res.y)
  const disc = smoothstep(1 + soft, 1 - soft, r)
  const m = globe.sample(vec2(clamp((u / sqrt(max(1 - v * v, 0.0001)) - 0.4) / 0.6, 0.01, 0.995), clamp(v * 0.5 + 0.5, 0, 1)), 0)
  const day = smoothstep(-0.1, 0.9, u / max(r, 0.01))
  const air = exp((r > 1 ? 1 - r : r - 1) * (r > 1 ? 42 : 26)) * day * day
  // The sky: dark, a little cloud, sharp stars.
  const cloud = grain.sample(vec2(o.x * 0.5 + 0.2, o.y * 0.7)).b
  const sx = o.x * 34
  const sy = o.y * 34
  const n = noise(floor(sx), floor(sy))
  const star = smoothstep(56 / (zoom() * res.y), 0, length(vec2(fract(sx) - 0.2 - 0.6 * fract(n * 37), fract(sy) - 0.2 - 0.6 * fract(n * 91)))) * step(0.6, n)
  let color = vec3(vec3(0.005, 0.007, 0.012) + fire * (0.05 * cloud * cloud) + lamp * (star * sq(sq(fract(n * 53))) * 1.4))
  color = vec3(color * (1 - disc) + vec3(0.0015, 0.002, 0.003) * disc)
  color = vec3(color + lamp * vec3(mix(vec3(1, 0.86, 0.72), vec3(0.8, 0.9, 1), smoothstep(0.35, 0.75, m.g))) * (m.r * m.r * disc * 0.95) + vec3(0.42, 0.66, 1) * (air * 0.75))
  // Rings: thin bands of ice, lit from behind; the planet's shadow falls across them.
  const far = length(vec2(x1, y1 / 0.243))
  const band = far - 1.32
  const thin = grain.sample(vec2(band * 0.93 + 0.03, 0.3), 0.7).g * ramp(0, 0.02, band) * ramp(1, 0.97, band) * (1 - 0.9 * smoothstep(0.012, 0.004, abs(band - 0.62)))
  const zz = y1 / -0.25
  const along = dot(vec3(x1, y1, zz), vec3(-0.66, -0.36, -0.66))
  const miss = length(vec3(vec3(x1, y1, zz) - vec3(-0.66, -0.36, -0.66) * along))
  const shade = along < 0 ? smoothstep(0.96, 1.04, miss) : 1
  const veil = thin * mix(1 - disc, 1, step(y1, 0))
  color = vec3(color * (1 - veil * 0.7) + lamp * vec3(0.92, 0.9, 0.86) * (veil * (0.03 + 0.36 * shade)))
  // Low over the horizon everything sinks into the haze.
  color = vec3(color * smoothstep(-0.02, 0.2, y))
  // The sea of metal.
  if (y < 0) {
    const deep = 1 / max(-y, 0.004)
    const foot = log(max(deep * deep * 360 / (zoom() * res.y) * 0.12, 1)) * 1.4427
    const l = lava.sample(vec2(o.x * deep * 0.125 + 0.1, (deep + run) * 0.125), foot + 0.3)
    const l2 = lava.sample(vec2(o.x * deep * 0.03125 + 0.4, (deep + run) * 0.03125 + 0.2), max(foot - 2, 0))
    const l3 = lava.sample(vec2(o.x * deep * 0.40625 + 0.7, (deep + run) * 0.40625 + 0.5), foot + 1.8)
    const heat = (l.r * (0.7 + 0.45 * l3.g) + l3.r * 0.12) * (0.16 + 0.84 * l2.b) + l2.r * 0.22
    color = vec3(fire * (0.006 + 0.05 * l.g * l3.g + heat * 0.5 + heat * heat * 0.6) + vec3(fire * 0.6 + vec3(0.55, 0.26, 0.1)) * (heat * heat * heat * 0.8))
  }
  // Haze over the horizon.
  const mist = exp(-abs(y) * (y > 0 ? 9 : 12))
  color = vec3(mix(color, vec3(fire * (0.13 + 0.42 * exp(-o.x * o.x * 5))), mist * 0.94))
  return color
}

// It is drawn only where there is glass: a band that follows the windows into the distance.
const world = shapes({ count: 48, instances: 1, cover: 1.16, draw: 'strip', into: stage, blend: 'over', clear: true }, (v, i) => {
  const run = game.at(vec2(3, 0)).x
  const eye = game.at(vec2(5, 0))
  const z = 0.25 * exp(floor(v / 2) * 0.255)
  const a = (mod(v, 2) * 2 - 1) * 1.24
  const at = unlook(vec2(bend(z, run) + (vec2(cos(a), sin(a)) * 1.05 - eye.xy) / z), eye.z)
  return { at: vec2(at * 2 - 1), a: vec4(tail() * 0.5, eye.z, run / 64) }
}, s => {
  const o = vec2(look(s.uv, s.a.z) - s.a.xy)
  // The star at the end of the tube, when the tube bends away from it.
  const star = sq(sq(exp(-14 * length(vec2(o - s.a.xy))))) * 2
  // At great speed it is darker, so that the walls that rush by do not flicker before it.
  return vec4(vec3(outside(o, s.a.w) + (metal() * 0.6 + 0.4) * star) * (1 - 0.3 * rush()), 1)
})

// ---------------------------------------------------------------- the tube

// How much of the tube is glass, at a place around and along it: long windows on the right.
const glass = (u: number, s: number): number => {
  const m = mod(s + 20, 160)
  return ramp(0, 0.4, m) * ramp(120, 119.6, m) * step(mod(u + 1, 8), 3)
}

// Haze in the tube: xyz its light, brightest where the forge burns at the end, w how thick.
const haze = (d: vec2, z: number): vec4 => {
  const glow = exp(-14 * length(vec2(d - tail())))
  const far = z * 0.03
  return vec4(vec3(metal() * (0.02 + 0.75 * glow) + vec3(metal() * 0.6 + 0.4) * (sq(sq(glow)) * 2)), 1 - exp(-far * sqrt(far)))
}

// The middle of the tunnel as it was a moment ago, for all that mirrors it. By direction from the eye, half a unit each way. Kept as a square root.
const mirror = buffer({ size: [360, 360], filter: 'mipmap' }, p => {
  const at = unlook(vec2(p.uv - 0.5), game.at(vec2(5, 0)).z)
  const o = vec2(zoom() / 1440 / ratio(), zoom() / 1440)
  const sum = vec3(stage.sample(vec2(at - o)).rgb + stage.sample(vec2(at + o)).rgb + stage.sample(vec2(at.x + o.x, at.y - o.y)).rgb + stage.sample(vec2(at.x - o.x, at.y + o.y)).rgb)
  // Dark at its border, so that what lies beyond has no streaks.
  const e = max(abs(p.uv.x - 0.5), abs(p.uv.y - 0.5))
  return vec4(sqrt(vec3(clamp(sum * 0.125, 0, 1))) * ramp(0.497, 0.44, e), 1)
})

const tube = shapes({ count: 162, instances: 44, cover: 2.26, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const run = game.at(vec2(3, 0))
  const eye = game.at(vec2(5, 0))
  const z = 0.42 * exp((43 - i + mod(v, 2)) * 0.128)
  const u = floor(v / 2) / 10
  const r = wide(u, form(run.x + z))
  const a = (u - 0.5) * SIDE
  const q = vec2(cos(a) * r, sin(a) * r)
  const w = bend(z, run.x)
  const at = unlook(vec2(w + (q - eye.xy) / z), eye.z)
  // Which way the tube runs here.
  const on = vec2((bend(z + 0.1, run.x) * (z + 0.1) - w * z) * 10)
  return { at: vec4(vec2((at * 2 - 1) * z), 0, z), a: vec4(u, z, q), b: vec4(vec2(w * z - eye.xy), on) }
}, s => {
  const run = game.at(vec2(3, 0))
  const warm = hot()
  const lamp = cold()
  const u = s.a.x
  const z = s.a.y
  const q = vec2(s.a.zw)
  const along = run.x + z
  const f = form(along)
  const d = vec2((q + s.b.xy) / z)
  const c = fract(u) - 0.5
  const e = 0.5 - abs(c)
  const foot = z / (zoom() * res.y * SIDE)
  // The profile of a panel: a crowned middle, two side strips, a bevel towards the seam. Dark joints part them. Glass is even, in a frame of metal.
  const mid = step(abs(c), 0.17)
  const bevel = step(e, 0.052)
  const pane = glass(u, along) * ramp(-0.5, 0.5, (e - 0.052) / foot)
  const strip = mix((abs(c) - 0.305) / 0.135 * sign(c), c / 0.17, mid) * (1 - pane)
  const tilt = (u - 0.5) * SIDE - f.x * c * SIDE + f.y * 0.4 * sin(c * TAU) + mix(strip * (0.1 + 0.05 * mid), sign(c) * -0.42, bevel)
  const joint = max(1 - ramp(0, 0.003 + foot * 1.3, abs(abs(c) - 0.17)), 1 - ramp(0, 0.003 + foot * 1.3, abs(e - 0.052)))
  const n = vec2(-cos(tilt), -sin(tilt))
  const face = dot(d - s.b.zw, n)
  const r = vec2(d - n * (2 * face))
  const shine = sq(sq(1 - clamp(-face / sqrt(1 + dot(d, d)), 0, 1)))
  // What the mirrored ray meets, the next wall or the other side of the tube, was on the screen a moment ago.
  const rr = vec2(r - s.b.zw)
  const first = run.z < 1.5 ? run.z + GAP : run.z
  const k = max(floor((z - first) / GAP) + 1, 0)
  const go = first + k * GAP - z
  const hit = clamp(-2 * dot(q, rr) / max(dot(rr, rr), 0.00001), 0, 200)
  // Smeared along the tube, as polished metal does, and more at speed. Every point looks at slightly other places, so that the copies melt together.
  const smear = 0.033 + 0.06 * ramp(5, 14, run.y)
  const shift = fract(52.9829 * fract(s.uv.x * res.x * 0.06711 + s.uv.y * res.y * 0.00584 + time * 3.7)) - 3
  const from = vec2(q + s.b.xy)
  const ahead = z + run.y * dt
  const level = 1 - mid
  let seen = vec3(0, 0, 0)
  for (let i = 0; i < 6; i++) {
    const lean = 1 + (i + shift) * smear
    const t = min(hit / lean, go)
    seen = vec3(seen + mirror.sample(vec2((from + r * (t * lean)) / (ahead + t) + 0.5), level).rgb)
  }
  const bare = vec3(seen * seen * 0.0556)
  const lum = dot(bare, vec3(0.3, 0.5, 0.2))
  const env = vec3(bare * (lum / (lum + 0.14)))
  // The light at the end runs towards you along every panel.
  const across = dot(d - tail(), vec2(n.y, -n.x))
  const streak = exp(-across * across * 900) * exp(-7 / z)
  let color = vec3((lacquer() * (0.4 + 0.4 * n.y) + env * (0.2 + 0.8 * shine)) * (1 - joint * 0.8) + warm * (streak * 0.6))
  color = vec3(mix(color, env * (0.03 + 0.6 * shine), pane))
  // Cold light stands in every gap and lies on the metal around it.
  const n1 = k - step(GAP * 0.5, go)
  const w = game.at(vec2(run.z < 1.5 ? n1 + 1 : n1, 1))
  const inside = w.y * 0.5 - turnGap((u - 0.5) * SIDE, w.x + 0.107)
  const off = min(go, GAP - go)
  const pool = (exp(-off * off * 1.4) * 0.14 + exp(-off * 12) * 0.5) * (1 - pane * 0.4) * step(-0.5, n1) * step(n1, 4.5) * ramp(3, 6, z) * (0.3 + 0.7 * smoothstep(14, 7, run.y))
  color = vec3(color + lamp * (pool * smoothstep(-0.02, 0.1, inside)))
  // After a gap a ring of light runs ahead along the metal.
  const last = game.at(vec2(2, 0))
  const front = z - SHIP - last.y * 24
  const wave = abs(last.x - 1) < 0.5 ? sq(max(1 - last.y * 1.7, 0)) * exp(front > 0 ? -front * 9 : front * 4.5) * smoothstep(14, 7, run.y) : 0
  color = vec3(color + lamp * (wave * (0.05 + 0.17 * shine) * (1 - pane * 0.75)))
  // A hit throws warm light on the metal around it.
  const apart = turnGap((u - 0.5) * SIDE, last.z)
  const blow = last.x > 1.5 ? exp(-last.y * 4) * (1 - exp(-last.y * 30)) * exp(-(apart * apart + (z - SHIP) * (z - SHIP)) * 3) : 0
  color = vec3(color + warm * (blow * (0.4 + shine) * (1 - joint * 0.7) * (1 - pane * 0.75) * (0.35 + 0.65 * smoothstep(14, 7, run.y))))
  // Under the ship lies its shadow.
  const who = game.at(vec2(4, 0))
  const beside = turnGap((u - 0.5) * SIDE, who.x)
  const behind = SHIP - 0.05 - z
  color = vec3(color * (1 - 0.8 * exp(-beside * beside * 16 - behind * behind * 14)))
  // Seams of light.
  const line = clamp((0.006 + foot * 0.5 - e) / foot, 0, 1) * min(0.012 / foot, 1)
  const pulse = 0.55 + 0.45 * sin(along * TAU / 80 + floor(u + 0.5) * 2.1)
  color = vec3(color + (warm * 1.8 + 0.2) * (line * pulse) + warm * (exp(-e * 60) * 0.14 * pulse))
  // Air between.
  const air = haze(d, z)
  color = vec3(mix(color, air.rgb, air.w))
  return vec4(color, mix(1, 0.05 + air.w * 0.95, pane * (1 - line)))
})

// ---------------------------------------------------------------- the walls

// Signed distance to the opening of a wall, at a place q in it: above 0 it is open. The sides of the gap are straight lines that touch a circle, as the blades of a shutter do.
// x the opening, y the gap alone, z how far the lines lean here, w the angle from the middle of the gap.
const opening = (q: vec2, gap: number, mid: number, hole: number): vec4 => {
  const r = length(q)
  const ring = hole * 0.92
  const lean = atan(sqrt(max(r * r - ring * ring, 0)), ring)
  const turn = mod(atan(q.y, q.x) - lean - mid + TAU * 0.5, TAU) - TAU * 0.5
  const inner = gap - abs(turn)
  const near = turn > 0 ? r * cos(lean + turn - gap) - ring : ring - r * cos(lean + turn + gap)
  const side = inner > 0 ? max(near, inner * 0.2) : min(near, inner * 0.2)
  return vec4(max(side, hole - r), side, lean, turn)
}

const walls = shapes({ count: 146, instances: 6, cover: 0.64, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const run = game.at(vec2(3, 0))
  const eye = game.at(vec2(5, 0))
  const w = game.at(vec2(5 - i, 1))
  const z = run.z + (5 - i) * GAP
  // It opens a hair as you come, and all the way once the ship is through.
  const near = smoothstep(4.5, 2, z)
  const hole = HOLE + near * 0.05 + smoothstep(2, 1.4, z) * 0.6
  const ring = hole * 0.92
  const u = floor(v / 2) / 9
  const a = (u - 0.5) * SIDE
  const outer = mod(v, 2)
  const r = mix(min(hole * 0.95, 0.95), wide(u, form(run.x + z)), outer)
  const q = vec2(cos(a) * r, sin(a) * r)
  const at = unlook(vec2(bend(z, run.x) + (q - eye.xy) / z), eye.z)
  const fade = smoothstep(52, 36, z) * step(1.42, z)
  // The lines lean: at the ship's distance from the axis the gap is where the game says.
  const lean = atan(sqrt(max(ORBIT * ORBIT - ring * ring, 0)), ring)
  return { at: vec2(at * 2 - 1), a: vec4(q, z, w.x - lean), b: vec4(w.y * 0.5 + near * 0.05, outer, fade, hole), hide: fade < 0.004 }
}, s => {
  const run = game.at(vec2(3, 0))
  const lamp = cold()
  // As bright to the eye in every colour.
  const warm = vec3(hot() * (0.4 / max(dot(hot(), vec3(0.21, 0.72, 0.07)), 0.36)))
  const q = vec2(s.a.xy)
  const z = s.a.z
  const hole = s.b.w
  const r = length(q)
  const d = look(s.uv, game.at(vec2(5, 0)).z)
  // The faster it comes, the more its lines smear.
  const calmer = smoothstep(14, 6, run.y)
  const soft = z / (zoom() * res.y) + r * run.y / 60 / z * (0.8 - 0.4 * calmer)
  const o = opening(q, s.b.x, s.a.w, hole)
  // Which blade: each lies over the one before it.
  const cell = floor((o.w - s.b.x) / SIDE)
  const at = o.z + o.w - s.b.x - cell * SIDE
  const cut = hole * 0.92 - r * cos(at)
  const next = r * cos(at - SIDE) - hole * 0.92
  // It cools as it opens, and goes by as a dark shape.
  const cool = ramp(1.8, 2.7, z)
  const heat = exp(-(r - hole) * 4) * ramp(1.8, 3.4, z)
  const lie = cell * SIDE + s.b.x + s.a.w
  // Black steel, turned on a lathe: light stands in it as narrow fans, broken at every blade, and the tunnel shines faintly in it.
  const fan = o.w + o.z + s.a.w + sin(cell * 2.4) * 0.35
  const glint = sq(sq(sq(sq(cos(fan - 2.3)))))
  const blush = sq(sq(sq(sq(cos(fan - 0.7)))))
  const g = mirror.sample(vec2(d * 0.75 + vec2(cos(lie), sin(lie)) * (0.1 + cut * 0.2) + 0.5), 1).rgb
  const bevel = smoothstep(0.035 + soft, 0.035 - soft, cut)
  let color = vec3(lacquer() * 0.3 + g * (g * 0.1) + (lamp * (glint * 0.07) + warm * (blush * 0.06)) * smoothstep(0, 0.12, cut) + warm * (bevel * (0.03 + 0.25 * heat) * (0.3 + 0.7 * calmer)))
  // The cut edges glow, most at the hole. Every blade throws a shadow on the one below.
  color = vec3(color * smoothstep(-0.02, 0.09, next) + warm * (heat * (0.1 + 0.3 * calmer) * (exp(-max(next, 0) * 40) + 0.5 * exp(-max(cut, 0) * 30))))
  color = vec3(color + (warm * 1.6 + 0.3) * (smoothstep(0.008 + soft, 0.008 - soft, abs(cut - 0.004)) * 0.008 / (0.008 + soft) * (0.2 + 1.2 * heat) * (0.3 + 0.7 * calmer) * ramp(1.6, 4.5, z)))
  // The collar on the tube.
  const rim = (1 - s.b.y) * (1 - hole * 0.95)
  color = vec3(mix(color, vec3(lacquer() * 0.6 + warm * 0.02), smoothstep(0.045 + soft, 0.045 - soft, rim)))
  // The gap, framed in cold white.
  const edge = -o.y
  color = vec3(mix(color, lacquer() * 1.4, smoothstep(0.05 + soft, 0.05 - soft, abs(edge))))
  const white = smoothstep(0.012 + soft, 0.012 - soft, abs(edge - 0.02)) * 0.012 / (0.012 + soft * 0.5)
  color = vec3(color + lamp * ((white * (0.8 + 0.7 * calmer) + exp(-abs(edge - 0.02) * 18) * 0.14) * (0.15 + 0.85 * cool)))
  // Its thickness: the cut sides glow, less with every step inwards.
  const back = opening(vec2(q + d * 0.2), s.b.x, s.a.w, hole)
  const solid = smoothstep(soft, -soft, o.x)
  const deep = smoothstep(soft, -soft, back.x) * (1 - solid)
  const ember = exp(back.x * 14)
  const inside = vec3(mix(vec3(warm * (0.05 + 0.5 * ember) + 0.1 * ember * ember), lamp * (0.05 + 0.3 * ember), step(0, o.y)) * ((0.35 + 0.65 * calmer) * cool))
  const air = haze(d, z)
  const full = vec3(mix(vec3(mix(inside, color, solid)), air.rgb, air.w))
  return vec4(vec4(full, 1) * (max(solid, deep) * s.b.z * clamp(rim * zoom() * res.y / z, 0, 1)))
})

// ---------------------------------------------------------------- the ship

// From a place in the tube (measured from its axis) to the screen.
const project = (x: number, y: number, z: number): vec2 => {
  const run = game.at(vec2(3, 0)).x
  const eye = game.at(vec2(5, 0))
  const w = bend(z, run)
  return unlook(vec2(w.x + (x - eye.x) / z, w.y + (y - eye.y) / z), eye.z)
}

const smin = (a: number, b: number, k: number): number => {
  const h = max(k - abs(a - b), 0) / k
  return min(a, b) - h * h * k * 0.25
}

// How far a place is inside the outline of the ship from above: an arrowhead, slim at the nose, with swept wings.
const planAt = (x: number, z: number): number => {
  return -smin(0.966 * x + 0.258 * z - 0.284, 0.751 * x + 0.66 * z - 0.381, 0.25)
}

// How far a place is from the ship's back, a face cut a little like a notch.
const backAt = (x: number, z: number): number => {
  return 0.196 * x + 0.9806 * z + 0.24
}

// Distance to the ship: one piece of metal with a ridge, two hips over the engines, and sharp edges. Its wings curve up as the tube does.
// x is to the right, y up, z forward.
const craftAt = (q: vec3): number => {
  const x = sqrt(q.x * q.x + 0.002)
  const z = q.z
  const plan = planAt(x, z)
  const full = 1 - exp(-6 * max(plan, 0))
  const hip = (x - 0.36) * 5.5
  const top = full * (0.045 + exp(-x * x * 18) * (0.075 + 0.075 * smoothstep(-0.4, 0.4, z)) + 0.04 * exp(-hip * hip) * smoothstep(0.35, -0.3, z))
  const low = full * 0.045
  const thick = abs(q.y - 0.42 * x * x - (top - low) * 0.5) - (top + low) * 0.5
  const side = max(-plan, -backAt(x, z))
  return (length(vec2(max(side, 0), max(thick, 0))) + min(max(side, thick), 0) - 0.01) * 0.68
}

const craft = shapes({ count: 4, instances: 1, cover: 0.048, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const who = game.at(vec2(4, 0))
  const eye = game.at(vec2(5, 0))
  const x = cos(who.x) * ORBIT
  const y = sin(who.x) * ORBIT
  const w = bend(SHIP, game.at(vec2(3, 0)).x)
  const mid = vec2(w.x + (x - eye.x) / SHIP, w.y + (y - eye.y) / SHIP)
  const roll = who.x + 1.5708 - eye.w * 0.75 + who.w
  const sx = (mod(v, 2) * 2 - 1) * 0.175
  const sy = floor(v / 2) * 0.24 - 0.095
  const at = unlook(vec2(mid.x + cos(roll) * sx - sin(roll) * sy, mid.y + sin(roll) * sx + cos(roll) * sy), eye.z)
  return { at: vec2(at * 2 - 1), a: vec4(mid * SHIP, roll, eye.w * 0.3), b: vec4(x, y, eye.z, poise()) }
}, s => {
  const slope = look(s.uv, s.b.z)
  const d = normalize(vec3(slope, 1))
  // Into the ship's own space: roll, then yaw into the turn, then the nose a little up.
  const c1 = cos(s.a.z)
  const s1 = sin(s.a.z)
  const c2 = cos(s.a.w)
  const s2 = sin(s.a.w)
  const right = vec3(c1 * c2, s1 * c2, -s2)
  const level = vec3(c1 * s2, s1 * s2, c2)
  const up = vec3(vec3(-s1, c1, 0) * 0.9664 - level * 0.257)
  const ahead = vec3(level * 0.9664 + vec3(-s1, c1, 0) * 0.257)
  const from = vec3(vec3(s.a.xy, SHIP) * -3.3333)
  const o = vec3(dot(from, right), dot(from, up), dot(from, ahead))
  const w = vec3(dot(d, right), dot(d, up), dot(d, ahead))
  const start = length(from) - 1.15
  let t = start
  let gap = 1
  let closest = 1
  let near = t
  for (let i = 0; i < 34; i++) {
    gap = craftAt(vec3(o + w * t))
    if (gap < closest) {
      closest = gap
      near = t
    }
    if (gap < 0.0015 || t > start + 2.3) {
      break
    }
    t += gap * 0.95
  }
  const pixel = 6.6667 / (zoom() * res.y)
  const cover = gap < 0.0015 ? 1 : smoothstep(pixel * 1.1, 0.0015, closest)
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
  const lamp = cold()
  // Chrome. Ahead it mirrors the tunnel itself, where the ray meets the metal.
  const go = vec2(r.xy / max(r.z, 0.08))
  const b = s.b.x * go.x + s.b.y * go.y
  const gg = max(dot(go, go), 0.0001)
  const deep = SHIP + min((sqrt(b * b + (1 - ORBIT * ORBIT) * gg) - b) / gg, 60)
  const seen = vec2(bend(deep, game.at(vec2(3, 0)).x) + (vec2(s.b.x, s.b.y) + go * (deep - SHIP) - game.at(vec2(5, 0)).xy) / deep + 0.5)
  // In a turn the fine lines run together, in a quick one the wide bands too.
  const sharp = s.b.w
  const who = game.at(vec2(4, 0))
  const pace = rush()
  const broad = smoothstep(4.5 - 1.5 * pace, 1.5 - 0.7 * pace, abs(who.y) + who.w * 2) * (1 - 0.8 * pace) * (1 - wild())
  const g = mirror.sample(seen, 5 - 3.5 * sharp).rgb
  // While it spins after a hit its lights are out and the engines only glow.
  const spun = smoothstep(0.3, 1.5, who.w)
  // Behind and above hangs a wide lamp, as in a car studio, then comes a dark horizon, then the tunnel: bands that run across the ship.
  // In a turn the lamp narrows to a light along its spine; at great speed the whole ship is lit evenly.
  const even = ramp(0.3, 0.7, pace)
  const rise = mix((0.1 + 0.9 * max(exp(-sq(dot(r, right)) * 14), even)) * (0.15 + 0.85 * smoothstep(0.98, 0.45, r.z)), smoothstep(0.9, 0.8, r.z), broad)
  const line = (r.z - 0.7) * 12
  const env = vec3(lacquer() * 0.5 + g * g * ((2 - 1.4 * rise) * (0.6 + 0.4 * broad)) + lamp * (rise * (1 - 0.8 * spun) * (0.42 + 0.3 * smoothstep(0.7, -0.2, r.z) + 0.25 * sharp * exp(-line * line))))
  const face = clamp(-dot(d, m), 0, 1)
  const x = abs(q.x)
  let color = vec3(env * ((0.62 + 0.38 * sq(sq(1 - face))) * smoothstep(-0.7, 0.1, n.y)))
  // A clean line of light along its outline.
  color = vec3(mix(color, lamp * (0.06 + 0.3 * sharp), smoothstep(0.03, 0.008, planAt(x, q.z)) * step(0, n.y)))
  // The back: dark, with a thin bar of light, and two burning engines.
  const rear = smoothstep(0.03, 0.01, backAt(x, q.z)) * smoothstep(-0.5, -0.8, n.z)
  const fire = vec3(sq(sq(lamp.x)), sq(sq(lamp.y)), sq(sq(lamp.z)))
  const mast = q.y - 0.42 * x * x - 0.012
  const bar = smoothstep(0.015, 0.005, abs(mast)) * smoothstep(0.98, 0.8, x)
  const port = length(vec2((x - 0.36) * 0.55, mast - 0.01))
  color = vec3(mix(color, env * 0.05 + lamp * (0.08 * (1 - broad) * (1 - spun) * ramp(0.45, 0.75, pace)), smoothstep(0.05, 0.012, backAt(x, q.z))))
  color = vec3(color + ((warm * 0.85 + 0.06) * bar + vec3(mix(fire * 1.2 + 0.7, warm * 2.5, spun)) * smoothstep(0.052, 0.03, port)) * (rear * (0.1 + 0.9 * sharp)))
  color = vec3(color + warm * (game.at(vec2(1, 0)).y * 0.03))
  // A shaken ship is a dark blur.
  return vec4(color * (cover * (1 - 0.8 * wild())), cover)
})

// ---------------------------------------------------------------- things that move

// 0-59 dust that rushes past. 60-99 long lights on the metal. 100-103 the engines. 104-117 sparks where the ship touches the tube.
// 118-133 sparks along the edges of the next wall. 134-173 the last wall: streaks when it was passed, a shower of sparks after a hit.
const lights = shapes({ count: 4, instances: 174, cover: 0.118, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const side = mod(v, 2) * 2 - 1
  const end = floor(v / 2)
  const run = game.at(vec2(3, 0))
  const who = game.at(vec2(4, 0))
  const eye = game.at(vec2(5, 0))
  const last = game.at(vec2(2, 0))
  const lamp = cold()
  const warm = hot()
  // The faster the walls come, the smaller what happens at each.
  const calmer = smoothstep(15, 7, run.y)
  let one = vec3(0, 0, 1)
  let two = vec3(0, 0, 1)
  let thick = 0.001
  let power = 0
  let kind = 0
  let tint = lamp
  if (i < 59.5) {
    const a = noise(i, 3) * TAU
    const r = 0.3 + 0.6 * sqrt(noise(i, 8))
    const z = mod(noise(i, 5) * 42 - run.x * 1.05, 42) + 0.8
    one = vec3(cos(a) * r, sin(a) * r, z)
    two = vec3(one.xy, z + 0.12 + run.y * 0.045)
    thick = 0.0016 + 0.0004 * z
    power = smoothstep(40, 14, z) * smoothstep(1, 3.2, z) * step(z, run.z) * 0.16
  } else if (i < 99.5) {
    const n = i - 60
    // In the joints of the metal, not on glass.
    const u = floor(noise(n, 3) * 8) + (noise(n, 4) > 0.5 ? 0.17 : -0.17)
    const a = u * SIDE
    const z = mod(noise(n, 5) * 80 - run.x, 80) + 0.7
    one = vec3(cos(a) * 0.985, sin(a) * 0.985, z)
    two = vec3(one.xy, min(z + 3 + 5 * noise(n, 6), max(run.z, z + 0.01)))
    thick = 0.004
    power = smoothstep(65, 30, z) * smoothstep(0.7, 5, z) * step(z, run.z) * (1 - glass(u + 0.5, run.x + z)) * 0.6
    tint = noise(n, 9) > 0.4 ? warm : lamp
    kind = 1
  } else if (i < 103.5) {
    const n = i - 100
    const hand = mod(n, 2) * 2 - 1
    const soft = floor(n / 2)
    const roll = who.x + 1.5708 - eye.w * 0.75 + who.w
    // From the end of the engine to where it was a moment ago.
    const yaw = eye.w * 0.3
    const out = hand * 0.108 - 0.108 * yaw
    const x = cos(who.x) * ORBIT + cos(roll) * out + sin(roll) * 0.02
    const y = sin(who.x) * ORBIT + sin(roll) * out - cos(roll) * 0.02
    const back = who.y * -0.55 / max(run.y, 1)
    one = vec3(x, y, SHIP - 0.105 - hand * 0.108 * yaw)
    two = vec3(x * cos(back) - y * sin(back), y * cos(back) + x * sin(back), one.z - 0.55)
    thick = mix(0.011, 0.05, soft)
    power = mix(poise() * 0.8, 0.14 * smoothstep(1.5, 0.3, who.w), soft)
    tint = vec3(sq(sq(lamp.x)), sq(sq(lamp.y)), sq(sq(lamp.z)))
    kind = 2 + soft
  } else if (i < 117.5) {
    const n = i - 104
    const age = fract(time * 2.1 + noise(n, 4))
    const hand = who.y > 0 ? 1 : -1
    const back = who.x + hand * 0.3 - who.y * age * 0.16 + (noise(n, 11) - 0.5) * 0.16 * age
    const r = 0.99 - age * (1 - age) * noise(n, 12) * 0.5
    const z = SHIP - 0.1 - age * (0.7 + 0.5 * noise(n, 13))
    one = vec3(cos(back) * r, sin(back) * r, z)
    two = vec3(cos(back + hand * 0.015) * (r - 0.012), sin(back + hand * 0.015) * (r - 0.012), z + 0.1)
    thick = 0.0032
    power = smoothstep(1.5, 6, abs(who.y)) * (1 - age) * (0.4 + 0.5 * calmer) * (1 - wild())
    tint = vec3(warm * 0.7 + 0.3)
    kind = 1
  } else if (i < 133.5) {
    const n = i - 118
    const k = run.z > SHIP ? 0 : 1
    const w = game.at(vec2(k, 1))
    const z = run.z + k * GAP
    const age = fract(time * 1.3 + noise(n, 21))
    const r = mix(0.5, 0.96, noise(n, 22))
    // The edge is straight and touches the hole.
    const lean = atan(sqrt(r * r - HOLE * HOLE), HOLE) - 1.018
    const a = w.x + (n < 7.5 ? 1 : -1) * w.y * 0.5 + lean
    const out = age * (0.05 + 0.13 * noise(n, 23))
    const b = a + (noise(n, 24) - 0.5) * 2.5
    one = vec3(cos(a) * r + cos(b) * out, sin(a) * r + sin(b) * out, z)
    two = vec3(cos(a) * r + cos(b) * (out + 0.03), sin(a) * r + sin(b) * (out + 0.03), z)
    thick = 0.0035
    power = (1 - age) * smoothstep(14, 7, z) * smoothstep(1.9, 3, z) * 0.75
    kind = 1
  } else {
    const n = i - 134
    const hit = step(1.5, last.x)
    const age = last.y
    const a = noise(n, last.w) * TAU
    const fast = noise(n + 3, last.w)
    const x = cos(last.z) * ORBIT
    const y = sin(last.z) * ORBIT
    const live = last.x > 0.5 ? clamp(1 - age / (0.45 + hit * (0.5 + 0.8 * noise(n, 5))), 0, 1) : 0
    if (hit > 0.5) {
      // They fly apart, bounce off the metal, lose their speed and are swept back past you. The tail is where they were a moment ago.
      const past = max(age - 0.035, 0)
      const reach = 0.3 + 0.8 * fast
      const drag = 4.5 + 3 * noise(n, 6)
      const out = reach * (1 - exp(-age * 3.2)) + 0.012
      const was = reach * (1 - exp(-past * 3.2))
      const p = vec2(x + cos(a) * out, y + sin(a) * out)
      const q = vec2(x + cos(a) * was, y + sin(a) * was)
      const far = length(p)
      const deep = length(q)
      const z = SHIP - run.y * (age - (1 - exp(-age * drag)) / drag)
      one = vec3(vec2(p * (min(far, 1.92 - far) / far)), max(z, 0.5))
      two = vec3(vec2(q * (min(deep, 1.92 - deep) / deep)), max(SHIP - run.y * (past - (1 - exp(-past * drag)) / drag), 0.5) + 0.01)
      power = live * step(n, (12 + 28 * calmer) * (1 - 0.5 * glass(last.z / SIDE + 0.5, run.x + SHIP))) * smoothstep(0.55, 0.9, z) * (1 + 1.3 * calmer)
      tint = vec3(warm * 0.8 + 0.16 * live)
      thick = 0.0042
      kind = 1
    } else {
      const out = 0.1 + 0.12 * fast
      const z = SHIP - 0.1 - age * run.y * (0.16 + 0.12 * fast)
      one = vec3(x + cos(a) * out, y + sin(a) * out, max(z, 0.6))
      two = vec3(one.xy, max(z, 0.6) + 0.1 + 0.3 * live)
      power = live * step(n, 17.5) * (0.14 + 0.4 * calmer)
      tint = n > 8.5 ? vec3(warm * 0.8 + 0.2) : lamp
      thick = 0.003
      kind = 1
    }
  }
  const from = project(one.x, one.y, one.z)
  const to = project(two.x, two.y, two.z)
  const go = vec2((to.x - from.x) * ratio(), to.y - from.y)
  const unit = vec2(go / max(length(go), 0.00001))
  const breadth = kind > 1.5 ? thick * zoom() / SHIP : max(thick * zoom() / one.z, 0.7 / size.y)
  const place = vec2(mix(from, to, end))
  return { at: vec2((place.x - unit.y * side * breadth / ratio()) * 2 - 1, (place.y + unit.x * side * breadth) * 2 - 1), a: vec4(side, end, power, kind), b: vec4(tint, 0), hide: power < 0.004 }
}, s => {
  const e = s.a.x * s.a.x
  const color = vec3(s.b.rgb)
  const y = s.a.y
  if (s.a.w < 0.5) {
    return vec4((color + 0.2) * ((1 - e) * (1 - y) * s.a.z), 0)
  }
  if (s.a.w < 1.5) {
    return vec4((color + 0.15) * ((1 - e) * smoothstep(0, 0.25, y) * smoothstep(1, 0.3, y) * s.a.z), 0)
  }
  const fall = exp(-y * 4) * (1 - y) * smoothstep(0, 0.05, y)
  return vec4((color * exp(-e * 5) * 0.9 + exp(-e * 26 - y * 5) * 1.6) * (1 - e) * fall * s.a.z, 0)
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

const bloom = buffer({ scale: 0.25, float: 16 })

// Light spreads, ever wider and fainter, and what burns at the end of the tube streams towards you.
const spread = shapes({ count: 4, instances: 1, cover: 1.06, draw: 'strip', into: bloom, blend: 'over', clear: true }, (v, i) => {
  return { at: vec2(mod(v, 2) * 2 - 1, floor(v / 2) * 2 - 1), a: vec4(unlook(tail(), game.at(vec2(5, 0)).z), 0, 0) }
}, s => {
  let sum = vec3(0, 0, 0)
  for (let k = 0; k < 6; k++) {
    const w = pow(2, k) / size.y * 3.4
    const o = vec2(w / ratio(), w)
    sum = vec3(sum + (spark.sample(vec2(s.uv + o), k).rgb + spark.sample(vec2(s.uv - o), k).rgb + spark.sample(vec2(s.uv.x + o.x, s.uv.y - o.y), k).rgb + spark.sample(vec2(s.uv.x - o.x, s.uv.y + o.y), k).rgb) / (1.35 + k * 0.35))
  }
  let rays = vec3(0, 0, 0)
  const from = vec2((s.uv.x - s.a.x) * ratio(), s.uv.y - s.a.y)
  const away = max(length(from), 0.001)
  const way = vec2(vec2(from.x / ratio(), from.y) / away * min(away, 0.2))
  for (let k = 0; k < 8; k++) {
    rays = vec3(rays + spark.sample(vec2(s.a.xy + way * ((k + 0.5) / 8)), 3).rgb)
  }
  return vec4(sum * 0.07 + rays * (0.07 / (1 + away * 5)), 1)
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
  // After a hit the light sinks and the rim glows red. It swells and fades, it does not flash.
  const hurt = game.at(vec2(1, 0)).z
  const red = hurt * 0.2 * smoothstep(0.42, 0.85, rim * 1.2)
  const color = vec3((stage.sample(uv).rgb + bloom.sample(uv).rgb + vec3(red, red * 0.03, red * 0.03)) * (quiet(uv) * (1.12 - rim * rim * 0.9) * (1 - 0.6 * hurt)))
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
  // It is quicker to act when a hand steers, at great speed and after a hit.
  const hand = game.at(vec2(11, 0)).w
  const alert = max(game.at(vec2(1, 0)).z * rush() * 2, ramp(11, 12.2, game.at(vec2(3, 0)).y))
  const want = smoothstep(mix(0.16 - 0.05 * hand, 0.08, alert) * wide, mix(0.3 - 0.09 * hand, 0.16, alert) * wide, guard.sample(p.uv, 4.5).z) * smoothstep(0, 0.22 - 0.06 * hand, here)
  // The score always stays clear.
  const from = composer.z > 0.1 ? composer.z : 0.8
  const tall = max(min(0.05, (1 - from) * size.x / size.y * 0.24), 0.01)
  const score = max(abs(p.uv.x - (from + 1) * 0.5) * size.x / size.y / 1.6, abs(p.uv.y - max((composer.y + composer.w) * 0.5, 0.075) - tall * 0.3) / 1.3) / tall
  return vec4(swings ? v : way > 0 ? max(old.x, v) : min(old.x, v), (swings ? -way : way) * (1 + next + odd * 1000), smoothstep(5.5 - hand, 7 - hand, count + (1 - wide) * 3), mix(old.w, want, 1 - exp(-dt * (want > old.w ? 60 : 2))) * smoothstep(1, 1.35, score))
})

// The usual light of every point, as in a long exposure.
const calm: Buffer = buffer({ scale: 0.33, float: 16 }, p => vec4(mix(calm.sample(p.uv).rgb, film(p.uv), (1 - exp(-dt * 2))), 1))

export default shader({
  fps: 60,
  passes: [game, font, globe, lava, grain, stage, world, tube, walls, mirror, craft, lights, hud, spark, bloom, spread, guard, calm, picture(p => {
    const light = film(p.uv)
    // Where a large patch flashes too often, every point keeps near its usual light for a moment. What stands still does not change.
    const usual = calm.sample(p.uv).rgb
    const far = vec3(abs(light - usual) / vec3(0.04, 0.02, 0.055) * guard.sample(p.uv).w * smoothstep(0, 0.4, guard.sample(p.uv, 1).z))
    const c = vec3(pow(vec3(mix(usual, light, 1 / max(1, max(far.x, max(far.y, far.z))))), vec3(0.4545, 0.4545, 0.4545)))
    // A little grain, against bands.
    return vec4(vec3(clamp(c + (fract(52.9829 * fract(p.pixel.x * 0.06711 + p.pixel.y * 0.00584)) - 0.5) * 0.008, 0, 1)), 1)
  })],
})

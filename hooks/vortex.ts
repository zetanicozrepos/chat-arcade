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
  return clamp((x - a) * (1 / (b - a)), 0, 1)
}

const noise = (a: number, b: number): number => {
  return fract(sin(a * 127.1 + b * 311.7) * 43758.5453)
}

// The middle of the tube on the screen, and how large things are there.
const middle = (): vec2 => {
  return vec2(composer.z > 0.1 ? (composer.x + composer.z) * 0.5 : 0.56, 0.54)
}

// In a window that is narrower than it is tall all is a little smaller.
const zoom = (): number => {
  return min(0.84, ratio() * 0.86) * (1 - 0.07 * ramp(1, 0.91, ratio()))
}

// What the game keeps in a cell. Nothing in it is ever larger; as that is said here, no sum that is made of it needs to be guarded.
const cell = (n: number, row: number): vec4 => {
  return clamp(game.at(vec2(n, row)), -10240, 10240)
}

// How hard it has become: 0 at the start, towards 1 as the score grows.
const hard = (): number => {
  const points = cell(0, 0).x
  return points / (points + 260)
}

// 0 in normal play, up to 1 when the mouse is shaken: then the lamps calm down, so that nothing flickers.
const wild = (): number => {
  return ramp(0.35, 0.9, cell(4, 0).z)
}

// 0 at the pace of the start, 1 at great speed: then everything that comes and goes grows calmer.
const rush = (): number => {
  return ramp(9, 13, cell(3, 0).y)
}

// 1 when the ship flies straight. In a quick turn, a spin or a shake its lights smear and grow faint, the sooner the faster it flies.
const poise = (): number => {
  const who = cell(4, 0)
  const pace = rush()
  return sq(smoothstep(2.4 - pace, 0.3 - 0.1 * pace, abs(who.y) * size.y / 1080 * (1 + 1.5 * cell(10, 0).z) + who.w * 3)) * (1 - 0.4 * pace) * (1 - wild())
}

// Every 50 points the light changes: cells (6-9, 0) hold these colours, mixed once a frame.
const hot = (): vec3 => {
  return cell(6, 0).rgb
}

const cold = (): vec3 => {
  return cell(7, 0).rgb
}

const lacquer = (): vec3 => {
  return cell(8, 0).rgb
}

const metal = (): vec3 => {
  return cell(9, 0).rgb
}

// The direction of the light at the end of the tube.
const tail = (): vec2 => {
  return cell(10, 0).xy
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

// The sides of the window as lines in the view: xy points straight out of it, z is how far away it is. 0 below, 1 right, 2 above, 3 left.
const sideOf = (k: number, roll: number): vec3 => {
  const c = middle()
  const a = (k - 1) * TAU / 4 - roll
  const list = [c.y, (1 - c.x) * ratio(), 1 - c.y, c.x * ratio()]
  return vec3(cos(a), sin(a), list[k]! / zoom())
}

// The angle around the tube of the place that is seen in a direction.
const meet = (d: vec2, run: number, eye: vec4): number => {
  let z = 1
  let q = vec2(1, 0)
  for (let k = 0; k < 3; k++) {
    const m = vec2(d - bend(z, run))
    const b = dot(m, eye.xy)
    z = (sqrt(b * b + dot(m, m) * (1 - dot(eye.xy, eye.xy))) - b) / max(dot(m, m), 0.0001)
    q = vec2(m * z + eye.xy)
  }
  return atan(q.y, q.x)
}

// Where the tube points at depth z: it holds still beside you and bends further on. 10240 is where the distance starts again.
const bend = (z: number, run: number): vec2 => {
  const far = z * z / (z * z + 100)
  return vec2(sin(run * TAU * 64 / 10240 + z * 0.014 + 0.9) * 0.17 * far, cos(run * TAU * 47 / 10240 + z * 0.012 + 0.4) * 0.09 * far)
}

// The direction from the eye to the ship.
const toShip = (): vec2 => {
  const who = cell(4, 0)
  return vec2(bend(SHIP, cell(3, 0).x) + (vec2(cos(who.x), sin(who.x)) * ORBIT - cell(5, 0).xy) / SHIP)
}

// How it is rolled: its belly to the metal, a little into the turn, and once around after a hit.
const rolled = (): number => {
  const who = cell(4, 0)
  return who.x + 1.5708 - cell(5, 0).w * 0.75 + who.w
}

// How the tube is shaped at a place along it: x eight-sided, y with petals.
const form = (s: number): vec2 => {
  const m = sin(s * TAU * 32 / 10240 + 0.5)
  return vec2(smoothstep(0.05, 0.75, m), smoothstep(0.05, 0.75, -m))
}

// Its radius, for a place around it (u counts its eight sides).
const wide = (u: number, f: vec2): number => {
  const c = fract(u) - 0.5
  const c2 = c * c
  return 1 + f.x * (c2 * (0.2976 + 0.0818 * c2) - 0.035) + f.y * (0.05 * cos(c * TAU) - 0.03)
}

// The angle between two directions that are given less than one and a half turns apart.
const turnGap = (a: number, b: number): number => {
  const g = abs(a - b)
  return min(g, abs(TAU - g))
}

// ---------------------------------------------------------------- the game

// Row 0: 0 points, combo, -, best. 1 light, hurt, hurt that swells softly, joy. 2 the last wall: what happened (1 passed, 2 hit), how long ago, the ship's angle, seed.
//        3 distance, speed, depth of the first wall. 4 the ship: angle, turning speed, restlessness, spin. 5 the eye: place xy, lean; the ship's lean.
//        6-9 colours. 10 the end of the tube; how much flashes around the ship. 11 what the eye follows; how pale the ship is.
//        12 the metal: how calm it is at this pace, how far mirrored light is smeared and how much is left of it, the size of a pixel at depth 1 in panels.
//        13 the ring of light after a gap, the light of a hit; the walls: how calm, how blurred by their speed. 14 their glow, as bright to the eye in every colour.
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
      // Right in the middle a hand points nowhere, and the ship stays where it is.
      const x = (q.where.x - c.x) * ratio()
      const y = q.where.y - c.y
      goal = x * x + y * y > 0.0001 ? atan(y, x) : old.x
      quick = 11
    }
  }
  const lag = mod(goal - old.x + TAU * 0.5, TAU) - TAU * 0.5
  const go = clamp(lag * (1 - exp(-dt * quick)), -10 * dt, 10 * dt)
  const speed = go / max(dt, 0.004)
  // Restless is a ship that turns back again and again.
  const back = speed * old.y < 0 ? abs(speed - old.y) * dt * 1.2 : 0
  const spin = last.x > 1.5 && last.y <= 0 ? TAU : old.w * exp(-dt * 2.4)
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

// What happened at the last wall, and how long ago: the ship comes to the next one, or time goes by.
const lastOf = (): vec4 => {
  const last = game.at(vec2(2, 0))
  const run = game.at(vec2(3, 0))
  if (run.z > SHIP && run.z - run.y * dt <= SHIP) {
    const w = game.at(vec2(0, 1))
    const who = game.at(vec2(4, 0))
    return vec4(turnGap(who.x, w.x) < w.y * 0.5 ? 1 : 2, 0, who.x, w.z)
  }
  return vec4(last.x, min(last.y + max(dt, 0.001), 9), last.zw)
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
  if (p.cell.x > 11.5) {
    // What is the same everywhere on the metal is worked out once a frame.
    const calmer = smoothstep(14, 7, run.y)
    if (p.cell.x < 12.5) {
      return vec4(calmer, 0.06 + 0.11 * ramp(5, 14, run.y), 1 - 0.15 * ramp(9, 13, run.y), 1 / (zoom() * stage.size.y * SIDE))
    }
    if (p.cell.x < 13.5) {
      const event = lastOf()
      const wave = abs(event.x - 1) < 0.5 ? sq(max(1 - event.y * 1.7, 0)) * calmer : 0
      const blow = event.x > 1.5 ? exp(-event.y * 4) * (1 - exp(-event.y * 30)) * (0.35 + 0.65 * calmer) : 0
      const slow = smoothstep(14, 6, run.y)
      return vec4(wave, blow, slow, run.y / 60 * (2.4 - 1.2 * slow))
    }
    const warm = paint(0)
    return vec4(warm * (0.4 / max(dot(warm, vec3(0.21, 0.72, 0.07)), 0.36)), 1)
  }
  if (p.cell.x > 10.5) {
    // The ship's place and its turning, without quick shakes. And how pale it is: when it stirs where too much flashes already.
    const old = game.at(vec2(11, 0))
    const soft = 1 - exp(-dt * 2.6)
    const stir = max(max(smoothstep(1, 2.5, abs(who.y)), smoothstep(0.2, 0.8, who.w)), wild())
    const pale = smoothstep(0.07, 0.12, around()) * stir
    return vec4(mix(old.x, cos(who.x) * 0.07, soft), mix(old.y, sin(who.x) * 0.07, soft), mix(old.z, clamp(who.y * -0.015, -0.035, 0.035), soft), mix(old.w, pale, 1 - exp(-dt * (pale > old.w ? 40 : 4))))
  }
  if (p.cell.x > 9.5) {
    // What flashes around the ship is noticed at once and forgotten slowly.
    const old = game.at(vec2(10, 0)).z
    const much = smoothstep(0.05, 0.09, around())
    return vec4(bend(90, run.x), mix(old, much, 1 - exp(-dt * (much > old ? 40 : 4))), 0)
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
    return lastOf()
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
  const lit = pow(clamp(day / 0.76, 0.0001, 1), 0.9) * (0.12 + 1.5 * bands * bands * bands)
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
  return vec3(max(min((0.985 - middle().x) * ratio(), ratio() * 0.4) / k, 0.7) + 0.03, min(0.27 / k, 0.46) + 0.02, 0.46)
}

// The direction to the upper (side 1) or lower (side -1) edge of the glass at depth z.
const brink = (z: number, side: number, run: number, eye: vec4): vec2 => {
  return vec2(bend(z, run) + (vec2(0.4, 0.917 * side) - eye.xy) / z)
}

// Corner v of the sky (side 1) or the sea (side -1), as a direction. They are only as large as the glass shows them: from the right side of the window
// to the edge of the glass, and further in to the horizon. Without a sidebar the tube is in the middle of the window and shows most of them: their covers leave room for that.
const outline = (v: number, side: number): vec2 => {
  const run = cell(3, 0).x
  const eye = cell(5, 0)
  const level = tail().y * 0.5 - 0.03
  const top = sideOf(1 + side, eye.z)
  const wall = sideOf(1, eye.z)
  // Further to the right than the window goes to the left there is a panel of the app.
  const right = min(wall.z, sideOf(3, eye.z).z)
  // Where the edge of the glass leaves the window.
  let near = 1
  for (let k = 0; k < 3; k++) {
    near = dot(vec2(vec2(0.4, 0.917 * side) - eye.xy), top.xy) / max(top.z - dot(bend(near, run), top.xy), 0.1)
  }
  // Left of all the glass that is far away.
  let left = 9
  for (let k = 0; k < 17; k++) {
    const z = 6 * exp(k * 0.168)
    const above = brink(z, 1, run, eye)
    const below = brink(z, -1, run, eye)
    left = min(left, min(above.x + 9 * step((above.y - level) * side, -0.01), below.x + 9 * step((below.y - level) * side, -0.01)))
  }
  const row = floor(v / 2)
  const list = [0, 0, 2.6, 6, 0]
  const at = brink(max(list[row]!, near), side, run, eye)
  let d = vec2((row < 2.5 ? at.x : min(at.x, left)) - 0.008, max(at.y * side, level * side) * side)
  if (row > 3.5) {
    // The sky goes on a little under the sea.
    d = vec2(left - 0.008, level - 0.001 * (1 + side))
  }
  if (row < 0.5) {
    d = vec2(top.xy * top.z + wall.xy * right)
  } else if (mod(v, 2) > 0.5) {
    d = vec2((right - d.y * wall.y) / wall.x, d.y)
  }
  return d
}

// What stands before sky and sea: haze, thick is how much of it, and the star at the end of the tube, when the tube bends away from it.
// At great speed all is darker, so that the walls that rush by do not flicker before it.
const outside = (color: vec3, o: vec2, thick: number): vec4 => {
  const fire = metal()
  const star = sq(sq(exp(-14 * length(vec2(o - tail() * 0.5))))) * 2
  return vec4(vec3(mix(color, vec3(fire * (0.13 + 0.42 * exp(-o.x * o.x * 5))), thick) + (fire * 0.6 + 0.4) * star) * (1 - 0.42 * rush()), 1)
}

// Above the horizon: a planet with rings among the stars. a: the direction from the light at the end of the tube; the same in the planet's space, where its rings lie flat along x.
const sky = shapes({ count: 10, cover: 0.305, draw: 'strip', into: stage }, v => {
  const d = outline(v, 1)
  const o = vec2(d - tail() * 0.5)
  const g = seat()
  const p = vec2((o - g.xy) / g.z)
  return { at: vec2(unlook(d, cell(5, 0).z) * 2 - 1), a: vec4(o, p.x * 0.921 - p.y * 0.3894, p.y * 0.921 + p.x * 0.3894), b: vec4(1.2 / (zoom() * res.y * g.z), 0, 0, 0) }
}, s => {
  const lamp = cold()
  const o = vec2(s.a.xy)
  const p = vec2(s.a.zw)
  const y = o.y + 0.03
  // How large a pixel is at the planet.
  const soft = clamp(s.b.x, 0.0001, 0.1)
  // The sun is behind the planet, to the lower left.
  const r = length(p)
  const u = p.x * -0.878 - p.y * 0.479
  const v = p.x * 0.479 - p.y * 0.878
  const disc = smoothstep(1 + soft, 1 - soft, r)
  const m = globe.sample(vec2(clamp((u / sqrt(max(1 - v * v, 0.0001)) - 0.4) * 1.6667, 0.01, 0.995), clamp(v * 0.5 + 0.5, 0, 1)), 0)
  const day = smoothstep(-0.1, 0.9, u / max(r, 0.01))
  const air = exp((r > 1 ? 1 - r : r - 1) * (r > 1 ? 42 : 26)) * day * day
  // Dark, a little cloud, sharp stars.
  const cloud = grain.sample(vec2(o.x * 0.5 + 0.2, o.y * 0.7)).b
  const sx = o.x * 34
  const sy = o.y * 34
  const n = noise(floor(sx), floor(sy))
  const star = smoothstep(21.467 * soft, 0, length(vec2(fract(sx) - 0.2 - 0.6 * fract(n * 37), fract(sy) - 0.2 - 0.6 * fract(n * 91)))) * step(0.6, n)
  let color = vec3(vec3(0.005, 0.007, 0.012) + metal() * (0.05 * cloud * cloud) + lamp * (star * sq(sq(fract(n * 53))) * 1.4))
  color = vec3(color * (1 - disc) + vec3(0.0015, 0.002, 0.003) * disc)
  color = vec3(color + lamp * vec3(mix(vec3(1, 0.86, 0.72), vec3(0.8, 0.9, 1), smoothstep(0.35, 0.75, m.g))) * (m.r * m.r * disc * 0.8) + vec3(0.42, 0.66, 1) * (air * 0.65))
  // Rings: thin bands of ice, lit from behind; the planet's shadow falls across them.
  const band = length(vec2(p.x, p.y * 4.1152)) - 1.32
  const thin = grain.sample(vec2(band * 0.93 + 0.03, 0.3), 0.7).g * ramp(0, 0.02, band) * ramp(1, 0.97, band) * (1 - 0.9 * smoothstep(0.012, 0.004, abs(band - 0.62)))
  const q = vec3(p, p.y * -4)
  const along = dot(q, vec3(-0.66, -0.36, -0.66))
  const miss = length(vec3(q - vec3(-0.66, -0.36, -0.66) * along))
  const shade = along < 0 ? smoothstep(0.96, 1.04, miss) : 1
  const veil = thin * (p.y > 0 ? 1 - disc : 1)
  color = vec3(color * (1 - veil * 0.7) + lamp * vec3(0.92, 0.9, 0.86) * (veil * (0.03 + 0.36 * shade)))
  // Low over the horizon everything sinks into the haze.
  return outside(vec3(color * smoothstep(-0.02, 0.2, y)), o, exp(y * -9) * 0.94)
})

// Below it: a sea of molten metal. b: how much of it a pixel takes in, how much the veins run together at this pace, how bright it is, the way that is behind you.
const sea = shapes({ count: 10, cover: 0.305, draw: 'strip', into: stage }, v => {
  const run = cell(3, 0)
  const d = outline(v, -1)
  const pace = ramp(9, 13, run.y)
  return { at: vec2(unlook(d, cell(5, 0).z) * 2 - 1), a: vec4(vec2(d - tail() * 0.5), 0, 0), b: vec4(43.2 / (zoom() * res.y), ramp(4, 8, run.y) * (1 - 0.5 * pace), 1 - 0.25 * pace, run.x / 64) }
}, s => {
  const o = vec2(s.a.xy)
  const y = -0.03 - o.y
  const fire = metal()
  const deep = 1 / max(y, 0.004)
  const x = o.x * deep
  const at = deep + s.b.w
  const foot = log(max(deep * deep * s.b.x, 1)) * 1.4427
  const l2 = lava.sample(vec2(x * 0.03125 + 0.4, at * 0.03125 + 0.2), max(foot - 2, 0))
  // Where it is hottest and rushes by close to you, the veins run together, as on film.
  const melt = smoothstep(0.6, 1, l2.b) * smoothstep(0.05, 0.2, y) * s.b.y
  const l = lava.sample(vec2(x * 0.125 + 0.1, at * 0.125), foot + 0.3 + 2.5 * melt)
  const l3 = lava.sample(vec2(x * 0.40625 + 0.7, at * 0.40625 + 0.5), foot + 1.8)
  const heat = (l.r * (0.7 + 0.45 * l3.g) + l3.r * 0.12) * (0.16 + (0.84 - 0.55 * melt) * l2.b) + l2.r * 0.22
  const color = vec3(fire * (0.006 + 0.05 * l.g * l3.g + heat * 0.5 + heat * heat * 0.6) + vec3(fire * 0.6 + vec3(0.55, 0.26, 0.1)) * (heat * heat * heat * 0.8))
  return outside(vec3(color * s.b.z), o, exp(y * -12) * 0.94)
})

// ---------------------------------------------------------------- the tube

// Long windows on the right: how much of them there is at a place along the tube, and at an angle around it too.
const windows = (s: number): number => {
  const m = fract((s + 20) * (1 / 160)) * 160
  return clamp(min(m, 120 - m) * 2.5, 0, 1)
}

const glass = (a: number, s: number): number => {
  return windows(s) * step(turnGap(a, 0), SIDE * 1.5)
}

// Haze in the tube: xyz its light, brightest where the forge burns at the end, w how thick. from: the direction, seen from that end.
const haze = (from: vec2, z: number): vec4 => {
  const fire = metal()
  const glow = exp(-14 * length(from))
  const core = sq(sq(glow))
  const far = z * 0.03
  return vec4(vec3(fire * (0.02 + 0.75 * glow + 1.2 * core) + 0.8 * core), 1 - exp(-far * sqrt(far)))
}

// The middle of the tunnel, a little blurred in time, more so at speed, for all that mirrors it. By direction from the eye, half a unit each way. Kept as a square root.
const mirror: Buffer = buffer({ size: [360, 360], filter: 'mipmap' }, p => {
  const at = unlook(vec2(p.uv - 0.5), cell(5, 0).z)
  const o = vec2(zoom() / 1440 / ratio(), zoom() / 1440)
  const sum = vec3(stage.sample(vec2(at - o)).rgb + stage.sample(vec2(at + o)).rgb + stage.sample(vec2(at.x + o.x, at.y - o.y)).rgb + stage.sample(vec2(at.x - o.x, at.y + o.y)).rgb)
  // Dark at its border, so that what lies beyond has no streaks.
  const e = max(abs(p.uv.x - 0.5), abs(p.uv.y - 0.5))
  return vec4(mix(mirror.at(p.cell).rgb, vec3(sqrt(vec3(clamp(sum * 0.125, 0, 1))) * ramp(0.497, 0.44, e)), (1 - exp(-dt * (10 - 4 * rush())))), 1)
})

// Where on the screen a mirrored ray met something a moment ago: the next wall, go ahead, or the tube, after hit. lean: how much further or less far than it does.
const glance = (from: vec2, r: vec2, hit: number, go: number, ahead: number, lean: number): vec2 => {
  const way = min(hit, go * lean)
  return vec2((from + r * way) * (lean / max(ahead * lean + way, 0.1)))
}

// Eight flat strips, from the edge of the window to the end of the tube, in pieces that grow longer with the distance. Every second one of their borders
// runs through a corner of the window, so that nothing is drawn outside it. The paint finds the true place on the tube behind every point of a flat piece.
const tube = shapes({ count: 18, instances: 9, cover: 1.12, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const run = cell(3, 0).x
  const eye = cell(5, 0)
  // The side of the window where this border begins: at its corner, or half way to the next.
  const j = floor(v / 2)
  const k = mod(floor(j / 2), 4)
  const here = sideOf(k, eye.z)
  const before = sideOf(mod(k + 3, 4), eye.z)
  const after = sideOf(mod(k + 1, 4), eye.z)
  const from = meet(vec2(here.xy * here.z + before.xy * before.z), run, eye)
  const to = meet(vec2(here.xy * here.z + after.xy * after.z), run, eye)
  const a = from + mod(to - from, TAU) * 0.5 * mod(j, 2)
  const round = vec2(cos(a), sin(a))
  let near = 1
  for (let n = 0; n < 3; n++) {
    near = dot(vec2(round - eye.xy), here.xy) / max(here.z * 1.002 - dot(bend(near, run), here.xy), 0.1)
  }
  const list = [0, 5, 11, 20, 32, 46, 62, 80, 100, 125]
  const m = 8 - i + mod(v, 2)
  const z = clamp(max(list[m]!, near), 0.3, 125)
  // It closes at the end, deep in the haze.
  const w = bend(z, run)
  const p = vec2(round * (m > 8.5 ? 0.02 : 1) + w * z - eye.xy)
  const at = unlook(vec2(p / z), eye.z)
  const f = form(run + z)
  // Which way the tube runs here.
  const on = vec2((bend(z + 0.1, run) * (z + 0.1) - w * z) * 10)
  return { at: vec4(vec2((at * 2 - 1) * z), 0, z), a: vec4(p, z, f.x - f.y), b: vec4(on, 0, 0) }
}, s => {
  const run = cell(3, 0)
  const set = cell(12, 0)
  const lit = cell(13, 0)
  const last = cell(2, 0)
  // Along the line of sight from the flat piece to the round tube, and to its true shape.
  const z0 = max(s.a.z, 0.3)
  const d = vec2(s.a.xy * (1 / z0))
  const q0 = vec2(s.a.xy + cell(5, 0).xy - bend(z0, run.x) * z0)
  const way = vec2(d - s.b.xy)
  const steep = max(dot(way, way), 0.000001)
  const slant = dot(q0, way)
  const root = sqrt(max(slant * slant + steep * (1 - dot(q0, q0)), 0.000001))
  const t1 = (root - slant) / steep
  const q1 = vec2(q0 + way * t1)
  const a1 = atan(q1.y, q1.x)
  const f = vec2(max(s.a.w, 0), max(-s.a.w, 0))
  const t2 = (wide(a1 * (1 / SIDE) + 0.5, f) - 1) / root
  const q = vec2(q1 + way * t2)
  const z = clamp(z0 + t1 + t2, 0.3, 200)
  const b = a1 + (q1.x * way.y - q1.y * way.x) * t2
  const a = b < SIDE * -0.5 ? b + TAU : b
  const u = a * (1 / SIDE) + 0.5
  const along = run.x + z
  const c = fract(u) - 0.5
  const e = 0.5 - abs(c)
  const foot = max(z * set.w, 0.0001)
  const inv = 1 / foot
  // The profile of a panel: a crowned middle, two side strips, a bevel towards the seam. Dark joints part them. Glass is even, in a frame of metal.
  const mid = step(abs(c), 0.17)
  const bevel = step(e, 0.052)
  const pane = windows(along) * step(abs(b), SIDE * 1.5) * clamp((e - 0.052) * inv + 0.5, 0, 1)
  const bare = 1 - pane
  const strip = mix((abs(c) - 0.305) * 7.4074 * sign(c), c * 5.8824, mid) * bare
  const tilt = a - f.x * c * SIDE + f.y * 0.4 * sin(c * TAU) + mix(strip * (0.1 + 0.05 * mid), sign(c) * -0.42, bevel)
  const joint = 1 - clamp(min(abs(abs(c) - 0.17), abs(e - 0.052)) / (0.003 + foot * 1.3), 0, 1)
  const n = vec2(-cos(tilt), -sin(tilt))
  const face = dot(way, n)
  const r = vec2(d - n * (2 * face))
  const shine = sq(sq(1 - clamp(-face / sqrt(1 + dot(d, d)), 0, 1)))
  // What the mirrored ray meets, the next wall or the other side of the tube, was on the screen a moment ago.
  const rr = vec2(r - s.b.xy)
  const first = run.z < 1.5 ? run.z + GAP : run.z
  const k = max(floor((z - first) * (1 / GAP)) + 1, 0)
  const go = first + k * GAP - z
  const hit = clamp(-2 * dot(q, rr) / max(dot(rr, rr), 0.00001), 0, 200)
  // Smeared along the tube, as polished metal does, and more at speed. Every point looks at slightly other places, and the outer ones count less, so that the copies melt together.
  const from = vec2(d * z)
  const ahead = z + run.y * dt
  const at1 = glance(from, r, hit, go, ahead, 1 - set.y)
  const at2 = glance(from, r, hit, go, ahead, 1 + set.y)
  const start = vec2((at1 + at2) * 0.5 + 0.5)
  const apart = vec2((at2 - at1) * 0.5)
  const shift = fract(52.9829 * fract(s.pixel.x * 0.06711 + s.pixel.y * 0.00584 + time * 3.7)) - 2
  let seen = vec3(0, 0, 0)
  for (let i = 0; i < 4; i++) {
    const place = i + shift
    seen = vec3(seen + mirror.sample(vec2(start + apart * place), 1 - mid).rgb * (2 - abs(place)))
  }
  const env = vec3(seen * seen)
  const lum = dot(env, vec3(0.3, 0.5, 0.2))
  // The light at the end runs towards you along every panel.
  const end = vec2(d - tail())
  const across = end.x * n.y - end.y * n.x
  const streak = exp(-across * across * 900 - 7 / z)
  // Cold light stands in every gap and lies on the metal around it. After a gap a ring of light runs ahead along the metal.
  const n1 = k - step(GAP * 0.5, go)
  const w = cell(run.z < 1.5 ? n1 + 1 : n1, 1)
  const inside = w.y * 0.5 - turnGap(a, w.x + 0.107)
  const off = min(go, GAP - go)
  const pool = (exp(-off * off * 1.4) * 0.14 + exp(-off * 12) * 0.5) * (1 - pane * 0.4) * step(-0.5, n1) * step(n1, 4.5) * ramp(3, 8, z) * (0.12 + 0.88 * set.x) * smoothstep(-0.02, 0.1, inside)
  const past = z - SHIP
  const front = past - last.y * 24
  const wave = lit.x * exp(min(front * -5, front * 1.6)) * (0.03 + 0.1 * shine) * (1 - pane * 0.75)
  // A hit throws warm light on the metal around it. Under the ship lies its shadow.
  const beside = turnGap(a, last.z)
  const blow = lit.y * exp((beside * beside + past * past) * -3) * (0.12 + 0.36 * shine) * (1 - joint * 0.7) * (1 - pane * 0.75)
  const under = turnGap(a, cell(4, 0).x)
  const behind = past + 0.05
  const shade = 1 - 0.8 * exp(under * under * -16 - behind * behind * 14)
  // Seams of light.
  const line = clamp((0.006 - e) * inv + 0.5, 0, 1) * min(0.012 * inv, 1)
  const pulse = 0.55 + 0.45 * sin(along * (TAU / 80) + floor(u + 0.5) * 2.1)
  // All of it together: the paint, what it mirrors, the cold light, the warm light, the air between.
  const solid = bare * (1 - joint * 0.8) * shade
  const mirrored = lum / (lum + 1.12) * set.z * 0.125 * ((0.2 + 0.8 * shine) * solid + (0.03 + 0.6 * shine) * pane * shade)
  const glow = (streak * 0.6 * bare + blow) * shade + pulse * (line * 1.8 + exp(e * -60) * 0.14)
  const color = vec3(lacquer() * ((0.4 + 0.4 * n.y) * solid) + env * mirrored + cold() * ((pool + wave) * shade) + hot() * glow + line * pulse * 0.2)
  const air = haze(end, z)
  // Sky and sea end where a panel of the app begins; from there on one does not see through the glass.
  return vec4(mix(color, air.rgb, air.w), mix(1, 0.05 + air.w * 0.95, pane * (1 - line) * step(s.uv.x, middle().x * 2)))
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
  const way = turn > 0 ? 1 : -1
  const near = (r * cos(lean + turn - way * gap) - ring) * way
  const side = inner > 0 ? max(near, inner * 0.2) : min(near, inner * 0.2)
  return vec4(max(side, hole - r), side, lean, turn)
}

const walls = shapes({ count: 34, instances: 6, cover: 0.575, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const run = cell(3, 0)
  const eye = cell(5, 0)
  const w = cell(5 - i, 1)
  const z = run.z + (5 - i) * GAP
  // It opens a hair as you come, and all the way once the ship is through.
  const near = smoothstep(4.5, 2, z)
  const hole = HOLE + near * 0.05 + smoothstep(2, 1.4, z) * 0.6
  const ring = hole * 0.92
  // Two flat pieces to a side, a little larger than the wall: the paint cuts them to its shape.
  const u = floor(v / 2) / 2
  const a = (u - 0.5) * SIDE
  const f = form(run.x + z)
  const r = mod(v, 2) > 0.5 ? wide(u, f) * (1.02 - 0.02 * f.x + 0.015 * f.y) : min(hole * 0.95, 0.95)
  const q = vec2(cos(a) * r, sin(a) * r)
  const d = vec2(bend(z, run.x) + (q - eye.xy) / z)
  const at = unlook(d, eye.z)
  // The lines lean: at the ship's distance from the axis the gap is where the game says.
  const lean = atan(sqrt(max(ORBIT * ORBIT - ring * ring, 0)), ring)
  return { at: vec2(at * 2 - 1), a: vec4(q, d), b: vec4(z, w.x - lean, w.y * 0.5 + near * 0.05, hole), hide: z < 1.42 || z > 51.4 }
}, s => {
  const run = cell(3, 0)
  const set = cell(12, 0)
  const lit = cell(13, 0)
  const lamp = cold()
  const warm = cell(14, 0).rgb
  const q = vec2(s.a.xy)
  const d = vec2(s.a.zw)
  const z = max(s.b.x, 1)
  const mean = s.b.y
  const gap = s.b.z
  const hole = s.b.w
  const r = length(q)
  // The faster it comes, the more its lines smear.
  const calmer = lit.z
  const keen = 0.3 + 0.7 * calmer
  const foot = max(z * set.w * SIDE, 0.0001)
  const soft = clamp(foot + r * lit.w / z, 0.0001, 1)
  const o = opening(q, gap, mean, hole)
  // Which blade: each lies over the one before it.
  const blade = floor((o.w - gap) * (1 / SIDE))
  const at = o.z + o.w - gap - blade * SIDE
  const cut = hole * 0.92 - r * cos(at)
  const next = r * cos(at - SIDE) - hole * 0.92
  // It cools as it opens, and goes by as a dark shape.
  const cool = ramp(1.8, 2.7, z)
  const heat = exp(-(r - hole) * 4) * ramp(1.8, 3.4, z)
  const lie = blade * SIDE + gap + mean
  // Black steel, turned on a lathe: light stands in it as narrow fans, broken at every blade, and the tunnel shines faintly in it.
  const fan = o.w + o.z + mean + sin(blade * 2.4) * 0.35
  const glint = sq(sq(sq(sq(cos(fan - 2.3)))))
  const blush = sq(sq(sq(sq(cos(fan - 0.7)))))
  const g = mirror.sample(vec2(d * 0.75 + vec2(cos(lie), sin(lie)) * (0.1 + cut * 0.2) + 0.5), 1).rgb
  const bevel = smoothstep(0.035 + soft, 0.035 - soft, cut)
  let color = vec3(lacquer() * 0.3 + g * (g * 0.1) + (lamp * (glint * 0.07) + warm * (blush * 0.06)) * smoothstep(0, 0.12, cut) + warm * (bevel * (0.03 + 0.25 * heat) * keen))
  // The cut edges glow, most at the hole. Every blade throws a shadow on the one below.
  color = vec3(color * smoothstep(-0.02, 0.09, next) + warm * (heat * (0.1 + 0.3 * calmer) * (exp(-max(next, 0) * 40) + 0.5 * exp(-max(cut, 0) * 30))))
  color = vec3(color + (warm * 1.6 + 0.3) * (smoothstep(0.008 + soft, 0.008 - soft, abs(cut - 0.004)) * 0.008 / (0.008 + soft) * (0.2 + 1.2 * heat) * keen * ramp(1.6, 4.5, z)))
  // The collar on the tube.
  const rim = wide((o.w + o.z + mean) * (1 / SIDE) + 0.5, form(run.x + z)) - r
  color = vec3(mix(color, vec3(lacquer() * 0.6 + warm * 0.02), smoothstep(0.045 + soft, 0.045 - soft, rim)))
  // The gap, framed in cold white.
  const edge = -o.y
  color = vec3(mix(color, lacquer() * 1.4, smoothstep(0.05 + soft, 0.05 - soft, abs(edge))))
  const white = smoothstep(0.012 + soft, 0.012 - soft, abs(edge - 0.02)) * 0.012 / (0.012 + soft * 0.5)
  color = vec3(color + lamp * ((white * (0.8 + 0.7 * calmer) + exp(-abs(edge - 0.02) * 18) * 0.14) * (0.15 + 0.85 * cool)))
  // Its thickness: the cut sides glow, less with every step inwards.
  const hand = o.w > 0 ? 1 : -1
  const edgeOn = mean + hand * gap
  const back = max(o.y + (d.x * cos(edgeOn) + d.y * sin(edgeOn)) * 0.2 * hand, hole - length(vec2(q + d * 0.2)))
  const solid = smoothstep(soft, -soft, o.x)
  const deep = smoothstep(soft, -soft, back) * (1 - solid)
  const ember = exp(back * 14)
  const inside = vec3(mix(vec3(warm * (0.05 + 0.5 * ember) + 0.1 * ember * ember), lamp * (0.05 + 0.3 * ember), step(0, o.y)) * ((0.35 + 0.65 * calmer) * cool))
  const air = haze(vec2(d - tail()), z)
  const full = vec3(mix(vec3(mix(inside, color, solid)), air.rgb, air.w))
  // Where too much flashes already, it goes by as a pale shadow.
  const pale = smoothstep(0.04, 0.08, guard.sample(s.uv, 4.5).z) * smoothstep(2.8, 2.2, z)
  // It ends at the tube, and on a circle a little inside the hole.
  const within = clamp(min(rim, r - min(hole, 1) * 0.95) / foot, 0, 1)
  return vec4(vec4(full, 1) * (max(solid, deep) * smoothstep(52, 36, z) * within * (1 - 0.85 * pale)))
})

// ---------------------------------------------------------------- the ship

// From a place in the tube (measured from its axis) to the screen.
const project = (x: number, y: number, z: number): vec2 => {
  const run = cell(3, 0).x
  const eye = cell(5, 0)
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

// How large a pixel is at the ship, in its own measure.
const fine = (): number => {
  return 6.6667 / (zoom() * res.y)
}

// One of seven lines that all of the ship lies behind, as the eye sees it, rolled with the ship: xy points straight out of it, z is how far away it is.
// mid: where the middle of the ship is.
const hull = (n: number, mid: vec2, yaw: number): vec3 => {
  const ways = [5.23, 0.88, 1.42, 1.72, 2.26, 4.19, 4.71]
  const way = vec2(cos(ways[n]!), sin(ways[n]!))
  // Points around it: nose, back, hump, the tip and the underside of a wing. Where it is sharp, its soft edge reaches out further.
  const nose = 0.94 + 7 * fine()
  const tip = 0.905 + 4.5 * fine()
  const list = [vec3(0, 0.03, nose), vec3(0, -0.04, nose), vec3(0, -0.055, -0.27), vec3(0, 0.16, 0.3), vec3(0, 0.13, -0.26), vec3(tip, 0.42 * tip * tip, -0.49 * tip), vec3(0.55, 0.055, 0.08), vec3(0.55, 0.055, -0.37)]
  let far = -9
  for (let k = 0; k < 16; k++) {
    const p = list[floor(k / 2)]!
    // Every one of them on both sides, turned as the ship is.
    const x = p.x * (mod(k, 2) * 2 - 1)
    const y = 0.9664 * p.y + 0.257 * p.z
    const z = 0.9664 * p.z - 0.257 * p.y
    const deep = z * cos(yaw) - x * sin(yaw)
    far = max(far, dot(way, vec2(x * cos(yaw) + z * sin(yaw) - mid.x * deep, y - mid.y * deep)) / (SHIP / 0.3 + deep))
  }
  return vec3(way, far + 0.0015 + 0.25 * fine())
}

const craft = shapes({ count: 7, instances: 1, cover: 0.0255, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const who = cell(4, 0)
  const eye = cell(5, 0)
  const mid = toShip()
  const roll = rolled()
  // Seven lines around it; a corner is where two of them meet.
  const m = vec2(cos(roll) * mid.x + sin(roll) * mid.y, cos(roll) * mid.y - sin(roll) * mid.x)
  const k = mod(v, 2) > 0.5 ? (v + 1) / 2 : mod(7 - v / 2, 7)
  const l0 = hull(k, m, eye.w * 0.3)
  const l1 = hull(mod(k + 1, 7), m, eye.w * 0.3)
  const p = vec2(vec2(l0.z * l1.y - l1.z * l0.y, l0.x * l1.z - l1.x * l0.z) / (l0.x * l1.y - l0.y * l1.x))
  const at = unlook(vec2(mid.x + cos(roll) * p.x - sin(roll) * p.y, mid.y + sin(roll) * p.x + cos(roll) * p.y), eye.z)
  return { at: vec2(at * 2 - 1), a: vec4(mid * SHIP, roll, eye.w * 0.3), b: vec4(cos(who.x) * ORBIT, sin(who.x) * ORBIT, eye.z, poise()) }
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
    gap = craftAt(vec3(clamp(o + w * t, -4, 4)))
    if (gap < closest) {
      closest = gap
      near = t
    }
    if (gap < 0.0015 || t > start + 2.3) {
      break
    }
    t += gap * 0.95
  }
  const pixel = fine()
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
  const seen = vec2(bend(deep, cell(3, 0).x) + (vec2(s.b.x, s.b.y) + go * (deep - SHIP) - cell(5, 0).xy) / deep + 0.5)
  // In a turn the fine lines run together, in a quick one the wide bands too.
  const sharp = s.b.w
  const who = cell(4, 0)
  const pace = rush()
  const broad = smoothstep(4.5 - 1.5 * pace, 1.5 - 0.7 * pace, abs(who.y) * size.y / 1080 * (1 + 2.5 * cell(10, 0).z) + who.w * 4) * (1 - 0.8 * pace) * (1 - wild())
  const g = mirror.sample(seen, 5 - 3.5 * sharp).rgb
  // While it spins after a hit its lights are out and the engines only glow.
  const spun = smoothstep(0.3, 1.5, who.w)
  // Behind and above hangs a wide lamp, as in a car studio, then comes a dark horizon, then the tunnel: bands that run across the ship.
  // In a turn the lamp narrows to a light along its spine; at great speed the whole ship is lit evenly.
  const even = ramp(0.3, 0.7, pace)
  const rise = mix((0.1 + 0.9 * max(exp(-sq(dot(r, right)) * 3), even)) * (0.15 + 0.85 * smoothstep(0.98, 0.45, r.z)), smoothstep(0.9, 0.8, r.z), broad)
  const line = (r.z - 0.7) * 12
  const env = vec3(lacquer() * 0.5 + g * g * ((2 - 1.4 * rise) * (0.6 + 0.4 * broad)) + lamp * (rise * (1 - 0.8 * spun) * mix(0.65, 1, broad) * (0.5 + 0.2 * smoothstep(0.7, -0.2, r.z) + 0.06 * sharp * exp(-line * line))))
  const face = clamp(-dot(d, m), 0, 1)
  const x = abs(q.x)
  let color = vec3(env * ((0.62 + 0.38 * sq(sq(1 - face))) * smoothstep(-0.7, 0.1, n.y)))
  // A clean line of light along its outline.
  color = vec3(mix(color, lamp * (0.06 + 0.24 * sharp), smoothstep(0.03, 0.008, planAt(x, q.z)) * step(0, n.y)))
  // The back: dark, with two burning engines and a thin bar of light, which goes out first when the ship moves.
  const rear = smoothstep(0.03, 0.01, backAt(x, q.z)) * smoothstep(-0.5, -0.8, n.z)
  const fire = vec3(sq(sq(lamp.x)), sq(sq(lamp.y)), sq(sq(lamp.z)))
  const mast = q.y - 0.42 * x * x - 0.012
  const bar = smoothstep(0.015, 0.005, abs(mast)) * smoothstep(0.98, 0.8, x)
  const trail = abs(who.y) * 0.09 * (1 - spun)
  const port = length(vec2(max(abs(x - 0.36) - trail, 0) * 0.55, mast - 0.01))
  color = vec3(mix(color, env * 0.05 + lamp * ((0.045 + 0.065 * min(who.w * 4, 1)) * (1 - broad) * (1 - spun)), smoothstep(0.05, 0.012, backAt(x, q.z))))
  // After a hit, and where too much flashes around it, it is a dark shape with a thin edge of light, only so solid that what lies behind it hardly changes.
  const pale = max(cell(11, 0).w, 0.7 * spun)
  color = vec3(mix(color, lamp * (0.14 * smoothstep(0.03, 0.008, planAt(x, q.z))), pale))
  color = vec3(color + ((warm * 0.85 + 0.06) * (bar * max(sq(sq(sharp)), spun)) + vec3(mix(fire * 1.2 + 0.7, warm * 2.5, spun)) * smoothstep(0.052, 0.03, port) * (0.07 / (0.07 + trail) * mix(0.4 + 0.6 * sharp, 1, spun))) * (rear * (0.1 + 0.9 * sharp) * (1 - 0.5 * pale)))
  color = vec3(color + warm * (cell(1, 0).y * 0.03 * (1 - pale)))
  // In a very quick jump one sees through it too, where the light behind it is bright. A shaken ship is a dark blur.
  const behind = dot(calm.sample(s.uv).rgb, vec3(0.32, 0.55, 0.22))
  const there = mix(1, min(0.06 / max(behind, 0.01), 1), max(pale, smoothstep(3, 6, abs(who.y)) * (1 - spun)))
  return vec4(vec4(color * (cover * (1 - 0.8 * wild())), cover) * (there * (1 - 0.5 * wild())))
})

// ---------------------------------------------------------------- things that move

// 0-59 dust that rushes past. 60-99 long lights on the metal. 100-103 the engines. 104-117 sparks where the ship touches the tube.
// 118-133 sparks along the edges of the next wall. 134-157 the last wall: streaks when it was passed, a star of sparks and a few that fly after a hit.
const lights = shapes({ count: 4, instances: 158, cover: 0.064, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const side = mod(v, 2) * 2 - 1
  const end = floor(v / 2)
  const run = cell(3, 0)
  const who = cell(4, 0)
  const eye = cell(5, 0)
  const last = cell(2, 0)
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
    power = smoothstep(65, 30, z) * smoothstep(0.7, 5, z) * step(z, run.z) * (1 - glass(a, run.x + z)) * 0.6
    tint = noise(n, 9) > 0.4 ? warm : lamp
    kind = 1
  } else if (i < 103.5) {
    const n = i - 100
    const hand = mod(n, 2) * 2 - 1
    const soft = floor(n / 2)
    const roll = rolled()
    // From the end of the engine to where it was a moment ago.
    const yaw = eye.w * 0.3
    const out = hand * 0.108 - 0.108 * yaw
    const x = cos(who.x) * ORBIT + cos(roll) * out + sin(roll) * 0.02
    const y = sin(who.x) * ORBIT + sin(roll) * out - cos(roll) * 0.02
    const back = who.y * -0.55 / max(run.y, 1)
    one = vec3(x, y, SHIP - 0.105 - hand * 0.108 * yaw)
    two = vec3(x * cos(back) - y * sin(back), y * cos(back) + x * sin(back), one.z - 0.55)
    thick = mix(0.011, 0.05, soft)
    power = mix(poise() * 0.8, 0.14 * smoothstep(1.5, 0.3, who.w) * (0.4 + 0.6 * poise()), soft) * (1 - cell(11, 0).w)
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
    const w = cell(k, 1)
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
    const live = last.x > 0.5 ? clamp(1 - age / (0.45 + hit * (0.3 + 0.6 * noise(n, 5))), 0, 1) : 0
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
      // The first few fly on, the rest only make the star of the first moment, unless too much flashes there already. There are fewer in front of a window.
      const pane = glass(last.z, run.x + SHIP)
      const share = n < (6 + 7 * calmer) * (1 - 0.85 * pane) ? 1 : n < 24 * (1 - 0.6 * pane) ? ramp(0.12, 0.04, age) * (1 - cell(10, 0).z) : 0
      power = live * share * smoothstep(0.55, 0.9, z) * (1 + 1.3 * calmer)
      tint = vec3(warm * 0.8 + 0.16 * live)
      thick = 0.0042
      kind = 1
    } else {
      const out = 0.1 + 0.12 * fast
      const z = SHIP - 0.1 - age * run.y * (0.16 + 0.12 * fast)
      one = vec3(x + cos(a) * out, y + sin(a) * out, max(z, 0.6))
      two = vec3(one.xy, max(z, 0.6) + 0.1 + 0.3 * live)
      power = live * step(n, 11.5) * (0.12 + 0.3 * calmer)
      tint = n > 5.5 ? vec3(warm * 0.8 + 0.2) : lamp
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
const hud = shapes({ count: 4, instances: 1, cover: 0.044, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const from = composer.z > 0.1 ? composer.z : 0.8
  const tall = min(0.05, (1 - from) * ratio() * 0.24)
  const hx = (mod(v, 2) * 2 - 1) * 2.5
  const hy = floor(v / 2) * 3.2 - 1.2
  return { at: vec2(((from + 1) * 0.5 + hx * tall / ratio()) * 2 - 1, (max((composer.y + composer.w) * 0.5, 0.075) + hy * tall) * 2 - 1), a: vec4(hx, hy, 0.9 / (tall * size.y), 0) }
}, s => {
  const now = cell(0, 0)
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
  const halo = exp(-max(big - 0.05, 0) * 15) * 0.3 * (1 + cell(1, 0).w) * smoothstep(-0.2, 0.05, y) * smoothstep(1.2, 0.95, y) * smoothstep(1.48, 1.3, abs(x))
  const plate = smoothstep(1.2, 0.1, length(vec2(x / 2.1, (y - 0.3) / 1.4)))
  const ink = vec3(vec3(mix(vec3(1, 1, 1), cool, 0.12)) * lit * 0.95 + cool * halo + vec3(0.5, 0.56, 0.66) * thin * 0.75 + cool * (high * 0.9 + bar * 0.8))
  const solid = clamp(lit + thin + high + bar, 0, 1)
  return vec4(ink * (0.55 + 0.45 * solid), max(plate * 0.45, solid))
})

// ---------------------------------------------------------------- the picture

// A quarter of the picture. What is bright in it counts in full, all else too little to be seen; w says how much, for those who want it back.
const spark = buffer({ scale: 0.25, float: 16, filter: 'mipmap' }, p => {
  const o = vec2(0.25 / res)
  const all = vec3((stage.sample(vec2(p.uv - o)).rgb + stage.sample(vec2(p.uv + o)).rgb + stage.sample(vec2(p.uv.x + o.x, p.uv.y - o.y)).rgb + stage.sample(vec2(p.uv.x - o.x, p.uv.y + o.y)).rgb) * 0.25)
  const share = 0.005 + 0.995 * smoothstep(0.55, 1.7, max(all.x, max(all.y, all.z)))
  return vec4(vec3(all * share), share)
})

// The same, half as sharp: the wide glow is read from here.
const spread = buffer({ scale: 0.125, float: 16, filter: 'mipmap' }, p => spark.sample(p.uv, 1))

// Light spreads, ever wider and fainter, and what burns at the end of the tube streams towards you. The corners are darker.
// rgb light that is added to the picture, w how much of all light is left.
const bloom = buffer({ scale: 0.25, float: 16 }, p => {
  const end = unlook(tail(), cell(5, 0).z)
  const near = vec2(3.4 / size)
  let sum = vec3((spark.sample(vec2(p.uv + near)).rgb + spark.sample(vec2(p.uv - near)).rgb + spark.sample(vec2(p.uv.x + near.x, p.uv.y - near.y)).rgb + spark.sample(vec2(p.uv.x - near.x, p.uv.y + near.y)).rgb) * (1 / 1.35))
  for (let k = 0; k < 5; k++) {
    const o = vec2(near * pow(2, k + 1))
    sum = vec3(sum + (spread.sample(vec2(p.uv + o), k).rgb + spread.sample(vec2(p.uv - o), k).rgb + spread.sample(vec2(p.uv.x + o.x, p.uv.y - o.y), k).rgb + spread.sample(vec2(p.uv.x - o.x, p.uv.y + o.y), k).rgb) / (1.7 + k * 0.35))
  }
  let rays = vec3(0, 0, 0)
  const from = vec2((p.uv.x - end.x) * ratio(), p.uv.y - end.y)
  const away = max(length(from), 0.001)
  const way = vec2(vec2(from.x / ratio(), from.y) / away * min(away, 0.2))
  for (let k = 0; k < 8; k++) {
    rays = vec3(rays + spread.sample(vec2(end + way * ((k + 0.5) / 8)), 2).rgb)
  }
  // After a hit the light sinks and the rim glows red. It swells and fades, it does not flash.
  const rim = length(vec2((p.uv - 0.5) * vec2(1, 0.8)))
  const hurt = cell(1, 0).z
  const red = hurt * 0.2 * smoothstep(0.42, 0.85, rim * 1.2)
  return vec4(sum * 0.07 + rays * (0.07 / (1 + away * 5)) + vec3(red, red * 0.03, red * 0.03), (1 - rim * rim * 0.8) * (1 - 0.6 * hurt))
})

// Darker where words have no box of their own: the sidebar and the message box.
const quiet = (uv: vec2): number => {
  const side = smoothstep(430, 170, uv.x * size.x) * step(900, size.x) * 0.66
  const q = vec2(abs(uv - (composer.xy + composer.zw) * 0.5) * size - (composer.zw - composer.xy) * 0.5 * size + 18)
  const boxed = step(0.1, composer.z) * smoothstep(1, -1, length(max(q, vec2(0, 0))) + min(max(q.x, q.y), 0) - 18) * 0.6
  return 1 - max(side, boxed)
}

// The finished picture, as light, from what is on the stage.
const film = (seen: vec3, uv: vec2): vec3 => {
  const glow = bloom.sample(uv)
  const color = vec3(clamp((seen + glow.rgb) * (quiet(uv) * 1.12 * glow.a), 0, 1000))
  return vec3(clamp(color * (color * 2.51 + 0.03) / (color * (color * 2.43 + 0.59) + 0.14), 0, 1))
}

// How much of a place in the picture belongs to the ship.
const mine = (uv: vec2): number => {
  const d = vec2(look(uv, cell(5, 0).z) - toShip())
  const roll = rolled()
  return smoothstep(1.15, 0.85, length(vec2((d.x * cos(roll) + d.y * sin(roll)) / 0.155, (d.y * cos(roll) - d.x * sin(roll) - 0.02) / 0.08)))
}

// ---------------------------------------------------------------- the guard against flashing

// How much of a patch of 340x256 points around a place has flashed too often in the last second.
const restless = (uv: vec2): number => {
  const o = vec2(vec2(85, 64) / size)
  return (guard.sample(vec2(uv - o), 4).z + guard.sample(vec2(uv + o), 4).z + guard.sample(vec2(uv.x + o.x, uv.y - o.y), 4).z + guard.sample(vec2(uv.x - o.x, uv.y + o.y), 4).z) * 0.25
}

// The same around the ship.
const around = (): number => {
  return restless(unlook(toShip(), cell(5, 0).z))
}

// How often each point swings between light and dark: x its last extreme, y direction and the swings of the last
// three half seconds (one digit each, and a thousand in the odd ones), z whether that is too often. Where that is so in
// a large patch, w says how firmly the picture is held there. The ship is left free, as it turns pale by itself.
const guard: Buffer = buffer({ scale: 0.125, float: 16, filter: 'mipmap' }, p => {
  const old = guard.at(p.cell)
  const v = calm.sample(p.uv).a
  const way = old.y < 0 ? -1 : 1
  const swings = abs(old.x - v) > 0.075 && (old.x - v) * way > 0
  const beat = fract(time * 2)
  const odd = mod(floor(time * 2), 2)
  const kept = floor(max(abs(old.y) - 0.5, 0))
  const all = abs(step(999.5, kept) - odd) > 0.5 ? mod(kept, 100) * 10 : mod(kept, 1000)
  const next = swings && mod(all, 10) < 8.5 ? all + 1 : all
  const count = mod(next, 10) + mod(floor(next / 10), 10) + floor(next / 100) * (1 - beat)
  // After a hit the light is about to rise again: that is one swing more.
  const last = cell(2, 0)
  const soon = last.x > 1.5 ? max(1 - last.y * 1.5, 0) : 0
  const want = smoothstep(0.15, 0.25, restless(p.uv))
  // The score always stays clear.
  const from = composer.z > 0.1 ? composer.z : 0.8
  const tall = max(min(0.05, (1 - from) * ratio() * 0.24), 0.01)
  const score = max(abs(p.uv.x - (from + 1) * 0.5) * ratio() / 1.6, abs(p.uv.y - max((composer.y + composer.w) * 0.5, 0.075) - tall * 0.3) / 1.3) / tall
  return vec4(swings ? v : way > 0 ? max(old.x, v) : min(old.x, v), (swings ? -way : way) * (1 + next + odd * 1000), smoothstep(4, 6, count + soon), mix(old.w, want, 1 - exp(-dt * (want > old.w ? 60 : 4))) * smoothstep(1, 1.35, score) * (1 - mine(p.uv)))
})

// The light of every point as it was a moment ago, without the ship; where the picture is held it changes slowly. w is how bright the point is now.
const calm: Buffer = buffer({ scale: 0.25, float: 16 }, p => {
  const s = spark.at(p.cell)
  const light = film(vec3(s.rgb / s.a), p.uv)
  return vec4(mix(calm.at(p.cell).rgb, light, (1 - exp(-dt * 60 / (1 + 12 * guard.sample(p.uv).w))) * (1 - mine(p.uv))), dot(light, vec3(0.32, 0.55, 0.22)))
})

export default shader({
  fps: 60,
  passes: [game, font, globe, lava, grain, stage, sky, sea, tube, walls, mirror, craft, lights, hud, spark, spread, bloom, calm, guard, picture(p => {
    const light = film(stage.sample(p.uv).rgb, p.uv)
    // Where a large patch flashes too often, every point keeps near the light it had. What stands still does not change.
    const usual = vec3(clamp(calm.sample(p.uv).rgb, 0, 1))
    const far = vec3(abs(light - usual) * vec3(25, 50, 18.18) * (clamp(guard.sample(p.uv).w, 0, 1) * smoothstep(0, 0.4, guard.sample(p.uv, 1).z)))
    const c = vec3(pow(vec3(max(mix(usual, light, 1 / max(1, max(far.x, max(far.y, far.z)))), vec3(0.000001, 0.000001, 0.000001))), vec3(0.4545, 0.4545, 0.4545)))
    // A little grain, against bands.
    return vec4(vec3(clamp(c + (fract(52.9829 * fract(p.pixel.x * 0.06711 + p.pixel.y * 0.00584)) - 0.5) * 0.008, 0, 1)), 1)
  })],
})

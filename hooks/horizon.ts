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

// Where the view is: place xy, lean z, and how wildly the mouse is shaken.
const view = (): vec4 => {
  return vec4(clamp(game.at(vec2(5, 0)), -4, 4))
}

const span = (): number => {
  return 0.047 * clamp(ratio() * 0.8, 0.62, 1)
}

// 1, but less in a window that is taller than wide. What is near would fill more of that, so it fades sooner there, and the
// ship, rings, mines, waves and reflections are smaller.
const slim = (): number => {
  return ratio() < 1 ? 0.85 * sqrt(clamp(ratio(), 0.5, 1)) : 1
}

// The size of the ship.
const bulk = (): number => {
  return min(slim() * 1.09, 1) / 1.85
}

// How hard it has become: 0 at the start, towards 1 as the score grows.
const hard = (): number => {
  const points = game.at(vec2(0, 0)).x
  return points / (points + 260)
}

// How far apart things stand, against the start of the game: the faster they come, the more room there is between them.
const room = (k: number): number => {
  return 1 + k * 1.1
}

// The colours of the level: the light of the disc, its opposite (cells, engines, score) and the dark water.
const tint = (n: number): vec3 => {
  return vec3(clamp(game.at(vec2(n, 0)).rgb, 0, 1))
}

const hot = (): vec3 => {
  return vec3(tint(6))
}

const cold = (): vec3 => {
  return vec3(tint(7))
}

const deep = (): vec3 => {
  return vec3(tint(8))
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

// And back; `turn` is the cosine and the sine of the roll.
const place = (d: vec2, turn: vec2): vec2 => {
  const c = middle()
  return vec2(c.x + (d.x * turn.x - d.y * turn.y) / ratio(), c.y + d.x * turn.y + d.y * turn.x)
}

const unlook = (d: vec2, roll: number): vec2 => {
  return vec2(place(d, vec2(cos(roll), sin(roll))))
}

// How the ship lies in the air: bank, nose and yaw follow its speed.
const poseOf = (who: vec4): vec3 => {
  return vec3(clamp(who.z * 0.09, -0.8, 0.8), clamp(who.w * 0.06, -0.35, 0.35) - 0.3, clamp(who.z * 0.035, -0.35, 0.35))
}

// Where a point of the ship is on the screen.
const onShip = (q: vec3, who: vec4, eye: vec4): vec2 => {
  const pose = poseOf(who)
  const x = q.x * cos(pose.x) + q.y * sin(pose.x)
  const y = q.y * cos(pose.x) - q.x * sin(pose.x)
  const up = y * cos(pose.y) - q.z * sin(pose.y)
  const on = q.z * cos(pose.y) + y * sin(pose.y)
  return vec2(project(who.x + (x * cos(pose.z) + on * sin(pose.z)) * bulk(), who.y + up * bulk(), 3 + (on * cos(pose.z) - x * sin(pose.z)) * bulk(), eye))
}

// ---------------------------------------------------------------- the game

// Row 0: 0 points, combo, combo time, best. 1 level of the colours, hurt, turbo, joy. 2 the last shot (xy, age, on).
//        3 distance, speed, how hard it is, how long the colours still rest. 4 the ship, place xy and speed zw (always at
//        distance 3). 5 the view, place xy and lean z: it moves slowly. 6-8 the colours of the level.
// Row 1: 16 things: x, y, z, seed. Row 2: what last happened to each: where on the screen, how long ago, and which of
//        1 cell, 2 ring, 3 mine hit, 4 mine shot down.
// Row 3: the things once more, from far to near, with which one it is as a sixteenth in the seed.

// Nobody at the mouse: a good player flies, to the next ring or cell and round what is red.
const pilot = (at: vec2): vec2 => {
  const speed = max(game.at(vec2(3, 0)).y, 1)
  let goal = vec2(at)
  let best = 40
  for (let i = 0; i < 12; i++) {
    const e = game.at(vec2(i, 1))
    const cost = (e.z - 3) / speed * 10 + length(vec2(e.xy - at)) * 4 + step(i, 8.5) * 8
    if (e.z > 3.2 && cost < best) {
      best = cost
      goal = vec2(e.xy)
    }
  }
  for (let i = 12; i < 16; i++) {
    const e = game.at(vec2(i, 1))
    // In so many seconds it is here.
    const left = (e.z - 3) / speed
    const gap = vec2(mix(at, goal, smoothstep(0, 1.7, left)) - e.xy)
    const far = max(length(gap), 0.01)
    goal = vec2(goal + gap / far * max(1.5 - far, 0) * 5 * step(-0.01, left) * smoothstep(2.1, 0.7, left))
  }
  return goal
}

const shipOf = (old: vec4, eye: vec4): vec4 => {
  const c = middle()
  const wide = ratio() * 3
  // Its wings stay in the window.
  const tip = 0.19 / ratio()
  let goal = pilot(old.xy)
  goal = vec2(clamp(goal.x, eye.x + (max(0.27, tip) - c.x) * wide, eye.x + (1 - tip - c.x) * wide), clamp(goal.y, -0.95, 0.9))
  let hand = 0
  for (const q of pointers) {
    if (q.gone <= 0) {
      goal = vec2(eye.x + (q.where.x - c.x) * wide, eye.y + (q.where.y - c.y) * 3)
      hand = 1
    }
  }
  goal = vec2(clamp(goal.x, -4, 4), clamp(goal.y, -1.75, 1.5))
  if (hand < 0.5) {
    // The pilot turns the heavy ship gently.
    const turn = vec2(old.zw + ((goal - old.xy) * 3.6 - old.zw * 3.6) * min(dt, 0.05))
    return vec4(old.xy + turn * min(dt, 0.05), turn)
  }
  const next = vec2(mix(old.xy, goal, 1 - exp(-dt * 14)))
  const speed = vec2((next - old.xy) / max(dt, 0.004))
  return vec4(next, vec2(mix(old.zw, speed, 1 - exp(-dt * 7))))
}

// Where the camera is, how far it leans, and whether the mouse has just been shaken.
const eyeOf = (old: vec4, eye: vec4): vec4 => {
  const slow = 1 - exp(-dt * 0.9)
  return vec4(mix(eye.x, old.x * 0.3, slow), mix(eye.y, old.y * 0.2, slow), mix(eye.z, clamp((old.x - eye.x) * -0.02, -0.08, 0.08), slow), max(eye.w * exp(-dt * 0.8), smoothstep(7, 11, length(old.zw))))
}

// Every 50 points the light of the disc changes: five palettes, and the first again to end where it began.
const inkOf = (which: number, level: number): vec3 => {
  const n = mod(level, 5)
  const i = floor(n)
  const t = smoothstep(0, 1, n - i)
  if (which < 0.5) {
    const ink = [vec3(1, 0.42, 0.11), vec3(0.3, 0.56, 1), vec3(1, 0.17, 0.08), vec3(0.16, 0.85, 0.55), vec3(0.62, 0.32, 1), vec3(1, 0.42, 0.11)]
    return vec3(mix(ink[i]!, ink[i + 1]!, t))
  }
  if (which < 1.5) {
    const ink = [vec3(0.22, 0.72, 1), vec3(1, 0.62, 0.22), vec3(0.35, 0.85, 1), vec3(1, 0.72, 0.3), vec3(0.3, 1, 0.8), vec3(0.22, 0.72, 1)]
    return vec3(mix(ink[i]!, ink[i + 1]!, t))
  }
  const ink = [vec3(0.006, 0.02, 0.03), vec3(0.006, 0.012, 0.036), vec3(0.026, 0.008, 0.012), vec3(0.003, 0.022, 0.02), vec3(0.014, 0.008, 0.032), vec3(0.006, 0.02, 0.03)]
  return vec3(mix(ink[i]!, ink[i + 1]!, t))
}

// The room between things follows slowly how hard it is.
const roomier = (k: number): number => {
  return mix(k, hard(), 1 - exp(-dt * 0.5))
}

// The farthest thing has place 0, the nearest 15: drawn in this order, what is near covers what is far.
const inLine = (place: number): number => {
  let who = 0
  for (let i = 0; i < 16; i++) {
    const z = game.at(vec2(i, 1)).z
    let farther = 0
    for (let k = 0; k < 16; k++) {
      farther += step(z + 0.0001, game.at(vec2(k, 1)).z)
    }
    who = farther === place ? i : who
  }
  return who
}

const itemOf = (i: number, row: number): vec4 => {
  const me = game.at(vec2(i, 1))
  const last = game.at(vec2(i, 2))
  const who = game.at(vec2(4, 0))
  const eye = view()
  const shot = game.at(vec2(2, 0))
  const run = game.at(vec2(3, 0))
  const mine = step(11.5, i)
  const gate = step(8.5, i) - mine
  const z = me.z * room(roomier(run.z)) / room(run.z) - run.y * dt
  const away = vec2(who.xy - me.xy)
  const gap = length(away)
  // A cell is taken from further than it looks, a ring by flying through it; a mine hits when it touches body or wings.
  const touch = mine > 0.5 ? length(vec2(max(abs(away.x) - 0.35, 0), away.y)) < 0.5 : gap < 0.95 + gate * 0.45
  const hit = touch ? step(3, me.z) * step(z, 3) : 0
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
    // Each has its own place in an endless line, so the rings always keep the same distance and never crowd.
    const seed = mod(me.w, 900) + 1
    const start = me.w > 0.5 ? z + 72 * room(run.z) : gate > 0.5 ? 26 + (i - 9) * 24 : mine > 0.5 ? 40 + (i - 12) * 16 + 4.6 * sin((i - 12) * TAU / 3) : 12 + i * 8
    // In a narrow window nothing stands where the ship cannot go.
    return vec4((noise(i + 1, seed) * 2 - 1) * (4 - gate * 0.6) * min(ratio() * 0.57, 1), -1.55 + 2.9 * noise(i + 31, seed * 1.7), start, seed)
  }
  const chase = mine * hard() * step(5, z) * step(z, 34) * dt * 0.55
  const pull = chase + (1 - mine) * (1 - gate) * step(z, 15) * step(gap, 2.2) * (1 - exp(-dt * 2.5))
  return vec4(me.x + away.x * pull, me.y + away.y * pull, z, me.w)
}

const game: Buffer = buffer({ size: [16, 4], float: 32, filter: 'nearest' }, p => {
  if (p.cell.y > 2.5) {
    const who = inLine(p.cell.x)
    const me = itemOf(who, 1)
    return vec4(me.xyz, me.w + who / 16)
  }
  if (p.cell.y > 0.5) {
    return itemOf(p.cell.x, p.cell.y)
  }
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  const shot = game.at(vec2(2, 0))
  const run = game.at(vec2(3, 0))
  if (p.cell.x > 5.5) {
    return vec4(inkOf(p.cell.x - 6, mood.x), 1)
  }
  if (p.cell.x > 3.5) {
    const old = game.at(vec2(4, 0))
    const eye = view()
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
  const moving = abs(fract(mood.x + 0.5) - 0.5) > 0.0005
  if (p.cell.x < 1.5) {
    // The colours go to those of the level the short way round, one level at a time, and rest a while on each: good players
    // rise so fast that they would never see one of them whole.
    const way = mod(floor(points / 50) - mood.x + 2.5, 5) - 2.5
    const next = way > 0 ? min(mood.x + dt * 0.4, floor(mood.x + 0.001) + 1) : max(mood.x - dt * 0.4, -floor(0.001 - mood.x) - 1)
    const hue = abs(way) > 0.001 && (moving || run.w === 0) ? next : mood.x
    return vec4(mod(hue, 5), max(hurt, mood.y * exp(-dt * 2.2)), max(rush, mood.z * exp(-dt * 0.9)), max(joy, mood.w * exp(-dt * 4)))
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
  return vec4(mod(run.x + speed * dt, 10800), speed, roomier(run.z), moving ? -1 : run.w < 0 ? 10 : max(run.w - dt, 0))
})

// ---------------------------------------------------------------- made once

// The table of bent light is finer close to the last ray that gets away.
const toB = (x: number): number => {
  const t = x * 2 - 1
  return CRIT + t * t * t * (t < 0 ? CRIT : 16)
}

const fromB = (b: number): number => {
  const t = b - CRIT
  return 0.5 + 0.5 * sign(t) * pow(max(abs(t) / (t < 0 ? CRIT : 16), 0.000000001), 0.33333)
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
  const eye = view()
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
  const pace = 14.7 / max(r * sqrt(r), 4)
  const one = fract(time * 0.055)
  const two = fract(time * 0.055 + 0.5)
  const g = vec3(mix(gas.sample(vec2(round + pace * (one - 0.5), depth * 0.9)).rgb, gas.sample(vec2(round + pace * (two - 0.5) + 0.37, depth * 0.9 + 0.31)).rgb, abs(one * 2 - 1)))
  const body = smoothstep(0, 0.045, depth) * (1 - depth) * (1 - depth * 0.4)
  const threads = 0.14 + (0.45 + 0.75 * g.y) * (g.x * 0.85 + g.z * 0.5)
  // The side that comes towards us is brighter.
  const boost = 1 / max(1 - 0.72 * sqrt(0.5 / max(r - 1, 0.6)) * at.x / max(r, 2.7), 0.3)
  const heat = exp(-depth * 5.2)
  const color = vec3(mix(vec3(ink * vec3(0.9, 0.75, 0.7)), vec3(mix(ink, vec3(1, 0.93, 0.84), 0.72)), heat))
  return vec4(vec3(color * body * threads * boost * boost * sqrt(boost) * (0.32 + heat * 3.2)), clamp(body * threads * 1.5, 0, 0.94))
}

// Light that hangs over the horizon.
const airOf = (x: number, warm: vec3, dark: vec3): vec3 => {
  const near = x - hole().x
  return vec3(dark * 1.6 + warm * (0.03 + 0.1 * exp(-near * near * 3)))
}

// Where a direction from the middle of the view lies, seen from the hole, in units of its size.
const around = (d: vec2, eye: vec4): vec2 => {
  return vec2(vec2(d.x + eye.x * 0.006 - hole().x, d.y - HOLE) / span())
}

// Turned like the disc, which leans.
const lean = (q: vec2): vec2 => {
  return vec2(q.x * 0.9737 + q.y * 0.228, q.y * 0.9737 - q.x * 0.228)
}

// The glow of the gas in thin air. The hole itself (free 0) hides most of it.
const glow = (q: vec2, b: number, free: number): number => {
  return 0.05 * (0.3 + 0.7 * free) * exp(-length(vec2(q.x * 0.5, q.y * 1.5)) * 0.34) + 0.13 * exp(-max(b - 2.6, 0) * 1.1) * free
}

// How high the horizon stands on the screen, for a place across it.
const line = (x: number, roll: number): number => {
  const c = middle()
  return c.y + (x - c.x) * ratio() * sin(roll) / cos(roll)
}

// The wide sky: dust, bent around the hole, glow, and haze over the horizon, which also covers the stars.
const sky = shapes({ count: 4, instances: 1, cover: 0.54, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const x = mod(v, 2)
  const eye = view()
  const at = vec2(x, v > 1.5 ? 1 : line(x, eye.z) - 0.01)
  const d = look(at, eye.z)
  return { at: vec2(at * 2 - 1), a: vec4(clamp(vec4(d, around(d, eye)), -99, 99)), b: vec4(hot(), 0) }
}, s => {
  const d = s.a.xy
  const q = s.a.zw
  const warm = s.b.rgb
  const b = length(q)
  const pushed = 1 - 17 / max(b * b + 0.5, 6.5)
  const haze = dust.sample(vec2(q.x * pushed * 0.021 + 0.31, q.y * pushed * 0.036 + 0.46)).rgb
  const mist = exp(-max(d.y, 0) * 15)
  return vec4(vec3((haze * haze + warm * glow(lean(q), b, 1)) * (1 - mist * 0.75) + airOf(d.x, warm, deep()) * mist), mist * 0.75)
})

// How low and how high the gas reaches, for six places across, in units of the hole's size.
const extent = (n: number): vec3 => {
  const all = [vec3(-12.5, -3.3, -1.8), vec3(-9.2, -3.7, 0.3), vec3(-4, -3, 5.7), vec3(0.4, -6.4, 7.1), vec3(6.3, -1.1, 5.2), vec3(12.5, 2.2, 3.7)]
  return vec3(all[n]!)
}

// The hole and its gas, seen along bent rays, drawn only where they are: five slices, cut at the right edge of the window.
const disc = shapes({ count: 12, instances: 1, cover: 0.29, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const eye = view()
  const n = floor(v / 2)
  const here = extent(n)
  const last = extent(max(n - 1, 0))
  const from = hole().x - eye.x * 0.006
  const edge = ((1 - middle().x) * ratio() + abs(eye.z) - from) / span()
  const x = clamp(edge, last.x, here.x)
  const on = vec3(mix(last, here, (x - last.x) / max(here.x - last.x, 1)))
  const d = vec2(from + x * span(), max(HOLE + (mod(v, 2) < 0.5 ? on.y : on.z) * span(), -0.01))
  return { at: vec2(unlook(d, eye.z) * 2 - 1), a: vec4(clamp(vec4(d, lean(around(d, eye))), -99, 99)), b: vec4(hot(), 0), hide: edge < last.x }
}, s => {
  const d = s.a.xy
  const q = s.a.zw
  const ink = s.b.rgb
  const b = max(length(q), 0.01)
  const free = smoothstep(CRIT - 0.02, CRIT + 0.05, b)
  // A thin ring of light that went all the way around.
  const ring = (b - 2.62) / (0.012 + 0.6 / (span() * res.y))
  let color = vec3(ink * vec3(1, 0.95, 0.9) * exp(-ring * ring) * (1.1 + 0.9 * q.x / b))
  let open = free
  const sa = q.y / b
  const start = atan(sin(RISE), -sa * cos(RISE))
  // The way from the hole to the gas behind the plain image. For the one that went around, it points to the other side.
  const way = vec2(vec2(sin(RISE) * q.x / b, sa) / sqrt(sq(sin(RISE)) + sq(sa * cos(RISE))))
  const row = (fromB(b) * 255 + 0.5) / 256
  for (let i = 0; i < 2; i++) {
    // Where this ray meets the plane of the gas: first the image that went around, then the plain one.
    const r = 1 / max(bend.sample(vec2(row, ((start + (1 - i) * 3.14159265) / 9.42478 * 159 + 0.5) / 160)).x, 0.035)
    const g = fire(vec2(way * (i * 2 - 1) * r), ink)
    color = vec3(color * (1 - g.w) + g.rgb)
    open = open * (1 - g.w)
  }
  // What the wide sky keeps of its glow and haze behind this is already there.
  const mist = exp(-max(d.y, 0) * 15)
  color = vec3(color + ink * (glow(q, b, free) - glow(q, b, 1) * open))
  return vec4(vec3(color * (1 - mist * 0.75) + airOf(d.x, ink, deep()) * mist * (1 - open)), 1 - open)
})

const ridge = (x: number, near: number): number => {
  const y = near * 9 + 1
  const tall = tile(x * 2.7 + 19 + near * 21, y, 97, 7)
  return 0.006 - near * 0.018 + (0.05 + near * 0.06) * tall * tall * tall + 0.02 * tile(x * 12 + 40, y + 2, 97, 7) + 0.008 * tile(x * 47 + 120, y + 4, 297, 7) + 0.003 * tile(x * 131 + 120, y + 5, 797, 7)
}

// Two rows of far rocks on the horizon.
const rocks = shapes({ count: 402, instances: 2, cover: 0.21, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const eye = view()
  const x = (floor(v / 2) / 200 - 0.5) * 2.8
  const high = ridge(x + eye.x * (0.006 + i * 0.014), i)
  const top = mod(v, 2)
  // Their foot is just under the horizon, where the water covers them.
  const y = top > 0.5 ? high + 1.5 / res.y : -3 / res.y
  return { at: vec2(unlook(vec2(x, y), eye.z) * 2 - 1), a: vec4((y - high) * res.y, y, i, 0), b: vec4(airOf(x, hot(), deep()), 0) }
}, s => {
  return vec4(vec4(vec3(s.b.rgb * mix(0.5, 0.1 + 0.3 * exp(-max(s.a.y, 0) * 15), s.a.z)), 1) * smoothstep(0.75, -0.75, s.a.x))
})

// The sky at a quarter of its size, folded at the horizon, for what mirrors it. Kept as a square root.
const fold = buffer({ scale: 0.25 }, p => {
  const roll = view().z
  const d = look(p.uv, roll)
  const at = unlook(vec2(d.x, max(abs(d.y), 0.004)), roll)
  const o = vec2(1 / res)
  const sum = vec3(stage.sample(vec2(at.x - o.x * 0.25, at.y - o.y * 0.25)).rgb + stage.sample(vec2(at.x + o.x * 0.25, at.y - o.y * 0.25)).rgb + stage.sample(vec2(at.x - o.x * 0.25, at.y + o.y * 0.25)).rgb + stage.sample(vec2(at.x + o.x * 0.25, at.y + o.y * 0.25)).rgb)
  return vec4(sqrt(vec3(clamp(sum / 16, 0, 1))), 1)
})

// ---------------------------------------------------------------- the sea

// At high speed the waves are lower, the small ones most of all, or they would flash as they rush past.
const heave = (): number => {
  return 1 / (1 + clamp(game.at(vec2(3, 0)).y - 9, 0, 99) * 0.12)
}

// Where a look below the horizon meets the water: slopes xy, distance z. `way` is how far the water has moved, `tall` its swell.
const seaAt = (d: vec2, eye: vec2, way: number, tall: number): vec3 => {
  const z = clamp((eye.y - LOW) / max(-d.y, 0.0008), 0, 9999)
  const wx = eye.x + d.x * z
  // Far water is smoother, or it would sparkle.
  const foot = log(max(z * z / (2.7 * res.y) * 5.5, 1)) * 1.4427
  const one = waves.sample(vec2(wx / 46.8 + time * 0.006, (way + z) / 46.8), max(foot - 0.6, 0)).xy
  const two = waves.sample(vec2((way + z) / 14.625 + 0.3, wx / 14.625 - time * 0.02), foot + 1).zw
  return vec3(vec2((one - 0.5) * 0.27 + (two.yx - 0.5) * 0.19 * tall) * tall, z)
}

const sea = shapes({ count: 4, instances: 1, cover: 0.53, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const x = mod(v, 2)
  const eye = view()
  const at = vec2(x, v > 1.5 ? line(x, eye.z) + 0.005 : 0)
  return { at: vec2(at * 2 - 1), a: vec4(clamp(vec4(look(at, eye.z), eye.xy), -9, 9)), b: vec4(cos(eye.z), sin(eye.z), clamp(game.at(vec2(3, 0)).x * 0.13, 0, 99999), heave()) }
}, s => {
  const d = s.a.xy
  const dark = deep()
  const w = seaAt(d, s.a.zw, s.b.z, s.b.w)
  const far = 1 / (1 + w.z * 0.004)
  const seen = place(vec2(d.x + w.x * far * 0.7, max(abs(-d.y + w.y * far * 1.5), 0.008)), s.b.xy)
  const at = vec2(clamp(seen.x, 0.002, 0.998), clamp(seen.y, 0, 0.985))
  const m0 = fold.sample(at).rgb
  const m1 = fold.sample(vec2(at.x, at.y + 0.02)).rgb
  const m2 = fold.sample(vec2(at.x, at.y - 0.02)).rgb
  const bare = vec3(m0 * m0 * 2 + m1 * m1 + m2 * m2)
  const mirror = vec3(bare * (0.72 / (1 + dot(bare, vec3(0.3, 0.5, 0.2)) * 0.7)))
  const flat = -d.y / sqrt(1 + d.y * d.y + d.x * d.x)
  const fresnel = 0.04 + 0.96 * pow(1 - flat, 3.6)
  const water = vec3(dark * (0.7 + w.y * 1.5) + mirror * fresnel * 0.78)
  const edge = 1.2 / res.y
  return vec4(vec3(mix(water, airOf(d.x, hot(), dark), exp(min(d.y, 0) * 40))) * smoothstep(edge, -edge, d.y), smoothstep(edge, -edge, d.y))
})

// ---------------------------------------------------------------- things that move

// Light of the things on the water: a broken path below each.
const paths = shapes({ count: 4, instances: 16, cover: 0.163, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const eye = view()
  const me = game.at(vec2(i, 1))
  const mine = step(11.5, i)
  const gate = step(8.5, i) - mine
  const z = max(me.z, 0.7)
  const mid = project(me.x, LOW * 2 - me.y, z, eye)
  const wide = vec2(vec2((0.42 + gate * 0.75) / ratio(), 1.4 + gate) * (slim() / z))
  // Cut at the edge of the window.
  const at = vec2(clamp(mid + vec2(mod(v, 2) * 2 - 1, floor(v / 2) * 2 - 1) * wide, 0, 1))
  const mist = smoothstep(70, 30, z) * smoothstep(3, 11, z * slim()) * (1 - gate * 0.35)
  return { at: vec2(at * 2 - 1), a: vec4(clamp((at - mid) / wide, -1, 1), gate, mist), b: vec4(vec3(mine > 0.5 ? vec3(1, 0.1, 0.06) : gate > 0.5 ? hot() : cold()), 0), hide: mist < 0.003 || mid.y + wide.y < 0 }
}, s => {
  const eye = view()
  const d = look(s.uv, eye.z)
  const w = seaAt(vec2(d.x, min(d.y, -0.004)), eye.xy, clamp(game.at(vec2(3, 0)).x * 0.13, 0, 99999), heave())
  const x = s.a.x + w.x * 10
  const column = mix(exp(-x * x * 7), exp(-sq((abs(x) - 0.55) * 5)) * 1.4, s.a.z)
  const broken = 0.12 + smoothstep(-0.002, 0.03, w.y)
  return vec4(s.b.rgb * column * broken * (1 - s.a.y * s.a.y) * smoothstep(1, 0.6, abs(s.a.x)) * s.a.w * 0.42 * step(d.y, 0), 0)
})

// How fast the way to a plate grows from one spot to the next, for a look that meets it at this angle (1 is head on).
const steep = (facing: number): number => {
  return sqrt(max(1 / max(facing * facing, 0.000001) - 1, 0))
}

// The glow of a ring ends where it is as weak as this.
const faint = (near: number): number => {
  return 0.0015 + near * 0.0045
}

// A cell of light, a ring to fly through, or a mine: x and y from -1 to 1. `soft` is the width of a point, `near` goes to 1
// as it comes close, `close` does so only at high speed: the finest and brightest lines of what rushes past the camera calm
// down, as they would smear in a real picture. `mist` is how much of it shows.
const thing = (x: number, y: number, kind: number, seed: number, soft: number, near: number, close: number, mist: number): vec4 => {
  const d = length(vec2(x, y))
  // The light of the disc; a cell has its opposite.
  const ink = tint(kind < 0.5 ? 7 : 6)
  if (kind < 0.5) {
    // A cell of light: a small core, threads that wander inside a thin shell, a glint across.
    const r = d / 0.25
    const edge = smoothstep(1 + soft * 4, 1 - soft * 4, r)
    const bulge = 9 + r * r * 8.1
    const wx = x * bulge + sin(y * 11 + time * 1.7 + seed) * 1.3
    const wy = y * bulge + sin(x * 12 - time * 1.3 + seed * 2) * 1.3
    const threads = exp(-abs(sin(wx + time * 0.7)) * 9) + exp(-abs(sin(wy - time * 0.9)) * 9)
    const r3 = min(r * r * r, 1)
    const core = exp(-r * r * 20)
    const glint = exp(-abs(y) * 70 - abs(x) * 5) * smoothstep(0.87, 0.57, abs(x)) * 0.3
    const halo = exp(-d * 7) * smoothstep(0.76, 0.55, d) * 0.4
    return vec4(vec3((1 - near * 0.3 - close * 0.3) * (ink * (halo + glint + edge * (0.34 * exp(-r * r * 2.4) + threads * 0.13 * (1 - r * 0.6) + r3 * r3 * r3 * 0.14)) + vec3(mix(ink, vec3(1, 1, 1), 0.6)) * core * 1.5)), edge * 0.25)
  }
  if (kind < 1.5) {
    // A ring: a bright tube, slow arcs outside, fine marks and a thin veil inside.
    const tube = (d - 0.72) / (0.011 + soft * 0.5)
    const round = atan(y, x) / TAU
    const arcs = smoothstep(0.1, 0.13, abs(fract(round * 3 + time * 0.05) - 0.5))
    const outer = smoothstep(0.006 + soft, 0.006 - soft, abs(d - 0.82)) * arcs
    const ticks = smoothstep(0.014 + soft, 0.014 - soft, abs(d - 0.65)) * smoothstep(0.3, 0.38, abs(fract(round * 48) - 0.5)) * 0.06
    const q = d / 0.72
    const veil = step(q, 1) * 0.14 * q * q * q * q * q * q * q
    const halo = max(exp(-abs(d - 0.72) * 17) * 0.12 * (1 - close * 0.7) - faint(near) / max(mist, 0.003), 0)
    return vec4(vec3(ink * (halo + (veil + ticks + outer * 0.09) * (1 - near)) + vec3(mix(ink, vec3(1, 0.94, 0.82), 0.4)) * exp(-tube * tube) * (2 - near * 0.8 - close)), 0)
  }
  // A mine: twelve plates of black metal around a core of embers, which shines out between them. Its six pairs of plates look
  // along (0, 0.5257, +-0.8507) and the turns of it: three lanes for each sign.
  const a = clamp(time * 0.5 + seed * 2.4, 0, 99999)
  const cy = cos(a)
  const sy = sin(a)
  const cp = cos(a * 0.7 + 1)
  const sp = sin(a * 0.7 + 1)
  const o = vec3(x * cy, y * cp - x * sy * sp, y * sp + x * sy * cp)
  const w = vec3(-sy, -cy * sp, cy * cp)
  const h0 = vec3(o.yzx * 0.5257 + o.zxy * 0.8507)
  const h1 = vec3(o.yzx * 0.5257 - o.zxy * 0.8507)
  const v0 = vec3(w.yzx * 0.5257 + w.zxy * 0.8507)
  const v1 = vec3(w.yzx * 0.5257 - w.zxy * 0.8507)
  const f0 = vec3(max(abs(v0), 0.0001))
  const f1 = vec3(max(abs(v1), 0.0001))
  // How deep the look enters each pair, taken twice as a negative, and leaves it; it enters the body last, and leaves it first.
  const k0 = vec3(1 / f0)
  const k1 = vec3(1 / f1)
  const m0 = vec3(h0 * sign(v0) * k0)
  const m1 = vec3(h1 * sign(v1) * k1)
  const in0 = vec3(k0 * 0.42 + m0)
  const in1 = vec3(k1 * 0.42 + m1)
  const out0 = vec3(k0 * 0.42 - m0)
  const out1 = vec3(k1 * 0.42 - m1)
  const tin = -min(min(min(in0.x, in0.y), in0.z), min(min(in1.x, in1.y), in1.z))
  const tout = min(min(min(out0.x, out0.y), out0.z), min(min(out1.x, out1.y), out1.z))
  // The plate it meets, as a 1 in its lane.
  const on0 = vec3(step(in0, -tin))
  const on1 = vec3(step(in1, -tin))
  const facing = dot(on0, f0) + dot(on1, f1)
  const leaving = dot(step(out0, tout), f0) + dot(step(out1, tout), f1)
  const s0 = vec3(on0 * sign(v0))
  const s1 = vec3(on1 * sign(v1))
  const n = vec3(vec3(s0 + s1).zxy * -0.5257 - vec3(s0 - s1).yzx * 0.8507)
  // How far inside its outline: the way through the body, over how fast that grows here.
  const inside = smoothstep(0, soft * 1.5, (tout - tin) / (steep(facing) + steep(leaving) + 0.1))
  const red = vec3(1, 0.07, 0.035)
  // From the edge of its plate (0) to the middle (1), and how much of that one point covers.
  const q = vec3(max(abs(h0 + v0 * tin) - on0, abs(h1 + v1 * tin) - on1))
  const deep = max(0.42 - max(max(q.x, q.y), q.z), 0) / 0.232
  const wide = soft * 4.3 / max(facing, 0.3)
  // Its plate looks up and to the right by this much.
  const up = n.y * cp + n.z * sp
  const right = n.x * cy + (n.z * cp - n.y * sp) * sy
  const rim = 1 - min(facing, 1)
  // Polished metal mirrors the light along the horizon: it glides over the plates as they turn. The hole lights those seen from their edge.
  const gleam = exp(-sq((facing * up * 2 + y * 0.8) * 2.4 - 0.5)) * (0.55 + 0.45 * sin(facing * right * 3 + x * 1.6 + 0.6))
  const sheen = gleam * 0.07 * (1 - near * 0.9 - close * 0.1) + rim * rim * rim * 0.09 + max(up * 0.75 + right * 0.4 - facing * 0.35, 0) * 0.09
  const calm = 1 - near * 0.7 - close * 0.3
  // A raised border, a groove, a darker plate inside it.
  const border = smoothstep(0.34 + wide, 0.34 - wide, deep)
  const groove = exp(-sq((deep - 0.34) / (0.022 + wide * 0.7))) * calm
  const metal = vec3((vec3(0.0239, 0.0239, 0.0299) * (0.75 + 0.5 * up) + ink * sheen) * (0.4 + border * 0.6) * (1 - groove * 0.85))
  // Embers: a line in every seam, red light on the metal beside it, a small round light in the middle of each plate.
  const middle = max(d * d + tin * tin - 0.1764, 0)
  const shine = exp(-deep * 2.25)
  const line = 1 - near * 0.85 - close * 0.15
  const glow = exp(-sq(deep / (0.03 + wide * 1.1))) * line * 0.5 + shine * shine * shine * shine * 0.18 + shine * 0.05 + near * 0.045 + close * 0.07 + smoothstep(0.03, 0.12, soft) * 0.3 + exp(-middle * 816) * 0.7 * calm
  const ember = vec3(red * glow + vec3(1, 0.42, 0.22) * exp(-sq(deep / (0.012 + wide * 0.6))) * (1 - near * 1.0) * 0.3)
  return vec4(vec3((metal + ember) * inside + red * exp(-d * 5.5) * 0.3 * smoothstep(0.82, 0.62, d) * (1 - inside)), inside)
}

const things = shapes({ count: 26, instances: 16, cover: 0.67, draw: 'strip', into: stage, blend: 'over' }, (v, place) => {
  const me = game.at(vec2(place, 3))
  const i = fract(me.w) * 16
  const eye = view()
  const mine = step(11.5, i)
  const gate = step(8.5, i) - mine
  const z = max(me.z, 0.7)
  // A cell does not swell as it comes close: it slips into the ship.
  const cell = 1 - max(gate, mine)
  const big = (1.15 + gate * 0.95) * mix(sqrt(min(slim() * 1.09, 1)), 0.45 + 0.55 * smoothstep(3, 11, z), cell) / z
  const mid = project(me.x, me.y, z, eye)
  const mist = smoothstep(74, 34, z) * mix(smoothstep(2.6, 3.4 + gate * 0.6, z * slim()), smoothstep(2.9, 4, z), cell)
  const near = smoothstep(11 + mine * 13, 4.5 + mine * 2, z)
  const close = near * smoothstep(10, 18, game.at(vec2(3, 0)).y)
  // A mine glows through as it comes close, sooner in a large window: fewer steps between light and dark while it rushes past.
  const calm = mix(near, smoothstep(0, clamp(1.25 - size.y / 2200, 0.4, 1), near), mine)
  const soft = 2 / (big * size.y)
  // Only what shines is drawn: a cell has six corners, a mine eight, and a ring is a band of twelve pieces, as wide as its glow.
  const side = mod(v, 2)
  const corners = 6 + mine * 2
  let turn = (side * 2 - 1) * floor((v + 1) / 2) / corners
  let reach = 0.88 + mine * 0.01
  if (gate > 0.5) {
    const glow = max(log(max(0.12 / faint(near) * (1 - close * 0.7) * mist, 1)) / 17, 0.04 + soft * 1.5)
    turn = floor(v / 2) / 12
    reach = side > 0.5 ? (0.72 + glow) * 1.036 : 0.72 - max(glow, (1 - near) * 0.345)
  }
  const on = vec2(cos(turn * TAU) * reach, sin(turn * TAU) * reach)
  return { at: vec2(vec2(mid.x + on.x * big / ratio(), mid.y + on.y * big) * 2 - 1), a: vec4(clamp(on, -1.1, 1.1), gate + mine * 2, min(floor(me.w), 999) + i), b: vec4(clamp(vec4(mist, soft, calm, close), 0, 1)), hide: mist < 0.003 || (gate < 0.5 && v > corners - 0.5) }
}, s => {
  return vec4(thing(s.a.x, s.a.y, s.a.z, s.a.w, s.b.y, s.b.z, s.b.w, s.b.x) * s.b.x)
})

// 0-89 spray that rushes past. 90-91 the two bolts of a shot. 92-475 bursts: twelve sparks each, and a wave in twelve pieces.
const lights = shapes({ count: 4, instances: 476, cover: 0.42, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const side = mod(v, 2) * 2 - 1
  const end = floor(v / 2)
  const eye = view()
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
    const trail = vec2((back.x - near.x) * ratio(), back.y - near.y)
    const unit = vec2(trail / max(length(trail), 0.00001))
    const wide = 0.0009 + 0.0022 / (z + 1)
    const from = vec2(mix(near, back, end))
    const mist = smoothstep(58, 22, z) * smoothstep(1.5, 5, z) * (0.12 + mood.z * 0.25)
    return { at: vec2((from.x - unit.y * side * wide / ratio()) * 2 - 1, (from.y + unit.x * side * wide) * 2 - 1), a: vec4(side, end, clamp(mist, 0, 1), 0), b: vec4(vec3(mix(cold(), vec3(1, 1, 1), 0.5)), 0), hide: mist < 0.003 }
  }
  if (i < 91.5) {
    const shot = game.at(vec2(2, 0))
    const from = onShip(vec3((i * 2 - 181) * 0.76, 0, 0), game.at(vec2(4, 0)), eye)
    const way = vec2((shot.x - from.x) * ratio(), shot.y - from.y)
    const unit = vec2(way / max(length(way), 0.00001))
    const wide = 0.006 * (1 - end * 0.6)
    const seat = vec2(mix(from, shot.xy, end))
    const power = shot.w * smoothstep(0.24, 0.04, shot.z)
    return { at: vec2((seat.x - unit.y * side * wide / ratio()) * 2 - 1, (seat.y + unit.x * side * wide) * 2 - 1), a: vec4(side, end, clamp(power, 0, 1), 3), b: vec4(cold(), 0), hide: power < 0.01 }
  }
  const which = floor((i - 92) / 24)
  const n = i - 92 - which * 24
  const e = game.at(vec2(which, 2))
  const me = game.at(vec2(which, 1))
  const small = step(0.5, e.w) * step(e.w, 1.5)
  const alive = step(0.5, e.w) * (1 - clamp(e.z / (0.9 - small * 0.5), 0, 1))
  const ink = vec4(vec3(e.w > 2.5 ? vec3(1, 0.3, 0.12) : e.w > 1.5 ? hot() : cold()) * (1 - small * 0.75), 1.5 - small * 0.7)
  if (n > 11.5) {
    // Of the wave only the band that shines.
    const band = sqrt(log(max(66 * alive * alive, 1))) / 16
    const reach = (0.82 + side * band) * (1.018 + side * 0.018)
    const turned = (n + end) / 12 * TAU
    const x = cos(turned) * reach
    const y = sin(turned) * reach
    const far = (0.04 + 0.26 * (1 - exp(-e.z * 3.5))) * min(slim() * slim() * 1.25, 1)
    return { at: vec2((e.x + x * far / ratio()) * 2 - 1, (e.y + y * far) * 2 - 1), a: vec4(clamp(x, -1, 1), clamp(y, -1, 1), clamp(alive, 0, 1), 2), b: ink, hide: band < 0.001 }
  }
  const cy = end * 2 - 1
  const turned = n * 0.5236 + noise(n, me.w) * 0.5
  const reach = (0.05 + 0.26 * noise(n + 3, me.w)) * (1 - small * 0.6) * (1 - exp(-e.z * 3.4)) + side * (0.004 + 0.035 * alive * exp(-e.z * 3))
  const ox = cos(turned) * reach - sin(turned) * cy * 0.0022
  const oy = sin(turned) * reach + cos(turned) * cy * 0.0022 - e.z * e.z * 0.12
  return { at: vec2((e.x + ox / ratio()) * 2 - 1, (e.y + oy) * 2 - 1), a: vec4(side, cy, clamp(alive, 0, 1), 1), b: ink, hide: alive < 0.01 }
}, s => {
  const e = s.a.x * s.a.x
  const ink = vec3(s.b.rgb)
  if (s.a.w < 0.5) {
    return vec4(ink * (1 - e) * (1 - s.a.y) * s.a.z, 0)
  }
  if (s.a.w > 2.5) {
    return vec4((ink * exp(-e * 4) * 0.5 + exp(-e * 40) * 1.4) * s.a.z, 0)
  }
  if (s.a.w > 1.5) {
    return vec4(ink * max(exp(-sq((length(s.a.xy) - 0.82) * 16)) * s.a.z * s.a.z * 0.1 - 0.0015, 0), 0)
  }
  return vec4((ink + 0.35) * exp(-s.a.y * s.a.y * 3) * smoothstep(1, 0.2, abs(s.a.x)) * s.a.z * s.b.w, 0)
})

// ---------------------------------------------------------------- the ship

// The smaller of two distances with a soft fold between them, k wide.
const smin = (a: number, b: number, k: number): number => {
  const h = max(k - abs(a - b), 0)
  return min(a, b) - h * h * (0.25 / k)
}

// Distance to an egg; `one` is one over its three radii.
const egg = (x: number, y: number, z: number, one: vec3): number => {
  const a = vec3(vec3(x, y, z) * one)
  const far = length(a)
  return far * (far - 1) / max(length(vec3(a * one)), 0.0001)
}

// Distance to the ship without its fins. x is to the right, y up, z forward.
const hullAt = (q: vec3): number => {
  const x = abs(q.x)
  const body = smin(egg(x, q.y, q.z - 0.1, vec3(9.52, 14.3, 1.087)), egg(x, q.y - 0.052, q.z - 0.16, vec3(16.1, 17.9, 3.33)), 0.05)
  // Swept wings, thinner towards the tip, a little gull shaped.
  const lift = q.y + 0.012 + x * (x * 0.09 - 0.1)
  const plan = max(max((x + q.z) * 0.707 - 0.297, x * -0.36 - q.z * 0.933 - 0.337), x - 0.98)
  const thick = abs(lift) - 0.02 + x * 0.014
  const wing = length(vec2(max(plan, 0), max(thick, 0))) + min(max(plan, thick), 0) - 0.004
  // Two engines with open ends.
  const ex = length(vec2(x - 0.17, q.y * 1.15 + 0.0046))
  const pod = max(ex - 0.066 + 0.1445 * sq(max(q.z + 0.1, 0)), abs(q.z + 0.3) - 0.33)
  const open = max(ex - 0.05, q.z + 0.56)
  return smin(smin(body, wing, 0.06), max(pod, -open), 0.03)
}

// Distance to the whole ship: its fins lean out.
const craftAt = (q: vec3): number => {
  const y = q.y - 0.12
  return min(hullAt(q), max(max(abs(abs(q.x) - 0.36 - y * 0.42) - 0.008, abs(y) - 0.13), abs(q.z + 0.42 + y * 0.8) - 0.13 + y * 0.4))
}

// Where the ends of the ship are on the screen, in heights: wing tips, nose, belly, tail, fins and engines, left and right in turn.
// `along` is the direction that is called level.
const craftEnd = (k: number, along: vec2, who: vec4, eye: vec4): vec2 => {
  const ends = [vec3(1, 0, -0.75), vec3(1, 0, -0.55), vec3(0.03, 0, 1.01), vec3(0, -0.065, 0.6), vec3(0, 0, -0.83), vec3(0.426, 0.256, -0.61), vec3(0.426, 0.256, -0.44), vec3(0.24, -0.07, -0.64)]
  const end = vec3(ends[floor(k / 2)]!)
  const at = onShip(vec3(end.x * (mod(k, 2) * 2 - 1), end.y, end.z), who, eye)
  const x = at.x * ratio()
  return vec2(x * along.x + at.y * along.y, at.y * along.x - x * along.y)
}

const craft = shapes({ count: 14, instances: 1, cover: 0.0855, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const who = game.at(vec2(4, 0))
  const eye = view()
  const wings = vec2(normalize(vec2(craftEnd(1, vec2(1, 0), who, eye) - craftEnd(0, vec2(1, 0), who, eye))))
  // The corners walk along the outline of these ends, from the left one to the right one, below and above in turn.
  const side = mod(v, 2) * 2 - 1
  let on = vec2(9, 0)
  let last = -9
  for (let k = 0; k < 16; k++) {
    const end = craftEnd(k, wings, who, eye)
    on = end.x < on.x ? end : on
    last = max(last, end.x)
  }
  const first = on.x
  for (let n = 0; n < 6; n++) {
    if (n + 1 > v / 2) {
      break
    }
    let next = on
    let steep = -9999999
    for (let k = 0; k < 16; k++) {
      const end = craftEnd(k, wings, who, eye)
      const go = vec2(end - on)
      const rise = go.y * side / max(go.x, 0.000001)
      if (go.x >= 0 && go.x + abs(go.y) > 0.00001 && rise > steep) {
        steep = rise
        next = end
      }
    }
    on = next
  }
  const rim = 3.5 / size.y
  const x = on.x + (on.x <= first ? -rim : on.x >= last ? rim : 0)
  const y = on.y + side * rim
  return { at: vec2((x * wings.x - y * wings.y) / ratio() * 2 - 1, (x * wings.y + y * wings.x) * 2 - 1), a: vec4(poseOf(who), 1 / (1 + length(who.zw) * 0.4)), b: vec4(clamp(who.x - eye.x, -9, 9), clamp(who.y - eye.y, -9, 9), eye.z, 0) }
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
  const from = vec3(vec3(-s.b.x, -s.b.y, -3) / bulk())
  const o = vec3(dot(from, right), dot(from, up), dot(from, ahead))
  const w = vec3(dot(d, right), dot(d, up), dot(d, ahead))
  // The march starts where the look enters the box around the ship. Its steps grow while it passes by; one that goes too far is taken back.
  const enter = vec3((vec3(vec3(0, 0.02, 0.085) - o) * sign(w) - vec3(1, 0.112, 0.975)) / max(abs(w), 0.0001))
  const start = clamp(max(max(enter.x, enter.y), enter.z), 0, 12)
  let t = start
  let gap = hullAt(vec3(o + w * t))
  let closest = gap
  let near = t
  let slope = -1
  let stride = gap * 0.92
  for (let i = 0; i < 18; i++) {
    if (gap < 0.0016 || t > start + 2.1) {
      break
    }
    const next = hullAt(vec3(o + w * (t + stride)))
    if (stride <= gap + abs(next)) {
      slope = clamp(slope + ((next - gap) / max(stride, 0.001) - slope) * 0.7, -1, 0.9)
      t = clamp(t + stride, 0, 12)
      gap = next
      if (gap < closest) {
        closest = gap
        near = t
      }
    } else {
      slope = -1
    }
    stride = clamp(gap * 1.84 / (1 - slope), 0, 2)
  }
  // The fins are thin, a march would creep along them. Each is what lies between four pairs of planes: where the look enters
  // the last pair and leaves the first one, or how closely it passes.
  const y = o.y - 0.12
  for (let i = 0; i < 2; i++) {
    const side = i * 2 - 1
    const go = vec4(side * w.x - w.y * 0.42, w.y, w.z + w.y * 1.2, w.z + w.y * 0.4)
    const pace = vec4(max(abs(go), 0.0001))
    const off = vec4(vec4(side * o.x - 0.36 - y * 0.42, y, o.z + 4.855 + y * 1.2, o.z - 4.015 + y * 0.4) * sign(go) / pace)
    const half = vec4(vec4(0.008, 0.13, 4.565, 4.565) / pace)
    const into = vec4(-half - off)
    const leave = vec4(half - off)
    const a = max(max(into.x, into.y), max(into.z, into.w))
    const b = min(min(leave.x, leave.y), min(leave.z, leave.w))
    const ga = dot(step(vec4(a, a, a, a), into), pace)
    const gb = dot(step(leave, vec4(b, b, b, b)), pace)
    const at = clamp(a < b ? a : (ga * a + gb * b) / max(ga + gb, 0.0001), 0, 12)
    const far = vec4(abs(off + at) * pace - vec4(0.008, 0.13, 4.565, 4.565))
    const miss = clamp(max(max(far.x, far.y), max(far.z, far.w)), 0, 9)
    if (miss < 0.0016 ? gap >= 0.0016 || at < near : gap >= 0.0016 && miss < closest) {
      closest = miss
      gap = miss
      near = at
    }
  }
  // One point of the screen, at that distance.
  const fine = near / res.y
  const cover = gap < 0.0016 ? 1 : smoothstep(0.0016 + fine, 0.0016, closest)
  if (cover <= 0) {
    return vec4(0, 0, 0, 0)
  }
  const q = vec3(o + w * near)
  const f0 = craftAt(vec3(q + vec3(fine, -fine, -fine)))
  const f1 = craftAt(vec3(q + vec3(-fine, -fine, fine)))
  const f2 = craftAt(vec3(q + vec3(-fine, fine, -fine)))
  const f3 = craftAt(vec3(q + vec3(fine, fine, fine)))
  const n = normalize(vec3(f0 - f1 - f2 + f3, f2 + f3 - f0 - f1, f1 + f3 - f0 - f2))
  const m = vec3(right * n.x + up * n.y + ahead * n.z)
  const r = vec3(d - m * (2 * dot(d, m)))
  const warm = hot()
  const cool = cold()
  const rim = sq(1 - clamp(-dot(d, m), 0, 1))
  const fresnel = min(0.2 + 0.8 * rim * rim, 0.55)
  // What the metal mirrors: the burning sky ahead, the dark one behind.
  const seen = vec2(vec2(r.xy / max(r.z, 0.25)) - hole())
  const front = vec3(warm * exp(-dot(seen, seen) * 12) * 1.4 + airOf(seen.x + hole().x, warm, deep()) * exp(-abs(seen.y + HOLE) * 9))
  const above = vec3(vec3(0.04, 0.055, 0.085) * (0.5 + 0.5 * r.y) + vec3(0.2, 0.25, 0.34) * smoothstep(0.6, 0.97, r.y))
  const mirror = vec3(mix(above, vec3(front * 1.6 + above * 0.3), smoothstep(-0.1, 0.25, r.z)))
  const x = abs(q.x)
  // Dark metal, fine seams, a thin line of light on each wing, black glass.
  const crack = min(min(abs(fract(q.z * 2.3 + x * 0.9) - 0.5) * 0.4, abs(q.z + 0.12 + x * 0.35)), min(abs(x - 0.36), abs(x - 0.62)))
  // On a plate seen from its edge, lines would be rows of dots.
  const seams = mix(1, smoothstep(0, 0.001 + fine, crack), smoothstep(0.12, 0.32, -dot(d, m)))
  const band = smoothstep(0.0055, 0.0025, abs(x + q.z * 0.2 - 0.76))
  const glass = smoothstep(0.004, -0.002, egg(x, q.y - 0.056, q.z - 0.19, vec3(19.2, 18.2, 4.26))) * step(0.04, q.y)
  const plates = 0.86 + 0.28 * noise(floor(q.z * 2.3 + x * 0.9 + 0.5), step(0.36, x) + step(0.62, x) * 2)
  let paint = vec3(mix(vec3(0.008, 0.009, 0.011), vec3(0.03, 0.033, 0.041) * plates, seams) * 0.8)
  paint = vec3(mix(paint, vec3(0.003, 0.004, 0.006), glass))
  const key = max(dot(m, normalize(vec3(0.42, 0.4, 0.8))), 0)
  const top = max(dot(m, normalize(vec3(-0.45, 0.8, -0.4))), 0)
  const shine = pow(max(dot(r, normalize(vec3(0.3, 0.55, 0.78))), 0.0001), 26)
  const flame = exp(-length(vec2(x - 0.17, q.y)) * 9) * exp(-max(q.z + 0.4, 0) * 8)
  // Almost black, so that it stands out against the bright water; only its edges catch the light of the disc.
  const sheen = vec3(mirror * fresnel * 0.6)
  const lead = (x - 0.08 + q.z - 0.34) * 0.707
  const lit = smoothstep(-0.02, -0.004, lead) * smoothstep(0.12, 0.2, x) * step(abs(q.y + 0.012 - x * 0.1), 0.06) * smoothstep(0.05, 0.2, abs(w.y))
  let color = vec3(paint * (warm * key * 1.2 + vec3(0.2, 0.25, 0.34) * (0.5 + 0.5 * m.y) + vec3(0.6, 0.68, 0.84) * top * 1.2 + cool * flame * 1.6))
  color = vec3(color + sheen * (0.2 * (1 + glass * 2) / (1 + dot(sheen, vec3(0.3, 0.5, 0.2)))) + vec3(warm + 0.25) * ((lit * 0.24 + band * 0.12) * s.a.w + shine * 0.05))
  // Burning engines.
  const hollow = length(vec2(x - 0.17, (q.y + 0.004) * 1.15))
  const inner = smoothstep(0.056, 0.046, hollow) * step(q.z, -0.5)
  color = vec3(mix(color, vec3((cool * 0.8 + 1.28 * exp(-hollow * hollow * 1500)) * (0.4 + 0.6 * s.a.w)), inner))
  const hurt = game.at(vec2(1, 0)).y
  color = vec3(mix(color, vec3(vec3(1, 0.05, 0.03) * (dot(color, vec3(0.3, 0.5, 0.2)) * 1.4 + (1 - seams) * 0.8 + rim * (1 - clamp(-dot(d, m), 0, 1)) * 0.7 + 0.03)), hurt * (1 - inner)))
  return vec4(color * cover, cover)
})

// The exhaust of the two engines, in front of the ship: a thin hot jet in a soft wide one.
const jets = shapes({ count: 4, instances: 4, cover: 0.1075, draw: 'strip', into: stage, blend: 'add' }, (v, i) => {
  const side = mod(v, 2) * 2 - 1
  const end = floor(v / 2)
  const eye = view()
  const who = game.at(vec2(4, 0))
  const soft = step(1.5, i)
  const hand = mod(i, 2) * 2 - 1
  const from = onShip(vec3(hand * 0.17, 0, -0.62), who, eye)
  const tail = onShip(vec3(hand * 0.17, 0, -1.5 - game.at(vec2(1, 0)).z * 0.5 - 0.03 * sin(time * 3 + hand)), who, eye)
  const run = vec2((tail.x - from.x) * ratio(), tail.y - from.y)
  const reach = max(length(run), 0.00001)
  const unit = vec2(run / reach)
  const wide = mix(0.028, 0.0925, soft) * bulk()
  // It starts a little before the nozzle, so that its near end is round.
  const seat = vec2(mix(from, tail, end) - vec2(unit.x / ratio(), unit.y) * (1 - end) * wide)
  return { at: vec2((seat.x - unit.y * side * wide / ratio()) * 2 - 1, (seat.y + unit.x * side * wide) * 2 - 1), a: vec4(side, mix(-1, reach / wide, end), end, mix(1, 0.3, soft) / (1 + length(who.zw) * 1.6)), b: vec4(cold(), 0) }
}, s => {
  const r = s.a.x * s.a.x + sq(min(s.a.y, 0))
  return vec4((s.b.rgb * exp(-r * 4) + exp(-r * 22)) * max(1 - r, 0) * (1 - s.a.z) * exp(-max(s.a.y, 0) * 0.9) * s.a.w * 0.9, 0)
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

// Score to the right of the message box: points, combo, best and level. The bar of the combo empties in its last three seconds.
const hud = shapes({ count: 4, instances: 1, cover: 0.044, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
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
  const bar = smoothstep(soft, -soft, max(abs(y - 1.36) - 0.028, abs(x) - 1.42)) * (0.16 + 0.84 * step(x, now.y * 0.284 * min(now.z / 3, 1) - 1.42))
  const halo = exp(-max(big - 0.05, 0) * 15) * 0.3 * (1 + game.at(vec2(1, 0)).w) * smoothstep(-0.2, 0.05, y) * smoothstep(1.2, 0.95, y) * smoothstep(1.48, 1.3, abs(x))
  const plate = smoothstep(1.2, 0.1, length(vec2(x / 2.1, (y - 0.3) / 1.4)))
  const ink = vec3(vec3(mix(vec3(1, 1, 1), cool, 0.12)) * lit * 0.95 + cool * halo + vec3(0.5, 0.56, 0.66) * thin * 0.75 + cool * (high * 0.9 + bar * 0.8))
  const solid = clamp(lit + thin + high + bar, 0, 1)
  return vec4(ink * (0.55 + 0.45 * solid), max(plate * 0.45, solid))
})

// ---------------------------------------------------------------- the picture

// The picture at a quarter of its size, for what glows and for the guard. Light is kept times its own strength, so that
// the brightest points give a blurred patch its colour; w is how much of it glows.
const spark = buffer({ scale: 0.25, float: 16, filter: 'mipmap' }, p => {
  const o = vec2(0.25 / res)
  const all = vec3((stage.sample(vec2(p.uv - o)).rgb + stage.sample(vec2(p.uv + o)).rgb + stage.sample(vec2(p.uv.x + o.x, p.uv.y - o.y)).rgb + stage.sample(vec2(p.uv.x - o.x, p.uv.y + o.y)).rgb) * 0.25)
  const top = max(all.x, max(all.y, all.z))
  return vec4(all * top, top * smoothstep(0.55, 1.7, top))
})

// Light spreads: ever wider and fainter.
const bloom = buffer({ scale: 0.25, float: 16 }, p => {
  let sum = vec3(0, 0, 0)
  for (let k = 0; k < 6; k++) {
    const w = pow(2, k) / size.y * 3.4
    const o = vec2(w / ratio(), w)
    const c = vec4(spark.sample(vec2(p.uv + o), k) + spark.sample(vec2(p.uv - o), k) + spark.sample(vec2(p.uv.x + o.x, p.uv.y - o.y), k) + spark.sample(vec2(p.uv.x - o.x, p.uv.y + o.y), k))
    sum = vec3(sum + c.rgb * (c.w / max(max(c.x, max(c.y, c.z)), 0.0001) / (1.35 + k * 0.35)))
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

// The finished picture, as light, for what the stage shows at a spot.
const film = (uv: vec2, bare: vec3): vec3 => {
  const rim = length(vec2((uv - 0.5) * vec2(1, 0.8)))
  const hurt = game.at(vec2(1, 0)).y * 0.25 * smoothstep(0.3, 0.8, rim * 1.2)
  const color = vec3((bare + bloom.sample(uv).rgb + vec3(hurt, hurt * 0.03, hurt * 0.03)) * (quiet(uv) * (1.12 - rim * rim * 0.9)))
  return vec3(clamp(color * (color * 2.51 + 0.03) / (color * (color * 2.43 + 0.59) + 0.14), 0, 1))
}

// The same from the small picture.
const dim = (uv: vec2): vec3 => {
  const c = spark.sample(uv).rgb
  return film(uv, vec3(c / sqrt(max(max(c.x, max(c.y, c.z)), 0.000001))))
}

// ---------------------------------------------------------------- the guard against flashing

// How often each point swings between light and dark: x its last extreme, y direction and the swings of the last
// three half seconds (one digit each, and a thousand in the odd ones), z whether that is too often. Where a large
// patch does, w says how firmly the picture is held.
const guard: Buffer = buffer({ scale: 0.125, float: 16, filter: 'mipmap' }, p => {
  const old = guard.at(p.cell)
  const v = dot(dim(p.uv), vec3(0.32, 0.55, 0.22))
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
  // In a large window whatever moves crosses more points at once, so the guard acts earlier, and earlier still while the
  // mouse is shaken.
  const wide = clamp(size.x * size.y / 2100000, 1, 2)
  const wild = view().w
  const want = smoothstep(0.05 / wide, 0.1 / wide, guard.sample(p.uv, 5.2).z) * smoothstep(0, 0.15, here)
  // The score always stays clear.
  const from = composer.z > 0.1 ? composer.z : 0.8
  const tall = max(min(0.05, (1 - from) * ratio() * 0.24), 0.01)
  const score = max(abs(p.uv.x - (from + 1) * 0.5) * ratio() / 1.6, abs(p.uv.y - max((composer.y + composer.w) * 0.5, 0.075) - tall * 0.3) / 1.3) / tall
  return vec4(swings ? v : way > 0 ? max(old.x, v) : min(old.x, v), (swings ? -way : way) * (1 + next + odd * 1000), smoothstep(6.5, 7.75, count + (wide - 1) * mix(1.32, 2.52, wild)), mix(old.w, want, 1 - exp(-dt * (want > old.w ? 60 : 3.5))) * smoothstep(1, 1.35, score))
})

// The light of every point over the last moments, as in a long exposure, and how far it is from the present one (w).
const calm: Buffer = buffer({ scale: 0.25, float: 16 }, p => {
  const now = dim(p.uv)
  const slow = vec3(mix(calm.sample(p.uv).rgb, now, 1 - exp(-dt * 4)))
  const far = vec3(abs(slow - now))
  return vec4(slow, smoothstep(0.02, 0.08, max(far.x, max(far.y, far.z))))
})

export default shader({
  fps: 60,
  passes: [game, bend, font, gas, waves, dust, stage, stars, sky, disc, rocks, fold, sea, paths, things, lights, craft, jets, hud, spark, bloom, guard, calm, picture(p => {
    const light = film(p.uv, stage.sample(p.uv).rgb)
    // Where a large patch flashes too often, what moves is smeared for a moment, as in a long exposure. What stands still does not change.
    const usual = calm.sample(p.uv)
    const c = vec3(pow(vec3(clamp(mix(light, usual.rgb, vec3(usual.www * guard.sample(p.uv).w)), 0.000001, 1)), vec3(0.4545, 0.4545, 0.4545)))
    // A little grain, against bands.
    return vec4(vec3(clamp(c + (fract(52.9829 * fract(p.pixel.x * 0.06711 + p.pixel.y * 0.00584)) - 0.5) * 0.008, 0, 1)), 1)
  })],
})

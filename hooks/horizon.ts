import { type Buffer, abs, atan, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, max, min, mix, mod, normalize, picture, pointers, pow, shader, shapes, sin, size, smoothstep, sqrt, step, table, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Horizon: 16 things fly at you (0-8 orbs, 9-11 gates, 12-15 mines).
const ratio = (): number => {
  return size.x / size.y
}

const noise = (a: number, b: number): number => {
  return fract(sin(a * 127.1 + b * 311.7) * 43758.5453)
}

const pal = (tone: number): vec3 => {
  const soft = vec3(vec3(0.56, 0.42, 0.76) + vec3(0.44, 0.38, 0.24) * cos(6.2832 * (vec3(tone, tone, tone) + vec3(0, 0.45, 0.2))))
  const grey = dot(soft, vec3(0.3, 0.5, 0.2))
  return vec3(clamp(grey + (soft - grey) * 1.9, 0, 1.15))
}

const middle = (): vec2 => {
  return vec2(composer.z > 0.1 ? (composer.x + composer.z) * 0.5 : 0.56, 0.52)
}

// How hard it has become: 0 at the start, towards 1 as the score grows.
const hard = (): number => {
  const points = game.at(vec2(0, 0)).x
  return points / (points + 260)
}

// From the world to the screen: the view follows the ship and leans in a turn.
const project = (x: number, y: number, z: number, who: vec4): vec2 => {
  const deep = max(z, 0.05)
  const a = (x - who.x) / deep
  const b = (y - who.y) / deep
  const roll = who.z
  const c = middle()
  return vec2(c.x + (a * cos(roll) - b * sin(roll)) / ratio(), c.y + a * sin(roll) + b * cos(roll))
}

// 0: the ship, place xy and speed zw (always at distance 3).
// 1: the view, place xy and lean z, w how much the ship is shaken. It moves slowly, so the world doesn't tremble with the mouse.
const ship: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, p => {
  const old = ship.at(vec2(0, 0))
  const eye = ship.at(vec2(1, 0))
  if (p.cell.x > 0.5) {
    const slow = 1 - exp(-dt * 0.5)
    return vec4(mix(eye.x, old.x * 0.18, slow), mix(eye.y, old.y * 0.15, slow), mix(eye.z, clamp((old.x - eye.x) * 0.012, -0.05, 0.05), slow), eye.w * exp(-dt * 1.2) + length(old.zw) * dt)
  }
  const c = middle()
  let goal = vec2(sin(time * 0.5) * 2.2, 0.2 + cos(time * 0.37) * 0.7)
  for (const q of pointers) {
    if (q.gone <= 0) {
      goal = vec2(eye.x + (q.where.x - c.x) * ratio() * 3, eye.y + (q.where.y - c.y) * 3)
    }
  }
  goal = vec2(clamp(goal.x, -4, 4), clamp(goal.y, -1.9, 2))
  // Quick controls: the ship reaches the mouse in under a tenth of a second.
  const next = vec2(mix(old.xy, goal, 1 - exp(-dt * 18)))
  const speed = vec2((next - old.xy) / max(dt, 0.004))
  return vec4(next, vec2(mix(old.zw, speed, 1 - exp(-dt * 6))))
})

// Row 0: x, y, z, seed. Row 1: the last event (where on the screen, how long ago, which).
// Events: 1 orb, 2 gate, 3 mine hit, 4 mine shot down.
const items: Buffer = buffer({ size: [16, 2], float: 32, filter: 'nearest' }, p => {
  const i = p.cell.x
  const me = items.at(vec2(i, 0))
  const last = items.at(vec2(i, 1))
  const who = ship.at(vec2(0, 0))
  const eye = ship.at(vec2(1, 0))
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
  if (p.cell.y > 0.5) {
    if (taken > 0.5) {
      return vec4(seen, 0, hit > 0.5 ? 1 + gate + mine * 2 : 4)
    }
    return vec4(last.xy, min(last.z + max(dt, 0.001), 9), last.w)
  }
  if (me.w < 0.5 || z < 0.7 || taken * (1 - gate) > 0.5) {
    const seed = mod(me.w, 900) + 1
    const start = me.w < 0.5 ? 14 + i * 5 : 62 + noise(i + 5, seed) * 14
    return vec4((noise(i + 1, seed) * 2 - 1) * (4 - gate * 0.6), -1.5 + 3.3 * noise(i + 31, seed * 1.7), start, seed)
  }
  const chase = mine * hard() * step(5, z) * step(z, 34) * dt * 0.55
  const pull = chase + (1 - mine) * (1 - gate) * step(z, 15) * step(gap, 2.2) * (1 - exp(-dt * 2.5))
  return vec4(me.x + away.x * pull, me.y + away.y * pull, z, me.w)
})

// 0: points, combo, combo time, best. 1: hue, hurt, turbo, joy.
// 2: the last shot (xy, age, on). 3: distance, speed.
const game: Buffer = buffer({ size: [4, 1], float: 32, filter: 'nearest' }, p => {
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  const shot = game.at(vec2(2, 0))
  const run = game.at(vec2(3, 0))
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
    const e = items.at(vec2(i, 1))
    if (e.z <= 0 && e.w > 0.5) {
      if (e.w < 2.5) {
        combo = min(combo + 1, 10)
        points += (1 + floor(combo / 3)) * (e.w > 1.5 ? 5 : 1)
        left = 6
        joy = 1
        rush = e.w > 1.5 ? 1 : 0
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
    const hue = mix(mood.x, floor(points / 50) * 0.17, 1 - exp(-dt * 0.9))
    return vec4(hue, max(hurt, mood.y * exp(-dt * 2.2)), max(rush, mood.z * exp(-dt * 0.9)), max(joy, mood.w * exp(-dt * 4)))
  }
  if (p.cell.x < 2.5) {
    let next = vec4(shot.x, shot.y, min(shot.z + max(dt, 0.001), 9), shot.w)
    for (const q of pointers) {
      if (q.down > 0.5 && q.age <= 0 && shot.z > 0.6) {
        next = vec4(q.where.x, q.where.y, 0, 1)
      }
    }
    return next
  }
  const want = (8 + now.y * 0.2 + mood.z * 3 + hard() * 10) * (1 - mood.y * 0.6)
  const speed = mix(run.y, want, 1 - exp(-dt * 3))
  return vec4(mod(run.x + speed * dt, 10240), speed, 0, 0)
})

// The disc of gas: its color where a ray crosses it, and how much light it lets through.
const disc = (spot: vec3, hue: number): vec4 => {
  const wide = length(spot)
  const body = smoothstep(2.3, 3, wide) * smoothstep(12.5, 5, wide)
  const angle = atan(spot.z, spot.x)
  const swirl = angle * 3 + 23 / sqrt(max(wide, 0.5)) - time * 0.9
  const rings = 0.55 + 0.28 * sin(wide * 4.6 + sin(swirl) * 1.4) + 0.16 * sin(wide * 9.5 - sin(swirl * 2 + 1) * 1.2)
  const push = 1 + 0.62 * spot.x / max(wide, 0.5)
  const heat = smoothstep(9, 2.6, wide)
  const ink = vec3(mix(pal(hue + 0.02 + heat * 0.12), vec3(1, 0.86, 0.62), heat * heat * 0.85))
  return vec4(vec3(ink * body * rings * (0.7 + 0.3 * sin(swirl)) * push * push * (0.5 + heat * 1.9)), 1 - body * 0.55)
}

// A real black hole: each ray of light is bent step by step.
const sky = buffer({ scale: 0.42, float: 16 }, p => {
  const who = ship.at(vec2(1, 0))
  const hue = game.at(vec2(1, 0)).x
  const c = middle()
  const roll = who.z
  const sx = (p.uv.x - c.x) * ratio()
  const sy = p.uv.y - c.y
  const ax = sx * cos(roll) + sy * sin(roll)
  const ay = sy * cos(roll) - sx * sin(roll) - 0.2
  // The disc is tilted, for depth.
  const dx0 = ax * 0.966 + ay * 0.259
  const dy0 = ay * 0.966 - ax * 0.259
  let dir = vec3(normalize(vec3(dx0 - who.x * 0.004, dy0 - 0.104, 1)))
  let at = vec3(who.x * 0.12, 2.3 + who.y * 0.24, -22)
  const skip = max(-dot(at, dir) - 13, 0)
  at = vec3(at + dir * skip)
  const spin0 = vec3(at.y * dir.z - at.z * dir.y, at.z * dir.x - at.x * dir.z, at.x * dir.y - at.y * dir.x)
  const twist = dot(spin0, spin0)
  let one = vec3(0, 0, 0)
  let two = vec3(0, 0, 0)
  let seen = 0
  let gone = 0
  for (let i = 0; i < 26; i++) {
    const far = max(length(at), 0.3)
    if (far < 1) {
      gone = 1
      break
    }
    if (far > 14 && dot(at, dir) > 0) {
      break
    }
    const h = far * 0.21
    const old = vec3(at)
    dir = vec3(dir - at * (1.5 * twist / pow(far, 5) * smoothstep(13, 8, far)) * h)
    at = vec3(at + dir * h)
    if (old.y * at.y < 0) {
      const spot = vec3(mix(old, at, old.y / (old.y - at.y)))
      if (seen < 0.5) {
        one = vec3(spot)
      } else if (seen < 1.5) {
        two = vec3(spot)
      }
      seen += 1
    }
  }
  const front = disc(one, hue)
  const rear = disc(two, hue)
  const light = vec3(front.rgb + rear.rgb * front.a)
  const open = front.a * rear.a
  // Nebula and stars, seen along the bent ray.
  const q = vec2(dir.x * 3.2 + who.x * 0.01, dir.y * 3.2)
  let nx = q.x
  let ny = q.y
  for (let i = 1; i < 5; i++) {
    nx += 0.6 / i * cos(i * 1.8 * ny + time * 0.05 + i * 1.7)
    ny += 0.55 / i * sin(i * 1.6 * nx - time * 0.04 + i * 2.3)
  }
  const f = 0.5 + 0.5 * sin(nx * 1.5 + ny * 1.1)
  const g = 0.5 + 0.5 * sin(nx * 0.8 - ny * 1.9 + 1.3)
  const cloud = vec3(vec3(0.012, 0.01, 0.045) + pal(0.6 + hue + f * 0.2) * smoothstep(0.35, 1, f) * 0.26 + pal(0.86 + hue + g * 0.15) * smoothstep(0.55, 1, g) * 0.2)
  return vec4(vec3(light + cloud * open * (1 - gone)), 1)
})

const glow = buffer({ float: 16 })
const hull = buffer({})

const LOW = -2.7

const land = (x: number, w: number): number => {
  const side = smoothstep(4.5, 15, abs(x))
  const a = sin(x * 0.55 + sin(w * 0.0874369) * 2) + sin(w * 0.2500389 + x * 0.21)
  const b = sin(x * 1.3 - w * 0.4249 + 1.7) * 0.5
  return LOW + side * (2.6 + a * 1.1 + b * 0.5) + 0.07 * sin(x * 1.7 + w * 0.5997)
}

// Neon canyon: lines across.
const rows = shapes({ count: 82, instances: 22, cover: 0.4, draw: 'strip', into: glow, blend: 'add', clear: true }, (v, i) => {
  const who = ship.at(vec2(1, 0))
  const run = game.at(vec2(3, 0))
  const mood = game.at(vec2(1, 0))
  const road = run.x * 0.4
  const column = floor(v / 2)
  const side = (v - column * 2) * 2 - 1
  const x = (column - 20) * 1.2
  const w = (floor(road / 4) + i + 1) * 4
  const z = max(w - road, 0.2)
  const y = land(x, w)
  const one = project(x, y, z, who)
  const two = project(x + 0.6, land(x + 0.6, w), z, who)
  const run2 = vec2((two.x - one.x) * ratio(), two.y - one.y)
  const flat2 = vec2(run2 / max(length(run2), 0.00001))
  const wide = 0.0022 + 0.012 / (z + 2)
  const spotAt = vec2((one.x - flat2.y * side * wide / ratio()) * 2 - 1, (one.y + flat2.x * side * wide) * 2 - 1)
  const mist = smoothstep(88, 30, z) * smoothstep(0.4, 3, z)
  const wave = pow(0.5 + 0.5 * sin(w * 0.12 - time * 1.5), 10)
  const hot = pal(mood.x + 0.42 + clamp((y - LOW) * 0.075, 0, 0.5))
  const tint = vec4(hot * mist * (0.2 + wave * 0.05), side)
  const more = vec4(0, 0, 0, 0)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const e = abs(s.a.w)
  const lum = exp(-e * e * 9)
  return vec4(s.a.rgb * lum, lum)
})

// Canyon: lines along.
const cols = shapes({ count: 88, instances: 25, cover: 0.4, draw: 'strip', into: glow, blend: 'add' }, (v, i) => {
  const who = ship.at(vec2(1, 0))
  const run = game.at(vec2(3, 0))
  const mood = game.at(vec2(1, 0))
  const road = run.x * 0.4
  const row = floor(v / 2)
  const side = (v - row * 2) * 2 - 1
  const x = (i - 12) * 2
  const w = row < 0.5 ? road + 0.7 : (floor(road / 2) + row + 1) * 2
  const z = max(w - road, 0.7)
  const y = land(x, w)
  const one = project(x, y, z, who)
  const two = project(x, land(x, w + 0.5), z + 0.5, who)
  const run2 = vec2((two.x - one.x) * ratio(), two.y - one.y)
  const flat2 = vec2(run2 / max(length(run2), 0.00001))
  const wide = 0.0018 + 0.01 / (z + 2)
  const spotAt = vec2((one.x - flat2.y * side * wide / ratio()) * 2 - 1, (one.y + flat2.x * side * wide) * 2 - 1)
  const mist = smoothstep(88, 30, z)
  const hot = pal(mood.x + 0.42 + clamp((y - LOW) * 0.075, 0, 0.5))
  const tint = vec4(hot * mist * (0.31 + 0.45 * smoothstep(LOW + 0.6, LOW + 3, y)), side)
  const more = vec4(0, 0, 0, 0)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const e = abs(s.a.w)
  const lum = exp(-e * e * 9)
  return vec4(s.a.rgb * lum, lum)
})

// Far stars: sharp fixed points that breathe slowly.
const stars = shapes({ count: 4, instances: 260, cover: 0.05, draw: 'strip', into: glow, blend: 'add' }, (v, i) => {
  const who = ship.at(vec2(1, 0))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const mid = project((noise(i, 11) * 2 - 1) * 110, noise(i, 17) * 62 + 2, 100, who)
  const big = 0.0016 + 0.0026 * pow(noise(i, 23), 4)
  const spotAt = vec2((mid.x + cx * big / ratio()) * 2 - 1, (mid.y + cy * big) * 2 - 1)
  const tint = vec4(cx, cy, 0.5 + 0.25 * sin(time * 0.8 + i), 0)
  const more = vec4(mix(pal(noise(i, 29)), vec3(1, 1, 1), 0.7), 1)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const d = length(s.a.xy)
  return vec4(s.b.rgb * smoothstep(1, 0.35, d) * s.a.z, 1)
})

// Stars that rush past you: the turbo stretches them.
const streaks = shapes({ count: 4, instances: 170, cover: 0.2, draw: 'strip', into: glow, blend: 'add' }, (v, i) => {
  const who = ship.at(vec2(1, 0))
  const run = game.at(vec2(3, 0))
  const mood = game.at(vec2(1, 0))
  const angle = noise(i, 3) * 6.2832
  const reach = 2.5 + noise(i, 8) * 15
  const z = mod(noise(i, 5) * 64 - run.x * 1.2, 64) + 1
  const end = floor(v / 2)
  const side = mod(v, 2) * 2 - 1
  const x = cos(angle) * reach
  const y = max(sin(angle) * reach, LOW + 0.5)
  const near = project(x, y, z, who)
  const back = project(x, y, z + 0.3 + run.y * 0.045 + mood.z * 5, who)
  const line = vec2((back.x - near.x) * ratio(), back.y - near.y)
  const unit = vec2(line / max(length(line), 0.00001))
  const wide = 0.0008 + 0.004 / (z + 1)
  const from = vec2(mix(near, back, end))
  const spotAt = vec2((from.x - unit.y * side * wide / ratio()) * 2 - 1, (from.y + unit.x * side * wide) * 2 - 1)
  const mist = smoothstep(62, 25, z) * smoothstep(1, 4, z)
  const tint = vec4(mix(pal(mood.x + noise(i, 2) * 0.5), vec3(1, 1, 1), 0.45) * mist * (0.3 + mood.z * 0.2) * (1 - end * 0.85), side)
  const more = vec4(0, 0, 0, 0)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const e = abs(s.a.w)
  const lum = 1 - e * e
  return vec4(s.a.rgb * lum, lum)
})

// Orbs, gates and mines.
const things = shapes({ count: 4, instances: 16, cover: 1, draw: 'strip', into: glow, blend: 'add' }, (v, i) => {
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const who = ship.at(vec2(1, 0))
  const me = items.at(vec2(i, 0))
  const mine = step(11.5, i)
  const gate = step(8.5, i) - mine
  const z = max(me.z, 0.7)
  const big = 0.62 + gate * 1.5 + mine * 0.45
  const mid = project(me.x, me.y, z, who)
  const spotAt = vec2((mid.x + cx * big / z / ratio()) * 2 - 1, (mid.y + cy * big / z) * 2 - 1)
  const hue = game.at(vec2(1, 0)).x
  const tint = vec4(cx, cy, gate + mine * 2, i)
  const mist = smoothstep(70, 38, z) * smoothstep(2.6, 10, z)
  const more = vec4(mix(mix(pal(0.5 + hue + noise(i, me.w) * 0.4), pal(0.12 + hue + noise(i, me.w) * 0.2), gate), vec3(1, 0.1, 0.16), mine), mist)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const d = length(s.a.xy)
  const fade = smoothstep(1, 0.86, d)
  const turned = atan(s.a.y, s.a.x)
  let lum = 0
  let white = 0
  if (s.a.z < 0.5) {
    // An orb of energy with a turning ring.
    const spin = time * 0.3 + s.a.w
    const lean = length(vec2(s.a.x * cos(spin) + s.a.y * sin(spin), (s.a.y * cos(spin) - s.a.x * sin(spin)) * 2.8))
    lum = exp(-d * 5.5) * 1.1 + exp(-pow(abs(lean - 0.72) * 24, 2)) * 0.9
    white = exp(-d * d * 42) * 0.9
  } else if (s.a.z < 1.5) {
    // A gate: double hexagon, turning dashes, a veil in the middle.
    const part = mod(turned + time * 0.1, 1.0472) - 0.5236
    const hex = d * cos(part)
    lum = exp(-pow(abs(hex - 0.74) * 48, 2)) * 1.1 + exp(-abs(hex - 0.74) * 18) * 0.45 + exp(-pow(abs(hex - 0.6) * 60, 2)) * 0.35
    lum += step(hex, 0.74) * 0.07
    white = exp(-pow(abs(hex - 0.74) * 60, 2)) * 0.8
  } else {
    // A mine: a crystal with straight spikes and a pulsing core.
    const part = abs(fract((turned + time * 0.3) * 1.27324) - 0.5) * 2
    const edge = 0.26 + 0.6 * pow(part, 2.4)
    const inside = smoothstep(0.012, -0.012, d - edge)
    lum = inside * (0.35 + 0.35 * part) + exp(-pow(abs(d - edge) * 40, 2)) * 1.1 + exp(-d * 4) * 0.5
    white = exp(-d * d * 60) * (0.9 + 0.2 * sin(time * 2))
  }
  return vec4((s.b.rgb * lum + white) * fade * s.b.w, 1)
})

// Lasers (0-1) and engine trails (2-3).
const beams = shapes({ count: 4, instances: 4, cover: 0.1, draw: 'strip', into: glow, blend: 'add' }, (v, i) => {
  const who = ship.at(vec2(0, 0))
  const eye = ship.at(vec2(1, 0))
  const shot = game.at(vec2(2, 0))
  const mood = game.at(vec2(1, 0))
  const laser = step(i, 1.5)
  const end = floor(v / 2)
  const side = mod(v, 2) * 2 - 1
  const hand = mod(i, 2) * 2 - 1
  const bank = clamp(who.z * 0.09, -0.8, 0.8)
  const px = hand * (0.13 + laser * 0.2)
  const from = project(who.x + px * cos(bank), who.y - px * sin(bank), 2.75, eye)
  const tail = project(who.x + px * cos(bank) - who.z * 0.05, who.y - px * sin(bank) - who.w * 0.05 - 0.2, 1.95 - mood.z * 0.4, eye)
  const goal = vec2(mix(tail, shot.xy, laser))
  const line = vec2((goal.x - from.x) * ratio(), goal.y - from.y)
  const unit = vec2(line / max(length(line), 0.00001))
  const wide = mix(0.034 * (1 - end * 0.75), 0.007 * (1 - end * 0.6), laser)
  const seat = vec2(mix(from, goal, end))
  const spotAt = vec2((seat.x - unit.y * side * wide / ratio()) * 2 - 1, (seat.y + unit.x * side * wide) * 2 - 1)
  const power = mix(0.75 * (1 - end) * (1 - 0.8 * smoothstep(6, 12, eye.w)), shot.w * smoothstep(0.22, 0.05, shot.z) * 0.75, laser)
  const tint = vec4(mix(pal(mood.x + 0.4), vec3(1, 0.35, 0.75), laser) * power, side)
  const more = vec4(power, 0, 0, 0)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const e = abs(s.a.w)
  return vec4(s.a.rgb * exp(-e * e * 5) * (1 - e) * 1.5 + s.b.x * exp(-e * e * 40) * 0.8, 1)
})

// Blasts: 12 shards each.
const sparks = shapes({ count: 4, instances: 208, cover: 0.5, draw: 'strip', into: glow, blend: 'add' }, (v, i) => {
  const which = floor(i / 13)
  const n = i - which * 13
  const e = items.at(vec2(which, 1))
  const me = items.at(vec2(which, 0))
  const life = clamp(e.z / 0.8, 0, 1)
  const alive = step(0.5, e.w) * (1 - life)
  const turned = n * 0.5236 + noise(n, me.w) * 0.5
  const wave = step(11.5, n)
  const run = (0.1 + 0.24 * noise(n + 3, me.w)) * (1 - exp(-e.z * 4)) * (1 - wave)
  const len = mix(0.045 * alive, 0.05 + 0.34 * (1 - exp(-e.z * 4)), wave)
  const thin = mix(0.006, len, wave)
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const ox = cos(turned) * (run + cx * len) - sin(turned) * cy * thin
  const oy = sin(turned) * (run + cx * len) + cos(turned) * cy * thin
  const spotAt = vec2((e.x + ox / ratio()) * 2 - 1, (e.y + oy) * 2 - 1)
  const hue = game.at(vec2(1, 0)).x
  const hot = vec3(e.w > 2.5 ? vec3(1, 0.32, 0.18) : pal(n * 0.06 + hue + 0.4))
  const tint = vec4(cx, cy, alive, wave)
  const more = vec4(hot, 1)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const d = length(s.a.xy)
  const ring = exp(-pow(abs(d - 0.85) * 16, 2)) * s.a.z * 0.28
  const shard = exp(-dot(s.a.xy, s.a.xy) * 3) * s.a.z * 0.9
  return vec4(s.b.rgb * mix(shard, ring, s.a.w) * smoothstep(1.4, 0.9, d), 1)
})

// The fighter: 10 faces, from the farthest to the nearest.
const MESH = table([
  [0, 0, 1.25], [-1, -0.1, -0.6], [0, -0.14, -0.5],
  [0, 0, 1.25], [0, -0.14, -0.5], [1, -0.1, -0.6],
  [0, 0, 1.25], [0, 0.2, -0.35], [-1, -0.1, -0.6],
  [0, 0, 1.25], [1, -0.1, -0.6], [0, 0.2, -0.35],
  [0, 0.09, 0.62], [0, 0.32, -0.12], [-0.17, 0.1, -0.2],
  [0, 0.09, 0.62], [0.17, 0.1, -0.2], [0, 0.32, -0.12],
  [-1, -0.1, -0.6], [0, 0.2, -0.35], [0, -0.14, -0.5],
  [1, -0.1, -0.6], [0, -0.14, -0.5], [0, 0.2, -0.35],
  [-0.42, 0.05, -0.1], [-0.66, 0.46, -0.8], [-0.52, 0, -0.6],
  [0.42, 0.05, -0.1], [0.52, 0, -0.6], [0.66, 0.46, -0.8],
])

const pose = (index: number, who: vec4): vec3 => {
  const m = MESH.at(index)
  const bank = clamp(who.z * 0.09, -0.8, 0.8)
  const nose = clamp(who.w * 0.07, -0.4, 0.4) - 0.4
  const yaw = clamp(who.z * 0.04, -0.4, 0.4)
  const x1 = m.x * cos(bank) + m.y * sin(bank)
  const y1 = m.y * cos(bank) - m.x * sin(bank)
  const y2 = y1 * cos(nose) + m.z * sin(nose)
  const z2 = m.z * cos(nose) - y1 * sin(nose)
  return vec3(vec3(x1 * cos(yaw) + z2 * sin(yaw), y2, z2 * cos(yaw) - x1 * sin(yaw)) * 0.36)
}

const craft = shapes({ count: 30, instances: 1, cover: 0.1, draw: 'triangles', into: hull, blend: 'over', clear: true }, (v, i) => {
  const who = ship.at(vec2(0, 0))
  const eye = ship.at(vec2(1, 0))
  const base = floor(v / 3) * 3
  const corner = v - base
  const a = pose(base, who)
  const b = pose(base + 1, who)
  const c = pose(base + 2, who)
  const m = pose(v, who)
  const e1 = vec3(b - a)
  const e2 = vec3(c - a)
  const n = normalize(vec3(e1.y * e2.z - e1.z * e2.y, e1.z * e2.x - e1.x * e2.z, e1.x * e2.y - e1.y * e2.x))
  const face = vec3(n.z > 0 ? vec3(n * -1) : n)
  const seen = project(who.x + m.x, who.y + m.y, 3 + m.z, eye)
  const spotAt = vec2(seen * 2 - 1)
  const glass = step(11.5, base) * step(base, 17.5)
  const tint = vec4(face, glass)
  const more = vec4(step(corner, 0.5), step(0.5, corner) * step(corner, 1.5), step(1.5, corner), step(17.5, base))
  return { at: spotAt, a: tint, b: more }
}, s => {
  const mood = game.at(vec2(1, 0))
  const steady = 1
  const n = normalize(vec3(s.a.xyz))
  const lit = max(dot(n, normalize(vec3(-0.35, 0.8, -0.5))), 0)
  const back = max(dot(n, normalize(vec3(0.7, 0.3, 0.2))), 0)
  const near = min(min(s.b.x, s.b.y), s.b.z)
  const edge = exp(-near * 26)
  const steel = vec3(vec3(0.05, 0.05, 0.11) + vec3(0.55, 0.6, 0.8) * lit * 0.75 + pal(mood.x + 0.1) * back * 0.6)
  const pane = vec3(pal(mood.x + 0.4) * (0.35 + lit * 0.8) + pow(lit, 6))
  const color = vec3(mix(steel, pane, s.a.w) + pal(mood.x + 0.42) * edge * 0.95 + vec3(0.8, 0.05, 0.1) * mood.y)
  // At speed the faces draw closer in tone: many sharp edges rushing by would flicker.
  const rush = 0.45 * smoothstep(3, 8, ship.at(vec2(1, 0)).w)
  const plain = vec3(vec3(0.17, 0.17, 0.25) + pal(mood.x + 0.42) * 0.12 + color * 0.16)
  return vec4(clamp(mix(color, plain, rush), 0, 1) * steady, steady)
})

// Bloom: two light passes.
const haze = buffer({ scale: 0.25, float: 16 }, p => {
  let sum = vec3(0, 0, 0)
  for (let i = -4; i < 5; i++) {
    sum = vec3(sum + glow.sample(vec2(p.uv.x + i * 0.0055 / ratio(), p.uv.y)).rgb + max(vec3(sky.sample(vec2(p.uv.x + i * 0.0055 / ratio(), p.uv.y)).rgb - 0.62), vec3(0, 0, 0)) * 0.7 * exp(-i * i * 0.13))
  }
  return vec4(sum * 0.21, 1)
})

const bloom = buffer({ scale: 0.25, float: 16 }, p => {
  let sum = vec3(0, 0, 0)
  for (let i = -4; i < 5; i++) {
    sum = vec3(sum + haze.sample(vec2(p.uv.x, p.uv.y + i * 0.0055)).rgb * exp(-i * i * 0.13))
  }
  return vec4(sum * 0.21, 1)
})

// A wide, faint halo around the brightest things.
const aura = buffer({ scale: 0.125, float: 16 }, p => {
  let sum = vec3(0, 0, 0)
  for (let i = 0; i < 14; i++) {
    const far = 0.012 + i * 0.0105
    const spot = vec2(p.uv.x + cos(i * 2.4) * far / ratio(), p.uv.y + sin(i * 2.4) * far)
    sum = vec3(sum + bloom.sample(spot).rgb * (1.15 - i * 0.07))
  }
  return vec4(sum * 0.105, 1)
})

// Seven-segment digits. q.x counts the digits, q.y runs from 0 to 1.
const digits = (q: vec2, value: number, count: number): number => {
  const col = floor(q.x)
  if (col < 0 || col >= count || q.y < -0.2 || q.y > 1.2) {
    return 0
  }
  const n = mod(floor(value / pow(10, count - 1 - col) + 0.0005), 10)
  const low = n < 0.5 ? 125 : n < 1.5 ? 80 : n < 2.5 ? 79 : n < 3.5 ? 87 : 114
  const high = n < 5.5 ? 55 : n < 6.5 ? 63 : n < 7.5 ? 84 : n < 8.5 ? 127 : 119
  const bits = n < 4.5 ? low : high
  const x = (q.x - col - 0.5) * 0.68
  const y = q.y - 0.5
  let d = 9
  for (let k = 0; k < 7; k++) {
    const on = mod(floor(bits / pow(2, k) + 0.001), 2)
    const flat = length(vec2(max(abs(x) - 0.13, 0), y - (k - 1) * 0.42))
    const tall = length(vec2(x - (mod(k, 2) < 0.5 ? 0.21 : -0.21), max(abs(y - (k < 4.5 ? -0.21 : 0.21)) - 0.13, 0)))
    d = min(d, (k < 2.5 ? flat : tall) + (1 - on) * 9)
  }
  return smoothstep(0.052, 0.03, d) + 0.35 * exp(-d * 14)
}

// Score to the right of the message box: points, combo, best and level.
const hud = shapes({ count: 4, instances: 1, cover: 0.05, draw: 'strip', into: hull, blend: 'over' }, (v, i) => {
  const from = composer.z > 0.1 ? composer.z : 0.8
  const tallness = min(0.055, (1 - from) * ratio() * 0.27)
  const hx = (mod(v, 2) * 2 - 1) * 2.4
  const hy = floor(v / 2) * 3.2 - 1.2
  const spotAt = vec2(((from + 1) * 0.5 + hx * tallness / ratio()) * 2 - 1, (max((composer.y + composer.w) * 0.5, 0.075) + hy * tallness) * 2 - 1)
  const tint = vec4(hx, hy, 0, 0)
  const more = vec4(0, 0, 0, 0)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  const x = s.a.x
  const y = s.a.y
  const small = step(y, -0.1)
  const wide = mix(0.68, 0.3, small)
  const lit = digits(vec2(x / wide + 2, mix(y, (y + 0.62) / 0.44, small)), mix(now.x, now.w, small), 4)
  // Level, in small digits on the right, with a mark that points up.
  const step3 = digits(vec2((x - 1.08) / 0.3, (y + 0.62) / 0.44), min(1 + floor(now.x / 50), 99), 2) * small
  const mark = smoothstep(0.05, 0.02, abs(abs(x - 0.9) + (y + 0.42) * 0.9 - 0.08)) * step(abs(x - 0.9), 0.1) * small
  const pip = x / 0.25 + 5
  const pipOn = floor(pip) >= 0 && floor(pip) < 10 ? (floor(pip) < now.y ? 1 : 0.16) : 0
  const dots = pipOn * smoothstep(0.34, 0.22, length(vec2(fract(pip) - 0.5, (y - 1.3) * 4)))
  const plate = smoothstep(1.25, 0.1, length(vec2(x / 1.95, (y - 0.4) / 1.35)))
  const ink = vec3(mix(pal(mood.x + 0.45) * (1.1 + mood.w * 0.5), vec3(0.5, 0.53, 0.68), small) * lit + pal(mood.x + 0.45) * (step3 + mark) + pal(pip * 0.05 + mood.x) * dots)
  return vec4(clamp(ink, 0, 1), max(plate * 0.6, clamp(lit + dots + step3 + mark, 0, 1)))
})

// The whole picture, before the flicker guard.
const full = buffer({}, p => {
  const r = ratio()
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  const who = ship.at(vec2(1, 0))
  const c = middle()
  const roll = who.z

  // Below the horizon the sky is mirrored as if in still water.
  const sx = (p.uv.x - c.x) * r
  const sy = p.uv.y - c.y
  const ax = sx * cos(roll) + sy * sin(roll)
  const ay = sy * cos(roll) - sx * sin(roll)
  const under = smoothstep(0.002, -0.004, ay)
  const deep = 1 / max(-ay, 0.004)
  const ripple = sin(deep * 5 + time * 1.4) * 0.006 + sin(ax * deep * 2.4 + deep * 2 + time) * 0.005
  const my = -ay * 0.9 + ripple
  const mx = ax + ripple * 0.8
  const flip = vec2(c.x + (mx * cos(roll) - my * sin(roll)) / r, c.y + mx * sin(roll) + my * cos(roll))
  const spot = vec2(mix(p.uv, flip, under))
  let color = vec3(sky.sample(spot).rgb * mix(1, 0.3 * smoothstep(-0.55, 0, ay), under))

  // Glowing haze on the horizon.
  color = vec3(color + pal(mood.x + 0.55) * exp(-abs(ay) * 26) * 0.22)

  const body = hull.sample(p.uv)
  const neon = vec3(glow.sample(p.uv).rgb)
  const soft = vec3(bloom.sample(p.uv).rgb + aura.sample(p.uv).rgb * 0.9)
  color = vec3(color + neon + soft * (0.5 + mood.z * 0.3))
  color = vec3(color * (1 - body.a) + body.rgb)

  // Dark only where words have no box of their own: the sidebar and the message box.
  const side = smoothstep(300, 270, p.point.x) * step(700, size.x) * 0.72
  const boxed = step(0.1, composer.z) * step(composer.x, p.uv.x) * step(p.uv.x, composer.z) * step(composer.y, p.uv.y) * step(p.uv.y, composer.w) * 0.85
  color = vec3(color * (1 - max(side, boxed)))
  color = vec3(color + vec3(0.75, 0.03, 0.12) * mood.y * 0.5 * smoothstep(0.35, 0.8, length(vec2(p.uv - 0.5))))

  const grain = noise(p.pixel.x * 0.013, p.pixel.y * 0.017) - 0.5
  color = vec3(color * (color * 2.51 + 0.12) / (color * (color * 2.43 + 0.59) + 0.17))
  color = vec3(mix(vec3(dot(color, vec3(0.25, 0.6, 0.15))), color, 1.16) + grain * 0.012)
  return vec4(clamp(color, 0, 1), 1)
})

// Real flicker guard: counts how often each point swings between light and dark.
// x last extreme, y direction, z recent swings.
const guard: Buffer = buffer({ scale: 0.34, float: 16 }, p => {
  const old = guard.at(p.cell)
  const c = vec3(full.sample(p.uv).rgb)
  const v = dot(c * c, vec3(0.4, 0.62, 0.3))
  const count = old.z * exp(-dt)
  if (old.y >= 0) {
    if (old.x - v > 0.05) {
      return vec4(v, -1, min(count + 1, 9), 1)
    }
    return vec4(max(old.x, v), 1, count, 1)
  }
  if (v - old.x > 0.05) {
    return vec4(v, 1, min(count + 1, 9), 1)
  }
  return vec4(min(old.x, v), -1, count, 1)
})

// Where it flickers too much, spread softly so that no edge shows.
const calm = buffer({ scale: 0.25, float: 16 }, p => {
  let sum = 0
  for (let i = -1; i < 2; i++) {
    for (let j = -1; j < 2; j++) {
      sum += smoothstep(2.6, 4.8, guard.sample(vec2(p.uv.x + i * 0.013 / ratio(), p.uv.y + j * 0.013)).z) * (i * j == 0 ? 1.4 : 0.8)
    }
  }
  return vec4(min(sum * 0.16, 1), 0, 0, 1)
})

// Too much flicker: there the light changes more slowly, like a trail on film. Everything else is shown at once.
const shown: Buffer = buffer({ float: 16 }, p => {
  const hudZone = step(composer.z + 0.004, p.uv.x) * step(0.1, composer.z) * step(p.uv.y, composer.w + 0.05) * smoothstep(0.5, 0.85, hull.sample(p.uv).a)
  const wild = smoothstep(0, 1, calm.sample(p.uv).x) * (1 - hudZone)
  const old = shown.at(p.cell)
  return vec4(vec3(mix(old.rgb, full.at(p.cell).rgb, old.a < 0.5 ? 1 : 1 - wild * exp(-dt * 6))), 1)
})

export default shader({
  fps: 60,
  passes: [ship, items, game, sky, glow, hull, rows, cols, stars, streaks, things, beams, sparks, craft, hud, haze, bloom, aura, full, guard, calm, shown, picture(p => {
    return vec4(shown.sample(p.uv).rgb, 1)
  })],
})

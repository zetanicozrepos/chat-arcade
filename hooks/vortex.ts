import { PI, type Buffer, abs, atan, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, max, min, mix, mod, picture, pointers, pow, shader, shapes, sin, size, smoothstep, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Vortex: race inside a tube of light and slip through the gaps.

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

// Game units are window heights, with x = 0 in the middle.
const place = (x: number, y: number): vec2 => {
  return vec2((0.5 + x / ratio()) * 2 - 1, y * 2 - 1)
}

const clicked = (): number => {
  let on = 0
  for (const q of pointers) {
    if (q.down > 0.5 && q.age <= 0) {
      on = 1
    }
  }
  return on
}

// Where the mouse points; z is 1 while there is a mouse.
const mouse = (): vec3 => {
  let spot = vec3(0, 0.5, 0)
  for (const q of pointers) {
    if (q.gone <= 0) {
      spot = vec3((q.where.x - 0.5) * ratio(), q.where.y, 1)
    }
  }
  return spot
}

const glow = buffer({})
const hull = buffer({})

// The play field: the part of the window that holds the chat, without the sidebar. x is its middle, y its width.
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

const NEAR = 0.3

// Middle of the tube at depth z: it bends ahead of you and holds still beside you.
const bend = (z: number): vec2 => {
  const far = z * z / (z * z + 7)
  const c = composer.z > 0.1 ? ((composer.x + composer.z) * 0.5 - 0.5) * ratio() + 0.05 : 0.05
  return vec2(c + far * 0.2 * sin(time * 0.31), 0.54 + far * 0.13 * cos(time * 0.23))
}

const turnGap = (a: number, b: number): number => {
  return abs(mod(a - b + PI, 2 * PI) - PI)
}

// 0: angle, speed, restlessness, distance. 1: event (1 passed, 2 hit), age.
const ship: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, p => {
  const old = ship.at(vec2(0, 0))
  const last = ship.at(vec2(1, 0))
  const now = game.at(vec2(0, 0))
  if (p.cell.x > 0.5) {
    for (let i = 0; i < 6; i++) {
      const w = walls.at(vec2(i, 0))
      if (w.x > 1 && w.x - game.at(vec2(1, 0)).z * dt <= 1) {
        return vec4(turnGap(old.x, w.y) < w.z * 0.5 ? 1 : 2, 0, i, 0)
      }
    }
    return vec4(last.x, min(last.y + max(dt, 0.001), 9), last.zw)
  }
  const m = mouse()
  const c = bend(1)
  let goal = atan(m.y - c.y, m.x - c.x)
  if (m.z < 0.5) {
    let deep = 99
    for (let i = 0; i < 6; i++) {
      const w = walls.at(vec2(i, 0))
      if (w.x > 1 && w.x < deep) {
        deep = w.x
        goal = w.y
      }
    }
  }
  const way = mod(goal - old.x + PI, 2 * PI) - PI
  const go = way * (1 - exp(-dt * 11))
  return vec4(mod(old.x + go, 2 * PI), mix(old.y, go / max(dt, 0.004), 0.2), old.z * exp(-dt * 1.2) + abs(go), mod(old.w + game.at(vec2(1, 0)).z * dt, 1000))
})

// Six walls: distance, angle of the gap, width, seed.
const walls: Buffer = buffer({ size: [6, 1], float: 32, filter: 'nearest' }, p => {
  const i = p.cell.x
  const me = walls.at(p.cell)
  if (me.w < 0.5) {
    return vec4(5 + i * 3.4, noise(i, 7) * 6.28, 1.9, i + 1)
  }
  const z = me.x - game.at(vec2(1, 0)).z * dt
  if (z < 0.34) {
    const before = walls.at(vec2(mod(i + 5, 6), 0))
    const seed = mod(me.w + 7, 900) + 1
    return vec4(z + 20.4, mod(before.y + (noise(seed, 3) - 0.5) * 3.6, 6.2832), 1.9 - hard() * 0.95, seed)
  }
  return vec4(z, me.y, me.z, me.w)
})

const game: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, p => {
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  const e = ship.at(vec2(1, 0))
  let points = now.x
  let combo = now.y
  let hurt = 0
  let joy = 0
  if (e.y <= 0) {
    if (e.x > 1.5) {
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
  const want = (2.7 + min(now.y * 0.08, 0.8) + hard() * 2) * (1 - mood.y * 0.6)
  return vec4(mix(mood.x, floor(points / 40) * 0.17, 1 - exp(-dt * 0.9)), max(hurt, mood.y * exp(-dt * 2)), mix(mood.z, want, 1 - exp(-dt * 2)), max(joy, mood.w * exp(-dt * 3)))
})

// Tube and walls, worked out point by point.
const tube = buffer({ scale: 1, float: 16 }, p => {
  const mood = game.at(vec2(1, 0))
  const me = ship.at(vec2(0, 0))
  const x = (p.uv.x - 0.5) * ratio()
  const y = p.uv.y
  let z = 1
  for (let k = 0; k < 5; k++) {
    const c = bend(z)
    z = NEAR * 1.28 / max(length(vec2(x - c.x, y - c.y)), 0.004)
  }
  z = min(z, 60)
  const c = bend(z)
  const angle = atan(y - c.y, x - c.x)
  const road = z + me.w
  // Ribbons that wind slowly, with very little flicker beside you.
  const twist = angle * 3 + sin(road * 0.11) * 2.4 + road * 0.16
  const band = 0.5 + 0.5 * sin(twist)
  const thin = pow(0.5 + 0.5 * sin(angle * 12 + sin(road * 0.11) * 2.4), 14)
  const far = exp(-z * 0.1)
  const calm = smoothstep(0.7, 3, z)
  let color = vec3(pal(mood.x + 0.5 + band * 0.22) * (0.07 + 0.42 * band * band) * far + pal(mood.x + 0.75) * thin * 0.55 * far)
  color = vec3(color + pal(mood.x + 0.2) * pow(0.5 + 0.5 * cos(road * 1.047), 24) * far * calm * 0.2)
  // The light at the end.
  const tail = bend(60)
  const e = length(vec2(x - tail.x, y - tail.y))
  color = vec3(color + mix(pal(mood.x + 0.1), vec3(1, 0.95, 0.9), 0.5) * (exp(-e * 26) * 0.9 + exp(-e * 7) * 0.22))
  // Walls: only the nearest one that covers this point counts.
  let best = 99
  let skin = vec3(0, 0, 0)
  let cover = 0
  for (let i = 0; i < 6; i++) {
    const w = walls.at(vec2(i, 0))
    const q = bend(w.x)
    const r = length(vec2(x - q.x, y - q.y)) * w.x / NEAR
    const a = turnGap(atan(y - q.y, x - q.x), w.y)
    const gap = (a - w.z * 0.5) * r
    const inside = smoothstep(0.02, -0.02, max(0.52 - r, r - 1.3)) * smoothstep(-0.02, 0.02, gap)
    if (inside > 0.01 && w.x < best && w.x < z) {
      best = w.x
      const seen = smoothstep(17, 9, w.x) * smoothstep(0.5, 1, w.x)
      const line = exp(-abs(r - 0.52) * 22) + exp(-abs(gap) * 16)
      const hex = 0.5 + 0.5 * sin(r * 24) * sin(a * 9)
      const hot = vec3(mix(vec3(1, 0.2, 0.42), pal(mood.x + 0.1 + i * 0.08), 0.6))
      skin = vec3(hot * (0.26 + hex * 0.1 + line * 0.95) * (0.55 + 0.45 * exp(-w.x * 0.12)))
      cover = inside * seen
    }
  }
  return vec4(vec3(mix(color, skin, cover * 0.93)), 1)
})

// The tail (0-23) and the ship (24).
const comet = shapes({ count: 4, instances: 25, cover: 0.2, draw: 'strip', into: glow, blend: 'add', clear: true }, (v, i) => {
  const me = ship.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const head = step(23.5, i)
  const back = (1 - head) * (24 - i) / 24
  const z = 1 - back * 0.42
  const a = me.x - me.y * back * 0.07
  const c = bend(z)
  const big = mix(0.03 * (1 - back * 0.75), 0.062, head)
  const spotAt = vec2(place(c.x + cos(a) * NEAR / z + cx * big, c.y + sin(a) * NEAR / z + cy * big))
  const steady = 1 - 0.75 * smoothstep(3, 7, me.z)
  const tint = vec4(cx, cy, head, mix((1 - back) * 0.24, 1, head) * steady)
  const more = vec4(pal(mood.x + 0.05 + back * 0.3), mood.w)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const d = length(s.a.xy)
  const orb = smoothstep(0.36, 0.3, d) * 0.7 + exp(-pow(abs(d - 0.52) * 18, 2)) * (0.4 + s.b.w * 0.4)
  const lum = mix(exp(-d * d * 5), exp(-d * 4) * 0.8, s.a.z)
  return vec4((s.b.rgb * lum + orb * s.a.z) * s.a.w * smoothstep(1, 0.8, d), 1)
})

// Bloom: two light passes.
const haze = buffer({ scale: 0.25, float: 16 }, p => {
  let sum = vec3(0, 0, 0)
  for (let i = -4; i < 5; i++) {
    const spot = vec2(p.uv.x + i * 0.0055 / ratio(), p.uv.y)
    sum = vec3(sum + (glow.sample(spot).rgb + hull.sample(spot).rgb * 0.3) * exp(-i * i * 0.13))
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
  const plate = smoothstep(1.2, 0.7, length(vec2(x / 1.95, (y - 0.4) / 1.35)))
  const ink = vec3(mix(pal(mood.x + 0.45) * (1.1 + mood.w * 0.5), vec3(0.5, 0.53, 0.68), small) * lit + pal(mood.x + 0.45) * (step3 + mark) + pal(pip * 0.05 + mood.x) * dots)
  return vec4(clamp(ink, 0, 1), max(plate * 0.72, clamp(lit + dots + step3 + mark, 0, 1)))
})

// The whole picture, before the flicker guard.
const full = buffer({}, p => {
  let color = vec3(tube.sample(p.uv).rgb)
  const mood = game.at(vec2(1, 0))
  const solid2 = hull.sample(p.uv)
  color = vec3(color * (1 - solid2.a) + solid2.rgb)
  color = vec3(color + glow.sample(p.uv).rgb + bloom.sample(p.uv).rgb * 0.75)

  // Dark only where words have no box of their own: the sidebar and the message box.
  const side = smoothstep(300, 270, p.point.x) * step(700, size.x) * 0.72
  const boxed = step(0.1, composer.z) * step(composer.x, p.uv.x) * step(p.uv.x, composer.z) * step(composer.y, p.uv.y) * step(p.uv.y, composer.w) * 0.85
  color = vec3(color * (1 - max(side, boxed)))
  color = vec3(color + vec3(0.75, 0.03, 0.12) * mood.y * 0.4 * smoothstep(0.35, 0.8, length(vec2(p.uv - 0.5))))
  const grain = noise(p.pixel.x * 0.013, p.pixel.y * 0.017) - 0.5
  color = vec3(color / (1 + color * 0.24) + grain * 0.012)
  return vec4(clamp(color, 0, 1), 1)
})

// Real flicker guard: counts how often each point swings between light and dark.
// x last extreme, y direction, z recent swings.
const guard: Buffer = buffer({ scale: 0.5, float: 16 }, p => {
  const old = guard.at(p.cell)
  const c = vec3(full.sample(p.uv).rgb)
  const v = dot(c * c, vec3(0.4, 0.62, 0.3))
  const count = old.z * exp(-dt)
  if (old.y >= 0) {
    if (old.x - v > 0.045) {
      return vec4(v, -1, min(count + 1, 9), 1)
    }
    return vec4(max(old.x, v), 1, count, 1)
  }
  if (v - old.x > 0.045) {
    return vec4(v, 1, min(count + 1, 9), 1)
  }
  return vec4(min(old.x, v), -1, count, 1)
})

// A slow average of the picture: it stands in for the points that flicker.
const slow: Buffer = buffer({ scale: 0.5, float: 16 }, p => {
  const old = slow.at(p.cell)
  return vec4(vec3(mix(old.rgb, full.sample(p.uv).rgb, old.a < 0.5 ? 1 : 1 - exp(-dt * 1.6))), 1)
})

export default shader({
  fps: 60,
  passes: [ship, walls, game, tube, glow, hull, comet, hud, haze, bloom, full, guard, slow, picture(p => {
    const hudZone = smoothstep(composer.z, composer.z + 0.03, p.uv.x) * step(0.1, composer.z) * smoothstep(composer.w + 0.08, composer.w + 0.03, p.uv.y)
    const wild = smoothstep(4.4, 6.2, guard.sample(p.uv).z) * (1 - hudZone)
    return vec4(vec3(mix(full.sample(p.uv).rgb, slow.sample(p.uv).rgb, wild)), 1)
  })],
})

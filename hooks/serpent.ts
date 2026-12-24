import { type Buffer, abs, atan, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, max, min, mix, mod, normalize, picture, pointers, pow, shader, shapes, sin, size, smoothstep, sqrt, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Serpent: a dragon of light in the sea. Eat the pearls, avoid the urchins.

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

const glow = buffer({ float: 16 })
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

const extent = (): number => {
  return clamp(18 + game.at(vec2(0, 0)).x * 0.25, 18, 63)
}

// A chain: each link follows the one ahead. xy place, zw direction.
const chain: Buffer = buffer({ size: [64, 1], float: 32, filter: 'nearest' }, p => {
  const i = p.cell.x
  const me = chain.at(p.cell)
  const f = field()
  if (abs(me.z) + abs(me.w) < 0.01) {
    return vec4(f.x - i * 0.012, 0.5, 1, 0)
  }
  if (i > 0.5) {
    const lead = chain.at(vec2(i - 1, 0))
    const way = vec2(lead.xy - me.xy)
    const far = length(way)
    const unit = vec2(way / max(far, 0.0001))
    return vec4(vec2(lead.xy - unit * min(far, 0.0135)), vec2(normalize(vec2(mix(me.zw, unit, 0.5) + vec2(0.0001, 0)))))
  }
  const m = mouse()
  let goal = vec2(m.xy)
  if (m.z < 0.5) {
    let near = 9
    for (let k = 0; k < 12; k++) {
      const e = food.at(vec2(k, 0))
      const d = length(vec2(e.xy - me.xy))
      if (d < near && e.z > 0.6) {
        near = d
        goal = vec2(e.xy)
      }
    }
  }
  // Turns softly and slows down as it reaches you.
  const way = vec2(goal - me.xy)
  const far = length(way)
  const turned = vec2(normalize(vec2(mix(me.zw, way / max(far, 0.0001), 1 - exp(-dt * 9 * smoothstep(0, 0.05, far))) + vec2(0.0001, 0))))
  const speed = (0.42 + 0.18 * smoothstep(0.1, 0.4, far)) * (1 + hard() * 0.4) * smoothstep(0.004, 0.05, far)
  return vec4(vec2(me.xy + turned * speed * dt), turned)
})

// 0-11 pearls (11 is gold), 12-17 urchins. Row 0: x, y, growth, seed. Row 1: last event xy, age, kind.
const food: Buffer = buffer({ size: [18, 2], float: 32, filter: 'nearest' }, p => {
  const i = p.cell.x
  const me = food.at(vec2(i, 0))
  const last = food.at(vec2(i, 1))
  const head = chain.at(vec2(0, 0))
  const f = field()
  const bad = step(11.5, i)
  const hit = step(length(vec2(me.xy - head.xy)), 0.042) * step(0.6, me.z)
  if (p.cell.y > 0.5) {
    return hit > 0.5 ? vec4(me.xy, 0, 1 + bad * 2 + step(10.5, i) * (1 - bad)) : vec4(last.xy, min(last.z + max(dt, 0.001), 9), last.w)
  }
  if (me.w < 0.5 || hit > 0.5) {
    const seed = mod(me.w, 900) + 1
    return vec4(f.x + (noise(i + 1, seed) - 0.5) * (f.y - 0.12), 0.1 + 0.82 * noise(i + 31, seed * 1.7), -noise(i, seed) * 0.8 - bad, seed)
  }
  const a = noise(i, me.w) * 6.28 + time * 0.12
  return vec4(clamp(me.x + cos(a) * dt * (0.012 + bad * (0.02 + hard() * 0.09)), f.x - f.y * 0.5 + 0.04, f.x + f.y * 0.5 - 0.04), clamp(me.y + sin(a * 1.3) * dt * (0.012 + bad * (0.02 + hard() * 0.09)), 0.06, 0.95), min(me.z + dt * 1.3, i > 14 + hard() * 5 ? 0 : 1), me.w)
})

const game: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, p => {
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  let points = now.x
  let combo = now.y
  let left = max(now.z - dt, 0)
  let hurt = 0
  let joy = 0
  if (left <= 0) {
    combo = 0
  }
  for (let i = 0; i < 18; i++) {
    const e = food.at(vec2(i, 1))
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
  return vec4(mix(mood.x, floor(points / 60) * 0.17, 1 - exp(-dt * 0.9)), max(hurt, mood.y * exp(-dt * 2.2)), 0, max(joy, mood.w * exp(-dt * 2.5)))
})

// A glowing wake in the water.
const wake: Buffer = buffer({ scale: 0.25, float: 16 }, p => {
  const old = wake.sample(vec2(p.uv + vec2(sin(p.uv.y * 19 + time * 0.6), cos(p.uv.x * 17 + time * 0.5)) * 0.0006))
  let sum = 0
  for (let k = 0; k < 8; k++) {
    const c = chain.at(vec2(k * 2, 0))
    const d = length(vec2((p.uv.x - 0.5) * ratio() - c.x, p.uv.y - c.y))
    sum = max(sum, exp(-d * d * 900))
  }
  return vec4(max(old.x * exp(-dt * 0.75), sum * 0.8), 0, 0, 1)
})

// Deep sea: woven light.
const sky = buffer({ scale: 0.4, float: 16 }, p => {
  const hue = game.at(vec2(1, 0)).x
  let x = (p.uv.x - 0.5) * ratio() * 5
  let y = p.uv.y * 5
  let web = 0
  const ox = x
  const oy = y
  for (let i = 1; i < 6; i++) {
    const t = time * 0.16 + i * 1.7
    const nx = ox + cos(t - x) + sin(t + y)
    const ny = oy + sin(t - y) + cos(t + x)
    x = nx
    y = ny
    web += 1 / max(length(vec2(ox / max(abs(sin(x + t)), 0.12) * 0.09, oy / max(abs(cos(y + t)), 0.12) * 0.09)), 0.35)
  }
  const net = pow(clamp(web * 0.075, 0, 1.2), 3)
  const deep = smoothstep(-0.1, 1.1, p.uv.y)
  return vec4(vec3(mix(vec3(0.004, 0.012, 0.045), vec3(0.01, 0.07, 0.13), deep) + pal(hue + 0.42) * net * (0.05 + deep * 0.13)), 1)
})

// The body: one ribbon, shaded as a scaly tube.
const body = shapes({ count: 128, instances: 2, cover: 0.3, draw: 'strip', into: hull, blend: 'over', clear: true }, (v, i) => {
  const k = floor(v / 2)
  const side = mod(v, 2) * 2 - 1
  const c = chain.at(vec2(k, 0))
  const n = extent()
  const part = min(k / n, 1)
  const fin = 1 - i
  const thick = (0.029 * smoothstep(0, 0.09, part + 0.035) * pow(1 - part, 0.6) + 0.0004 * step(part, 0.99)) * (1 + fin * (0.95 + 0.3 * sin(k * 0.9 - time * 4)))
  const spotAt = vec2(place(c.x - c.w * side * thick, c.y + c.z * side * thick))
  const tint = vec4(pal(game.at(vec2(1, 0)).x + 0.4 + part * 0.45), side)
  const more = vec4(k, fin, 1 - part, c.z * side)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const e = abs(s.a.w)
  if (s.b.y > 0.5) {
    // Fins: thin skin between bright rays.
    const ray = pow(0.5 + 0.5 * cos(s.b.x * 6.2832 + e * 2.4), 6)
    const a = smoothstep(1, 0.72, e - 0.12 * ray) * (0.16 + 0.42 * ray + 0.2 * smoothstep(0.6, 0.95, e)) * smoothstep(0, 0.1, s.b.z)
    return vec4(s.a.rgb * a, a * 0.6)
  }
  const round = sqrt(max(1 - e * e, 0))
  const joy = game.at(vec2(1, 0)).w
  // Overlapping scales: every other row is shifted by half.
  const across = s.a.w * 2.6
  const row = floor(across)
  const along = s.b.x * 1.25 + mod(row, 2) * 0.5
  const cell = vec2(fract(along) - 0.5, fract(across) - 0.5)
  const rim2 = length(vec2(cell.x * 0.9 + 0.22, cell.y))
  const plate2 = smoothstep(0.62, 0.3, rim2)
  const line = exp(-pow(abs(rim2 - 0.52) * 13, 2))
  // Light falls from the surface; the belly keeps a cool bounce.
  const up = 0.5 + 0.5 * s.b.w / max(e, 0.12) * e
  const top = smoothstep(0.35, 1, up)
  const pulse = exp(-pow(abs(fract(s.b.z + joy) - 0.5) * 7, 2)) * joy
  const spot2 = exp(-pow(abs(fract(s.b.x / 3) - 0.5) * 7, 2) - e * e * 14)
  const ink = vec3(s.a.rgb * (0.12 + 0.42 * round + 0.5 * top) * (0.62 + 0.5 * plate2) + s.a.rgb * line * (0.12 + top * 0.35) + pow(round, 6) * top * 0.3 + (s.a.rgb + 0.5) * spot2 * 0.42 + s.a.rgb * pulse * 0.5 + pow(1 - round, 2) * s.a.rgb * 0.3)
  const a = smoothstep(1, 0.85, e)
  return vec4(clamp(ink, 0, 1) * a, a)
})

// The head: snout, eyes and horns.
const head = shapes({ count: 4, instances: 1, cover: 0.05, draw: 'strip', into: hull, blend: 'over' }, (v, i) => {
  const c = chain.at(vec2(0, 0))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const spotAt = vec2(place(c.x + (c.z * cx - c.w * cy) * 0.082, c.y + (c.w * cx + c.z * cy) * 0.082))
  const tint = vec4(cx, cy, game.at(vec2(1, 0)).w, 0)
  const more = vec4(pal(game.at(vec2(1, 0)).x + 0.38), 1)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const x = s.a.x
  const y = abs(s.a.y)
  const skull = length(vec2((x + 0.05) * 0.85, y * (1.35 + x * 0.7))) - 0.4
  const horn = length(vec2(max(abs(x + 0.55) - 0.28, 0), y - 0.3 + x * 0.28)) - 0.05 * (1.1 + x)
  const frill = length(vec2(max(abs(x + 0.42) - 0.16, 0), y - 0.44 - x * 0.12)) - 0.045
  const d = min(min(skull, horn), frill)
  const a = smoothstep(0.03, -0.02, d)
  const eye = length(vec2(x - 0.1, y - 0.2))
  const ink = vec3(s.b.rgb * (0.3 + 0.7 * smoothstep(0, -0.35, d)) + exp(-pow(abs(d + 0.05) * 24, 2)) * 0.35)
  const brow = exp(-pow(abs(eye - 0.13) * 30, 2)) * 0.4
  const nose = smoothstep(0.035, 0.015, length(vec2(x - 0.36, y - 0.07)))
  const look = vec3(mix(vec3(ink * (1 - nose * 0.7) + s.b.rgb * brow), vec3(1, 0.93, 0.62), smoothstep(0.1, 0.075, eye)))
  return vec4(clamp(look * (1 - smoothstep(0.05, 0.035, length(vec2(x - 0.13, y - 0.2)))), 0, 1) * a, a)
})

const pearls = shapes({ count: 4, instances: 18, cover: 0.3, draw: 'strip', into: glow, blend: 'add', clear: true }, (v, i) => {
  const e = food.at(vec2(i, 0))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const bad = step(11.5, i)
  const gold = step(10.5, i) - bad
  const big = (0.034 + bad * 0.026 + gold * 0.014) * smoothstep(0, 1, e.z)
  const spotAt = vec2(place(e.x + cx * big, e.y + cy * big))
  const tint = vec4(cx, cy, bad, i)
  const more = vec4(mix(mix(pal(game.at(vec2(1, 0)).x + 0.9 + noise(i, 2) * 0.35), vec3(1, 0.75, 0.25), gold), vec3(1, 0.12, 0.22), bad), 1)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const r = length(s.a.xy)
  if (s.a.z > 0.5) {
    // Urchin: swaying spines.
    const a = atan(s.a.y, s.a.x)
    const spike = pow(0.5 + 0.5 * cos(a * 11 + sin(time * 0.8 + s.a.w) * 1.2), 3)
    const edge = 0.34 + 0.5 * spike
    // A dark ball with a lit side, inside a crown of glowing needles.
    const needles = smoothstep(0.03, -0.03, r - edge) * smoothstep(0.24, 0.4, r) * (1 - r * 0.7)
    const orb = smoothstep(0.35, 0.31, r)
    const side = exp(-dot(vec2(s.a.xy - vec2(-0.1, 0.13)), vec2(s.a.xy - vec2(-0.1, 0.13))) * 26)
    return vec4((s.b.rgb * (needles * 0.95 + orb * (0.22 + r * 1.5) + exp(-r * 4) * 0.3) + side * orb * vec3(1, 0.62, 0.55) * 0.7) * smoothstep(1, 0.85, r), 1)
  }
  const ball = smoothstep(0.36, 0.3, r)
  const shine = exp(-dot(vec2(s.a.xy - vec2(-0.12, 0.13)), vec2(s.a.xy - vec2(-0.12, 0.13))) * 50)
  return vec4(s.b.rgb * (ball * (0.3 + r * 1.3) + ball * 0.25 * sin(vec3(0, 2, 4) + r * 14 + s.a.y * 5) * r + exp(-r * 4.5) * 0.45) * smoothstep(1, 0.7, r) + shine * 0.8, 1)
})

// Bubbles when you eat: 12 each time.
const bubbles = shapes({ count: 4, instances: 216, cover: 0.2, draw: 'strip', into: glow, blend: 'add' }, (v, i) => {
  const which = floor(i / 12)
  const e = food.at(vec2(which, 1))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const a = noise(i, 3) * 6.2832
  const run = (0.02 + 0.1 * noise(i, 4)) * (1 - exp(-e.z * 3))
  const live = smoothstep(1.3, 0, e.z) * step(0.5, e.w)
  const big = 0.004 + 0.008 * noise(i, 5)
  const x = e.x + cos(a) * run + cx * big
  const y = e.y + sin(a) * run + e.z * 0.06 + cy * big
  const spotAt = vec2(place(x, y) * step(0.01, live) - (1 - step(0.01, live)) * 3)
  const tint = vec4(cx, cy, live, 0)
  const more = vec4(mix(pal(game.at(vec2(1, 0)).x + noise(i, 6) * 0.5), vec3(1, 0.3, 0.25), step(2.5, e.w)), 1)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const r = length(s.a.xy)
  return vec4((s.b.rgb + 0.2) * (exp(-pow(abs(r - 0.7) * 6, 2)) * 0.8 + 0.12) * smoothstep(1, 0.9, r) * s.a.z, 1)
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
  const hue = game.at(vec2(1, 0)).x
  const trail = wake.sample(p.uv).x
  let color = vec3(sky.sample(p.uv).rgb + pal(hue + 0.45 + trail * 0.2) * trail * trail * 0.5)
  // Far reefs, darker and sharper as they come closer.
  const rx = (p.uv.x - 0.5) * ratio()
  for (let k = 0; k < 3; k++) {
    const w = rx * (2.2 + k * 0.9) + k * 5.3
    const rise = 0.17 - k * 0.055 + 0.05 * sin(w * 1.7) + 0.028 * sin(w * 4.1 + k) + 0.012 * sin(w * 9.7 + k * 3) + 0.006 * sin(w * 23)
    const weed = 0.03 * pow(0.5 + 0.5 * sin(w * 31 + sin(time * 0.5 + p.uv.y * 20 + w) * 0.7), 8) * smoothstep(-0.2, 0.9, sin(w * 2.3 + k * 2))
    const body2 = smoothstep(0.004 + 0.006 * (2 - k), -0.004, p.uv.y - rise - weed)
    color = vec3(mix(color, vec3(vec3(0.004, 0.02, 0.04) * (3 - k) + pal(hue + 0.45) * 0.045 * (2.4 - k)), body2 * 0.86))
  }
  // Rays from above, and plankton.
  const x = (p.uv.x - 0.5) * ratio()
  const beam = pow(0.5 + 0.5 * sin((x + p.uv.y * 0.35) * 9 + sin(time * 0.12) * 2), 4) + pow(0.5 + 0.5 * sin((x + p.uv.y * 0.35) * 15 - time * 0.11), 6)
  color = vec3(color + pal(hue + 0.42) * beam * p.uv.y * p.uv.y * 0.2)
  const at = vec2(p.point.x + sin(time * 0.2 + p.uv.y * 5) * 8, p.point.y - time * 5)
  const cell = vec2(floor(at / 38))
  const star = noise(cell.x * 0.37, cell.y * 0.51)
  const seat = vec2(fract(at / 38) - 0.5 - vec2(noise(star, 1) - 0.5, noise(star, 2) - 0.5) * 0.7)
  color = vec3(color + pal(hue + star) * smoothstep(0.06, 0.01, length(seat)) * step(0.55, star) * 0.4)
  const mood = game.at(vec2(1, 0))
  const solid2 = hull.sample(p.uv)
  color = vec3(color * (1 - solid2.a) + solid2.rgb)
  color = vec3(color + glow.sample(p.uv).rgb + bloom.sample(p.uv).rgb * 0.6 + aura.sample(p.uv).rgb * 0.8)

  // Dark only where words have no box of their own: the sidebar and the message box.
  const side = smoothstep(300, 270, p.point.x) * step(700, size.x) * 0.72
  const boxed = step(0.1, composer.z) * step(composer.x, p.uv.x) * step(p.uv.x, composer.z) * step(composer.y, p.uv.y) * step(p.uv.y, composer.w) * 0.85
  color = vec3(color * (1 - max(side, boxed)))
  color = vec3(color + vec3(0.75, 0.03, 0.12) * mood.y * 0.4 * smoothstep(0.35, 0.8, length(vec2(p.uv - 0.5))))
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
  const hudZone = smoothstep(composer.z, composer.z + 0.03, p.uv.x) * step(0.1, composer.z) * smoothstep(composer.w + 0.08, composer.w + 0.03, p.uv.y) * smoothstep(0.5, 0.85, hull.sample(p.uv).a)
  const wild = smoothstep(0, 1, calm.sample(p.uv).x) * (1 - hudZone)
  const old = shown.at(p.cell)
  return vec4(vec3(mix(old.rgb, full.at(p.cell).rgb, old.a < 0.5 ? 1 : 1 - wild * exp(-dt * 10))), 1)
})

export default shader({
  fps: 60,
  passes: [chain, food, game, wake, sky, glow, hull, body, head, pearls, bubbles, hud, haze, bloom, aura, full, guard, calm, shown, picture(p => {
    return vec4(shown.sample(p.uv).rgb, 1)
  })],
})

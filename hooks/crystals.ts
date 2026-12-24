import { type Buffer, abs, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, max, min, mix, mod, normalize, picture, pointers, pow, shader, shapes, sign, sin, size, smoothstep, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Crystals: three orbs, one paddle, a wall of glass to shatter.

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

const low = (): number => {
  return max(composer.w, 0.1) + 0.1
}

const brickAt = (x: number, y: number): vec2 => {
  return vec2(floor(((x - field().x) / (field().y * 0.94) + 0.5) * 12), floor((0.95 - y) / 0.058))
}

const solid = (x: number, y: number): number => {
  const c = brickAt(x, y)
  if (c.x < 0 || c.x > 11 || c.y < 0 || c.y > 5) {
    return 0
  }
  const b = bricks.at(vec2(c.x, c.y))
  return step(0.5, b.x) * step(0.8, b.z)
}

// Row 0: three orbs (place, speed) and the paddle (x, speed, restlessness).
// Row 1: the last hit of each orb (column, row, age, kind: 1 crystal, 2 paddle, 3 lost).
const ball: Buffer = buffer({ size: [4, 2], float: 32, filter: 'nearest' }, p => {
  const i = p.cell.x
  const me = ball.at(vec2(i, 0))
  const last = ball.at(vec2(i, 1))
  const pad = ball.at(vec2(3, 0))
  if (i > 2.5) {
    if (p.cell.y > 0.5) {
      return vec4(0, 0, 0, 0)
    }
    const m = mouse()
    let goal = m.x
    if (m.z < 0.5) {
      let deep = 9
      for (let k = 0; k < 3; k++) {
        const b = ball.at(vec2(k, 0))
        if (b.y < deep && b.w < 0) {
          deep = b.y
          goal = b.x + 0.05 * sin(time)
        }
      }
    }
    const f = field()
    const edge = f.y * 0.5 - 0.1
    const x = mix(pad.x, clamp(goal, f.x - edge, f.x + edge), 1 - exp(-dt * (m.z > 0.5 ? 13 : 4.5)))
    const v = (x - pad.x) / max(dt, 0.004)
    return vec4(x, mix(pad.y, v, 0.3), pad.z * exp(-dt * 1.2) + abs(v) * dt, 1)
  }
  const speed = 0.58 + hard() * 0.55
  let vx = me.z
  let vy = me.w
  let x = me.x + vx * dt
  let y = me.y + vy * dt
  let kind = 0
  let c = vec2(0, 0)
  const f = field()
  const wall = f.y * 0.5 - 0.02
  if (abs(vy) < 0.01 || y < low() - 0.09) {
    kind = abs(vy) < 0.01 ? 0 : 3
    x = pad.x
    y = low() + 0.03 + i * 0.01
    vx = (i - 1) * 0.28 + 0.07
    vy = 0.5
  }
  if (abs(x - f.x) > wall) {
    vx = -sign(x - f.x) * abs(vx)
    x = clamp(x, f.x - wall, f.x + wall)
  }
  if (y > 0.98) {
    vy = -abs(vy)
  }
  if (vy < 0 && y < low() + 0.022 && y > low() - 0.03 && abs(x - pad.x) < 0.115) {
    vy = abs(vy)
    vx = (x - pad.x) * 5.5 + pad.y * 0.12
    kind = 2
  }
  if (solid(x, y) > 0.5) {
    c = brickAt(x, y)
    kind = 1
    if (solid(x, me.y) > 0.5) {
      vx = -vx
    } else {
      vy = -vy
    }
    x = me.x
    y = me.y
  }
  if (p.cell.y > 0.5) {
    return kind > 0.5 ? vec4(c, 0, kind) : vec4(last.xy, min(last.z + max(dt, 0.001), 9), last.w)
  }
  const flat2 = vec2(normalize(vec2(vx, sign(vy) * max(abs(vy), abs(vx) * 0.45 + 0.05))))
  return vec4(x, y, flat2.x * speed, flat2.y * speed)
})

// x whole, y time since it broke, z growth, w seed.
const bricks: Buffer = buffer({ size: [12, 6], float: 32, filter: 'nearest' }, p => {
  const me = bricks.at(p.cell)
  let left = 0
  for (let i = 0; i < 12; i++) {
    for (let j = 0; j < 6; j++) {
      left += bricks.at(vec2(i, j)).x
    }
  }
  if (left < 0.5 && (me.w < 0.5 || me.y > 1.6)) {
    const seed = mod(me.w, 90) + 1
    const hole = step(0.86, noise(p.cell.x + seed * 3, p.cell.y + seed)) * step(1.5, seed)
    return vec4(1 - hole, 9, -p.cell.x * 0.06 - p.cell.y * 0.1, seed)
  }
  for (let k = 0; k < 3; k++) {
    const h = ball.at(vec2(k, 1))
    if (h.z <= 0 && h.w > 0.5 && h.w < 1.5 && length(vec2(h.xy - p.cell)) < 0.5 && me.x > 0.5) {
      return vec4(0, 0, me.z, me.w)
    }
  }
  return vec4(me.x, min(me.y + dt, 9), min(me.z + dt * 1.6, 1), me.w)
})

// 0: points, combo, -, best. 1: hue, hurt, -, joy.
const game: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, p => {
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  let points = now.x
  let combo = now.y
  let hurt = 0
  let joy = 0
  for (let k = 0; k < 3; k++) {
    const h = ball.at(vec2(k, 1))
    if (h.z <= 0) {
      if (h.w > 2.5) {
        points = max(points - 10, 0)
        combo = 0
        hurt = 1
      } else if (h.w > 0.5 && h.w < 1.5) {
        combo = min(combo + 0.5, 10)
        points += 1 + floor(combo / 3)
        joy = 1
      }
    }
  }
  if (p.cell.x < 0.5) {
    return vec4(min(points, 9999), combo, 0, max(now.w, min(points, 9999)))
  }
  return vec4(mix(mood.x, floor(points / 90) * 0.17, 1 - exp(-dt * 0.9)), max(hurt, mood.y * exp(-dt * 2.2)), 0, max(joy, mood.w * exp(-dt * 4)))
})

// An aurora behind the glass.
const sky = buffer({ scale: 0.3, float: 16 }, p => {
  const hue = game.at(vec2(1, 0)).x
  let x = (p.uv.x - 0.5) * ratio() * 2.4
  let y = p.uv.y * 2.4
  for (let i = 1; i < 6; i++) {
    x += 0.62 / i * cos(i * 1.7 * y + time * 0.07 + i * 1.3)
    y += 0.5 / i * sin(i * 1.5 * x - time * 0.05 + i * 2.1)
  }
  const a = 0.5 + 0.5 * sin(x * 1.6 + y * 0.7)
  const b = 0.5 + 0.5 * sin(y * 2.3 - x * 0.5 + 1)
  const veil = pow(a, 3) * smoothstep(0.05, 0.75, p.uv.y)
  return vec4(vec3(vec3(0.008, 0.012, 0.035) + pal(0.5 + hue + b * 0.25) * veil * 0.34 + pal(0.82 + hue + a * 0.2) * pow(b, 4) * 0.2), 1)
})

const glass = shapes({ count: 4, instances: 72, cover: 0.5, draw: 'strip', into: hull, blend: 'over', clear: true }, (v, i) => {
  const row = floor(i / 12)
  const col = i - row * 12
  const b = bricks.at(vec2(col, row))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const f = field()
  const wide = f.y * 0.94 / 12
  const grown = smoothstep(0, 1, b.z) * b.x
  const x = f.x + ((col + 0.5) / 12 - 0.5) * f.y * 0.94
  const y = 0.95 - (row + 0.5) * 0.058
  const spotAt = vec2(place(x + cx * wide * 0.47 * b.x, y + cy * 0.0265 * b.x))
  let near = 0
  for (let k = 0; k < 3; k++) {
    const q = ball.at(vec2(k, 0))
    const d = length(vec2(q.x - x, q.y - y))
    near += exp(-d * d * 60)
  }
  const tint = vec4(cx, cy, wide * 0.47 / 0.0265, near * 0.6 + grown * 10)
  const more = vec4(pal(0.42 + row * 0.13 + col * 0.022 + game.at(vec2(1, 0)).x), noise(i, 4))
  return { at: spotAt, a: tint, b: more }
}, s => {
  const qx = s.a.x * s.a.z
  const d = length(vec2(max(abs(qx) - s.a.z + 0.36, 0), max(abs(s.a.y) - 0.64, 0))) - 0.36
  const grown = min(floor(s.a.w * 100) / 1000, 1)
  const inside = smoothstep(0.05, -0.05, d) * grown
  const edge = exp(-pow(abs(d + 0.09) * 11, 2))
  const facet = smoothstep(-0.04, 0.04, s.a.x * 0.9 + s.a.y * 0.24 - (s.b.w - 0.5) * 1.1)
  // Cut glass: the border bends the aurora behind it, the light comes from above.
  const bevel = smoothstep(-0.34, -0.04, d)
  const bent = vec2(s.uv.x - sign(s.a.x) * bevel * 0.05 - (facet - 0.5) * 0.02, s.uv.y - sign(s.a.y) * bevel * 0.09)
  const behind = vec3(sky.sample(bent).rgb)
  const lit = bevel * smoothstep(-0.2, 0.9, s.a.y - abs(s.a.x) * 0.12)
  const dark = bevel * smoothstep(0.1, -0.9, s.a.y)
  const sheen = smoothstep(0.1, 0.95, s.a.y) * (1 - bevel) * 0.22
  const streak = smoothstep(0.05, 0, abs(s.a.x * 0.9 + s.a.y * 0.24 - (s.b.w - 0.5) * 1.1 - 0.16)) * 0.16
  const ink = vec3(behind * (0.8 + s.b.rgb) + s.b.rgb * (0.3 + facet * 0.16 + edge * 0.42 + lit * 0.5 + max(s.a.w - 10, 0) * 0.7) * (1 - dark * 0.45) + lit * 0.34 + sheen + streak)
  return vec4(clamp(ink, 0, 1) * inside, inside * 0.94)
})

// Shards: six per crystal, falling and spinning.
const shards = shapes({ count: 3, instances: 432, cover: 0.4, draw: 'triangles', into: hull, blend: 'over' }, (v, i) => {
  const which = floor(i / 6)
  const n = i - which * 6
  const row = floor(which / 12)
  const col = which - row * 12
  const b = bricks.at(vec2(col, row))
  const t = min(b.y, 2)
  const alive = (1 - step(0.5, b.x)) * step(b.y, 1.5) * step(0.5, b.w)
  const f = field()
  const x = f.x + ((col + (n + 0.5) / 6) / 12 - 0.5) * f.y * 0.94 + (noise(i, 1) - 0.5) * 0.36 * t
  const y = 0.95 - (row + 0.5) * 0.058 + (noise(i, 2) * 0.4 - 0.05) * t - 0.62 * t * t
  const turned = noise(i, 3) * 6 + t * (noise(i, 5) - 0.5) * 9 + v * 2.0944
  const big = (0.011 + 0.016 * noise(i, 6)) * alive * smoothstep(1.5, 0.7, t)
  const spotAt = vec2(place(x + cos(turned) * big, y + sin(turned) * big * (0.4 + 0.6 * abs(cos(t * 4 + i)))))
  const tint = vec4(pal(0.42 + row * 0.13 + col * 0.022 + game.at(vec2(1, 0)).x) * (0.35 + 0.4 * noise(i, 8)), 1)
  const more = vec4(step(v, 0.5), step(0.5, v) * step(v, 1.5), step(1.5, v), 0)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const near = min(min(s.b.x, s.b.y), s.b.z)
  return vec4(clamp(s.a.rgb * (0.7 + exp(-near * 14)), 0, 1) * 0.85, 0.85)
})

// The paddle (3) and the orbs with their tails (0-2).
const orbs = shapes({ count: 4, instances: 4, cover: 0.2, draw: 'strip', into: glow, blend: 'add', clear: true }, (v, i) => {
  const b = ball.at(vec2(i, 0))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const pad = step(2.5, i)
  const go = vec2(normalize(vec2(b.z + 0.0001, b.w)))
  const back = cx * 0.075 - 0.05
  const bx = b.x + go.x * back - go.y * cy * 0.03
  const by = b.y + go.y * back + go.x * cy * 0.03
  const spotAt = vec2(place(mix(bx, b.x + cx * 0.15, pad), mix(by, low() + cy * 0.04, pad)))
  const tint = vec4(cx, cy, pad, ball.at(vec2(i, 1)).z)
  const more = vec4(pal(0.1 + i * 0.3 + game.at(vec2(1, 0)).x), 1 - 0.75 * smoothstep(3, 7, ball.at(vec2(3, 0)).z))
  return { at: spotAt, a: tint, b: more }
}, s => {
  if (s.a.z > 0.5) {
    const d = length(vec2(max(abs(s.a.x * 0.15) - 0.095, 0), s.a.y * 0.04)) - 0.009
    const core = smoothstep(0.0015, -0.0015, d)
    const tube2 = core * (0.35 + 0.65 * exp(-pow(abs(s.a.y - 0.05) * 9, 2)))
    return vec4((s.b.rgb * (tube2 * 1.1 + exp(-max(d, 0) * 130) * 0.5 * smoothstep(1, 0.7, abs(s.a.y))) + exp(-pow(abs(s.a.y - 0.07) * 16, 2)) * core * 0.8) * s.b.w * smoothstep(1, 0.9, abs(s.a.x)), 1)
  }
  const x = s.a.x * 0.075 - 0.05
  const y = s.a.y * 0.03
  const d = length(vec2(x, y))
  const tail = exp(-pow(abs(y) * 190, 2)) * smoothstep(-0.125, 0, x) * step(x, 0) * 0.5
  const ring = smoothstep(0.013, 0.011, d)
  return vec4(s.b.rgb * (tail + exp(-d * 90) * 0.7) * smoothstep(1, 0.7, abs(s.a.y)) * smoothstep(1, 0.75, abs(s.a.x)) + ring * (0.42 + s.b.rgb * 0.5) * (0.55 + 0.45 * smoothstep(0.013, 0, d)) + exp(-dot(vec2(x - 0.003, y - 0.004), vec2(x - 0.003, y - 0.004)) * 90000) * 0.9, 1)
})

// Bloom: two light passes.
const haze = buffer({ scale: 0.25, float: 16 }, p => {
  let sum = vec3(0, 0, 0)
  for (let i = -4; i < 5; i++) {
    const spot = vec2(p.uv.x + i * 0.0055 / ratio(), p.uv.y)
    sum = vec3(sum + (glow.sample(spot).rgb + max(vec3(sky.sample(spot).rgb - 0.62), vec3(0, 0, 0)) * 0.7 + hull.sample(spot).rgb * 0.3) * exp(-i * i * 0.13))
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
  const floorY = low() - 0.05
  const under = step(p.uv.y, floorY)
  const wave = sin(p.uv.y * 160 + time * 1.2) * 0.0022 + sin(p.uv.x * 40 + time * 0.7) * 0.0015
  const spot = vec2(p.uv.x + wave * under, mix(p.uv.y, floorY * 2 - p.uv.y + wave, under))
  let color = vec3(sky.sample(spot).rgb * mix(1, 0.6, under))
  const cell = vec2(floor(p.point / 34))
  const star = noise(cell.x, cell.y)
  const seat = vec2(fract(p.point / 34) - 0.5 - vec2(noise(star, 1) - 0.5, noise(star, 2) - 0.5) * 0.7)
  color = vec3(color + smoothstep(0.045, 0.01, length(seat)) * step(0.72, star) * 0.5 * (1 - under))
  const back = hull.sample(vec2(spot.x, spot.y + 0.03 * under))
  color = vec3(color + (back.rgb * 0.35 + glow.sample(spot).rgb * 0.45) * under * smoothstep(0, floorY, p.uv.y))
  color = vec3(color + pal(0.5 + game.at(vec2(1, 0)).x) * exp(-abs(p.uv.y - floorY) * 70) * 0.16)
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
  // What you steer stays sharp, unless you shake it.
  const me = ball.at(vec2(3, 0))
  const far = length(vec2(max(abs((p.uv.x - 0.5) * ratio() - me.x) - 0.12, 0), p.uv.y - low()))
  const own = smoothstep(0.03 + 0.02, 0.03, far) * smoothstep(2, 0.8, me.z)
  const hudZone = smoothstep(composer.z, composer.z + 0.03, p.uv.x) * step(0.1, composer.z) * smoothstep(composer.w + 0.08, composer.w + 0.03, p.uv.y) * smoothstep(0.5, 0.85, hull.sample(p.uv).a)
  const wild = smoothstep(0, 1, calm.sample(p.uv).x) * (1 - hudZone) * (1 - own)
  const old = shown.at(p.cell)
  return vec4(vec3(mix(old.rgb, full.at(p.cell).rgb, old.a < 0.5 ? 1 : 1 - wild * exp(-dt * 5))), 1)
})

export default shader({
  fps: 60,
  passes: [ball, bricks, game, sky, glow, hull, glass, shards, orbs, hud, haze, bloom, aura, full, guard, calm, shown, picture(p => {
    return vec4(shown.sample(p.uv).rgb, 1)
  })],
})

import { type Buffer, abs, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, max, min, mix, mod, picture, pointers, pow, shader, shapes, sign, sin, size, smoothstep, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Tower: stack the slabs, from sunset to the stars.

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
const hull = buffer({ scale: 1.5 })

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

// A view from above and aside: the tower stands a little right of the chat.
const iso = (x: number, y: number, z: number, lift: number): vec2 => {
  const mid = composer.z > 0.1 ? mix((composer.x + composer.z) * 0.5, 1, 0.08) : 0.6
  return vec2(mid * 2 - 1 + (x - z) * 0.2 / ratio(), (0.42 + (y - lift) * 0.078 - (x + z) * 0.052) * 2 - 1)
}

const sway = (phase: number): number => {
  return sin(phase) * 2.3
}

// 0: floor, phase, event (1 placed, 2 perfect, 3 fallen), age. 1: the last one placed (x, z, widths).
// 2: the piece cut off. 3: height of the view, floor of the cut, axis, restlessness.
const move: Buffer = buffer({ size: [4, 1], float: 32, filter: 'nearest' }, p => {
  const now = move.at(vec2(0, 0))
  const top = move.at(vec2(1, 0))
  const cut = move.at(vec2(2, 0))
  const eye = move.at(vec2(3, 0))
  const axis = mod(now.x, 2)
  const at = sway(now.y)
  const mid = mix(top.x, top.y, axis)
  const wide = mix(top.z, top.w, axis)
  const off = at - mid
  let press = clicked()
  if (mouse().z < 0.5 && abs(off) < 0.05 + 0.12 * noise(now.x, 3) && now.w > 1) {
    press = 1
  }
  if (now.x < 0.5) {
    if (p.cell.x < 0.5) {
      return vec4(1, 0, 0, 9)
    }
    if (p.cell.x < 1.5) {
      return vec4(0, 0, 1.7, 1.7)
    }
    return p.cell.x < 2.5 ? vec4(0, 0, 0, 0) : vec4(eye.x, 0, 0, 0)
  }
  if (p.cell.x > 2.5 && press < 0.5) {
    return vec4(mix(eye.x, now.x, 1 - exp(-dt * 2.6)), eye.yzw)
  }
  if (press < 0.5 || now.w < 0.18) {
    if (p.cell.x < 0.5) {
      return vec4(now.x, now.y + dt * (1.35 + min(now.x * 0.032, 2)), now.z, min(now.w + max(dt, 0.001), 9))
    }
    return move.at(p.cell)
  }
  const left = wide - abs(off)
  const good = step(abs(off), 0.09)
  if (left <= 0.02) {
    if (p.cell.x < 0.5) {
      return vec4(1, 0, 3, 0)
    }
    if (p.cell.x < 1.5) {
      return vec4(0, 0, 1.7, 1.7)
    }
    if (p.cell.x < 2.5) {
      return vec4(mix(at, top.x, axis), mix(top.y, at, axis), top.z, top.w)
    }
    return vec4(eye.x, now.x, axis, 0)
  }
  const size2 = good > 0.5 ? min(wide + 0.04, 1.7) : left
  const mid2 = good > 0.5 ? mid : mid + off * 0.5
  if (p.cell.x < 0.5) {
    return vec4(now.x + 1, (mod(now.x, 4) < 1.5 ? 1 : -1) * 1.5708, 1 + good, 0)
  }
  if (p.cell.x < 1.5) {
    return vec4(mix(mid2, top.x, axis), mix(top.y, mid2, axis), mix(size2, top.z, axis), mix(top.w, size2, axis))
  }
  if (p.cell.x < 2.5) {
    const far = mid + sign(off) * (wide + abs(off)) * 0.5
    const bit = abs(off) * (1 - good)
    return vec4(mix(far, top.x, axis), mix(top.y, far, axis), mix(bit, top.z, axis), mix(top.w, bit, axis))
  }
  return vec4(eye.x, now.x, axis, 0)
})

// The last 16 slabs.
const stack: Buffer = buffer({ size: [16, 1], float: 32, filter: 'nearest' }, p => {
  const now = move.at(vec2(0, 0))
  if (now.w <= 0 && mod(now.x - 1, 16) > p.cell.x - 0.5 && mod(now.x - 1, 16) < p.cell.x + 0.5) {
    return move.at(vec2(1, 0))
  }
  const old = stack.at(p.cell)
  return old.z < 0.01 || (now.w <= 0 && now.z > 2.5) ? vec4(0, 0, 1.7, 1.7) : old
})

const game: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, p => {
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  const step2 = move.at(vec2(0, 0))
  const event = step2.w <= 0 ? step2.z : 0
  let points = now.x
  let combo = now.y
  if (event > 2.5) {
    points = 0
    combo = 0
  } else if (event > 1.5) {
    combo = min(combo + 1, 10)
    points += 1 + combo
  } else if (event > 0.5) {
    combo = 0
    points += 1
  }
  if (p.cell.x < 0.5) {
    return vec4(min(points, 9999), combo, 0, max(now.w, min(points, 9999)))
  }
  return vec4(mix(mood.x, step2.x * 0.012, 1 - exp(-dt)), max(step(2.5, event), mood.y * exp(-dt * 2)), 0, max(step(1.5, event) * step(event, 2.5), mood.w * exp(-dt * 2.2)))
})

// Sky: sunset below, stars above. The sea of clouds sinks as you climb.
const sky = buffer({ scale: 0.4, float: 16 }, p => {
  const lift = move.at(vec2(3, 0)).x
  const high = smoothstep(0, 45, lift)
  const y = p.uv.y + min(lift * 0.004, 0.2)
  const x = (p.uv.x - 0.5) * ratio()
  const dusk = vec3(mix(vec3(mix(vec3(0.62, 0.2, 0.2), vec3(0.26, 0.07, 0.32), smoothstep(0.2, 0.55, y))), vec3(0.03, 0.03, 0.13), smoothstep(0.5, 1, y)))
  const night = vec3(mix(vec3(0.09, 0.06, 0.26), vec3(0.005, 0.006, 0.03), smoothstep(0.1, 0.8, y)))
  let color = vec3(mix(dusk, night, high))
  const sunY = 0.42 - lift * 0.006
  const d = length(vec2(x - 0.42, p.uv.y - sunY))
  const slats = smoothstep(0.02, 0.3, abs(fract((p.uv.y - sunY) * 34) - 0.5) + smoothstep(-0.12, 0.08, p.uv.y - sunY) * 0.4)
  color = vec3(color + vec3(1, 0.42, 0.24) * smoothstep(0.2, 0.195, d) * slats * 0.75 + vec3(1, 0.3, 0.3) * exp(-d * 4.5) * 0.34)
  for (let k = 0; k < 4; k++) {
    let cx = x * (2.2 - k * 0.35) + time * (0.012 + k * 0.007) + k * 3.7
    let hill = 0
    let gain = 0.5
    for (let j = 0; j < 4; j++) {
      hill += gain * abs(sin(cx + sin(cx * 0.7 + k) * 0.8))
      cx = cx * 2.03 + 1.3
      gain *= 0.5
    }
    const line = 0.32 - k * 0.085 - lift * 0.005 + hill * 0.11
    const body = smoothstep(0.012, -0.03, p.uv.y - line)
    const rim = exp(-abs(p.uv.y - line) * 42) * body
    const ink = vec3(mix(vec3(0.3, 0.09, 0.26), vec3(0.07, 0.03, 0.14), k / 3) * (1 - high * 0.6) + vec3(1, 0.42, 0.4) * rim * 0.4 * exp(-abs(x - 0.42) * 1.4))
    color = vec3(mix(color, ink, body * 0.92))
  }
  return vec4(color, 1)
})

// 16 slabs, then the one that moves, then the piece that falls. Three faces each.
const slabs = shapes({ count: 18, instances: 18, cover: 0.42, draw: 'triangles', into: hull, blend: 'over', clear: true }, (v, i) => {
  const now = move.at(vec2(0, 0))
  const eye = move.at(vec2(3, 0))
  const top = move.at(vec2(1, 0))
  const cut = move.at(vec2(2, 0))
  const axis = mod(now.x, 2)
  let level = now.x - 16 + i
  let b = vec4(stack.at(vec2(mod(level, 16), 0)))
  let y = level
  let show = step(-14.5, level)
  if (i > 16.5) {
    b = vec4(cut)
    level = eye.y
    y = eye.y - now.w * now.w * 9 - now.w
    show = step(0.01, min(cut.z, cut.w)) * step(now.w, 1.4) * step(0.5, now.z)
  } else if (i > 15.5) {
    b = vec4(mix(sway(now.y), top.x, axis), mix(top.y, sway(now.y), axis), top.z, top.w)
    level = now.x
    y = now.x + 0.12 * exp(-now.w * 6)
  }
  const face = floor(v / 6)
  const k = v - face * 6
  const s = step(0.5, k) * step(k, 2.5) + step(3.5, k) * step(k, 4.5)
  const t = step(1.5, k) * step(k, 2.5) + step(3.5, k)
  const sx = (face < 0.5 ? s - 0.5 : face < 1.5 ? 0.5 : s - 0.5) * b.z
  const sz = (face < 0.5 ? t - 0.5 : face < 1.5 ? s - 0.5 : 0.5) * b.w
  const sy = face < 0.5 ? 1 : t
  const spotAt = vec2(iso(b.x + sx, y + sy * 0.98, b.y + sz, eye.x) * show - (1 - show) * 3)
  const lit = face < 0.5 ? 1 : face < 1.5 ? 0.42 : 0.7
  // The rooms light up once a floor is in place.
  const home = i < 14.5 ? 1 : i < 15.5 ? smoothstep(0.1, 0.7, now.w) : 0
  const tint = vec4(pal(level * 0.05 + 0.86) * lit * (0.66 + 0.06 * mod(level, 2)), face + 4 * mod(level, 60) + home * 0.4)
  const more = vec4(s, t, (i < 15.5 ? step(14.5, i) : 0) + 2 * floor((face < 0.5 ? 1 : face < 1.5 ? b.w : b.z) * 40), smoothstep(now.x - 13, now.x - 5, level))
  return { at: spotAt, a: tint, b: more }
}, s => {
  const mood = game.at(vec2(1, 0))
  const face = mod(floor(s.a.w + 0.05), 4)
  const level = floor((s.a.w + 0.05) / 4)
  const home = clamp((fract(s.a.w + 0.05) - 0.05) * 2.5, 0, 1)
  const wide = floor(s.b.z / 2) / 40
  const last = s.b.z - floor(s.b.z / 2) * 2
  const near = min(min(s.b.x, 1 - s.b.x), min(s.b.y, 1 - s.b.y))
  const edge = exp(-near * 34)
  let ink = vec3(s.a.rgb)
  if (face < 0.5) {
    // The roof: a pale deck with a lit border and the sky sliding over it.
    const inner = exp(-pow(abs(near - 0.09) * 60, 2))
    const sheen = smoothstep(0.25, 1.1, s.b.x * 0.7 + s.b.y * 0.6)
    ink = vec3(ink * (0.72 + sheen * 0.42) + vec3(1, 0.72, 0.6) * sheen * 0.13 + ink * inner * 0.55 + edge * 0.3 + last * mood.w * 0.4)
  } else {
    // The sides: glass floors at dusk, some rooms still lit.
    const count = max(floor(wide * 6.5 + 0.5), 1)
    const col = s.b.x * count
    const row = s.b.y * 2
    const room = noise(floor(col) + face * 17, level * 3 + floor(row))
    const pane = smoothstep(0.44, 0.36, abs(fract(col) - 0.5)) * smoothstep(0.42, 0.32, abs(fract(row) - 0.5)) * smoothstep(0.02, 0.06, near)
    const dusk = 0.75 + 0.5 * s.b.y
    const mirror = vec3(mix(vec3(0.16, 0.07, 0.24), vec3(0.95, 0.42, 0.42), smoothstep(0.1, 1, s.b.y * 0.6 + s.b.x * 0.4) * (face > 1.5 ? 0.35 : 0.8)))
    const lamp = step(0.6, room) * home
    const glassInk = vec3(mix(vec3(mirror * 0.42 + s.a.rgb * 0.35), vec3(1, 0.78, 0.46) * (0.7 + room * 0.45), lamp))
    ink = vec3(mix(vec3(ink * dusk), glassInk, pane * (0.25 + 0.63 * home)) + s.a.rgb * edge * 0.5 + smoothstep(0.93, 1, s.b.y) * 0.22)
    ink = vec3(ink * (0.55 + 0.45 * smoothstep(0, 0.16, s.b.y)) + last * mood.w * s.a.rgb * 0.3)
  }
  const fade = 0.25 + 0.75 * s.b.w
  return vec4(clamp(ink, 0, 1) * fade, 1)
})

// A ring of light for a perfect one.
const ring = shapes({ count: 4, instances: 1, cover: 0.29, draw: 'strip', into: glow, blend: 'add', clear: true }, (v, i) => {
  const now = move.at(vec2(0, 0))
  const top = move.at(vec2(1, 0))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const big = 1.2 + 1.6 * (1 - exp(-now.w * 3.5))
  const spotAt = vec2(iso(top.x + cx * big, now.x, top.y + cy * big, move.at(vec2(3, 0)).x))
  const tint = vec4(cx, cy, step(1.5, now.z) * step(now.z, 2.5) * smoothstep(0.8, 0, now.w), top.z * 0.5 / big)
  const more = vec4(pal(now.x * 0.05 + 0.9), 0)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const d = max(abs(s.a.x), abs(s.a.y))
  return vec4((s.b.rgb * 0.6 + 0.2) * exp(-pow(abs(d - 0.9) * 26, 2)) * s.a.z, 1)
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
const hud = shapes({ count: 4, instances: 1, cover: 0.031, draw: 'strip', into: hull, blend: 'over' }, (v, i) => {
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
  const lift = move.at(vec2(3, 0)).x
  let color = vec3(sky.sample(p.uv).rgb)
  const at = vec2(p.point.x, p.point.y - lift * 6)
  const cell = vec2(floor(at / 30))
  const star = noise(cell.x * 0.37, cell.y * 0.51)
  const seat = vec2(fract(at / 30) - 0.5 - vec2(noise(star, 1) - 0.5, noise(star, 2) - 0.5) * 0.7)
  color = vec3(color + smoothstep(0.055, 0.01, length(seat)) * step(0.6, star) * (0.2 + star * 0.6) * smoothstep(0.6 - min(lift * 0.02, 0.5), 1, p.uv.y))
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
  return vec4(vec3(mix(old.rgb, full.at(p.cell).rgb, old.a < 0.5 ? 1 : 1 - wild * exp(-dt * 11))), 1)
})

export default shader({
  fps: 60,
  passes: [move, stack, game, sky, glow, hull, slabs, ring, hud, haze, bloom, aura, full, guard, calm, shown, picture(p => {
    return vec4(shown.sample(p.uv).rgb, 1)
  })],
})

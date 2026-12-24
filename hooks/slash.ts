import { abs, atan, type Buffer, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, max, min, mix, mod, normalize, picture, pointers, pow, shader, shapes, sin, size, smoothstep, sqrt, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Slash: gems leap out of the mist, your mouse is the blade. Spare the dark ones.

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

// 18 places of the blade: 0 is now. z is speed, w marks the first frame.
const blade: Buffer = buffer({ size: [18, 1], float: 32, filter: 'nearest' }, p => {
  const now = blade.at(vec2(0, 0))
  if (p.cell.x > 0.5) {
    return blade.at(vec2(p.cell.x - 1, 0))
  }
  const m = mouse()
  const f = field()
  let to = vec2(m.xy)
  if (m.z < 0.5) {
    // Nobody at the mouse: sweep through the nearest gem.
    to = vec2(f.x + sin(time * 1.3) * f.y * 0.3, 0.5 + 0.2 * cos(time * 1.7))
    let best = 9
    for (let i = 0; i < 9; i++) {
      const g = gems.at(vec2(i, 0))
      const s = gems.at(vec2(i, 1))
      const d = length(vec2(g.xy - now.xy))
      if (s.y > 0.5 && s.y < 1.5 && s.x < 1000 && g.y > 0.32 && d < best) {
        best = d
        to = vec2(g.xy + (g.xy - now.xy) / max(d, 0.02) * 0.12)
      }
    }
    to = vec2(mix(now.xy, to, 1 - exp(-dt * 9)))
  }
  if (now.w < 0.5) {
    return vec4(to, 0, 1)
  }
  return vec4(to, mix(now.z, length(vec2(to - now.xy)) / max(dt, 0.004), 0.5), 1)
})

// Row 0: place and speed. Row 1: seed (over 1000 for a dark one), state (0 waiting, 1 flying, 2 cut, 3 missed), age, angle of the cut.
const gems: Buffer = buffer({ size: [9, 2], float: 32, filter: 'nearest' }, p => {
  const i = p.cell.x
  const g = gems.at(vec2(i, 0))
  const s = gems.at(vec2(i, 1))
  const a = blade.at(vec2(0, 0))
  const b = blade.at(vec2(1, 0))
  const f = field()
  const row = p.cell.y
  const age = min(s.z + max(dt, 0.001), 20)
  const quick = 0.8 + hard() * 0.5
  if (s.y < 0.5 || s.y > 2.5) {
    const wait = 0.3 + noise(i, s.x) * (2.6 - hard() * 1.7) + step(s.x, 0.5) * i * 0.35
    if (age < wait || i > 3.5 + hard() * 6.5) {
      return row < 0.5 ? g : vec4(s.x, s.y, age, 0)
    }
    const seed = mod(mod(s.x, 1000) + 7 + i, 900) + 1
    const dark = step(noise(seed, 4), 0.08 + hard() * 0.24)
    const from = f.x + (noise(seed, 1) - 0.5) * f.y * 0.8
    const toX = f.x + (noise(seed, 2) - 0.5) * f.y * 0.5
    const rise = sqrt(1.5 * (0.72 + noise(seed, 3) * 0.24))
    return row < 0.5 ? vec4(from, -0.12, (toX - from) * 0.6, rise) : vec4(seed + dark * 1000, 1, 0, 0)
  }
  const step2 = dt * quick
  const moved = vec4(g.x + g.z * step2, g.y + g.w * step2, g.z, g.w - 0.75 * step2)
  if (s.y > 1.5) {
    return row < 0.5 ? moved : age > 1.5 ? vec4(s.x, 0, 0, 0) : vec4(s.x, 2, age, s.w)
  }
  if (moved.y < -0.16 && moved.w < 0) {
    return row < 0.5 ? moved : vec4(s.x, 3, 0, 0)
  }
  // The stroke is the segment between the last two places of the blade.
  const go = vec2(a.xy - b.xy)
  const t = clamp(dot(vec2(g.xy - b.xy), go) / max(dot(go, go), 0.000001), 0, 1)
  const near = length(vec2(g.xy - b.xy - go * t))
  const spare = step(mouse().z, 0.5) * step(1000, s.x)
  if (near < 0.07 && a.z > 0.55 && spare < 0.5 && g.y > 0) {
    return row < 0.5 ? vec4(moved.x, moved.y, g.z * 0.5, max(g.w * 0.4, 0.12)) : vec4(s.x, 2, 0, atan(go.y, go.x))
  }
  return row < 0.5 ? moved : vec4(s.x, 1, age, 0)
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
    combo = max(combo - dt * 4, 0)
  }
  for (let i = 0; i < 9; i++) {
    const s = gems.at(vec2(i, 1))
    if (s.z <= 0) {
      if (s.y > 2.5 && s.x < 1000) {
        combo = 0
        points = max(points - 1, 0)
      }
      if (s.y > 1.5 && s.y < 2.5) {
        if (s.x > 1000) {
          hurt = 1
          combo = 0
          points = max(points - 20, 0)
        } else {
          points += 1 + floor(combo / 3)
          combo = min(combo + 1, 10)
          left = 3.2
          joy = 1
        }
      }
    }
  }
  if (p.cell.x < 0.5) {
    return vec4(min(points, 9999), combo, left, max(now.w, min(points, 9999)))
  }
  return vec4(mix(mood.x, floor(points / 60) * 0.17, 1 - exp(-dt * 0.7)), max(hurt, mood.y * exp(-dt * 1.8)), 0, max(joy, mood.w * exp(-dt * 3)))
})

const mist = (x: number, y: number): number => {
  let a = x
  let b = y
  for (let i = 1; i < 5; i++) {
    a += 0.8 / i * sin(i * 1.5 * b + time * 0.13 + i)
    b += 0.7 / i * cos(i * 1.7 * a - time * 0.09 + i * 2)
  }
  return 0.5 + 0.5 * sin(a + b)
}

// A bamboo grove under a giant moon.
const grove = buffer({ float: 16 }, p => {
  const mood = game.at(vec2(1, 0))
  const f = field()
  const x = (p.uv.x - 0.5) * ratio() - f.x
  const y = p.uv.y
  const cold = pal(mood.x + 0.6)
  const air = vec3(mix(cold, vec3(0.45, 0.62, 0.85), 0.45))
  let color = vec3(mix(vec3(air * 0.2), vec3(air * 0.045), smoothstep(0.05, 1, y)))
  const mx = x - 0.24
  const my = y - 0.63
  const d = length(vec2(mx, my))
  const seas = mist(mx * 7 + 4, my * 7 + 1)
  const grain = mist(mx * 21, my * 19 + 5)
  // Craters: a dark floor and a rim that catches the light.
  let pits = 0
  for (let i = 0; i < 9; i++) {
    const cs = noise(i, 61)
    const ca = noise(i, 62) * 6.2832
    const cr = 0.012 + cs * cs * 0.04
    const cq = vec2(mx - cos(ca) * 0.235 * sqrt(noise(i, 63)), my - sin(ca) * 0.235 * sqrt(noise(i, 63)))
    const cd = length(cq) / cr
    pits += (exp(-pow(abs(cd - 1) * 5, 2)) * dot(cq, vec2(0.7, 0.7)) / cr * 0.17 - smoothstep(1, 0.7, cd) * 0.09) * smoothstep(1.6, 1.3, cd)
  }
  const disc = smoothstep(0.272, 0.2695, d)
  const face = vec3(mix(vec3(0.97, 0.94, 0.86), vec3(mix(cold, vec3(0.7, 0.72, 0.78), 0.6)), smoothstep(0.35, 0.8, seas) * 0.5) * (0.84 + grain * 0.12 + pits) * (1 - 0.35 * smoothstep(0.1, 0.27, d)))
  color = vec3(mix(vec3(color + air * exp(-d * 3.2) * 0.42), face, disc * 0.86))
  // Three depths of cane; the nearest is almost black.
  for (let k = 0; k < 3; k++) {
    const grid = 5.6 - k * 1.5
    const lane2 = floor(x * grid + k * 3.3)
    for (let j = -1; j < 2; j++) {
      const id = lane2 + j
      const seed = noise(id, 11 + k * 5)
      const lean = (seed - 0.5) * 0.16 + 0.018 * (k + 1) * sin(time * 0.5 + seed * 6 + y * 1.6)
      const at = (id + 0.15 + seed * 0.7 - k * 3.3) / grid + lean * y
      const wide = (0.0065 + k * 0.0055) * (0.75 + seed * 0.5)
      const off = (x - at) / wide
      const seg = y * (6.5 - k * 1.4) + seed * 5
      const knot = exp(-pow(abs(fract(seg) - 0.5) * 26, 2))
      const cane = smoothstep(1.12, 0.92, abs(off) - knot * 0.22) * step(0.34, seed)
      const round = 0.3 + 0.7 * exp(-pow(abs(off - 0.45) * 1.9, 2))
      const tone = vec3(air * mix(0.24, 0.035, k * 0.5) * (0.65 + round * (1 - knot * 0.7)) + air * round * exp(-abs(x - 0.24) * 3) * 0.07 * (k + 1) * 0.5)
      color = vec3(mix(color, tone, cane))
      // Leaves hang from the knots.
      const side = noise(id, floor(seg) + 40) < 0.5 ? -1 : 1
      const lx = (x - at) * side
      const ly = (fract(seg) - 0.5) / (6.5 - k * 1.4)
      const reach2 = 0.075 + k * 0.03
      const blade2 = smoothstep(0.0045 + k * 0.002, 0.001, abs(ly + lx * (0.35 + seed * 0.5) + 0.004 * sin(time * 0.9 + id)) - 0.007 * (1 + k * 0.5) * smoothstep(0, 0.3, lx / reach2) * smoothstep(1, 0.4, lx / reach2)) * step(0, lx) * step(lx, reach2) * step(0.34, seed)
      color = vec3(mix(color, vec3(air * mix(0.22, 0.04, k * 0.5)), blade2))
    }
    const fogBand = mist(x * (1.4 + k * 0.5) + k * 4 + time * 0.03, y * 4 + k * 2) * smoothstep(0.62 - k * 0.12, 0.02, y)
    color = vec3(mix(color, vec3(air * (0.3 + 0.12 * k)), fogBand * (0.5 - k * 0.08)))
  }
  // Fireflies.
  const fx = x * 7 + 0.35 * sin(time * 0.4 + y * 5)
  const fy = y * 7 - time * 0.09
  const fs = noise(floor(fx) + 5, floor(fy) + 70)
  const fd = length(vec2(fract(fx) - 0.5 - 0.3 * sin(time * 0.5 + fs * 40), fract(fy) - 0.5 - 0.3 * cos(time * 0.37 + fs * 60)))
  color = vec3(color + vec3(0.95, 0.9, 0.45) * (smoothstep(0.045, 0.015, fd) + exp(-fd * 13) * 0.35) * step(0.7, fs) * (0.5 + 0.4 * sin(time * 0.9 + fs * 90)) * smoothstep(0.85, 0.5, y))
  return vec4(color, 1)
})

// Nine gems, two halves each.
const jewels = shapes({ count: 4, instances: 18, cover: 0.15, draw: 'strip', into: hull, blend: 'over', clear: true }, (v, i) => {
  const which = floor(i / 2)
  const half2 = mod(i, 2)
  const g = gems.at(vec2(which, 0))
  const s = gems.at(vec2(which, 1))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const cut = step(1.5, s.y) * step(s.y, 2.5)
  const on = max(cut, step(0.5, s.y) * step(s.y, 1.5) * step(half2, 0.5))
  const side = half2 < 0.5 ? 1 : -1
  const run = cut * (0.02 + s.z * 0.16)
  const big = 0.104
  const live = on * mix(1, smoothstep(1.4, 0.8, s.z), cut)
  const x = g.x - sin(s.w) * side * run + cx * big
  const y = g.y + cos(s.w) * side * run + cy * big
  const show = step(0.01, live)
  const spotAt = vec2(place(x, y) * show - (1 - show) * 3)
  const tint = vec4(cx * 1.15, cy * 1.15, cut * side, s.w + cut * side * s.z * 1.1)
  const more = vec4(s.x, live, s.z, cut * side * s.z * 1.1)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const mood = game.at(vec2(1, 0))
  const dark = step(1000, s.b.x)
  const seed = mod(s.b.x, 1000)
  // Turn the half with its own spin, then trace a ray through eight facet pairs.
  const c0 = cos(s.b.w)
  const s0 = sin(s.b.w)
  const px = s.a.x * c0 + s.a.y * s0
  const py = s.a.y * c0 - s.a.x * s0
  const yaw = time * (0.3 + noise(seed, 5) * 0.25) + seed
  const pitch = 0.5 + 0.35 * sin(time * 0.4 + seed)
  const cy = cos(yaw)
  const sy = sin(yaw)
  const cp = cos(pitch)
  const sp = sin(pitch)
  const ox = px * cy
  const oy = py * cp + px * sy * sp
  const oz = py * sp - px * sy * cp
  const dx = sy
  const dy = -cy * sp
  const dz = cy * cp
  const from = vec3(ox, oy, oz)
  const way = vec3(dx, dy, dz)
  const tall = 0.62 + noise(seed, 6) * 0.2
  let tIn = -9
  let tNext = -9
  let tOut = 9
  let face = vec3(0, 0, 1)
  let back = vec3(0, 0, 1)
  for (let i = 0; i < 8; i++) {
    const a = i * 0.7854 + step(3.5, i) * 0.3927
    let n = vec3(cos(a) * 0.96, 0.28, sin(a) * 0.96)
    let w = 0.66
    if (i > 3.5) {
      n = vec3(cos(a) * 0.62, 0.785, sin(a) * 0.62)
      w = tall
    }
    if (i > 6.5) {
      n = vec3(0, 1, 0)
      w = tall * 0.92
    }
    const nd = dot(n, way)
    const no = dot(n, from)
    const flip = nd > 0 ? 1 : -1
    const speed = max(abs(nd), 0.0001)
    const lo = (-w - no * flip) / speed
    const hi = (w - no * flip) / speed
    if (lo > tIn) {
      tNext = tIn
      tIn = lo
      face = vec3(n * -flip)
    } else {
      tNext = max(tNext, lo)
    }
    if (hi < tOut) {
      tOut = hi
      back = vec3(n * flip)
    }
  }
  const thick = tOut - tIn
  const inside = smoothstep(0, 0.035, thick)
  // Which side of the cut this half keeps.
  const across = (s.a.y * cos(s.a.w) - s.a.x * sin(s.a.w)) * s.a.z
  const keep = abs(s.a.z) > 0.5 ? smoothstep(-0.012, 0.012, across) : 1
  const lamp = vec3(normalize(vec3(0.5 * cy - 0.62 * sy, 0.72, -0.5 * sy - 0.62 * cy)))
  const lit = max(dot(face, lamp), 0)
  const deep = 0.5 + 0.5 * dot(back, lamp)
  const seam = exp(-(tIn - tNext) * 30)
  const fres = pow(1 - min(abs(dot(face, way)), 1), 2.5)
  const hue = mood.x + noise(seed, 7) * 0.75
  const body = vec3(mix(pal(hue), pal(hue + 0.16), deep) * (0.24 + deep * deep * 0.85) + pal(hue + 0.3) * pow(deep, 6) * 0.55)
  let ink = vec3(body * (0.68 + lit * 0.4) + pow(lit, 14) * 0.85 + seam * 0.34 + pal(hue + 0.45) * fres * 0.5)
  // Dark ones: obsidian with an ember inside.
  const ember = exp(-length(vec2(px, py)) * 4.2)
  ink = vec3(mix(ink, vec3(vec3(0.018, 0.014, 0.026) + lit * 0.09 + pow(lit, 14) * 0.4 + vec3(1, 0.12, 0.1) * (seam * 0.55 + ember * 0.75)), dark))
  const hot = exp(-max(across, 0) * 15) * abs(s.a.z) * smoothstep(0.9, 0, s.b.z)
  ink = vec3(ink + mix(pal(hue + 0.1), vec3(1, 1, 1), 0.5) * hot * 0.6)
  const solid = inside * keep * s.b.y
  const r = length(s.a.xy)
  const halo = exp(-r * 3.4) * 0.3 * smoothstep(1.12, 0.7, r) * (1 - solid) * s.b.y * keep
  return vec4(vec3(clamp(ink, 0, 1.1)) * solid + mix(pal(hue), vec3(1, 0.08, 0.1), dark) * halo, solid)
})

// Blade ribbon (0-15), then twelve shards per gem.
const steel = shapes({ count: 4, instances: 124, cover: 0.12, draw: 'strip', into: glow, blend: 'add', clear: true }, (v, i) => {
  const mood = game.at(vec2(1, 0))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2)
  let x = 0
  let y = 0
  let power = 0
  let kind = 0
  let hue = 0.45
  let w = cy
  if (i < 15.5) {
    const a = blade.at(vec2(i + cy, 0))
    const b = blade.at(vec2(i + 1 + cy, 0))
    const go = vec2(normalize(vec2(a.x - b.x + 0.00001, a.y - b.y)))
    const back = (i + cy) / 16
    const wide = 0.0105 * (1 - back) * smoothstep(0, 0.12, back + 0.03)
    x = a.x - go.y * cx * wide
    y = a.y + go.x * cx * wide
    power = smoothstep(0.35, 1.1, a.z) * (1 - back) * a.w
    w = back
  } else {
    const k = i - 16
    const which = floor(k / 12)
    const g = gems.at(vec2(which, 0))
    const s = gems.at(vec2(which, 1))
    const a = noise(k, 3) * 6.2832
    const run = (0.05 + 0.2 * noise(k, 4)) * (1 - exp(-s.z * 3))
    const sx = cos(a) * run
    const sy = sin(a) * run - s.z * s.z * 0.12
    const spin = a + s.z * 5
    const cz = cy * 2 - 1
    x = g.x + sx + (cos(spin) * cx - sin(spin) * cz * 0.45) * 0.0085
    y = g.y + sy + (sin(spin) * cx + cos(spin) * cz * 0.45) * 0.0085
    power = smoothstep(1.1, 0.1, s.z) * step(1.5, s.y) * step(s.y, 2.5)
    kind = 1
    hue = s.x > 1000 ? 0 : noise(mod(s.x, 1000), 7) * 0.75
    w = cz
  }
  const show = step(0.003, power)
  const spotAt = vec2(place(x, y) * show - (1 - show) * 3)
  const tint = vec4(cx, w, kind, power)
  const more = vec4(pal(mood.x + hue), 0)
  return { at: spotAt, a: tint, b: more }
}, s => {
  if (s.a.z > 0.5) {
    const d = abs(s.a.x) + abs(s.a.y) * 0.7
    return vec4((s.b.rgb * 0.85 + 0.12) * smoothstep(1, 0.6, d) * s.a.w * 0.9, 1)
  }
  const line = exp(-s.a.x * s.a.x * 9)
  return vec4((s.b.rgb * smoothstep(1, 0, abs(s.a.x)) * 0.55 + line * 0.8) * s.a.w, 1)
})

// Bloom: two light passes.
const haze = buffer({ scale: 0.25, float: 16 }, p => {
  let sum = vec3(0, 0, 0)
  for (let i = -4; i < 5; i++) {
    const spot = vec2(p.uv.x + i * 0.0055 / ratio(), p.uv.y)
    sum = vec3(sum + (glow.sample(spot).rgb + max(vec3(grove.sample(spot).rgb - 0.62), vec3(0, 0, 0)) * 0.7 + hull.sample(spot).rgb * 0.3) * exp(-i * i * 0.13))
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
  let color = vec3(grove.sample(p.uv).rgb)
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
  return vec4(vec3(mix(old.rgb, full.at(p.cell).rgb, old.a < 0.5 ? 1 : 1 - wild * exp(-dt * 9))), 1)
})

export default shader({
  fps: 60,
  passes: [blade, gems, game, grove, glow, hull, jewels, steel, hud, haze, bloom, aura, full, guard, calm, shown, picture(p => {
    return vec4(shown.sample(p.uv).rgb, 1)
  })],
})

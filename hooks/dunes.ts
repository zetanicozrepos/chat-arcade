import { type Buffer, abs, atan, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, max, min, mix, mod, picture, pointers, pow, shader, shapes, sin, size, smoothstep, sqrt, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Dunes: hold to dive into the valleys, let go to fly off the crests. A sandstorm is behind you.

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

const WAVE = 0.0981748

// Everything repeats every 64 units, so the run never ends.
const sand = (x: number): number => {
  return 0.26 + 0.088 * sin(x * 30 * WAVE) + 0.02 * sin(x * 47 * WAVE + 1) + 0.028 * sin(x * 9 * WAVE + 2)
}

const slope = (x: number): number => {
  return (sand(x + 0.01) - sand(x - 0.01)) * 50
}

const held = (): number => {
  let on = 0
  for (const q of pointers) {
    if (q.down > 0.5 && q.gone <= 0) {
      on = 1
    }
  }
  return on
}

const seat = (): number => {
  const f = field()
  return f.x - f.y * 0.14
}

// 0: place and speed. 1: event (1 fair, 2 perfect, 3 rough, 4 storm), age, time in the air, distance count.
// 2: view height, storm gap, diving, restlessness.
const bird: Buffer = buffer({ size: [3, 1], float: 32, filter: 'nearest' }, p => {
  const me = bird.at(vec2(0, 0))
  const e = bird.at(vec2(1, 0))
  const run = bird.at(vec2(2, 0))
  if (me.z < 0.01) {
    return p.cell.x < 0.5 ? vec4(1, 0.5, 0.5, 0) : p.cell.x < 1.5 ? vec4(0, 9, 0, 0) : vec4(0, 1.2, 0, 0)
  }
  const auto = step(slope(me.x + 0.14), -0.12) * step(me.y, 0.75)
  let dive = held()
  if (mouse().z < 0.5) {
    dive = auto
  }
  const pull = mix(0.41, 1.75, dive)
  let vx = me.z
  let vy = me.w - pull * dt
  const x = me.x + vx * dt
  let y = me.y + vy * dt
  const floor2 = sand(x)
  let kind = e.x
  let age = min(e.y + max(dt, 0.001), 9)
  let air = e.z + dt
  if (y <= floor2) {
    const s = slope(x)
    const tx = 1 / sqrt(1 + s * s)
    const ty = s * tx
    const along = vx * tx + vy * ty
    const fit = along / max(length(vec2(vx, vy)), 0.01)
    if (air > 0.3) {
      kind = fit > 0.975 ? 2 : fit > 0.86 ? 1 : 3
      age = 0
    }
    const keep = clamp(along * (1 - dt * 0.05), 0.32 + hard() * 0.1, 1.16 + hard() * 0.3)
    vx = keep * tx
    vy = keep * ty
    y = floor2
    air = 0
  }
  // The storm speeds up with your score.
  let gap = run.y + (vx - (0.4 + hard() * 0.34)) * dt * 0.5
  if (gap < 0.12) {
    gap = 1
    kind = 4
    age = 0
  }
  if (p.cell.x < 0.5) {
    return vec4(mod(x, 64), min(y, 1.7), vx, vy)
  }
  if (p.cell.x < 1.5) {
    return vec4(kind, age, air, mod(e.w + vx * dt, 100))
  }
  return vec4(mix(run.x, max(y - 0.66, 0), 1 - exp(-dt * 4)), min(gap, 1.5), mix(run.z, dive, 1 - exp(-dt * 14)), 0)
})

const wake: Buffer = buffer({ size: [44, 1], float: 32, filter: 'nearest' }, p => {
  const me = bird.at(vec2(0, 0))
  if (p.cell.x < 0.5) {
    return vec4(me.xy, step(bird.at(vec2(1, 0)).z, 0.02), 1)
  }
  return wake.at(vec2(p.cell.x - 1, 0))
})

const game: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, p => {
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  const e = bird.at(vec2(1, 0))
  let points = now.x
  let combo = now.y
  let hurt = 0
  let joy = 0
  if (e.y <= 0) {
    if (e.x > 3.5) {
      points = max(points - 20, 0)
      combo = 0
      hurt = 1
    } else if (e.x > 2.5) {
      combo = 0
    } else {
      combo = e.x > 1.5 ? min(combo + 1, 10) : combo
      points += e.x + floor(combo / 2)
      joy = e.x - 1
    }
  }
  if (p.cell.x < 0.5) {
    return vec4(min(points, 9999), combo, 0, max(now.w, min(points, 9999)))
  }
  return vec4(mix(mood.x, floor(points / 60) * 0.17, 1 - exp(-dt * 0.6)), max(hurt, mood.y * exp(-dt * 1.6)), 0, max(joy, mood.w * exp(-dt * 2.4)))
})

const drift = (x: number, y: number): number => {
  let a = x
  let b = y
  for (let i = 1; i < 5; i++) {
    a += 0.8 / i * sin(i * 1.6 * b + time * 0.35 + i)
    b += 0.7 / i * cos(i * 1.8 * a + i * 2)
  }
  return 0.5 + 0.5 * sin(a + b)
}

const desert = buffer({ float: 16 }, p => {
  const me = bird.at(vec2(0, 0))
  const run = bird.at(vec2(2, 0))
  const mood = game.at(vec2(1, 0))
  const hue = mood.x
  const x = (p.uv.x - 0.5) * ratio()
  const y = p.uv.y
  // Sky from ember to deep blue, one great sun.
  const warm = pal(hue + 0.02)
  const cool = pal(hue + 0.62)
  const low = vec3(mix(vec3(1, 0.5, 0.26), warm, 0.35))
  let color = vec3(mix(vec3(low * 0.85), vec3(cool * 0.17 + vec3(0.02, 0.02, 0.07)), smoothstep(0.2, 0.95, y)))
  const sx = x - seat() - 0.42
  const sy = y - 0.62
  const d = length(vec2(sx, sy))
  color = vec3(color + low * (exp(-d * 3.4) * 0.42 + exp(-max(d - 0.16, 0) * 22) * 0.35))
  const disc = smoothstep(0.1665, 0.164, d)
  color = vec3(mix(color, vec3(mix(vec3(1.15, 0.4, 0.26), vec3(1.3, 1.02, 0.6), smoothstep(-0.16, 0.16, sy))), disc * 0.95))
  const seedS = noise(floor(x * 46), floor(y * 46))
  color = vec3(color + smoothstep(0.1, 0.02, length(vec2(fract(x * 46) - 0.5, fract(y * 46) - 0.5))) * step(0.955, seedS) * smoothstep(0.6, 1, y) * 0.6)
  const veil = drift(x * 1.1 + me.x * 0.0981748 * 0, y * 7) * exp(-pow(abs(y - 0.7) * 5, 2))
  color = vec3(mix(color, vec3(low * 0.8 + 0.12), pow(veil, 2) * 0.32))
  // A second, paler world high in the haze.
  const px = x - seat() + 0.34
  const py = y - 0.86
  const pd = length(vec2(px, py))
  const day = smoothstep(-0.05, 0.05, px * 0.8 - py * 0.5)
  color = vec3(color + (low * 0.5 + 0.2) * smoothstep(0.0615, 0.0595, pd) * day * (0.4 + 0.1 * sin(py * 190 + sin(px * 60)) ) * 0.8)
  // Four far ranges, each paler with distance, lit from the sun side.
  for (let k = 0; k < 4; k++) {
    const speed = 0.0625 * (k + 1)
    const w = x * (1.5 - k * 0.12) + (me.x * speed) + k * 7.3
    const f = 3 * 32 * WAVE / 4
    const crest = 0.45 - k * 0.055 - run.x * (0.1 + k * 0.09) + 0.045 * sin(w * f * 0.5) + 0.02 * sin(w * f + k * 2) + 0.012 * sin(w * f * 2 + 1)
    const fall = 0.0225 * f * cos(w * f * 0.5) + 0.02 * f * cos(w * f + k * 2) + 0.024 * f * cos(w * f * 2 + 1)
    const depth = crest - y
    const lit = smoothstep(-0.12, 0.14, -fall + 0.05)
    const near = (k + 1) / 5
    const base = vec3(mix(vec3(low * 0.72 + cool * 0.1), vec3(warm * 0.42 + cool * 0.14), near))
    const ink = vec3(base * mix(0.52, 1.08, lit * exp(-max(depth, 0) * 5)) + low * exp(-max(depth, 0) * 60) * 0.3 * lit)
    color = vec3(mix(color, ink, smoothstep(-0.0015, 0.0015, depth)))
    color = vec3(mix(color, vec3(low * 0.72), smoothstep(-0.0015, 0.0015, depth) * smoothstep(0, 0.22, depth) * 0.3 * (1 - near)))
  }
  // The dune under you: sharp crest, wind ripples, a soft lee side.
  const wx = me.x + x - seat()
  const wy = y + run.x
  const top = sand(wx)
  const depth = top - wy
  const sl = slope(wx)
  const lee = smoothstep(-0.32, 0.3, -sl)
  const flow = wx * 7.854 + wy * 74 + sin(wy * 21 + wx * 2.94524) * 0.9
  const ripple = (0.5 + 0.5 * sin(flow)) * exp(-max(depth, 0) * 4.5)
  const bodyInk = vec3(mix(vec3(cool * 0.2 + warm * 0.16), vec3(mix(vec3(0.95, 0.5, 0.26), warm, 0.45) * 0.8), lee * exp(-max(depth, 0) * 3.2) + 0.04))
  let near2 = vec3(bodyInk * (0.9 + ripple * mix(0.3, 0.09, smoothstep(0.22, 0.6, me.z))) + low * exp(-max(depth, 0) * 85) * (0.12 + lee * 0.34))
  const gx = wx * 150
  const gy = wy * 150
  const glint = step(0.986, noise(floor(gx), floor(gy))) * smoothstep(0.42, 0.1, length(vec2(fract(gx) - 0.5, fract(gy) - 0.5))) * exp(-max(depth, 0) * 9) * lee
  near2 = vec3(near2 + glint * 0.5 * smoothstep(0.8, 0.35, me.z))
  const shadow = exp(-pow(abs(x - seat()) * 26, 2)) * exp(-max(depth, 0) * 22) * exp(-max(me.y - sand(me.x), 0) * 5)
  near2 = vec3(near2 * (1 - shadow * 0.5))
  color = vec3(mix(color, near2, smoothstep(-0.0012, 0.0012, depth)))
  // Blown sand over the crest.
  const spray = exp(-max(-depth, 0) * 34) * step(depth, 0) * drift(wx * 7 - time * 1.4, wy * 26) * 0.16
  color = vec3(color + low * spray)
  // The storm wall.
  const edge = seat() - run.y * 0.62
  const puff = drift(x * 5 + time * 0.55, y * 4.4 - time * 0.25)
  const wall = smoothstep(0.12, -0.16, x - edge - (puff - 0.5) * 0.17 - 0.05 * sin(y * 7 + time * 0.5))
  const roil = drift(x * 8 + time * 0.8 + puff, y * 8)
  const dust = vec3(mix(vec3(0.16, 0.055, 0.05), vec3(low * 0.62), roil * (0.4 + 0.6 * smoothstep(0, 1, y))))
  color = vec3(mix(color, dust, wall * 0.93))
  return vec4(color, 1)
})

// Signed distance to a triangle whose corners run counterclockwise; below zero is inside.
const triangle = (x: number, y: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number => {
  const one = ((by - ay) * (x - ax) - (bx - ax) * (y - ay)) / length(vec2(bx - ax, by - ay))
  const two = ((cy - by) * (x - bx) - (cx - bx) * (y - by)) / length(vec2(cx - bx, cy - by))
  const three = ((ay - cy) * (x - cx) - (ax - cx) * (y - cy)) / length(vec2(ax - cx, ay - cy))
  return max(max(one, two), three)
}

// Scarf (0-41), then the bird, then sand sparks.
const flight = shapes({ count: 4, instances: 71, cover: 0.1, draw: 'strip', into: hull, blend: 'over', clear: true }, (v, i) => {
  const me = bird.at(vec2(0, 0))
  const e = bird.at(vec2(1, 0))
  const run = bird.at(vec2(2, 0))
  const mood = game.at(vec2(1, 0))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2)
  let x = 0
  let y = 0
  let kind = 0
  let power = 1
  let u = cx
  let w = cy * 2 - 1
  if (i < 41.5) {
    // Ribbon: each piece joins two past places.
    const k = 41 - i
    const a = wake.at(vec2(k + 1 - cy, 0))
    const back = (k + 1 - cy) / 43
    const wide = 0.0078 * (1 - back) + 0.001
    x = mod(a.x - me.x + 32, 64) - 32
    y = a.y + 0.03 + sin(time * 4 - back * 9) * 0.008 * back + cx * wide
    power = a.w * smoothstep(1, 0.55, back)
    w = back
  } else if (i < 42.5) {
    const turn = atan(me.w, me.z)
    const px = cx * 0.09
    const py = w * 0.09
    x = px * cos(turn) - py * sin(turn)
    y = me.y + 0.034 + px * sin(turn) + py * cos(turn)
    kind = 1
  } else {
    const a = 0.5 + noise(i, floor(e.w)) * 2.2
    const run2 = e.y * (0.18 + noise(i, 5) * 0.42)
    x = cos(a) * run2 + cx * 0.0042 - e.y * me.z
    y = sand(me.x - e.y * me.z) + sin(a) * run2 - e.y * e.y * 0.55 + w * 0.0042
    power = smoothstep(0.75, 0, e.y) * step(0.5, e.x) * step(e.x, 3.5)
    kind = 2
  }
  const show = step(0.003, power)
  const spotAt = vec2(place(seat() + x, y - run.x) * show - (1 - show) * 3)
  const tint = vec4(u, w, kind, power)
  const more = vec4(pal(mood.x + 0.45 + (i < 41.5 ? w * 0.35 : 0)), run.z)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const mood = game.at(vec2(1, 0))
  if (s.a.z < 0.5) {
    const edge = smoothstep(1, 0.6, abs(s.a.x))
    return vec4(s.b.rgb * (0.75 + 0.25 * s.a.x) * edge * s.a.w, edge * s.a.w)
  }
  if (s.a.z > 1.5) {
    const lum = exp(-dot(s.a.xy, s.a.xy) * 3) * s.a.w
    return vec4(vec3(1, 0.78, 0.5) * lum, lum)
  }
  // A swift: two long wings that fold back when you dive, a forked tail.
  const x = s.a.x
  const y = s.a.y
  const fold = s.b.w
  const beat = 0.62 + 0.2 * sin(time * 4.6)
  const tipX = mix(-0.34, -0.9, fold)
  const tipY = mix(beat, 0.2, fold)
  const wing = triangle(x, y, 0.4, 0.03, tipX, tipY, -0.2, 0.02)
  const wing2 = triangle(x, y, 0.44, 0.04, tipX + 0.34, tipY * 0.92 + 0.03, 0.02, 0.04)
  const tail = min(triangle(x, y, -0.3, 0.02, -0.92, 0.13, -0.66, 0), triangle(x, y, -0.3, 0.02, -0.7, -0.01, -0.9, -0.1))
  const body = length(vec2(max(abs(x - 0.05) - 0.36, 0), y)) - 0.105 * smoothstep(-0.75, 0.15, x) * smoothstep(0.98, 0.32, x)
  const near = min(min(wing, body), tail)
  const shape = min(near, wing2)
  const solid = smoothstep(0.022, -0.022, shape)
  const front = smoothstep(0.022, -0.022, near)
  const skin = vec3(mix(vec3(s.b.rgb * 0.5 + 0.06), vec3(1, 0.98, 0.94), smoothstep(-0.09, 0.05, y - wing * 0.2)))
  const wingOn = smoothstep(0.015, -0.015, wing)
  const feather = 0.86 + 0.14 * smoothstep(-0.25, 0.25, sin(atan(y - 0.03, x - 0.4) * 34))
  let ink = vec3(mix(skin, vec3(mix(vec3(1, 1, 1), s.b.rgb, clamp(length(vec2(x - 0.4, y)) * 0.95, 0, 0.85)) * feather), wingOn))
  ink = vec3(mix(s.b.rgb * 0.36 + 0.04, ink, front))
  const eye = smoothstep(0.035, 0.02, length(vec2(x - 0.44, y - 0.035)))
  const beak = smoothstep(0.015, -0.015, triangle(x, y, 0.68, -0.005, 0.52, 0.04, 0.52, -0.04))
  ink = vec3(mix(ink * (1 - eye * 0.92), vec3(1, 0.62, 0.22), beak))
  const whole = max(solid, beak)
  const aura = exp(-max(shape, 0) * 9) * (0.2 + mood.w * 0.5) * smoothstep(1, 0.6, length(s.a.xy)) * (1 - whole)
  return vec4(vec3(clamp(ink, 0, 1)) * whole + s.b.rgb * aura, whole)
})

// Bloom: two light passes.
const haze = buffer({ scale: 0.25, float: 16 }, p => {
  let sum = vec3(0, 0, 0)
  for (let i = -4; i < 5; i++) {
    const spot = vec2(p.uv.x + i * 0.0055 / ratio(), p.uv.y)
    sum = vec3(sum + (glow.sample(spot).rgb + max(vec3(desert.sample(spot).rgb - 0.62), vec3(0, 0, 0)) * 0.7 + hull.sample(spot).rgb * 0.3) * exp(-i * i * 0.13))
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
  let color = vec3(desert.sample(p.uv).rgb)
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
  // The bird itself does not count.
  if (hull.sample(p.uv).a > 0.02) {
    return vec4(old.x, old.y, old.z * exp(-dt), 1)
  }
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
  // What you steer always stays sharp.
  const own = smoothstep(0.04, 0.5, hull.sample(p.uv).a)
  const hudZone = smoothstep(composer.z, composer.z + 0.03, p.uv.x) * step(0.1, composer.z) * smoothstep(composer.w + 0.08, composer.w + 0.03, p.uv.y) * smoothstep(0.5, 0.85, hull.sample(p.uv).a)
  const wild = smoothstep(0, 1, calm.sample(p.uv).x) * (1 - hudZone) * (1 - own)
  const old = shown.at(p.cell)
  return vec4(vec3(mix(old.rgb, full.at(p.cell).rgb, old.a < 0.5 ? 1 : 1 - wild * exp(-dt * 9))), 1)
})

export default shader({
  fps: 60,
  passes: [bird, wake, game, desert, glow, hull, flight, hud, haze, bloom, aura, full, guard, calm, shown, picture(p => {
    return vec4(shown.sample(p.uv).rgb, 1)
  })],
})

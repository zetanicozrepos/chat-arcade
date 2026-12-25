import { type Buffer, abs, atan, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, max, min, mix, mod, normalize, picture, pointers, pow, shader, shapes, sin, size, smoothstep, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Swarm: you against them all. The gun aims itself, a click frees the shockwave.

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

// 0: you, place and speed. 1: restlessness, wait for the next shot, shots fired, shots at a time. 2: aim xy, age of the wave, charge. 3: middle of the wave.
const you: Buffer = buffer({ size: [4, 1], float: 32, filter: 'nearest' }, p => {
  const me = you.at(vec2(0, 0))
  const gun = you.at(vec2(1, 0))
  const aim = you.at(vec2(2, 0))
  const f = field()
  if (p.cell.x < 0.5) {
    const m = mouse()
    let goal = vec2(f.x + sin(time * 0.43) * f.y * 0.36, 0.55 + 0.28 * sin(time * 0.71))
    if (m.z > 0.5) {
      goal = vec2(m.xy)
    }
    if (length(me.xy) < 0.0001) {
      return vec4(f.x, 0.5, 0, 0)
    }
    goal = vec2(clamp(goal.x, f.x - f.y * 0.5 + 0.03, f.x + f.y * 0.5 - 0.03), clamp(goal.y, 0.04, 0.96))
    const go = vec2((goal - me.xy) * (1 - exp(-dt * 9)))
    const far = length(go)
    const step2 = vec2(go * min(1, 1.5 * dt / max(far, 0.00001)))
    return vec4(vec2(me.xy + step2), vec2(mix(me.zw, step2 / max(dt, 0.004), 0.25)))
  }
  const press = clicked() * step(1, aim.w)
  const boom = max(press, step(game.at(vec2(1, 0)).z, 0.5) * step(0.5, game.at(vec2(1, 0)).z + 1) * step(0.99, game.at(vec2(1, 0)).y))
  if (p.cell.x < 1.5) {
    const n = 1 + min(floor(game.at(vec2(0, 0)).x / 60), 3)
    const wait = gun.y - dt
    if (wait <= 0) {
      return vec4(gun.x, 0.27, gun.z + gun.w, n)
    }
    return vec4(gun.x * exp(-dt * 1.2) + length(me.zw) * dt, wait, gun.z, n)
  }
  if (p.cell.x > 2.5) {
    return boom > 0.5 ? vec4(me.xy, 0, 0) : you.at(vec2(3, 0))
  }
  let near = 9
  let to = vec2(aim.xy)
  for (let i = 0; i < 48; i++) {
    const e = foes.at(vec2(i, 0))
    const d = length(vec2(e.xy - me.xy))
    if (d < near && e.z > 0.5) {
      near = d
      to = vec2(e.xy)
    }
  }
  return vec4(to, boom > 0.5 ? 0 : min(aim.z + max(dt, 0.001), 9), press > 0.5 ? 0 : min(aim.w + dt * 0.2, 1))
})

// 16 shots: place and speed.
const bolts: Buffer = buffer({ size: [16, 1], float: 32, filter: 'nearest' }, p => {
  const me = bolts.at(p.cell)
  const gun = you.at(vec2(1, 0))
  const ship = you.at(vec2(0, 0))
  const aim = you.at(vec2(2, 0))
  const k = mod(p.cell.x - gun.z, 16)
  if (gun.y > 0.2699 && k < gun.w) {
    const a = atan(aim.y - ship.y, aim.x - ship.x) + (k - (gun.w - 1) * 0.5) * 0.17
    return vec4(ship.x + cos(a) * 0.085, ship.y + sin(a) * 0.085, cos(a) * 1.1, sin(a) * 1.1)
  }
  return vec4(vec2(me.xy + me.zw * dt), me.zw)
})

// Row 0: x, y, alive, seed. Row 1: where it died, how long ago, kind.
const foes: Buffer = buffer({ size: [48, 2], float: 32, filter: 'nearest' }, p => {
  const i = p.cell.x
  const me = foes.at(vec2(i, 0))
  const last = foes.at(vec2(i, 1))
  const ship = you.at(vec2(0, 0))
  const aim = you.at(vec2(2, 0))
  const mid = you.at(vec2(3, 0))
  const now = game.at(vec2(0, 0))
  const f = field()
  let dead = 0
  for (let k = 0; k < 16; k++) {
    const b = bolts.at(vec2(k, 0))
    const back = vec2(b.xy - b.zw * dt * 0.5)
    if (length(vec2(back - me.xy)) < 0.031 && abs(b.z) + abs(b.w) > 0.1) {
      dead = 1
    }
  }
  const wave = aim.z * 1.25
  if (aim.z < 0.42 && length(vec2(me.xy - mid.xy)) < wave) {
    dead = 1
  }
  if (length(vec2(me.xy - ship.xy)) < 0.036) {
    dead = 2
  }
  dead = dead * step(0.5, me.z)
  if (p.cell.y > 0.5) {
    return dead > 0.5 ? vec4(me.xy, 0, dead) : vec4(last.xy, min(last.z + max(dt, 0.001), 9), last.w)
  }
  if (dead > 0.5) {
    return vec4(me.xy, 0, me.w)
  }
  if (me.z < 0.5) {
    if (last.z < 0.5 + noise(i, 2) * 1.5 || i > 13 + hard() * 44) {
      return me
    }
    const seed = mod(me.w + 1, 900) + 1
    const a = noise(i, seed) * 6.2832
    return vec4(f.x + cos(a) * (f.y * 0.5 + 0.12), 0.5 + sin(a) * 0.68, 1, seed)
  }
  const way = vec2(ship.xy - me.xy)
  const a = atan(way.y, way.x) + 0.95 * sin(time * 0.6 + i * 2.4)
  const speed = 0.085 + 0.05 * noise(i, 9) + hard() * 0.13
  return vec4(me.x + cos(a) * speed * dt, me.y + sin(a) * speed * dt, 1, me.w)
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
  for (let i = 0; i < 48; i++) {
    const e = foes.at(vec2(i, 1))
    if (e.z <= 0 && e.w > 0.5) {
      if (e.w > 1.5) {
        hurt = 1
      } else {
        points += 1 + floor(combo / 4)
        combo = min(combo + 0.34, 10)
        left = 3
        joy = 1
      }
    }
  }
  if (hurt > 0.5 && mood.z <= 0) {
    points = max(points - 15, 0)
    combo = 0
  }
  if (p.cell.x < 0.5) {
    return vec4(min(points, 9999), combo, left, max(now.w, min(points, 9999)))
  }
  const fresh2 = hurt * step(mood.z, 0)
  return vec4(mix(mood.x, floor(points / 100) * 0.17, 1 - exp(-dt * 0.9)), max(fresh2, mood.y * exp(-dt * 2.2)), max(fresh2 * 1.6, mood.z - dt), max(joy, mood.w * exp(-dt * 3)))
})

const swarm = shapes({ count: 4, instances: 48, cover: 0.37, draw: 'strip', into: glow, blend: 'add', clear: true }, (v, i) => {
  const e = foes.at(vec2(i, 0))
  const ship = you.at(vec2(0, 0))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const a = atan(ship.y - e.y, ship.x - e.x)
  const big = 0.052 * e.z
  const spotAt = vec2(place(e.x + (cx * cos(a) - cy * sin(a)) * big, e.y + (cx * sin(a) + cy * cos(a)) * big))
  const tint = vec4(cx, cy, mod(i, 3), i)
  const more = vec4(pal(game.at(vec2(1, 0)).x + 0.92 + mod(i, 3) * 0.13), 1)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const r = length(s.a.xy)
  let d = 0
  if (s.a.z < 0.5) {
    // Dart.
    d = max(abs(s.a.y) * 1.5 + s.a.x * 0.75 - 0.42, -s.a.x - 0.45 + abs(s.a.y) * 0.5)
  } else if (s.a.z < 1.5) {
    // Jellyfish: a breathing ring.
    d = r - 0.42 - 0.05 * sin(atan(s.a.y, s.a.x) * 6 + time * 2 + s.a.w)
  } else {
    // Crystal.
    const spin = time * 0.3 + s.a.w
    d = max(abs(s.a.x * cos(spin) + s.a.y * sin(spin)), abs(s.a.y * cos(spin) - s.a.x * sin(spin))) - 0.38
  }
  // A bright outline, a body of tinted glass lit from one side, a small core.
  const body = smoothstep(0.03, -0.03, d)
  const line = exp(-pow(abs(d + 0.035) * 24, 2))
  const lit = 0.5 + 0.5 * dot(s.a.xy, vec2(0.5, 0.8))
  const inner = exp(-pow(abs(d + 0.2) * 22, 2)) * 0.35
  const lum = body * (0.12 + 0.3 * lit * lit) + line * 1.05 + inner + exp(-max(d, 0) * 9) * 0.16
  const eye = smoothstep(0.12, 0.05, r) * 0.7 + exp(-r * 9) * 0.3
  return vec4((s.b.rgb * lum + (s.b.rgb * 0.4 + 0.6) * eye + line * 0.14) * smoothstep(1, 0.7, r), 1)
})

const fire = shapes({ count: 4, instances: 16, cover: 0.023, draw: 'strip', into: glow, blend: 'add' }, (v, i) => {
  const b = bolts.at(vec2(i, 0))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const go = vec2(normalize(vec2(b.z + 0.0001, b.w)))
  const x = b.x + go.x * cx * 0.034 - go.y * cy * 0.008
  const y = b.y + go.y * cx * 0.034 + go.x * cy * 0.008
  const spotAt = vec2(place(x, y))
  const tint = vec4(cx, cy, 0, 0)
  const more = vec4(pal(game.at(vec2(1, 0)).x + 0.42), 1)
  return { at: spotAt, a: tint, b: more }
}, s => {
  const lum = exp(-s.a.y * s.a.y * 5) * smoothstep(-1, 0.7, s.a.x) * smoothstep(1, 0.8, s.a.x)
  return vec4(s.b.rgb * lum * 0.8 + exp(-s.a.y * s.a.y * 30) * lum * 0.6, 1)
})

// Ten shards for each foe.
const sparks = shapes({ count: 4, instances: 480, cover: 1.53, draw: 'strip', into: glow, blend: 'add' }, (v, i) => {
  const which = floor(i / 10)
  const e = foes.at(vec2(which, 1))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const a = noise(i, 3) * 6.2832
  const run = (0.03 + 0.13 * noise(i, 4)) * (1 - exp(-e.z * 3.5))
  const live = smoothstep(0.9, 0, e.z) * step(0.5, e.w)
  // The first of each ten is a ring that opens, the others are shards.
  const hoop = step(mod(i, 10), 0.5)
  const open = 0.02 + 0.1 * (1 - exp(-e.z * 5))
  const x = e.x + mix(cos(a) * (run + cx * 0.014) - sin(a) * cy * 0.0024, cx * open, hoop)
  const y = e.y + mix(sin(a) * (run + cx * 0.014) + cos(a) * cy * 0.0024, cy * open, hoop)
  const spotAt = vec2(place(x, y) * step(0.01, live) - (1 - step(0.01, live)) * 3)
  const tint = vec4(cx, cy, live, hoop)
  const more = vec4(pal(game.at(vec2(1, 0)).x + 0.92 + mod(which, 3) * 0.13 + noise(i, 7) * 0.12), 1)
  return { at: spotAt, a: tint, b: more }
}, s => {
  if (s.a.w > 0.5) {
    const r = length(s.a.xy)
    return vec4(s.b.rgb * (exp(-pow(abs(r - 0.86) * 15, 2)) * 0.42 + smoothstep(0.9, 0, r) * 0.1) * s.a.z * s.a.z, 1)
  }
  return vec4((s.b.rgb + 0.3) * exp(-dot(s.a.xy, s.a.xy) * 1.6) * s.a.z, 1)
})

// You: core, shield and charge.
const hero = shapes({ count: 4, instances: 1, cover: 0.03, draw: 'strip', into: glow, blend: 'add' }, (v, i) => {
  const me = you.at(vec2(0, 0))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const spotAt = vec2(place(me.x + cx * 0.088, me.y + cy * 0.088))
  const tint = vec4(cx, cy, you.at(vec2(2, 0)).w, 1 - 0.7 * smoothstep(0.8, 2, you.at(vec2(1, 0)).x))
  const more = vec4(pal(game.at(vec2(1, 0)).x + 0.45), atan(you.at(vec2(2, 0)).y - me.y, you.at(vec2(2, 0)).x - me.x))
  return { at: spotAt, a: tint, b: more }
}, s => {
  const r = length(s.a.xy)
  const a = atan(s.a.y, s.a.x)
  // A slim fighter that turns towards its target: hull, swept wings, canopy, one hot engine.
  const x = s.a.x * cos(s.b.w) + s.a.y * sin(s.b.w)
  const y = abs(s.a.y * cos(s.b.w) - s.a.x * sin(s.b.w))
  const spine = max(y - (0.44 - x) * 0.2, -x - 0.34)
  const wing = max(max(y - 0.4, y * 0.85 + x - 0.16), -x - 0.36 + y * 0.35)
  const d = min(spine, wing)
  const solid = smoothstep(0.02, -0.02, d)
  const line = exp(-pow(abs(d + 0.012) * 46, 2))
  const canopy = smoothstep(0.02, -0.02, length(vec2((x - 0.08) * 0.42, y)) - 0.05)
  const burn = exp(-length(vec2((x + 0.42) * 3.2, y * 9)) * 1.7)
  const ring = exp(-pow(abs(r - 0.66) * 34, 2))
  const loaded = step(a / 6.2832 + 0.5, s.a.z)
  const shade = 0.3 + 0.35 * smoothstep(0.3, 0, y) + 0.2 * smoothstep(-0.3, 0.4, x)
  return vec4((s.b.rgb * (exp(-r * 4) * 0.22 + ring * (0.12 + 0.8 * loaded) + line * 0.5 + burn * 1.1) + solid * shade * (1 - canopy * 0.8) + s.b.rgb * canopy * 0.7 + burn * 0.5) * smoothstep(1, 0.8, r) * s.a.w, 1)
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
const hud = shapes({ count: 4, instances: 1, cover: 0.033, draw: 'strip', into: hull, blend: 'over', clear: true }, (v, i) => {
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
  const me = you.at(vec2(0, 0))
  const aim = you.at(vec2(2, 0))
  const mid = you.at(vec2(3, 0))
  const hue = game.at(vec2(1, 0)).x
  const x = (p.uv.x - 0.5) * ratio()
  const y = p.uv.y
  // The floor bends around you and under the wave.
  const to = vec2(x - me.x, y - me.y)
  const d = length(to)
  const e = length(vec2(x - mid.x, y - mid.y))
  const hit = exp(-pow(abs(e - aim.z * 1.25) * 14, 2)) * exp(-aim.z * 3.2)
  const pull = 0.022 * exp(-d * d * 22)
  const q = vec2(vec2(x, y) - to / max(d, 0.02) * pull + vec2(x - mid.x, y - mid.y) / max(e, 0.05) * hit * 0.02)
  const g = vec2(abs(fract(q * 17) - 0.5))
  const line = smoothstep(0.468, 0.496, max(g.x, g.y)) + 0.22 * smoothstep(0.36, 0.5, max(g.x, g.y))
  const dots = smoothstep(0.12, 0.05, length(vec2(0.5 - g.x, 0.5 - g.y)))
  let nx = q.x * 2.4
  let ny = q.y * 2.4
  for (let i = 1; i < 5; i++) {
    nx += 0.6 / i * cos(i * 1.8 * ny + time * 0.06 + i * 1.7)
    ny += 0.55 / i * sin(i * 1.6 * nx - time * 0.05 + i * 2.3)
  }
  const fog = pow(0.5 + 0.5 * sin(nx * 1.4 + ny), 2)
  let color = vec3(vec3(0.008, 0.01, 0.03) + pal(hue + 0.6 + fog * 0.2) * fog * 0.17)
  const lamp = exp(-d * 3.4)
  color = vec3(color + pal(hue + 0.5 + d * 0.25) * (line * (0.055 + lamp * 0.34) + dots * (0.12 + lamp * 0.6)))
  color = vec3(color + mix(pal(hue + 0.45), vec3(1, 1, 1), 0.3) * hit * 0.55)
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
      sum += smoothstep(2.2, 4, guard.sample(vec2(p.uv.x + i * 0.013 / ratio(), p.uv.y + j * 0.013)).z) * (i * j == 0 ? 1.4 : 0.8)
    }
  }
  return vec4(min(sum * 0.16, 1), 0, 0, 1)
})

// Too much flicker: there the light changes more slowly, like a trail on film. Everything else is shown at once.
const shown: Buffer = buffer({ float: 16 }, p => {
  // What you steer stays sharp, unless you shake it.
  const me = you.at(vec2(0, 0))
  const far = length(vec2(max(abs((p.uv.x - 0.5) * ratio() - me.x) - 0, 0), p.uv.y - me.y))
  const own = smoothstep(0.026 + 0.02, 0.026, far) * smoothstep(0.7, 0.3, you.at(vec2(1, 0)).x)
  const hudZone = smoothstep(composer.z, composer.z + 0.03, p.uv.x) * step(0.1, composer.z) * smoothstep(composer.w + 0.08, composer.w + 0.03, p.uv.y) * smoothstep(0.5, 0.85, hull.sample(p.uv).a)
  const wild = smoothstep(0, 1, calm.sample(p.uv).x) * (1 - hudZone) * (1 - own)
  const old = shown.at(p.cell)
  return vec4(vec3(mix(old.rgb, full.at(p.cell).rgb, old.a < 0.5 ? 1 : 1 - wild * exp(-dt * 3.6))), 1)
})

export default shader({
  fps: 60,
  passes: [you, bolts, foes, game, glow, hull, swarm, fire, sparks, hero, hud, haze, bloom, aura, full, guard, calm, shown, picture(p => {
    return vec4(shown.sample(p.uv).rgb, 1)
  })],
})

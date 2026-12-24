import { type Buffer, abs, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, max, min, mix, mod, picture, pointers, pow, shader, shapes, sign, sin, size, smoothstep, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Rain: a wet neon highway at night. Graze the traffic to charge the nitro.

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

const LENS = 0.9
const EYE = 2.3
// Long blocks: at full speed fewer than three pass each second, so the city streams by without flashing.
const BLOCK = 30
const ROWGAP = 30

// The road curves away: sideways shift at depth z.
const curve = (z: number): number => {
  return sin(time * 0.19) * z * z * 0.0021
}

const middle = (): number => {
  return composer.z > 0.1 ? ((composer.x + composer.z) * 0.5 - 0.5) * ratio() : 0
}

// Lane of the first and second car of a traffic row; 9 means no second car.
const lane = (row: number, which: number): number => {
  const first = floor(noise(row, 3) * 2.999) - 1
  if (which < 0.5) {
    return first * 3.3
  }
  const other = mod(first + 2 + floor(noise(row, 8) * 1.999), 3) - 1
  return noise(row, 5) < 0.42 ? other * 3.3 : 90
}

// 0: side position, side speed, restlessness, road travelled. 1: event (1 passed, 2 grazed, 3 crash), age, side, nitro charge.
// 2: speed, nitro time left, traffic travelled, camera shake.
const car: Buffer = buffer({ size: [3, 1], float: 32, filter: 'nearest' }, p => {
  const me = car.at(vec2(0, 0))
  const last = car.at(vec2(1, 0))
  const run = car.at(vec2(2, 0))
  const next = floor((run.z + 6) / ROWGAP) + 1
  const crossed = step(0.5, floor((run.z + 6 + (run.x - 13) * dt) / ROWGAP) + 1 - next)
  const near = min(abs(lane(next, 0) - me.x), abs(lane(next, 1) - me.x))
  const what = near < 1.75 ? 3 : near < 3.9 ? 2 : 1
  if (p.cell.x < 0.5) {
    const m = mouse()
    let goal = clamp((m.x - middle()) * 9, -4.6, 4.6)
    if (m.z < 0.5) {
      goal = 0
      let best = 99
      for (let i = 0; i < 3; i++) {
        const c = (i - 1) * 3.3
        const block = step(abs(lane(next, 0) - c), 1.8) + step(abs(lane(next, 1) - c), 1.8)
        const cost = block * 50 + abs(c - me.x)
        if (cost < best) {
          best = cost
          goal = c
        }
      }
    }
    const go = (goal - me.x) * (1 - exp(-dt * 6))
    return vec4(me.x + go, mix(me.y, go / max(dt, 0.004), 0.16), me.z * exp(-dt * 1.2) + abs(go), mod(me.w + run.x * dt, 990))
  }
  if (p.cell.x < 1.5) {
    let charge = last.w
    if (run.y > 0) {
      charge = max(charge - dt * 0.36, 0)
    }
    if (crossed > 0.5) {
      const where = abs(lane(next, 0) - me.x) < abs(lane(next, 1) - me.x) ? lane(next, 0) : lane(next, 1)
      return vec4(what, 0, sign(where - me.x), what > 1.5 && what < 2.5 ? min(charge + 0.2, 1) : charge)
    }
    return vec4(last.x, min(last.y + max(dt, 0.001), 9), last.z, charge)
  }
  const press = max(clicked(), step(mouse().z, 0.5) * step(0.95, last.w))
  const left = press > 0.5 && last.w > 0.3 ? 2.6 : max(run.y - dt, 0) * step(0.01, last.w)
  const slow = crossed > 0.5 && what > 2.5 ? 0.5 : 1
  const want = 38 + min(game.at(vec2(0, 0)).x * 0.02, 16) + step(0.01, left) * 26
  return vec4(max(mix(run.x, want, 1 - exp(-dt * 1.3)) * slow, 14), left, mod(run.z + (run.x - 13) * dt, 29700), max(run.w * exp(-dt * 4), slow < 0.9 ? 1 : 0))
})

const game: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, p => {
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  const e = car.at(vec2(1, 0))
  const boost = step(0.01, car.at(vec2(2, 0)).y)
  let points = now.x
  let combo = now.y
  let hurt = 0
  let joy = 0
  if (e.y <= 0 && e.x > 0.5) {
    if (e.x > 2.5) {
      points = max(points - 15, 0)
      combo = 0
      hurt = 1
    } else if (e.x > 1.5) {
      combo = min(combo + 1, 10)
      points += (1 + floor(combo / 3)) * (1 + boost)
      joy = 1
    } else {
      points += 1 + boost
    }
  }
  if (p.cell.x < 0.5) {
    return vec4(min(points, 9999), combo, 0, max(now.w, min(points, 9999)))
  }
  return vec4(mix(mood.x, floor(points / 60) * 0.17, 1 - exp(-dt * 0.9)), max(hurt, mood.y * exp(-dt * 2)), mix(mood.z, boost, 1 - exp(-dt * 3)), max(joy, mood.w * exp(-dt * 3)))
})

// One face of a tower: windows, neon edges, signs.
const facade = (u: number, up: number, tall: number, seed: number, z: number, front: number, row: number): vec3 => {
  // Very close, a front turns into trails too.
  const side = front * step(13, z)
  const hue = game.at(vec2(1, 0)).x
  const wx = u / 1.15
  const wy = up / 1.5
  // Walls beside the road rush by at 35 windows a second: they blur into bands of light, as in a long exposure.
  const cell = noise(floor(wx) * side + mix(row * 13, seed * 91, side), floor(wy) + (seed * 37 + 5) * side)
  const fx = abs(fract(wx) - 0.5)
  const fy = abs(fract(wy) - 0.5)
  const soft = 0.04 + z * 0.0035
  const kind = fract(cell * 17)
  // Beside the road: thin trails of light, one for each floor. Facing you: windows.
  const trail = exp(-pow(fy / (0.05 + 0.13 * kind * kind + z * 0.002), 2))
  const pane = mix(trail, smoothstep(0.34 + soft, 0.34 - soft, fx) * smoothstep(0.3 + soft, 0.3 - soft, fy), side)
  const lit = mix(smoothstep(0.25, 0.4, cell), smoothstep(0.62, 0.7, cell), side)
  const warm = vec3(mix(vec3(1, 0.62, 0.28), pal(hue + 0.45 + seed * 0.2), step(0.55, kind)))
  const detail = exp(-z * 0.012)
  let ink = vec3(vec3(0.012, 0.014, 0.035) + pal(seed * 0.4 + hue + 0.6) * 0.022 * (1 + side))
  ink = vec3(ink + warm * mix(0.17, pane * lit * (0.62 + 0.6 * kind), detail))
  ink = vec3(ink + vec3(0.03, 0.045, 0.09) * pane * (1 - lit) * detail)
  // Corners and signs go out as they pass beside you: up close they would only be flashes.
  const away = smoothstep(9, 24, z)
  const neon = exp(-abs(tall - up) * (5 - min(z * 0.03, 3.5))) + exp(-u * (6 - min(z * 0.03, 4))) * 0.8 * mix(away, 1, side)
  ink = vec3(ink + pal(seed * 1.7 + hue) * neon * 0.85)
  // Vertical sign on some towers.
  const signOn = step(0.55, fract(seed * 7.3)) * step(side, 0.5) * away * smoothstep(0.75, 0.65, abs(u - 2.4)) * smoothstep(3.1, 2.9, abs(up - 6.5))
  const mark = 0.45 + 0.55 * smoothstep(0.3, 0.2, abs(fract(up * 0.75 + floor(u * 2) * 0.35) - 0.5))
  return vec3(ink * (1 - signOn) + pal(seed * 3.1 + hue + 0.3) * mark * signOn * 0.95)
}

// The city along a ray, w is depth. Past the road the same ray climbs again: that is the mirror image in the water.
const city = (x: number, y: number): vec4 => {
  const me = car.at(vec2(0, 0))
  const cam = me.x * 0.72
  let hitU = 0
  let hitUp = 0
  let hitTall = 1
  let hitSeed = 0
  let hitSide = 0
  let hitRow = 0
  let far = 999
  for (let i = 0; i < 7; i++) {
    const z0 = i * BLOCK - mod(me.w, BLOCK)
    const z1 = z0 + BLOCK * 0.86
    if (far > 998 && z1 > 0.4) {
      const za = max(z0, 0.35)
      const shift = curve(z0 + 5)
      const xa = cam + x * za / LENS - shift
      const xb = cam + x * z1 / LENS - shift
      const way = xb < 0 ? -1 : 1
      const id = mod(floor(me.w / BLOCK) + i, 33)
      for (let k = 0; k < 2; k++) {
        const seed = noise(id + way * 47, 3 + k * 9)
        const edge = 7.6 + k * 10 + seed * 1.6
        const rise = noise(id + way * 31, 11 + k * 7)
        const tall = 6 + rise * rise * 20 + k * 15
        const a = xa * way
        const b = xb * way
        const upA = abs(EYE + y * za / LENS)
        if (far > 998 && z0 > 0.35 && a > edge && a < edge + 8.6 && upA < tall) {
          far = z0
          hitU = a - edge
          hitUp = upA
          hitTall = tall
          hitSeed = seed
          hitSide = 1
          hitRow = k * 2 + way
        }
        const t = (edge - a) / max(b - a, 0.0001)
        const zs = mix(za, z1, t)
        const upS = abs(EYE + y * zs / LENS)
        if (far > 998 && t >= 0 && t <= 1 && upS < tall) {
          far = zs
          hitU = zs - z0
          hitUp = upS
          hitTall = tall
          hitSeed = seed
          hitSide = 0
          hitRow = k * 2 + way
        }
      }
    }
  }
  if (far > 998) {
    return vec4(0, 0, 0, 999)
  }
  return vec4(facade(hitU, hitUp, hitTall, hitSeed, far, hitSide, hitRow), far)
}

// Night sky with a huge moon.
const heaven = (x: number, y: number): vec3 => {
  const hue = game.at(vec2(1, 0)).x
  const m = length(vec2(x - 0.1 + sin(time * 0.19) * 0.12, y - 0.2))
  const face = 0.82 + 0.18 * sin(x * 31 + sin(y * 23) * 2) * sin(y * 27 + x * 9)
  const disc = smoothstep(0.183, 0.178, m)
  const base = vec3(mix(vec3(0.1, 0.02, 0.13), vec3(0.008, 0.012, 0.05), smoothstep(0, 0.45, y)))
  const moon = vec3(mix(vec3(1, 0.42, 0.4), vec3(1, 0.86, 0.62), smoothstep(0.02, 0.36, y)) * face)
  const clouds = smoothstep(0.1, 0.9, 0.5 + 0.5 * sin(x * 4 + sin(y * 19 + time * 0.05) * 1.3 + time * 0.03)) * exp(-pow(abs(y - 0.13) * 9, 2))
  return vec3(mix(vec3(base + pal(hue + 0.8) * (exp(-m * 5) * 0.32 + 0.05)), moon, disc * 0.82) * (1 - clouds * 0.55) + pal(hue + 0.7) * clouds * 0.09)
}

const town = buffer({ float: 16 }, p => {
  const me = car.at(vec2(0, 0))
  const run = car.at(vec2(2, 0))
  const hue = game.at(vec2(1, 0)).x
  const x = (p.uv.x - 0.5) * ratio() - middle() + sin(time * 41) * run.w * 0.004
  const y = p.uv.y - 0.6
  const fogInk = vec3(vec3(0.1, 0.03, 0.14) + pal(hue + 0.8) * 0.07)
  const ground = y < -0.002 ? EYE * LENS / -y : 9999
  // Wet asphalt breaks the mirror image, but only on the road.
  const gx = me.x * 0.72 + x * ground / LENS - curve(ground)
  const gz = ground + me.w
  const pool = smoothstep(0.35, 0.75, 0.5 + 0.25 * sin(gx * 0.9 + sin(gz * 0.06347) * 2) + 0.25 * sin(gz * 0.08885 + gx * 0.5))
  const wet = step(y, -0.002) * smoothstep(7.4, 6.6, abs(gx))
  const wob = (sin(ground * 2.1 + gx * 1.3 + time * 2) + sin(ground * 3.7 - gx * 2.2 - time * 1.4)) * 0.0013 * (1.3 - pool) * wet
  const seen = city(x + wob, y * (1 + wob * 9))
  if (seen.w < 998 && seen.w < ground) {
    return vec4(vec3(mix(fogInk, seen.rgb, exp(-seen.w * 0.011))), 1)
  }
  if (y >= -0.002) {
    return vec4(heaven(x, y), 1)
  }
  const above = vec3(seen.w < 998 ? vec3(mix(fogInk, seen.rgb, exp(-seen.w * 0.011))) : heaven(x + (sin(ground * 2.3 + time * 1.1) + sin(ground * 5.1 - time * 0.7) * 0.6) * 0.011 * smoothstep(0.02, 0.16, -y), -y * 0.62) * mix(0.12, 0.8, smoothstep(0.34, 0.07, -y)))
  const gloss = mix(0.34, 0.82, pool) * mix(1, 0.72, exp(-ground * 0.05))
  let ink = vec3(vec3(0.014, 0.015, 0.03) + above * gloss)
  const soft = 0.05 + ground * 0.006
  const dash = smoothstep(0.1, 0.3, sin(gz * 0.2094395)) * exp(-ground * 0.02)
  const marks = smoothstep(0.11 + soft, 0.06, abs(abs(gx) - 1.65)) * (0.35 + dash * 0.65) * 0.3
  const rails = exp(-abs(abs(gx) - 5.6) * (5 - min(ground * 0.05, 3.5)))
  ink = vec3(ink + vec3(0.8, 0.85, 1) * marks + pal(hue + 0.42 + step(0, gx) * 0.35) * rails * 0.9)
  return vec4(vec3(mix(fogInk, ink, exp(-ground * 0.009))), 1)
})

// Seven rows of traffic, two cars each, mirrored below; then you.
const fleet = shapes({ count: 4, instances: 30, cover: 0.5, draw: 'strip', into: hull, blend: 'over', clear: true }, (v, i) => {
  const me = car.at(vec2(0, 0))
  const run = car.at(vec2(2, 0))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2)
  const mirror = mod(i, 2) < 0.5 ? 1 : 0
  const pair = floor(i / 2)
  const mine = step(13.5, pair)
  const row = floor(run.z / ROWGAP) + 7 - floor(pair / 2)
  let z = row * ROWGAP - run.z
  let at = lane(row, mod(pair, 2))
  let tone = noise(row, 20 + mod(pair, 2))
  if (mine > 0.5) {
    z = 6
    at = me.x
    tone = 0.5
  }
  const show = step(1.2, z) * step(abs(at), 20)
  const scale = LENS / max(z, 0.5)
  const lean = mine * clamp(me.y * 0.012, -0.12, 0.12)
  const wide = 1.42
  const sx = middle() + (at - me.x * 0.72 + curve(z) + cx * wide + lean * cy * 2.4) * scale
  const sy = 0.6 + (-EYE + (cy * 2.05 - 0.2) * (1 - 2 * mirror)) * scale
  const spotAt = vec2(place(sx, sy) * show - (1 - show) * 3)
  const tint = vec4(cx * wide, cy * 2.05 - 0.2, mirror, mine)
  const more = vec4(tone, z, me.y * mine, exp(-z * 0.009) * smoothstep(200, 150, z))
  return { at: spotAt, a: tint, b: more }
}, s => {
  const mood = game.at(vec2(1, 0))
  const mine = s.a.w
  const x = abs(s.a.x)
  const y = s.a.y
  const soft = 0.012 + s.b.y * 0.0012 + s.a.z * 0.05
  // Wide hips, a low tapered cabin, round tyres, a thin wing on yours.
  const hips = 1.02 - pow(abs(y - 0.5) * 1.75, 3) - 0.1 * smoothstep(0.62, 0.86, y)
  const low = max(x - hips, max(0.2 - y, y - 0.86 + x * x * 0.05))
  const cabin = max(x - 0.8 + pow(max(y - 0.78, 0) * 1.55, 1.3), max(0.7 - y, y - 1.23 + x * x * 0.09))
  const tyre = length(vec2(max(abs(x - 0.76) - 0.1, 0), max(abs(y - 0.2) - 0.13, 0))) - 0.075
  const wing = mine > 0.5 ? min(length(vec2(max(x - 0.98, 0), y - 1.02 - x * x * 0.03)) - 0.026, max(abs(x - 0.7) - 0.022, abs(y - 0.93) - 0.1)) : 9
  const shell = min(min(low, cabin), wing)
  const solid = smoothstep(soft, -soft, min(shell, tyre))
  const paint = vec3(mix(pal(s.b.x + 0.1), pal(mood.x + 0.55), mine))
  // The sheen of a rounded body: bright shoulder, dark flank, the city's light along the edges.
  const curve2 = 1 - pow(min(x / 1.02, 1), 4)
  const shoulder = exp(-pow(abs(y - 0.8 + x * x * 0.05) * 24, 2))
  const shine = 0.1 + 0.34 * smoothstep(0.42, 0.84, y) * curve2 + 0.55 * shoulder + 0.12 * exp(-pow(abs(y - 0.47) * 9, 2))
  let ink = vec3(paint * shine + pal(mood.x + 0.3) * exp(-max(-shell, 0) * 34) * 0.32 * step(0.3, y))
  const glass = smoothstep(soft, -soft, max(x - 0.67 + pow(max(y - 0.78, 0) * 1.6, 1.3), max(0.83 - y, y - 1.15 + x * x * 0.09)))
  const mirror2 = 0.5 + 0.5 * sin(s.a.x * 5 + y * 9 + s.b.z * 0.2)
  ink = vec3(mix(ink, vec3(vec3(0.012, 0.018, 0.045) + pal(mood.x + 0.8) * (0.2 * smoothstep(0.84, 1.16, y) + 0.1 * pow(mirror2, 6))), glass))
  // Diffuser with fins and two pipes.
  const vent = smoothstep(soft, -soft, max(x - 0.6, abs(y - 0.3) - 0.075))
  ink = vec3(mix(ink, vec3(0.012 + 0.05 * step(0.5, fract(x * 7))), vent))
  const pipe = length(vec2(x - 0.42, y - 0.3))
  ink = vec3(ink + vec3(0.5, 0.55, 0.65) * exp(-pow(abs(pipe - 0.055) * 60, 2)) * 0.6)
  ink = vec3(mix(ink, vec3(0.01 + 0.05 * exp(-pow(abs(tyre + 0.03) * 60, 2))), smoothstep(soft, -soft, tyre) * step(y, 0.32)))
  const lampShape = mix(max(abs(x - 0.68) - 0.2, abs(y - 0.62) - 0.05), max(x - 0.9, abs(y - 0.63 - x * x * 0.03) - 0.016), mine)
  const bar = smoothstep(soft + 0.012, -soft, lampShape) + exp(-max(lampShape, 0) * 16) * 0.35
  const red = vec3(mix(vec3(1, 0.07, 0.1), vec3(1, 0.14, 0.36), mine))
  ink = vec3(ink + red * bar * 1.1 + vec3(1, 0.75, 0.7) * smoothstep(0.004, -0.02, lampShape) * 0.45)
  const flame = mine * mood.z * exp(-length(vec2((x - 0.42) * 4, (y - 0.26) * 6)) * 2.1)
  ink = vec3(ink + vec3(0.35, 0.8, 1) * flame * 1.6)
  const halo = (1 - solid) * smoothstep(1.4, 0.8, x) * smoothstep(-0.2, 0.05, y) * smoothstep(1.85, 1.1, y)
  const lamp = exp(-pow(abs(y - 0.6) * 2.6, 2)) * exp(-max(x - 0.8, 0) * 5) * halo
  const under = mine * exp(-abs(y - 0.02) * 9) * smoothstep(1.35, 0.7, x) * (1 - solid)
  const dim = mix(1, 0.34 * smoothstep(1.5, 0.1, y), s.a.z) * s.b.w
  const glowInk = vec3(red * lamp * 0.42 + pal(mood.x + 0.45) * under * 0.7 + vec3(0.35, 0.8, 1) * flame)
  return vec4((clamp(ink, 0, 1) * solid + glowInk) * dim, solid * mix(1, 0.6, s.a.z) * smoothstep(200, 150, s.b.y))
})

// Rain in depth.
const drops = shapes({ count: 4, instances: 110, cover: 0.2, draw: 'strip', into: glow, blend: 'add', clear: true }, (v, i) => {
  const run = car.at(vec2(2, 0))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const z = 2.5 + mod(noise(i, 1) * 17 - time * run.x * 0.12, 17)
  const x = (noise(i, 2) - 0.5) * z * 2.4
  const y = mod(noise(i, 3) * 9 - time * (8 + noise(i, 4) * 3), 9) - 0.2
  const scale = LENS / z
  const wind = 0.05 + x / z * run.x * 0.006
  const spotAt = vec2(place(middle() + (x + cy * wind + cx * 0.012) * scale, 0.6 + (y - EYE + cy * 0.36) * scale))
  const tint = vec4(cx, cy, smoothstep(2.5, 4.5, z) * smoothstep(19, 12, z), 0)
  const more = vec4(pal(game.at(vec2(1, 0)).x + 0.6), 0)
  return { at: spotAt, a: tint, b: more }
}, s => {
  return vec4((s.b.rgb * 0.4 + 0.3) * (1 - abs(s.a.x)) * smoothstep(1, 0, abs(s.a.y)) * s.a.z * 0.36, 1)
})

// Sparks when you graze a car, and the nitro gauge beside your car.
const sparks = shapes({ count: 4, instances: 41, cover: 0.05, draw: 'strip', into: glow, blend: 'add' }, (v, i) => {
  const me = car.at(vec2(0, 0))
  const e = car.at(vec2(1, 0))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const live = smoothstep(0.7, 0, e.y) * step(1.5, e.x)
  const scale = LENS / 6
  const baseX = middle() + (me.x * 0.28 + curve(6)) * scale
  const a = noise(i, floor(time)) * 6.2832
  const run = e.y * (0.25 + noise(i, 5) * 0.5)
  let x = baseX + e.z * 0.15 + cos(a) * run * 0.6 + cx * 0.004
  let y = 0.36 + sin(a) * run * 0.4 + 0.1 * e.y - e.y * e.y * 0.6 + cy * 0.004
  let kind = 0
  let show = step(0.01, live)
  if (i > 39.5) {
    x = baseX + 0.255 + cx * 0.014
    y = 0.36 + cy * 0.085
    kind = 1
    show = 1
  }
  const spotAt = vec2(place(x, y) * show - (1 - show) * 3)
  const tint = vec4(cx, cy, kind, live)
  const more = vec4(pal(game.at(vec2(1, 0)).x + noise(i, 7) * 0.2 + 0.1), e.w)
  return { at: spotAt, a: tint, b: more }
}, s => {
  if (s.a.z > 0.5) {
    const box = max(abs(s.a.x) - 0.42, abs(s.a.y) - 0.9)
    const full2 = smoothstep(0.03, -0.03, s.a.y * 0.5 + 0.5 - s.b.w * 0.94)
    return vec4(vec3(0.3, 0.85, 1) * smoothstep(0.1, 0, box) * (0.14 + full2 * 0.7), 1)
  }
  return vec4((s.b.rgb + 0.3) * exp(-dot(s.a.xy, s.a.xy) * 2.5) * s.a.w, 1)
})

// Bloom: two light passes.
const haze = buffer({ scale: 0.25, float: 16 }, p => {
  let sum = vec3(0, 0, 0)
  for (let i = -4; i < 5; i++) {
    const spot = vec2(p.uv.x + i * 0.0055 / ratio(), p.uv.y)
    sum = vec3(sum + (glow.sample(spot).rgb + max(vec3(town.sample(spot).rgb - 0.62), vec3(0, 0, 0)) * 0.7 + hull.sample(spot).rgb * 0.3) * exp(-i * i * 0.13))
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
  let color = vec3(town.sample(p.uv).rgb)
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
      sum += smoothstep(2.8, 4.6, guard.sample(vec2(p.uv.x + i * 0.013 / ratio(), p.uv.y + j * 0.013)).z) * (i * j == 0 ? 1.4 : 0.8)
    }
  }
  return vec4(min(sum * 0.16, 1), 0, 0, 1)
})

// Too much flicker: there the light changes more slowly, like a trail on film. Everything else is shown at once.
const shown: Buffer = buffer({ float: 16 }, p => {
  // What you steer stays sharp, unless you shake it.
  const me = vec4(middle() + (car.at(vec2(0, 0)).x * 0.28 + curve(6)) * 0.15, car.at(vec2(0, 0)).z, 0, 0)
  const far = length(vec2(max(abs((p.uv.x - 0.5) * ratio() - me.x) - 0.11, 0), p.uv.y - 0.38))
  const beside = smoothstep(0.17, 0.115, far) * smoothstep(12, 6, me.y)
  const own = beside * smoothstep(0.2, 0.9, hull.sample(p.uv).a)
  const hudZone = smoothstep(composer.z, composer.z + 0.03, p.uv.x) * step(0.1, composer.z) * smoothstep(composer.w + 0.08, composer.w + 0.03, p.uv.y) * smoothstep(0.5, 0.85, hull.sample(p.uv).a)
  const wild = smoothstep(0, 1, calm.sample(p.uv).x) * (1 - hudZone) * (1 - own)
  const old = shown.at(p.cell)
  return vec4(vec3(mix(old.rgb, full.at(p.cell).rgb, old.a < 0.5 ? 1 : 1 - wild * exp(-dt * mix(5.5, 9, beside)))), 1)
})

export default shader({
  fps: 60,
  passes: [car, game, town, glow, hull, fleet, drops, sparks, hud, haze, bloom, aura, full, guard, calm, shown, picture(p => {
    return vec4(shown.sample(p.uv).rgb, 1)
  })],
})

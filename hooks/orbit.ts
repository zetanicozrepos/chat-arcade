import { type Buffer, abs, atan, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, max, min, mix, mod, normalize, picture, pointers, pow, shader, shapes, sin, size, smoothstep, sqrt, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Orbit: let go at the right moment and leap from world to world.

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

const GAP = 0.62

// Height, radius and reach of world n. Later worlds are smaller and harder to catch.
const height = (n: number): number => {
  return 0.52 + (noise(n, 3) - 0.5) * 0.36
}

const girth = (n: number): number => {
  return 0.058 + noise(n, 5) * 0.034 - min(n, 200) * 0.00008
}

const reach = (n: number): number => {
  return girth(n) + 0.105 - min(n, 80) * 0.0006
}

const home = (): number => {
  const f = field()
  return f.x - f.y * 0.16
}

// 0: place (from the current world), angle, 1 while flying. 1: speed, world number, turning way.
// 2: event (1 caught, 2 perfect, 3 lost, 4 too slow), age, view offset, restlessness. 3: turn speed, flight or wait time, orbit width.
const craft: Buffer = buffer({ size: [4, 1], float: 32, filter: 'nearest' }, p => {
  const me = craft.at(vec2(0, 0))
  const go = craft.at(vec2(1, 0))
  const e = craft.at(vec2(2, 0))
  const run = craft.at(vec2(3, 0))
  const n = go.z
  if (go.w * go.w < 0.5) {
    return p.cell.x < 0.5 ? vec4(0.1, height(0), 0, 0) : p.cell.x < 1.5 ? vec4(0, 0, 0, 1) : p.cell.x < 2.5 ? vec4(0, 9, 0, 0) : vec4(2, 0, 0.1, 0)
  }
  const lap = 2.1 + hard() * 2.4
  const age = min(e.y + max(dt, 0.001), 9)
  const view = e.z * exp(-dt * 2.1)
  if (me.w < 0.5) {
    const wide = mix(run.z, girth(n) + 0.042, 1 - exp(-dt * 5))
    const a = mod(me.z + go.w * lap * dt, 6.2832)
    const at = vec2(cos(a) * wide, height(n) + sin(a) * wide)
    const way = vec2(-sin(a) * go.w, cos(a) * go.w)
    const to = vec2(GAP - at.x, height(n + 1) - at.y)
    const off = abs(to.x * way.y - to.y * way.x)
    const ready = step(off, reach(n + 1) * 0.35) * step(0, dot(to, way)) * step(0.7, run.y)
    const press = max(clicked(), step(mouse().z, 0.5) * ready)
    const late = step(9 - hard() * 5.5, run.y)
    if (press > 0.5 && run.y > 0.12) {
      return p.cell.x < 0.5 ? vec4(at, a, 1) : p.cell.x < 1.5 ? vec4(vec2(way * 0.92), n, go.w) : p.cell.x < 2.5 ? vec4(e.x, age, view, 0) : vec4(lap, 0, wide, 0)
    }
    return p.cell.x < 0.5 ? vec4(at, a, 0) : p.cell.x < 1.5 ? go : p.cell.x < 2.5 ? vec4(late > 0.5 ? 4 : e.x, late > 0.5 ? 0 : age, view, 0) : vec4(lap, late > 0.5 ? 0 : run.y + dt, wide, 0)
  }
  // Flying: a gentle pull towards the next world.
  const spot = vec2(me.x + go.x * dt, me.y + go.y * dt)
  const to = vec2(GAP - spot.x, height(n + 1) - spot.y)
  const far = length(to)
  if (far < reach(n + 1)) {
    const a = atan(-to.y, -to.x)
    const turn = to.y * go.x - to.x * go.y > 0 ? 1 : -1
    const off = abs(to.x * go.y - to.y * go.x) / max(length(go.xy), 0.01)
    const good = step(off, reach(n + 1) * 0.55)
    return p.cell.x < 0.5 ? vec4(spot.x - GAP, spot.y, a, 0) : p.cell.x < 1.5 ? vec4(0, 0, mod(n + 1, 900), turn) : p.cell.x < 2.5 ? vec4(1 + good, 0, e.z + GAP, 0) : vec4(lap, 0, far, 0)
  }
  if (run.y > 1.5 || spot.y < -0.1 || spot.y > 1.1) {
    return p.cell.x < 0.5 ? vec4(girth(n) + 0.2, height(n), 0, 0) : p.cell.x < 1.5 ? vec4(0, 0, n, 1) : p.cell.x < 2.5 ? vec4(3, 0, view, 0) : vec4(lap, 0, girth(n) + 0.2, 0)
  }
  return p.cell.x < 0.5 ? vec4(spot, me.z, 1) : p.cell.x < 1.5 ? vec4(go.x + to.x * dt * 0.5, go.y + to.y * dt * 0.5, go.zw) : p.cell.x < 2.5 ? vec4(e.x, age, view, 0) : vec4(lap, run.y + dt, run.z, 0)
})

const wake: Buffer = buffer({ size: [36, 1], float: 32, filter: 'nearest' }, p => {
  const me = craft.at(vec2(0, 0))
  const e = craft.at(vec2(2, 0))
  if (p.cell.x < 0.5) {
    return vec4(me.xy, 1, 0)
  }
  const old = wake.at(vec2(p.cell.x - 1, 0))
  const jump = e.y <= 0 && e.x < 2.5 ? GAP : 0
  return vec4(old.x - jump, old.y, old.z, 0)
})

const game: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, p => {
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  const e = craft.at(vec2(2, 0))
  let points = now.x
  let combo = now.y
  let hurt = 0
  let joy = 0
  if (e.y <= 0) {
    if (e.x > 2.5) {
      points = max(points - 10, 0)
      combo = 0
      hurt = 1
    } else {
      combo = e.x > 1.5 ? min(combo + 1, 10) : max(combo - 1, 0)
      points += 2 + e.x + floor(combo / 2)
      joy = 1
    }
  }
  if (p.cell.x < 0.5) {
    return vec4(min(points, 9999), combo, 0, max(now.w, min(points, 9999)))
  }
  return vec4(mix(mood.x, floor(points / 60) * 0.17, 1 - exp(-dt * 0.9)), max(hurt, mood.y * exp(-dt * 2)), 0, max(joy, mood.w * exp(-dt * 2.4)))
})

// Soft marbled noise, made of folded waves.
const marble = (x: number, y: number, seed: number): number => {
  let a = x * 2.2 + seed * 9
  let b = y * 2.2 + seed * 5
  for (let i = 1; i < 5; i++) {
    a += 0.75 / i * sin(i * 1.7 * b + seed * 7 + i)
    b += 0.7 / i * cos(i * 1.9 * a - seed * 3 + i * 2)
  }
  return 0.5 + 0.5 * sin(a + b)
}

const nebula = buffer({ scale: 0.3, float: 16 }, p => {
  const mood = game.at(vec2(1, 0))
  const x = (p.uv.x - 0.5) * ratio() + (craft.at(vec2(1, 0)).z * GAP - craft.at(vec2(2, 0)).z) * 0.06
  const cloud = marble(x * 0.8, p.uv.y * 0.9, 0.3)
  const wisps = marble(x * 1.9 + 3, p.uv.y * 2.1 + cloud * 0.4, 0.7)
  return vec4(vec3(vec3(0.006, 0.008, 0.024) + pal(mood.x + 0.55 + cloud * 0.3) * pow(cloud, 3) * 0.17 + pal(mood.x + 0.95) * pow(wisps, 5) * cloud * 0.22), 1)
})

const space = buffer({ float: 16 }, p => {
  const me = craft.at(vec2(0, 0))
  const go = craft.at(vec2(1, 0))
  const e = craft.at(vec2(2, 0))
  const mood = game.at(vec2(1, 0))
  const x = (p.uv.x - 0.5) * ratio()
  const y = p.uv.y
  const trip = go.z * GAP - e.z
  // Deep sky: nebula, dust and two layers of stars.
  let color = vec3(nebula.sample(p.uv).rgb)
  for (let k = 0; k < 2; k++) {
    const grid = 26 + k * 22
    const sx = (x + trip * (0.03 + k * 0.03)) * grid
    const sy = y * grid
    const seed = noise(floor(sx) + k * 71, floor(sy) + k * 13)
    const d = length(vec2(fract(sx) - 0.5 - (noise(seed, 1) - 0.5) * 0.7, fract(sy) - 0.5 - (noise(seed, 2) - 0.5) * 0.7))
    color = vec3(color + mix(vec3(0.7, 0.8, 1), vec3(1, 0.8, 0.6), noise(seed, 4)) * smoothstep(0.09 - k * 0.02, 0.01, d) * step(0.78, seed) * (0.3 + 0.9 * noise(seed, 5)))
    // The brightest ones have a fine cross of light.
    const hx = abs(fract(sx) - 0.5 - (noise(seed, 1) - 0.5) * 0.7)
    const hy = abs(fract(sy) - 0.5 - (noise(seed, 2) - 0.5) * 0.7)
    color = vec3(color + vec3(0.7, 0.82, 1) * step(0.985, seed) * (exp(-hx * 60 - hy * 9) + exp(-hy * 60 - hx * 9)) * 0.55)
  }
  // A sun low on the left lights every world.
  const sun = length(vec2(x - home() + 0.5, y - 0.86))
  color = vec3(color + vec3(1, 0.7, 0.42) * (exp(-sun * 5) * 0.4 + exp(-sun * 34) * 1.1))
  const lamp = vec3(normalize(vec3(-0.62, 0.5, 0.6)))
  // Worlds never overlap, so each point needs only the nearest one.
  let pick = 0
  let least = 99
  for (let k = -1; k < 4; k++) {
    const off2 = length(vec2(x - home() - k * GAP - e.z, y - height(go.z + k)))
    if (off2 < least) {
      least = off2
      pick = k
    }
  }
  for (let j = 0; j < 1; j++) {
    const i = pick
    const n = go.z + i
    if (n > -0.5) {
      const r = girth(n)
      const seed = noise(n, 9)
      const cx = x - home() - i * GAP - e.z
      const cy = y - height(n)
      const d = length(vec2(cx, cy))
      const target2 = i > 0.5 && i < 1.5 ? 1 : 0
      if (d < r * 3.4 + 0.05) {
        const tone = pal(seed + mood.x * 0.5)
        const tone2 = pal(seed + 0.28 + mood.x * 0.5)
        const air = pal(seed + 0.45 + mood.x * 0.5)
        // Ring: the far half goes behind the ball, the near half in front.
        const tilt = (seed - 0.5) * 1.3
        const qx = cx * cos(tilt) + cy * sin(tilt)
        const qy = (cy * cos(tilt) - cx * sin(tilt)) * 3.6
        const ringR = length(vec2(qx, qy)) / r
        const has = step(0.52, noise(n, 13))
        const ring = has * smoothstep(1.42, 1.5, ringR) * smoothstep(2.25, 2.15, ringR) * (0.45 + 0.4 * sin(ringR * 34) * sin(ringR * 13)) * 0.9
        const ringInk = vec3(mix(tone2, vec3(1, 0.92, 0.8), 0.45) * 0.75)
        const shade2 = smoothstep(0.9, 1.15, length(vec2(cx * 0.62 + cy * 0.78, 0)) / r + step(cx * -0.78 + cy * 0.62, 0) * 9 - 0)
        if (qy > 0) {
          color = vec3(mix(color, ringInk, ring))
        }
        const ball = smoothstep(0.0016, -0.0016, d - r)
        if (d < r + 0.004) {
          const z = sqrt(max(1 - d * d / (r * r), 0))
          const nrm = vec3(cx / r, cy / r, z)
          const turned = atan(nrm.x, max(z, 0.02)) + time * (0.05 + seed * 0.07)
          const lat = nrm.y + nrm.x * tilt * 0.4
          const kind = noise(n, 17)
          const rough = marble(turned * 1.3, lat * 1.9, seed)
          const fine = marble(turned * 3.1 + rough, lat * 4.7, seed + 0.4)
          const bands = 0.5 + 0.5 * sin(lat * 15 + (rough - 0.5) * 3.4)
          let skin = vec3(0, 0, 0)
          let shiny = 0
          let heat = 0
          if (kind < 0.36) {
            // Gas giant.
            skin = vec3(mix(vec3(tone * 0.85), vec3(mix(tone2, vec3(1, 0.93, 0.84), 0.55)), bands * 0.8 + fine * 0.2))
          } else if (kind < 0.7) {
            // Oceans, land, ice caps and clouds.
            const land = smoothstep(0.5, 0.56, rough * 0.7 + fine * 0.3)
            skin = vec3(mix(vec3(tone * 0.24 + vec3(0.01, 0.05, 0.13)), vec3(tone2 * (0.35 + fine * 0.45)), land))
            skin = vec3(mix(skin, vec3(0.9, 0.95, 1), max(smoothstep(0.72, 0.8, abs(lat) + fine * 0.08), smoothstep(0.62, 0.95, marble(turned * 2 + time * 0.02, lat * 3.4, seed + 2)) * 0.6)))
            shiny = 1 - land
            // Cities on the dark side.
            heat = step(0.8, noise(floor(turned * 34), floor(lat * 40) + n)) * land * smoothstep(0.1, -0.12, dot(nrm, lamp)) * 0.55
          } else {
            // Molten rock: glowing cracks on black stone.
            const crack = exp(-abs(rough - 0.5) * 11) * (0.45 + fine * 0.55)
            skin = vec3(0.05 + fine * 0.06)
            heat = crack
          }
          const light = max(dot(nrm, lamp), 0)
          // The ring throws its shadow on the ball.
          const dusk = has * exp(-pow(abs(nrm.y * cos(tilt) - nrm.x * sin(tilt) + 0.2) * 9, 2)) * 0.55
          const day = light * 1.3 * (1 - dusk) + 0.025
          const rim = pow(1 - z, 3)
          const spark = pow(max(dot(nrm, vec3(normalize(vec3(-0.32, 0.26, 0.9)))), 0), 50) * shiny * 0.6
          const face = vec3(skin * day + air * rim * (0.16 + light * 1.35) + vec3(1, 0.36, 0.16) * exp(-pow(abs(dot(nrm, lamp)) * 7, 2)) * 0.07 + vec3(1, 0.42, 0.12) * heat * 0.9 + spark)
          color = vec3(mix(color, face, ball))
        }
        const halo = exp(-max(d - r, 0) / r * 7) * (1 - ball)
        color = vec3(color + air * halo * (0.12 + 0.3 * smoothstep(-0.6, 0.9, dot(vec2(cx, cy), vec2(-0.78, 0.62)) / max(d, 0.01))))
        if (qy <= 0) {
          color = vec3(mix(color, ringInk, ring * min(shade2 + 0.4, 1)))
        }
        // The reach of the next world: a fine dashed ring.
        const hoop = exp(-pow(abs(d - reach(n)) * 420, 2)) * (0.45 + 0.55 * smoothstep(-0.2, 0.2, sin(atan(cy, cx) * 24 + time * 0.8)))
        color = vec3(color + pal(mood.x + 0.45) * hoop * target2 * 0.55)
      }
    }
  }
  // Time left on this world, drawn round the orbit.
  const left = 1 - craft.at(vec2(3, 0)).y / (9 - hard() * 5.5)
  const cx = x - home() - e.z
  const cy = y - height(go.z)
  const wide = girth(go.z) + 0.042
  const rail = exp(-pow(abs(length(vec2(cx, cy)) - wide) * 520, 2)) * (1 - me.w)
  const spent = step(atan(cy, cx) / 6.2832 + 0.5, left)
  color = vec3(color + mix(vec3(1, 0.2, 0.25), pal(mood.x + 0.45), smoothstep(0.1, 0.45, left)) * rail * (0.1 + 0.42 * spent))
  return vec4(color, 1)
})

// Aim line (0-21), wake (22-56), craft (57), sparks (58-97).
const lights = shapes({ count: 4, instances: 98, cover: 0.1, draw: 'strip', into: glow, blend: 'add', clear: true }, (v, i) => {
  const me = craft.at(vec2(0, 0))
  const go = craft.at(vec2(1, 0))
  const e = craft.at(vec2(2, 0))
  const mood = game.at(vec2(1, 0))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  const ox = home() + e.z
  const way = me.w > 0.5 ? vec2(normalize(vec2(go.x + 0.0001, go.y))) : vec2(-sin(me.z) * go.w, cos(me.z) * go.w)
  let x = 0
  let y = 0
  let big = 0.004
  let power = 0
  let kind = 0
  let hue = 0.45
  if (i < 21.5) {
    const run = 0.035 + i * 0.023
    x = me.x + way.x * run
    y = me.y + way.y * run
    const to = vec2(GAP - me.x, height(go.z + 1) - me.y)
    const good = step(abs(to.x * way.y - to.y * way.x), reach(go.z + 1)) * step(0, dot(to, way))
    big = 0.0042 + good * 0.0025
    power = (1 - me.w) * (1 - i / 22) * (0.22 + good * 0.6)
  } else if (i < 56.5) {
    const k = i - 21.5
    const w = wake.at(vec2(k, 0))
    x = w.x
    y = w.y
    big = 0.013 * (1 - k / 37)
    power = w.z * (1 - k / 36) * 0.34
    hue = 0.4 + k * 0.012
  } else if (i < 57.5) {
    x = me.x
    y = me.y
    big = 0.044
    power = 1
    kind = 1
  } else {
    const a = noise(i, floor(go.z)) * 6.2832
    const run = (0.05 + noise(i, 4) * 0.17) * (1 - exp(-e.y * 3))
    x = cos(a) * (0.07 + run)
    y = height(go.z) + sin(a) * (0.07 + run)
    big = 0.0055
    power = smoothstep(1, 0, e.y) * step(0.5, e.x) * step(e.x, 2.5) * 0.8
    hue = noise(i, 8) * 0.3
  }
  const show = step(0.003, power)
  const c = kind > 0.5 ? way.x : 1
  const s = kind > 0.5 ? way.y : 0
  const spotAt = vec2(place(ox + x + (cx * c - cy * s) * big, y + (cx * s + cy * c) * big) * show - (1 - show) * 3)
  const tint = vec4(cx, cy, kind, power)
  const more = vec4(pal(mood.x + hue), me.w)
  return { at: spotAt, a: tint, b: more }
}, s => {
  if (s.a.z > 0.5) {
    // A tiny silver dart.
    const x = s.a.x
    const y = abs(s.a.y)
    const hull2 = smoothstep(0.03, -0.03, max(y - (0.62 - x) * 0.24, -x - 0.45 + y * 0.6))
    const lit = 0.55 + 0.45 * smoothstep(-0.3, 0.3, s.a.y)
    const burn = exp(-length(vec2((x + 0.62) * 2.4, y * 6)) * 2.2) * (0.35 + s.b.w)
    return vec4(vec3(0.92, 0.96, 1) * hull2 * lit + s.b.rgb * (burn + exp(-length(s.a.xy) * 4) * 0.4 * smoothstep(1, 0.7, length(s.a.xy))), 1)
  }
  return vec4((s.b.rgb + 0.15) * exp(-dot(s.a.xy, s.a.xy) * 3) * s.a.w * smoothstep(1, 0.8, length(s.a.xy)), 1)
})

// Bloom: two light passes.
const haze = buffer({ scale: 0.25, float: 16 }, p => {
  let sum = vec3(0, 0, 0)
  for (let i = -4; i < 5; i++) {
    const spot = vec2(p.uv.x + i * 0.0055 / ratio(), p.uv.y)
    sum = vec3(sum + (glow.sample(spot).rgb + max(vec3(space.sample(spot).rgb - 0.62), vec3(0, 0, 0)) * 0.7 + hull.sample(spot).rgb * 0.3) * exp(-i * i * 0.13))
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
const hud = shapes({ count: 4, instances: 1, cover: 0.05, draw: 'strip', into: hull, blend: 'over', clear: true }, (v, i) => {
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
  let color = vec3(space.sample(p.uv).rgb)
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
  return vec4(vec3(mix(old.rgb, full.at(p.cell).rgb, old.a < 0.5 ? 1 : 1 - wild * exp(-dt * 6))), 1)
})

export default shader({
  fps: 60,
  passes: [craft, wake, game, nebula, space, glow, hull, lights, hud, haze, bloom, aura, full, guard, calm, shown, picture(p => {
    return vec4(shown.sample(p.uv).rgb, 1)
  })],
})

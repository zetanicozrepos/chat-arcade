import { type Buffer, abs, atan, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, log, max, min, mix, mod, normalize, picture, pointers, pow, res, shader, shapes, sin, size, smoothstep, sqrt, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Dunes: hold to dive into the valleys, let go to fly off the crests. A sandstorm is behind you.
// Lengths are measured in heights of the window.
const TAU = 6.2831853
// The dunes you ride: how many before they repeat (and one of them as a part of all), how long, how tall, how sharp.
const MANY = 32
const PART = 0.03125
const LONG = 2
const TALL = 0.26
const KNIFE = 0.6
// How fast you fall: in flight, and in a dive.
const LIGHT = 0.22
const HEAVY = 1.5
// Where the sky ends, how high the sun stands, where the nearest dunes stand, how tall the traveller is.
const SKYLINE = 0.425
const SUNLINE = 0.535
const FOOT = 0.12
const BODY = 0.115
// The colours of the hour: sky above, half way, at the horizon; the sun, the shade, the scarf, the numbers.
const TOP = 0
const MID = 1
const LOW = 2
const SUN = 3
const SHADE = 4
const SCARF = 5
const GLOW = 6
// Mixed from them, for the storm: dust in the sun, where it is thin and where it is thick, dust in the light of the sky, the haze before it,
// the glow inside it by day and by night, the dust that runs ahead.
const THIN = 7
const THICK = 8
const OPEN = 9
const HAZE = 10
const FIRE = 11
const COAL = 12
const VEIL = 13
// For the rest: stone in the sun and in the shade, light in the air near the sun and far from it, sand that lies flat and sand that leans
// towards the sun, the ripples that glow at night.
const LIT = 14
const DIM = 15
const NEAR = 16
const WIDE = 17
const FLAT = 18
const STEEP = 19
const SHIMMER = 20

// A square. (A power of a negative number would be 0.)
const sq = (x: number): number => {
  return x * x
}

const ratio = (): number => {
  return size.x / size.y
}

const noise = (a: number, b: number): number => {
  return fract(sin(a * 127.1 + b * 311.7) * 43758.5453)
}

// How large the near world is drawn: smaller in a narrow window, so that you still see what comes.
const zoom = (): number => {
  return clamp(ratio() * 0.6, 0.38, 1)
}

// The rider stays left of the words, between the sidebar and the chat.
const seat = (): number => {
  const left = composer.z > 0.1 ? clamp(composer.x + composer.z - 1, 0, 0.4) : 0
  return max(mix(left, max(composer.x, left), 0.6), 0.27)
}

// The sun: place and radius. Low and huge, right of the words.
const sun = (): vec3 => {
  const wide = clamp((ratio() - 0.6) / 1, 0, 1)
  return vec3(mix(0.74, 0.885, wide), SUNLINE, mix(0.075, 0.118, wide))
}

// How far to the side of the sun a place lies. In a narrow window the colours of the sky move closer together.
const aside = (x: number): number => {
  return (x - sun().x) * max(ratio(), 1.2)
}

// How hard it has become: 0 at the start, towards 1 as the score grows.
const hard = (): number => {
  const points = game.at(vec2(0, 0)).x
  return points / (points + 260)
}

// A colour of the hour, worked out once a frame.
const tint = (n: number): vec3 => {
  return game.at(vec2(n + 8, 0)).rgb
}

// How much is night: the moon instead of the sun, and all the stars.
const night = (): number => {
  return game.at(vec2(8, 0)).w
}

// How strong small bright things may be at this hour: at dusk and in the mist they would flicker.
const crisp = (): number => {
  return game.at(vec2(SUN + 8, 0)).w
}

// ---------------------------------------------------------------- the line of the dunes

// Dune n of a row (0 near to 4 far): where it begins, its crest, how tall it is, where the next one begins.
const duneOf = (n: number, row: number): vec4 => {
  return vec4(noise(n, row + 3) * 0.34, 0.42 + 0.14 * noise(n, row + 12), 0.55 + 0.45 * noise(n, row + 24), noise(mod(n + 1, MANY), row + 3) * 0.34)
}

// Where dune n stands in the table: they repeat.
const cellOf = (n: number): number => {
  return fract((n + 0.5) * PART) * MANY
}

// The dune that holds x (in dune lengths) in a row: where it begins, its crest, where it ends, how tall it is.
const duneAt = (x: number, row: number): vec4 => {
  const n0 = floor(x)
  const here = game.at(vec2(cellOf(n0), 3 + row))
  const n = x < n0 + here.x ? n0 - 1 : n0
  const me = vec4(n < n0 ? game.at(vec2(cellOf(n), 3 + row)) : here)
  const from = n + me.x
  const to = n + 1 + me.w
  return vec4(from, mix(from, to, me.y), to, me.z)
}

// From the foot (0) to the crest (1): hollow below, a sharp edge on top.
const rise = (t: number): number => {
  return mix(t * t * (3 - 2 * t), t * sqrt(t), KNIFE)
}

const sand = (x: number): number => {
  const q = x / LONG
  const d = duneAt(q, 0)
  return TALL * d.w * rise(clamp(q < d.y ? (q - d.x) / (d.y - d.x) : (d.z - q) / (d.z - d.y), 0, 1))
}

const slope = (x: number): number => {
  return (sand(x + 0.006) - sand(x - 0.006)) / 0.012
}

// ---------------------------------------------------------------- the hours

// Five times of day, one every 50 points: golden hour, burning sunset, moonlit dusk, night, misty morning.
const hour = (a: vec4, b: vec4, c: vec4, d: vec4, e: vec4): vec4 => {
  const n = mod(game.at(vec2(1, 0)).x, 5)
  const list = [a, b, c, d, e, a]
  return vec4(mix(list[floor(n)]!, list[floor(n) + 1]!, smoothstep(0, 1, fract(n))))
}

const hue = (n: number): vec4 => {
  if (n < 0.5) {
    return hour(vec4(0.005, 0.028, 0.045, 0), vec4(0.022, 0.006, 0.026, 0), vec4(0.006, 0.013, 0.048, 0.55), vec4(0.0012, 0.0035, 0.012, 1), vec4(0.018, 0.07, 0.085, 0))
  }
  if (n < 1.5) {
    return hour(vec4(0.055, 0.022, 0.075, 1), vec4(0.12, 0.016, 0.034, 1), vec4(0.03, 0.028, 0.1, 1), vec4(0.0035, 0.01, 0.026, 1), vec4(0.07, 0.1, 0.11, 1))
  }
  if (n < 2.5) {
    return hour(vec4(0.24, 0.075, 0.09, 1), vec4(0.4, 0.06, 0.03, 1), vec4(0.14, 0.07, 0.14, 1), vec4(0.008, 0.024, 0.044, 1), vec4(0.24, 0.135, 0.125, 1))
  }
  if (n < 3.5) {
    return hour(vec4(1, 0.47, 0.15, 1), vec4(1, 0.2, 0.05, 1), vec4(0.4, 0.48, 0.8, 0.6), vec4(0.2, 0.38, 0.66, 0.7), vec4(0.78, 0.47, 0.37, 0.6))
  }
  if (n < 4.5) {
    return hour(vec4(0.064, 0.041, 0.086, 1), vec4(0.07, 0.024, 0.044, 1), vec4(0.021, 0.021, 0.064, 1), vec4(0.0045, 0.01, 0.026, 1), vec4(0.045, 0.066, 0.082, 1))
  }
  if (n < 5.5) {
    return hour(vec4(1, 0.1, 0.035, 1), vec4(0.05, 0.62, 0.6, 1), vec4(1, 0.16, 0.06, 1), vec4(0.1, 0.75, 0.8, 1), vec4(0.85, 0.07, 0.1, 1))
  }
  return hour(vec4(1, 0.6, 0.3, 1), vec4(1, 0.5, 0.3, 1), vec4(0.5, 0.75, 1, 1), vec4(0.4, 0.9, 0.95, 1), vec4(0.6, 0.9, 0.85, 1))
}

// The colours that are mixed from them.
const mixed = (n: number): vec3 => {
  const light = hue(SUN).rgb
  const shade = hue(SHADE).rgb
  const dark = hue(TOP).w
  if (n < OPEN) {
    return vec3(light * vec3(mix(n == THIN ? vec3(0.95, 0.32, 0.18) : vec3(1, 0.76, 0.52), vec3(0.6, 0.62, 0.7), dark)))
  }
  if (n == OPEN) {
    return vec3(shade * vec3(1.1 - 0.4 * dark, 0.8, 0.75 + 0.3 * dark) + light * vec3(0.06, 0.02, 0.02))
  }
  if (n == HAZE) {
    return vec3(shade + light * vec3(0.3, 0.17, 0.12))
  }
  if (n == FIRE) {
    return vec3(light * vec3(0.1, 0.04, 0.02))
  }
  if (n == COAL) {
    return vec3(vec3(0.3, 0.102, 0.03) * dark)
  }
  if (n == VEIL) {
    return vec3(shade + light * vec3(0.4, 0.288, 0.2))
  }
  if (n == LIT) {
    return vec3(light * vec3(1.36, 0.935, 0.714))
  }
  if (n == DIM) {
    return vec3((shade * 1.1 + hue(MID).rgb * 0.4) * vec3(0.8, 0.55, 0.42))
  }
  if (n < FLAT) {
    return vec3((n == NEAR ? vec3(light * vec3(1, 0.8, 0.66)) : vec3(hue(LOW).rgb * vec3(1.5, 1.5, 2.2))) * (1 - 0.5 * dark))
  }
  if (n == FLAT) {
    return vec3(light * vec3(mix(vec3(0.85, 0.38, 0.17), vec3(0.5, 0.56, 0.62), dark)))
  }
  if (n == STEEP) {
    return vec3(light * vec3(mix(vec3(1, 0.8, 0.5), vec3(0.86, 0.88, 0.9), dark)))
  }
  return vec3(hue(GLOW).rgb * (0.045 * max(dark * 2 - 1, 0)))
}

// ---------------------------------------------------------------- the game

// Row 0: 0 points, combo, nothing, best. 1 hour of the day, hurt, nothing, joy. 2 the rider: place and speed.
//        3 what last happened (1 fair, 2 perfect, 3 rough, 4 storm), how long ago, time in the air, where.
//        4 height of the view, gap to the storm, how deep the dive, gap as shown. 5 lean, stretch, flow of the scarf, distance.
//        6 the demo's choice, how long nobody has pressed the button. 8-28 the colours of the hour.
// Row 1: where the rider was in the last 60 frames, with the flow of the air and the strength of the spray. Row 2: when, and how fast.
// Rows 3-7: the dunes, near to far.
const held = (): vec2 => {
  const last = game.at(vec2(6, 0))
  let idle = min(last.y + dt, 9)
  let on = 0
  let mouse = 0
  for (const q of pointers) {
    if (q.gone <= 0) {
      mouse = 1
      if (q.down > 0.5) {
        on = 1
        idle = 0
      }
    }
  }
  // A mouse that only rests in the window does not play: then the demo rides on.
  return vec2(mouse > 0.5 && idle < 6 ? on : last.x, idle)
}

// How well a flight ends when the dive starts after a while: 1 is a perfect slide.
const landing = (me: vec4, wait: number): number => {
  let x = me.x
  let y = me.y
  let vy = me.w
  let lands = 0
  for (let i = 0; i < 26; i++) {
    vy -= (i * 0.07 < wait ? LIGHT : HEAVY) * 0.07
    x += me.z * 0.07
    y += vy * 0.07
    if (y < sand(x)) {
      lands = 1
      break
    }
  }
  const s = slope(x)
  return lands * ((me.z + vy * s) / sqrt((1 + s * s) * (me.z * me.z + vy * vy)) - max(s, 0) * 0.1)
}

// The demo looks ahead: it dives when that ends well, and not later.
const choice = (me: vec4): number => {
  if (me.y - sand(me.x) < 0.004) {
    return step(slope(me.x + 0.04), -0.02)
  }
  let best = -1
  let early = 0
  let late = -1
  for (let j = 0; j < 4; j++) {
    const f = landing(me, j * 0.22)
    if (f > best + 0.0005) {
      best = f
      early = j
    }
    if (f > 0.982) {
      late = j
    }
  }
  return late >= 0 ? step(late, 0.5) : step(early, 0.5)
}

const game: Buffer = buffer({ size: [60, 8], float: 32, filter: 'nearest' }, p => {
  const n = p.cell.x
  if (p.cell.y > 2.5) {
    return duneOf(n, p.cell.y - 3)
  }
  if (p.cell.y < 0.5 && n > 6.5) {
    return n > 14.5 ? vec4(mixed(n - 8), 1) : n > 7.5 ? hue(n - 8) : vec4(0, 0, 0, 0)
  }
  const me = game.at(vec2(2, 0))
  const e = game.at(vec2(3, 0))
  const view = game.at(vec2(4, 0))
  const pose = game.at(vec2(5, 0))
  if (me.z < 0.01) {
    const at = [vec4(0, 0, 0, 0), vec4(0, 0, 0, 0), vec4(1.35, 0.42, 0.8, 0.1), vec4(0, 9, 0, 0), vec4(0.18, 1.2, 0, 1.2), vec4(0, 1, 0, 3), vec4(0, 9, 0, 0)]
    return p.cell.y < 0.5 ? at[min(n, 6)]! : vec4(1.35 - n * 0.013, 0.42 - n * 0.002, 0, 0)
  }
  const hand = held()
  const dive = hand.x
  if (p.cell.y > 0.5) {
    if (n < 0.5) {
      const spray = step(e.z, 0.03) * (0.12 + view.z * 0.88) * smoothstep(0.35, 0.9, me.z)
      return p.cell.y < 1.5 ? vec4(me.xy, pose.z, spray) : vec4(time, me.zw, 0)
    }
    return game.at(vec2(n - 1, p.cell.y))
  }
  if (n > 5.5) {
    return vec4(choice(me), hand.y, 0, 0)
  }
  let vx = me.z
  let vy = me.w - mix(LIGHT, HEAVY, dive) * dt
  const x = me.x + vx * dt
  let y = me.y + vy * dt
  let kind = e.x
  let age = min(e.y + max(dt, 0.001), 9)
  let air = e.z + dt
  let where = e.w
  const ground = sand(x)
  const s = slope(x)
  if (y <= ground) {
    const tx = 1 / sqrt(1 + s * s)
    const along = vx * tx + vy * s * tx
    const fit = along / max(length(vec2(vx, vy)), 0.01)
    if (air > 0.3) {
      kind = fit > 0.975 ? 2 : fit > 0.86 ? 1 : 3
      age = 0
      where = mod(x, MANY * LONG)
    }
    const keep = clamp(along * (1 - dt * 0.05), 0.32 + hard() * 0.1, 1.16 + hard() * 0.3)
    vx = keep * tx
    vy = keep * s * tx
    y = ground
    air = 0
  }
  // The storm gets faster with your score.
  let gap = view.y + (vx - (0.4 + hard() * 0.34)) * dt * 0.5
  if (gap < 0.12) {
    gap = 1
    kind = 4
    age = 0
    where = mod(x, MANY * LONG)
  }
  if (n < 1.5) {
    const now = game.at(vec2(0, 0))
    const mood = game.at(vec2(1, 0))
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
    points = min(points, 9999)
    if (n < 0.5) {
      return vec4(points, combo, 0, max(now.w, points))
    }
    const goal = floor(points / 50)
    return vec4(abs(goal - mood.x) > 1.6 ? goal : mix(mood.x, goal, 1 - exp(-dt * 0.7)), max(hurt, mood.y * exp(-dt * 1.6)), 0, max(joy, mood.w * exp(-dt * 1.3)))
  }
  if (n < 2.5) {
    return vec4(mod(x, MANY * LONG), min(y, 1.2), vx, vy)
  }
  if (n < 3.5) {
    return vec4(kind, age, air, where)
  }
  if (n < 4.5) {
    return vec4(mix(view.x, (y - 0.13) * 0.92 + vy * 0.09, 1 - exp(-dt * 9)), min(gap, 1.5), mix(view.z, dive, 1 - exp(-dt * 12)), mix(view.w, gap, 1 - exp(-dt * 1.4)))
  }
  const lean = air > 0.08 ? atan(vy, vx) * 0.7 : atan(s, 1)
  const stand = air > 0.08 ? 1 - dive * 0.6 : 0.45 - dive * 0.35 - 0.3 * exp(-age * 4)
  return vec4(mix(pose.x, lean, 1 - exp(-dt * 14)), mix(pose.y, stand, 1 - exp(-dt * 7)), mix(pose.z, atan(-vy, vx + 0.4) * 0.6, 1 - exp(-dt * 4)), mod(pose.w + vx * dt, 2048))
})

// ---------------------------------------------------------------- made once

// Soft noise that repeats every (wx, wy) steps.
const tile = (x: number, y: number, wx: number, wy: number): number => {
  const i = floor(x)
  const j = floor(y)
  const u = smoothstep(0, 1, x - i)
  const v = smoothstep(0, 1, y - j)
  // The halves keep a whole number from falling on the wrong side.
  const i0 = floor(mod(i + 0.5, wx)) + 3
  const i1 = floor(mod(i + 1.5, wx)) + 3
  const j0 = floor(mod(j + 0.5, wy)) + 7
  const j1 = floor(mod(j + 1.5, wy)) + 7
  return mix(mix(noise(i0, j0), noise(i1, j0), u), mix(noise(i0, j1), noise(i1, j1), u), v)
}

// The digits: how far a point lies from a straight line, from a part of a ring (from one angle to another, in turns),
// and from the lines of a digit.
const stroke = (x: number, y: number, ax: number, ay: number, bx: number, by: number): number => {
  const ux = bx - ax
  const uy = by - ay
  const t = clamp(((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy), 0, 1)
  return length(vec2(x - ax - ux * t, y - ay - uy * t))
}

const arc = (x: number, y: number, r: number, from: number, to: number): number => {
  const a = mod(atan(y, x) / TAU - from, 1)
  if (a <= to - from) {
    return abs(length(vec2(x, y)) - r)
  }
  return min(length(vec2(x - r * cos(from * TAU), y - r * sin(from * TAU))), length(vec2(x - r * cos(to * TAU), y - r * sin(to * TAU))))
}

const glyph = (n: number, x: number, y: number): number => {
  if (n < 0.5) {
    return abs(length(vec2(x, max(abs(y) - 0.2, 0))) - 0.28)
  }
  if (n < 1.5) {
    return min(stroke(x, y, 0.06, -0.48, 0.06, 0.48), stroke(x, y, 0.06, 0.48, -0.16, 0.32))
  }
  if (n < 2.5) {
    return min(arc(x, y - 0.21, 0.27, -0.11, 0.46), min(stroke(x, y, 0.21, 0.04, -0.27, -0.48), stroke(x, y, -0.27, -0.48, 0.28, -0.48)))
  }
  if (n < 3.5) {
    return min(arc(x, y - 0.24, 0.24, -0.25, 0.42), arc(x, y + 0.22, 0.26, -0.42, 0.25))
  }
  if (n < 4.5) {
    return min(stroke(x, y, 0.1, 0.48, -0.3, -0.2), min(stroke(x, y, -0.3, -0.2, 0.32, -0.2), stroke(x, y, 0.14, 0.1, 0.14, -0.48)))
  }
  if (n < 5.5) {
    return min(arc(x, y + 0.19, 0.29, -0.4, 0.34), min(stroke(x, y, -0.17, 0.48, 0.24, 0.48), stroke(x, y, -0.17, 0.48, -0.2, 0.04)))
  }
  if (n < 6.5) {
    return min(abs(length(vec2(x, y + 0.2)) - 0.28), stroke(x, y, -0.25, -0.08, 0.1, 0.48))
  }
  if (n < 7.5) {
    return min(stroke(x, y, -0.28, 0.48, 0.28, 0.48), stroke(x, y, 0.28, 0.48, -0.1, -0.48))
  }
  if (n < 8.5) {
    return min(abs(length(vec2(x, y - 0.26)) - 0.22), abs(length(vec2(x, y + 0.22)) - 0.26))
  }
  return min(abs(length(vec2(x, y - 0.2)) - 0.28), stroke(x, y, 0.25, 0.08, -0.1, -0.48))
}

// Sand from close by: x wind ripples, y single grains, z soft patches. And w, for the numbers: ten digits, eight in the first row,
// as (the roots of) distances to their lines.
const grit = buffer({ size: [448, 256], once: true, filter: 'mipmap', wrap: 'repeat' }, p => {
  const x = p.uv.x
  const y = p.uv.y
  // The angle between two soft noises gives the ripples their bends and forks.
  const one = tile(x * 5, y * 7, 5, 7) + 0.4 * tile(x * 11, y * 17 + 5, 11, 17) - 0.7
  const two = tile(x * 5 + 20, y * 7 + 9, 5, 7) + 0.4 * tile(x * 11 + 30, y * 17 + 3, 11, 17) - 0.7
  const turn = TAU * 17 * y + atan(one, two) + 3 * tile(x * 4, y * 3 + 40, 4, 3) + 7.5 * tile(x * 11 + 4, y * 4 + 11, 11, 4)
  const bent = turn + 0.55 * sin(turn)
  let soft = 0
  let a = 0.5
  let f = 1
  for (let i = 0; i < 5; i++) {
    soft += a * tile(x * 4 * f + 9 * i, y * 6 * f + i * 5, 4 * f, 6 * f)
    a = a * 0.55
    f = f * 2
  }
  const digit = floor(p.uv.x * 8) + floor(p.uv.y / 0.375) * 8
  const line = digit < 9.5 ? glyph(digit, (fract(p.uv.x * 8) - 0.5) * 1.05, (fract(p.uv.y / 0.375) - 0.5) * 1.4) : 1
  return vec4(0.5 + 0.32 * cos(bent) * (1 + 0.55 * cos(turn)), noise(p.cell.x + 0.5, p.cell.y * 1.37), soft, sqrt(line))
})

// Soft noises: x for stone, y large lumps, z small ones, w streaks for blown sand.
const mist = buffer({ size: [256, 256], once: true, wrap: 'repeat' }, p => {
  const x = p.uv.x
  const y = p.uv.y
  let lump = 0
  let fine = 0
  let a = 0.5
  let f = 1
  for (let i = 0; i < 4; i++) {
    lump += a * tile(x * 4 * f + i * 3, y * 4 * f + i * 5, 4 * f, 4 * f)
    fine += a * tile(x * 16 * f + i * 7, y * 16 * f + i, 16 * f, 16 * f)
    a = a * 0.5
    f = f * 2
  }
  const streak = 0.5 * tile(x * 4, y * 24, 4, 24) + 0.32 * tile(x * 9, y * 64, 9, 64) + 0.18 * tile(x * 20, y * 128, 20, 128)
  return vec4(0.7 * tile(x * 16, y * 16, 16, 16) + 0.3 * tile(x * 32, y * 32 + 5, 32, 32), lump, fine, streak)
})

// Round heads of dust of many sizes, one beside the other: how far one point of them stands out.
const heads = (x: number, y: number, many: number): number => {
  const i = floor(x * many)
  const j = floor(y * many)
  let sum = 0
  for (let k = 0; k < 9; k++) {
    const cx = i + mod(k, 3) - 1
    const cy = j + floor(k / 3) - 1
    const a = floor(mod(cx + 0.5, many)) + many
    const b = floor(mod(cy + 0.5, many)) + 3
    const r = 0.62 + 0.5 * noise(a + 7, b)
    const d = length(vec2(x * many - cx - 0.5 - 0.7 * (noise(a, b) - 0.5), y * many - cy - 0.5 - 0.7 * (noise(a, b + 40) - 0.5))) / r
    sum += exp((1 - d * d) * r * 8)
  }
  return log(sum) / 8 / many
}

// Large heads carry smaller ones, and those smaller ones again; all of it a little torn.
const billow = (x: number, y: number): number => {
  const u = x + 0.05 * tile(x * 4, y * 4, 4, 4) + 0.02 * tile(x * 11, y * 11, 11, 11)
  const v = y + 0.05 * tile(x * 4 + 9, y * 4, 4, 4) + 0.02 * tile(x * 11 + 20, y * 11, 11, 11)
  const a = heads(u, v, 2)
  const b = heads(u + a * 0.2 + 0.03, v + a * 0.1 + 0.05, 5)
  const c = heads(u + b * 0.3, v + b * 0.2, 11)
  return a + 0.85 * b + 0.65 * c + 0.45 * heads(u + c * 0.3, v + c * 0.2, 25) + 0.006 * tile(u * 23, v * 23, 23, 23)
}

// The face of the moon, x and y from -1 to 1: dark seas in the bright land, small craters, the rays of the young ones.
const lunar = (x: number, y: number): number => {
  const seas = [
    vec4(-0.3, 0.56, 0.36, 1), vec4(-0.66, 0.26, 0.34, 1), vec4(-0.56, -0.08, 0.3, 0.8), vec4(0.27, 0.46, 0.24, 1.1),
    vec4(0.46, 0.14, 0.3, 1), vec4(0.7, -0.12, 0.22, 0.8), vec4(0.81, 0.3, 0.13, 1.2), vec4(0.52, -0.26, 0.12, 0.8),
    vec4(-0.2, -0.32, 0.26, 0.75), vec4(-0.56, -0.42, 0.15, 0.9), vec4(0.04, 0.2, 0.16, 0.6), vec4(0.02, 0.85, 0.14, 0.5)
  ]
  const young = [vec4(-0.13, -0.68, 1.6, 1), vec4(-0.31, 0.15, 5, 0.8), vec4(-0.62, 0.12, 7, 0.7), vec4(-0.7, 0.4, 9, 0.8)]
  // Towards the edge everything narrows, as on a ball.
  const ball = 1 + 0.3 * sq(x * x + y * y)
  let coarse = -0.5
  let a = 0.5
  let f = 5
  for (let i = 0; i < 5; i++) {
    coarse += a * tile(x * ball * f + 30, y * ball * f + 30, 512, 512)
    a = a * 0.55
    f = f * 2
  }
  let sea = 0
  for (let i = 0; i < 12; i++) {
    const s = seas[i]!
    sea += s.w * exp(-1.4 * sq(length(vec2(x - s.x, y - s.y)) / s.z))
  }
  const dark = smoothstep(0.3, 0.72, sea + coarse * 1.2)
  let bright = 0
  for (let i = 0; i < 4; i++) {
    const c = young[i]!
    const off = length(vec2(x - c.x, y - c.y)) * c.z
    const turn = (atan(y - c.y, x - c.x) / TAU + 0.5) * 36
    bright += c.w * (exp(-sq(off * 11)) + smoothstep(0.3, 1.1, tile(turn, off * 3 + i * 9, 36, 64) + 1.2 * coarse) * exp(-off * 1.7) * 0.9)
  }
  const pit = heads(x * ball * 0.2 + 0.5, y * ball * 0.2 + 0.5, 47) * 47
  const holes = exp(-sq((pit - 0.82) * 11)) * 0.07 - smoothstep(0.88, 1.08, pit) * 0.12
  return clamp(0.76 + coarse * 0.55 + holes * (1 - dark * 0.7) - dark * (0.46 + coarse * 0.2) + bright * 0.36, 0.38, 1)
}

// The face of the storm, lit once from the right and a little from above: x light, y open sky, z how far it stands out.
// In w, on its own: the face of the moon.
const wall = buffer({ size: [512, 512], once: true, filter: 'mipmap', wrap: 'repeat' }, p => {
  const x = p.uv.x
  const y = p.uv.y
  const here = billow(x, y)
  // The large shapes count more than the small ones: light creeps through dust.
  const e = 0.004
  const broad = 0.022
  const n = normalize(vec3((here - billow(x + e, y)) / e * 0.4 + (here - billow(x + broad, y)) / broad * 0.6, (here - billow(x, y + e)) / e * 0.4 + (here - billow(x, y + broad)) / broad * 0.6, 1))
  let free = 1
  let open = 0
  for (let i = 1; i < 7; i++) {
    const t = i * i * 0.005
    free = min(free, 0.9 + (here + t * 0.45 - billow(x + t * 0.93, y + t * 0.36)) / (t * 0.9 + 0.012))
    open += clamp(0.6 + (here - billow(x + cos(i * 2.4) * i * 0.016, y + sin(i * 2.4) * i * 0.016)) * 6, 0, 1) / 6
  }
  const turn = clamp(0.2 + 0.8 * dot(n, normalize(vec3(0.86, 0.36, 0.36))), 0, 1)
  // Dust passes the light on, so its shadows are never black.
  return vec4(0.13 + 0.87 * turn * (0.18 + 0.82 * smoothstep(0, 1, free)), open, here * 1.1 - 0.1, lunar(x * 2.1 - 1.05, y * 2.1 - 1.05))
})

// Long thin clouds.
const wisp = (x: number, y: number): number => {
  const bend = tile(x * 3, y * 3, 3, 3) - 0.5
  let sum = 0
  let a = 0.5
  let f = 1
  for (let i = 0; i < 6; i++) {
    sum += a * tile(x * 3 * f + i * 5, (y + bend * 0.1) * 9 * f + i * 3, 3 * f, 9 * f)
    a = a * 0.56
    f = f * 2
  }
  return sum
}

// Clouds: how thick (x), how much light they catch from below (y). Clouds of the smallest stars (z) and dark lanes in them (w).
const clouds = buffer({ size: [1024, 512], once: true, wrap: 'repeat' }, p => {
  const x = p.uv.x
  const y = p.uv.y
  const here = smoothstep(0.42, 0.95, wisp(x, y))
  const below = smoothstep(0.42, 0.95, wisp(x, y - 0.018))
  let cloud = 0
  let lane = 0
  let a = 0.5
  let f = 1
  for (let i = 0; i < 6; i++) {
    cloud += a * tile(x * 7 * f, y * 5 * f + i * 3, 7 * f, 5 * f)
    lane += a * abs(tile(x * 6 * f + 40, y * 4 * f + i * 7, 6 * f, 4 * f) * 2 - 1)
    a = a * 0.56
    f = f * 2
  }
  return vec4(here, clamp(0.35 + (here - below) * 1.8 + here * 0.25, 0, 1), smoothstep(0.25, 0.9, cloud) * (0.85 + 0.4 * step(0.93, noise(p.cell.x, p.cell.y))), smoothstep(0.05, 0.3, lane))
})

// ---------------------------------------------------------------- ruins, modelled in space and lit once

const smin = (a: number, b: number, k: number): number => {
  const h = max(k - abs(a - b), 0) / k
  return min(a, b) - h * h * k * 0.25
}

const egg = (p: vec3, r: vec3): number => {
  const q = vec3(p / r)
  const one = length(q)
  return one * (one - 1) / max(length(vec3(q / r)), 0.0001)
}

const box = (p: vec3, r: vec3): number => {
  const q = vec3(abs(p) - r)
  return length(max(q, vec3(0, 0, 0))) + min(max(q.x, max(q.y, q.z)), 0)
}

// A rod from a to b that gets thinner.
const limb = (p: vec3, a: vec3, b: vec3, ra: number, rb: number): number => {
  const u = vec3(p - a)
  const v = vec3(b - a)
  const t = clamp(dot(u, v) / dot(v, v), 0, 1)
  return length(vec3(u - v * t)) - mix(ra, rb, t)
}

// Uneven stone.
const rough = (x: number, y: number, z: number): number => {
  return mist.sample(vec2((x + z * 0.73) / 16, (y - z * 0.41) / 16), 0).x
}

// Joints between blocks of stone, as a small depth.
const joints = (x: number, y: number, w: number, h: number): number => {
  const row = floor(y / h)
  const a = abs(fract(y / h) - 0.5) * h
  const b = abs(fract(x / w + 0.37 * row + 0.2 * sin(row * 3.7)) - 0.5) * w
  return 0.008 * max(smoothstep(h * 0.5 - 0.014, h * 0.5 - 0.002, a), smoothstep(w * 0.5 - 0.014, w * 0.5 - 0.002, b))
}

const turned = (q: vec3, a: number): vec3 => {
  return vec3(q.x * cos(a) - q.z * sin(a), q.y, q.z * cos(a) + q.x * sin(a))
}

// The giant stands a little askew, turned to the side.
const askew = (q: vec3): vec3 => {
  return turned(vec3(q.x * 0.998 - q.y * 0.06 + 0.03, q.y * 0.998 + q.x * 0.06, q.z), -0.5)
}

// How deep a point lies in the shadow under his hood.
const hollow = (p: vec3): number => {
  return egg(vec3(p.x, p.y - 1.37, p.z + 0.26 + (p.y - 1.42) * 0.25), vec3(0.122, 0.19, 0.26))
}

// A hooded giant who leans on a sword, a broken halo behind the head.
const colossus = (q: vec3): number => {
  const p = askew(q)
  const y = p.y
  const ax = abs(p.x)
  const girth = atan(p.z, p.x)
  // The robe falls in deep folds from under a mantle.
  const folds = abs(sin(girth * 5 + 0.5 * sin(y * 2.2))) + 0.35 * abs(sin(girth * 11 + y))
  let d = max(length(vec2(p.x, p.z * 1.2)) - mix(0.46, 0.25, smoothstep(-0.3, 1, y)) - 0.065 * folds * smoothstep(1.1, 0.1, y), y - 1)
  const cape = length(vec2(p.x, p.z * 1.15)) - mix(0.47, 0.15, smoothstep(0.62, 1.32, y)) - 0.024 * folds
  d = min(d, max(max(cape, 0.6 + 0.32 * smoothstep(0.4, 0, ax) * step(p.z, 0) - y), y - 1.3))
  // Sleeves, and two hands on the pommel.
  const m = vec3(ax, y, p.z)
  d = smin(d, limb(m, vec3(0.33, 0.85, -0.12), vec3(0.12, 0.8, -0.5), 0.115, 0.09), 0.05)
  d = min(d, egg(vec3(ax - 0.045, y - 0.865, p.z + 0.56), vec3(0.08, 0.055, 0.08)))
  // The hood, bowed, with nothing but shadow in it. All of it is built of blocks as large as houses.
  const h = vec3(p.x, y - 1.42, p.z + 0.06 + (y - 1.42) * 0.25)
  const hood = smin(egg(h, vec3(0.19, 0.26, 0.24)), limb(h, vec3(0, 0.12, 0.08), vec3(0, 0.28, 0.26), 0.12, 0.03), 0.1)
  d = max(smin(hood, d, 0.08) + joints(girth * 0.42, y, 0.3, 0.155), -hollow(p))
  // The sword.
  const w = p.z + 0.56
  d = min(d, box(vec3(p.x, y - 0.22, w), vec3(0.08, 0.42, 0.012 + 0.025 * max(1 - ax * 12, 0))))
  d = min(d, box(vec3(p.x, y - 0.66 - ax * 0.12, w), vec3(0.24, 0.026, 0.035)))
  d = min(d, box(vec3(p.x, y - 0.76, w), vec3(0.03, 0.09, 0.03)))
  // The halo: a ring with long and short rays.
  const r = length(vec2(p.x, y - 1.4))
  const turn = atan(y - 1.4, p.x) * 2.5465
  const ray = max(abs(fract(turn) - 0.5) * r / 2.5465 - 0.036 + (r - 0.38) * 0.18, max(0.38 - r, r - (abs(fract(turn * 0.5) - 0.5) > 0.25 ? 0.505 : 0.45)))
  d = min(d, max(abs(p.z - 0.22) - 0.03, max(min(abs(r - 0.37) - 0.032, ray), p.x * 0.8 - y + 0.95)))
  return max(d, 0.22 + 0.12 * rough(p.x * 9, y * 9, p.z * 9) - length(vec3(p.x + 0.5, y - 1.06, p.z + 0.05))) + 0.012 * rough(p.x * 15, y * 15, p.z * 15)
}

// A gate between two towers.
const gate = (q: vec3): number => {
  const p = turned(q, 0.45)
  const crown = 1.42 - 0.14 * rough(p.x * 7, 3, p.z * 3) - 0.2 * smoothstep(0.1, 0.5, p.x)
  const ax = abs(p.x)
  const arch = p.y < 0.72 ? ax - 0.3 : length(vec2(ax + 0.24, p.y - 0.72)) - 0.54
  const deep = p.y < 0.76 ? ax - 0.4 : length(vec2(ax + 0.2, p.y - 0.76)) - 0.6
  let d = max(max(box(vec3(p.x, p.y - 0.6, p.z), vec3(0.55, 1, 0.2)), p.y - crown), -arch)
  d = max(max(d, -max(deep, p.z + 0.13)), -max(max(abs(ax - 0.475) - 0.035, abs(p.y - 0.72) - 0.52), p.z + 0.185))
  const cap = p.x > 0 ? 1.72 : 1.05 - 0.2 * rough(p.x * 11, 7, p.z * 11)
  const thick = 0.135 - 0.022 * p.y + 0.02 * (smoothstep(0.03, 0.02, abs(p.y - 1.32)) + smoothstep(0.03, 0.02, abs(p.y - 0.86)))
  d = min(d, max(length(vec2(ax - 0.72, p.z)) - thick, p.y - cap))
  return min(d, egg(vec3(p.x - 0.72, p.y - 1.72, p.z), vec3(0.115, 0.17, 0.115))) + joints(p.x + p.z, p.y, 0.17, 0.082)
}

// A row of columns, broken at different heights.
const columns = (q: vec3): number => {
  const p = turned(q, 0.35)
  const n = clamp(floor(p.x / 0.4 + 0.5), -2, 2)
  const x = p.x - n * 0.4
  const tall = [1.5, 1.5, 0.94, 1.3, 0.5]
  const top = tall[n + 2]! - (n > -0.5 ? 0.16 * rough(p.x * 13, 5, p.z * 13) : 0)
  let d = min(box(vec3(p.x, p.y + 0.03, p.z), vec3(0.95, 0.07, 0.24)), box(vec3(p.x, p.y - 0.07, p.z), vec3(0.88, 0.04, 0.18)))
  d = min(d, max(length(vec2(x, p.z)) - 0.1 + 0.014 * p.y - 0.007 * cos(atan(p.z, x) * 14) + 0.01 * smoothstep(0.012, 0.004, abs(fract(p.y * 3.2) - 0.5) / 3.2), p.y - top))
  d = min(d, box(vec3(x, p.y - 0.14, p.z), vec3(0.13, 0.035, 0.13)))
  d = min(d, box(vec3(abs(p.x + 0.6) - 0.2, p.y - 1.5, p.z), vec3(0.135, 0.04, 0.135)))
  d = min(d, max(box(vec3(p.x + 0.62, p.y - 1.62, p.z), vec3(0.38, 0.08, 0.13)), (p.y - 1.62) * 0.4 - p.x * 0.7 - 0.8))
  // A drum that rolled away.
  return min(d, max(length(vec2(p.y - 0.15, p.z + 0.36)) - 0.1, abs(p.x - 0.62) - 0.16))
}

// A ring of stone, as wide as a hill.
const ring = (q: vec3): number => {
  const p = turned(q, 0.45)
  const y = p.y - 0.74
  const r = length(vec2(p.x, y))
  const turn = atan(y, p.x)
  const seam = 0.016 * smoothstep(0.018, 0.004, abs(fract(turn * 5.0929) - 0.5) * 0.19635 * r) + 0.02 * smoothstep(0.03, 0.02, abs(r - 0.8))
  const a = abs(r - 0.8) - 0.115
  const b = abs(p.z) - 0.11
  // The gap has ragged ends.
  const d = max(length(vec2(max(a, 0), max(b, 0))) + min(max(a, b), 0) + seam - 0.01, (0.2 - abs(turn - 0.98) + 0.12 * rough(p.x * 13, p.y * 13, p.z * 9)) * r)
  const u = p.x - 0.98
  const v = p.y - 0.06
  return min(d, min(box(vec3(u * 0.8 + v * 0.6, v * 0.8 - u * 0.6, p.z + 0.2), vec3(0.17, 0.1, 0.1)) - 0.02, box(vec3(p.x, p.y + 0.02, p.z), vec3(0.5, 0.09, 0.26)) - 0.01))
}

// Two rows of arches, one on the other.
const aqueduct = (q: vec3): number => {
  const p = turned(q, 0.27)
  const u = abs(fract(p.x / 0.7) - 0.5) * 0.7
  const v = abs(fract(p.x / 0.35) - 0.5) * 0.35
  const low = p.y < 0.72 ? u - 0.24 : length(vec2(u, p.y - 0.72)) - 0.24
  const high = p.y < 1.24 ? v - 0.105 : length(vec2(v, p.y - 1.24)) - 0.105
  let d = max(max(abs(p.z) - 0.16 + 0.05 * step(1.06, p.y), p.y - 1.52), max(-low, -max(high, 1.12 - p.y)))
  d = min(d, max(abs(p.z) - 0.185, abs(p.y - 1.055) - 0.028))
  d = min(d, max(abs(p.z) - 0.145, abs(p.y - 1.5) - 0.03))
  // Where it fell down.
  const left = 1.6 - 1.5 * smoothstep(0.42, 0.9, p.x) + 1.55 * smoothstep(1.2, 1.36, p.x) - 1.9 * smoothstep(1.5, 1.8, p.x) - 1.9 * smoothstep(-1.55, -1.85, p.x)
  return max(d, (p.y - left + 0.4 * rough(p.x * 9, p.y * 2 + 3, p.z * 3) - 0.1) * 0.4) + joints(p.x + p.z, p.y, 0.15, 0.07)
}

// A shattered face, half sunk, that looks up to the light.
const fallen = (q: vec3): number => {
  const p = turned(vec3(q.x * 0.9 + (q.y - 0.46) * 0.436, (q.y - 0.46) * 0.9 - q.x * 0.436, q.z), -0.72)
  const side = abs(p.x)
  let d = smin(egg(vec3(p.x, p.y - 0.16, p.z - 0.05), vec3(0.5, 0.62, 0.52)), egg(vec3(p.x, p.y + 0.36, p.z + 0.14), vec3(0.3, 0.3, 0.32)), 0.25)
  d = smin(d, egg(vec3(p.x, p.y - 0.12, p.z + 0.43), vec3(0.36, 0.07, 0.1)), 0.09)
  d = -smin(-d, egg(vec3(side - 0.17, p.y - 0.005, p.z + 0.5), vec3(0.125, 0.075, 0.1)), 0.05)
  d = smin(d, egg(vec3(side - 0.17, p.y + 0.005, p.z + 0.4), vec3(0.1, 0.05, 0.075)), 0.02)
  d = smin(d, limb(p, vec3(0, 0.12, -0.48), vec3(0, -0.2, -0.59), 0.038, 0.06), 0.06)
  d = smin(d, egg(vec3(p.x, abs(p.y + 0.36) - 0.032, p.z + 0.455), vec3(0.12, 0.034, 0.07)), 0.025)
  d = smin(d, egg(vec3(p.x, p.y + 0.55, p.z + 0.38), vec3(0.12, 0.09, 0.1)), 0.1)
  // A crown, and a piece that is gone.
  const band = length(vec2(p.x, (p.z - 0.05) * 0.96))
  d = min(d, max(abs(band - 0.5) - 0.05, abs(p.y - 0.42 - 0.12 * p.z) - 0.1) + 0.012 * smoothstep(0.02, 0.008, abs(fract(atan(p.z, p.x) * 3.2) - 0.5) * 0.15))
  return max(d, 0.3 + 0.16 * rough(p.x * 7, p.y * 7, p.z * 7) - length(vec3(p.x + 0.42, p.y - 0.62, p.z + 0.1)))
}

// A hand that reaches out of the sand.
const palm = (q: vec3): number => {
  const p = turned(vec3(q.x * 0.98 + q.y * 0.2 - 0.1, q.y * 0.98 - q.x * 0.2, q.z), -0.5)
  let d = smin(limb(p, vec3(0, -0.3, 0.05), vec3(0, 0.42, 0.02), 0.2, 0.17), egg(vec3(p.x, p.y - 0.62, p.z), vec3(0.3, 0.36, 0.13)), 0.16)
  for (let i = 0; i < 4; i++) {
    const x = i * 0.15 - 0.225
    const span = i == 0 ? 0.24 : i == 3 ? 0.2 : 0.29
    const bent = vec3(x * 1.25, 0.86 + span - abs(x) * 0.25, -0.07 - i * 0.02)
    d = smin(d, limb(p, vec3(x, 0.8 - abs(x) * 0.2, 0), bent, 0.076, 0.066), 0.035)
    d = smin(d, i == 2 ? 9 : limb(p, bent, vec3(bent + vec3(x * 0.12, span * 0.72, -0.17)), 0.066, 0.045), 0.02)
  }
  d = smin(d, limb(p, vec3(0.2, 0.5, -0.03), vec3(0.42, 0.76, -0.13), 0.09, 0.075), 0.08)
  d = smin(d, limb(p, vec3(0.42, 0.76, -0.13), vec3(0.44, 1, -0.22), 0.073, 0.05), 0.02)
  return d + 0.03 * rough(p.x * 5, p.y * 5, p.z * 5) + 0.01 * smoothstep(0.012, 0.004, abs(p.y - 0.34 - 0.05 * p.x))
}

// Mesas (0) and rock towers (1): cliffs with ribs and layers, over slopes of rubble.
const mesa = (q: vec3, slim: number): number => {
  const wide = 1.6 - slim * 0.6
  const n = floor(q.x / wide)
  const ribs = rough(q.x * 6 + q.z * 2.4, q.y * 0.6 + q.x * 0.7, q.z * 6 - q.x * 2.4) - 0.5
  const fine = rough(q.x * 16 - q.z * 9, q.y * 2.2 + q.x * 2.9, q.z * 16 + q.x * 9) - 0.5
  let d = q.y + 0.02 - 0.04 * ribs
  for (let j = 0; j < 3; j++) {
    const c = mod(n + j - 1, 8 / wide) + slim * 9
    const r = mix(mix(0.24, 0.62, noise(c, 3)), 0.07 + 0.13 * noise(c, 3), slim)
    const tall = mix(0.3 + 0.34 * noise(c, 5), 0.42 + 0.5 * noise(c, 5) * noise(c, 6), slim)
    const x = q.x - (n + j - 0.5 + 0.34 * (noise(c, 7) - 0.5)) * wide
    const foot = tall * (0.4 - slim * 0.08)
    const off = length(vec2(x, q.z * 1.4))
    const edge = r * (1.03 - 0.1 * smoothstep(tall * 0.72 - 0.012, tall * 0.72, q.y) - 0.05 * smoothstep(tall * 0.9 - 0.01, tall * 0.9, q.y)) + max(foot - q.y, 0) * 1.15
    d = min(d, max(off - edge, q.y - tall - 0.12 * ribs - 0.07 * fine + 0.015 * (sin(q.x * 23 + c) * sin(q.x * 9) + 0.4 * sin(q.x * 47))))
  }
  return (d + (0.12 - slim * 0.05) * ribs + 0.07 * fine + 0.0016 * sin(q.y * 110 + ribs * 9)) * 0.62
}

const stoneAt = (q: vec3, kind: number): number => {
  return kind < 0.5 ? gate(q) : kind < 1.5 ? aqueduct(q) : kind < 2.5 ? palm(q) : kind < 3.5 ? colossus(q) : kind < 4.5 ? ring(q) : kind < 5.5 ? columns(q) : fallen(q)
}

// Looks at a stone from the front. Light from the right (x), light of the sky (y), light from the left (z), inside or how close to it (w).
// One loop does all: first the way to the stone, then its slope, the open sky above it, its shadow.
const carve = (x: number, y: number, kind: number): vec4 => {
  const sunny = normalize(vec3(0.86, 0.2, 0.2))
  let z = -1.1
  let mode = 0
  let near = 9
  let o = vec3(x, y, 0)
  let m = vec3(0, 0, 0)
  let open = 0
  let free = 1
  let t = 0
  for (let i = 0; i < 64; i++) {
    const e = vec3(mode == 2 || mode == 3 ? -0.004 : 0.004, mode < 2.5 ? -0.004 : 0.004, mode == 1 || mode == 3 ? -0.004 : 0.004)
    const at = vec3(mode < 0.5 ? vec3(x, y, z) : mode < 4.5 ? vec3(o + e) : mode < 7.5 ? vec3(o + m * t) : vec3(o + sunny * t))
    const d = kind > 6.5 ? mesa(at, kind - 7) : stoneAt(at, kind)
    if (mode < 0.5) {
      if (d < near) {
        near = d
        o = vec3(x, y, z)
      }
      z += max(d * 0.85, 0.006)
      if (d < 0.0015 || z > 1.1 || i > 40) {
        if (near > 0.012) {
          break
        }
        mode = 1
      }
    } else if (mode < 4.5) {
      m = vec3(m + e * d)
      mode += 1
      if (mode > 4.5) {
        m = normalize(m)
        t = 0.05
      }
    } else if (mode < 7.5) {
      open += clamp(d / t, 0, 1) / 3
      mode += 1
      t = mode > 7.5 ? 0.03 : t + 0.07
    } else {
      free = min(free, 0.5 + 9 * d / t)
      t += clamp(d, 0.03, 0.2)
    }
  }
  if (near > 0.012) {
    return vec4(0.2, 0.4, 0.2, 0)
  }
  const wear = 0.8 + 0.4 * rough(o.x * 14, o.y * 14, o.z * 14)
  const right = max(dot(m, sunny), 0) * smoothstep(0, 1, free) * wear
  const left = max(dot(m, normalize(vec3(-0.86, 0.3, 0.1))), 0) * open
  const above = (0.42 + 0.3 * m.y - 0.16 * m.z + 0.12 * m.x) * (0.25 + 0.75 * open) * wear
  const lit = kind == 3 ? 0.12 + 0.88 * smoothstep(0.016, 0.034, hollow(askew(o))) : 1
  return vec4(vec3(clamp(vec3(vec3(right, above, left) * lit), 0, 1)), 1 - max(near, 0) / 0.012)
}

// Two sheets: 0 the gate, 1 the aqueduct, 2 the hand; 3 the giant, 4 the ring, 5 the columns, 6 the face. One unit is 192 points.
// Where the middle of each of them stands.
const middleOf = (kind: number): number => {
  const at = [164, 660, 1072, 116, 412, 812, 1180]
  return at[kind]!
}

const ruins = buffer({ size: [1168, 384], once: true, filter: 'mipmap' }, p => {
  const x = p.uv.x * 1168
  const kind = x < 328 ? 0 : x < 984 ? 1 : 2
  return carve((x - middleOf(kind)) / 192, p.uv.y * 2 - 0.04, kind)
})

const giants = buffer({ size: [1304, 384], once: true, filter: 'mipmap' }, p => {
  const x = p.uv.x * 1304
  const kind = 3 + step(228, x) + step(612, x) + step(1014, x)
  return carve((x - middleOf(kind)) / 192, p.uv.y * 2 - 0.04, kind)
})

// The mesas, and above them, twice side by side at half the size, the towers: those are only seen from very far.
const rocks = buffer({ size: [2048, 320], once: true, filter: 'mipmap', wrap: 'repeat' }, p => {
  return p.uv.y < 0.6 ? carve(p.uv.x * 8, p.uv.y * 1.25, 7) : carve(fract(p.uv.x * 2) * 8, p.uv.y * 2.5 - 1.5, 8)
})

// ---------------------------------------------------------------- the sky

// Light that comes past the stones: w is the open sky round the sun, seen one frame ago. It is smeared outwards from the sun
// in three rounds (x, y, z), each six times as long as the one before: that makes 216 steps with 18 looks. Dust in the air breaks
// the light into shafts that turn slowly.
const rays: Buffer = buffer({ size: [256, 144], float: 16 }, p => {
  const o = sun()
  const to = vec2(o.xy - p.uv)
  const d = length(vec2(to.x * ratio(), to.y))
  let sum = vec3(0, 0, 0)
  for (let i = 0; i < 6; i++) {
    const t = (i + 0.5) / 6
    sum = vec3(sum + vec3(rays.sample(vec2(p.uv + to * (t / 36))).w, rays.sample(vec2(p.uv + to * (t / 6))).x, rays.sample(vec2(p.uv + to * t)).y) / 6)
  }
  const dust = mist.sample(vec2((p.uv - o.xy) * vec2(ratio(), 1) * (0.33 / max(d, 0.001)) + 0.5 + time * 0.003), 0).y
  return vec4(sum.xy, sum.z * (0.2 + 0.8 * smoothstep(0.36, 0.66, dust)) * exp(-d * 1.3), (1 - spark.sample(p.uv).a) * exp(-max(d - o.z, 0) * 9))
})

// Air near the horizon, by how near to the sun it is: 1 below it, falling to 0 far to the side.
const airAt = (g: number): vec3 => {
  const g2 = g * g
  const g5 = g2 * g2 * g
  return vec3(tint(LOW) * (0.72 - 0.2 * g2 * g) + tint(SUN) * (0.3 * g5 * g5 + 0.08 * g2))
}

// The same, by how far to the side of the sun it is (x is that here, and in what follows).
const airOf = (x: number): vec3 => {
  return airAt(exp(-x * x * 0.4))
}

// The light that hangs in the air, with the shadows of the stones in it.
const beams = (uv: vec2, x: number): vec3 => {
  const d = length(vec2(x, uv.y - SUNLINE))
  return vec3(vec3(mix(tint(NEAR), tint(WIDE), smoothstep(0.1, 0.9, d))) * (rays.sample(uv).z * 1.5 + 0.08 * exp(-d * 3.2)))
}

// Stone in the haze: its two baked lights, the air there and how much of it is before it, how high above its foot.
const stone = (t: vec4, x: number, air: vec3, haze: number, up: number): vec3 => {
  const lit = mix(t.z * 1.4, t.x, smoothstep(0.06, -0.06, x))
  const body = vec3(tint(LIT) * lit + tint(DIM) * t.y)
  return vec3(mix(body, air, haze + (1 - haze) * 0.8 * exp(-up * 17)))
}

// The same, ready to be laid over the sky, with the light that hangs before it.
const solidStone = (t: vec4, x: number, air: vec3, haze: number, up: number, beam: vec3): vec4 => {
  const cover = smoothstep(0.35, 0.65, t.w)
  return vec4(vec3(stone(t, x, air, haze, up) + beam * 0.3) * cover, cover)
}

// The sky at half the sharpness: colours, clouds, the Milky Way, the farthest giant and row of rock, light in the air. (w: what covers the sun.)
const heaven = buffer({ scale: 0.5, float: 16 }, p => {
  const uv = vec2(p.uv.x, 0.355 + 0.645 * p.uv.y)
  const o = sun()
  const light = tint(SUN)
  const low = tint(LOW)
  const middle = tint(MID)
  const top = tint(TOP)
  const dark = night()
  const wide = uv.x * ratio()
  const x = wide - o.x * ratio()
  const side = aside(uv.x)
  const air = airOf(side)
  const h = clamp((uv.y - SKYLINE) / (1 - SKYLINE), 0, 1)
  const away = length(vec2(side, (uv.y - SUNLINE) * 1.2))
  // From the amber round the sun through rose and plum to deep teal.
  const turn = away * 0.62 + h * 0.42
  let color = vec3(mix(low, middle, smoothstep(0.1, 0.6, turn)))
  color = vec3(mix(color, top, smoothstep(0.46, 1.2, turn)))
  color = vec3(color + light * vec3(0.95, 0.8, 0.7) * (0.42 * exp(-away * 4.6)) + low * (0.4 * exp(-away * 2.2)))
  color = vec3(mix(color, air, 0.75 * exp(-h * 10)))
  const clear = color
  // The Milky Way: a wide blue band, a warm heart with violet clouds, dark lanes along it. Near the moon it pales.
  const slant = (uv.y - 0.45) * 0.78 - (wide - 0.3 * ratio()) * 0.62
  const band = clouds.sample(vec2((wide * 0.78 + uv.y * 0.62) * 0.36, slant * 1.1), 0)
  const core = exp(-sq(slant * 9 + (band.z - 0.5) * 1.6))
  const heart = vec3(mix(vec3(0.28, 0.16, 0.19), vec3(0.22, 0.13, 0.27), smoothstep(0, 0.9, band.x)))
  const milk = vec3(vec3(0.045, 0.1, 0.21) * exp(-slant * slant * 22) + heart * (core * (0.1 + 0.9 * band.w)))
  color = vec3(color + milk * (sq(dark) * smoothstep(0, 0.3, h) * smoothstep(0, 0.62, away) * (0.45 + band.z * band.z)))
  // A giant twice as tall as the others, so far away that he is hardly more than a shadow. The clouds pass before him.
  // (The ride begins again when way is 8. By then he has come by twice, and the rocks eight times.)
  const way = game.at(vec2(5, 0)).w / 256
  const k = o.z / 0.118
  const unit = 0.29 * k
  const off = (mod(x + way * 0.7 + 0.42 * k + 1.4, 2.8) - 1.4) / unit
  const g = giants.sample(vec2((middleOf(3) + clamp(off, -0.56, 0.54) * 190.5) / 1304, 0.02 + clamp((uv.y - 0.405) * 0.5 / unit, 0, 0.96)), 0)
  const cg = smoothstep(0.3, 0.7, g.w) * step(abs(off), 0.56) * step(uv.y, 0.405 + 1.92 * unit)
  const giant = vec3(vec3(0.8, 0.55, 0.42) * (light * (mix(g.z * 1.4, g.x, smoothstep(0.06, -0.06, x)) * 1.5) + tint(SHADE) * g.y))
  color = vec3(mix(color, vec3(mix(giant, vec3(mix(clear, air, 0.8 * exp(-(uv.y - 0.405) * 6))), 0.62)), cg))
  // After dark a light burns under his hood.
  const lamp = sq((off - 0.185) * 11) + sq(((uv.y - 0.405) / unit - 1.4) * 8)
  color = vec3(color + vec3(1, 0.5, 0.17) * ((0.3 * exp(-lamp) + 0.5 * exp(-lamp * 14)) * dark * (0.85 + 0.1 * sin(time * 0.9) + 0.05 * sin(time * 2.3))))
  // Two sheets of thin cloud; the sun lights them from below.
  let shut = cg
  const sheer = smoothstep(0.015, 0.16, h) * (1 - 0.6 * dark * exp(-slant * slant * 14))
  const veil = vec3(middle * 0.5 + top * 0.4)
  const glow = vec3(light * vec3(1, 0.62, 0.5) * (1.42 * exp(-away * 3.3) + 0.09 * exp(-away * 0.9)) + low * 0.33)
  for (let j = 0; j < 2; j++) {
    const c = clouds.sample(vec2((wide + time * (0.002 + j * 0.0015)) / (2.3 - j * 0.7) + j * 0.37, uv.y / (0.95 - j * 0.2) + j * 0.43), 0)
    const thick = c.x * sheer * (0.85 - j * 0.3)
    color = vec3(mix(color, vec3(veil + glow * (c.y * c.y)), thick))
    shut = max(shut, thick * 0.6)
  }
  color = vec3(color * (1 - 0.25 * smoothstep(0.3, 1, h)))
  const b = rocks.sample(vec2((x + 0.77) / (3.68 * k) + way * 0.5, 0.6096 + (uv.y - 0.415) / (0.575 * k)))
  const cb = smoothstep(0.3, 0.7, b.w) * step(uv.y, 0.415 + 0.22 * k)
  color = vec3(mix(color, stone(b, side, air, 0.72, uv.y - 0.415), cb))
  return vec4(vec3(color + beams(uv, side)), max(shut, cb))
})

// A place of the window in that picture of the sky.
const skyAt = (uv: vec2): vec4 => {
  return heaven.sample(vec2(uv.x, uv.y * 1.5503876 - 0.5503876))
}

// The stage: everything is drawn into it, as light (solid things with alpha 1, glowing ones with less: those add up).
// It starts with the sky.
const stage = buffer({ float: 16 }, p => p.uv.y < 0.36 ? vec4(0, 0, 0, 1) : skyAt(p.uv))

// ---------------------------------------------------------------- far away

// How large one unit of a ruin looks, in heights of the window: three sizes.
const unitOf = (n: number): number => {
  const big = [0.13, 0.2, 0.172]
  return max(big[n]! * sun().z / 0.118, ratio() * 0.061)
}

// How near ruin n is: 0 far to 2 near.
const planOf = (n: number): number => {
  return step(3.5, n) + step(5.5, n)
}

// Where ruin n stands: its middle (in heights of the window), its foot, how large one unit is, the haze before it.
const placeOf = (n: number): vec4 => {
  const from = [-0.36, -1.05, 0.75, 1.9, 0.2, 0.98, -0.56, 1.62, 2.5]
  const low = [0.405, 0.387, 0.371]
  const haze = [0.5, 0.26, 0.12]
  const g = planOf(n)
  const k = sun().z / 0.118
  return vec4(sun().x * ratio() + mod(from[n]! * k - game.at(vec2(5, 0)).w / 256 * (g * 2 + 4) + 2.4, 4) - 2.4, low[g]!, unitOf(g), haze[g]!)
}

// A place on a sheet so many points wide. Where a ruin begins comes with it; the rest is the same for all of a size.
const placeIn = (uv: vec2, from: number, unit: number, low: number, wide: number): vec2 => {
  return vec2((uv.x * ratio() * 192 / unit + from) / wide, (uv.y - low) * 0.5 / unit + 0.02)
}

// How high the nearest row of rock stands at a place of its picture: halved until it is known.
const peak = (u: number): number => {
  let top = 0
  let step = 0.1875
  for (let j = 0; j < 7; j++) {
    top += rocks.sample(vec2(u, (top + step) * 1.6), log(rocks.size.x / 256) * 1.4427).w > 0.03 ? step : 0
    step = step / 2
  }
  return top + 0.006
}

// 0-419 stars, 420 the sun or the moon, 421-440 the nearest row of rock in upright pieces, each as tall as its rock.
const horizon = shapes({ count: 4, instances: 441, cover: 0.23, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const o = sun()
  const k = o.z / 0.118
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  if (i > 420.5) {
    const x0 = (i - 421) / 20
    const x1 = (i - 420) / 20
    const from = game.at(vec2(5, 0)).w / 256 + (1.54 - o.x * ratio()) / (2.88 * k)
    const scale = ratio() / (2.88 * k)
    const left = peak(from + x0 * scale)
    const right = peak(from + x1 * scale)
    let most = max(left, right)
    let lift = 0
    for (let j = 1; j < 8; j++) {
      const here = peak(from + mix(x0, x1, j / 8) * scale)
      most = max(most, here)
      lift = max(lift, here - mix(left, right, j / 8))
    }
    // The upper edge slopes with the rocks, or lies level where that is lower. (No rock is as tall as 0.35: above it the towers begin.)
    const isLevel = max(left, right) + lift > 0.35 || (left + right) * 0.5 + lift > most
    const low = under(x0, x1, 0)
    const foot = min(low.x, low.y) > 0.405 ? (cx < 0 ? low.x : low.y) : 0.405
    const top = 0.405 + ((isLevel ? most : (cx < 0 ? left : right) + lift) - 0.012) * 0.55 * k
    const x = cx < 0 ? x0 : x1
    return { at: vec2(x * 2 - 1, (cy > 0 ? max(top, foot) : foot) * 2 - 1), a: vec4(0, 0, aside(x), 0), b: vec4(from, 0, 0, 2) }
  }
  if (i > 419.5) {
    const wide = 1 + 1 / (o.z * res.y)
    const at = vec2(o.x + cx * wide * o.z / ratio(), o.y + cy * wide * o.z)
    return { at: vec2(at * 2 - 1), a: vec4(0, 0, aside(at.x), 0), b: vec4(0.8 / (o.z * res.y), 0, 0, 1) }
  }
  // Every second one belongs to the Milky Way.
  const off = (noise(i, 6) + noise(i, 7) - 1) * 0.2
  const s = noise(i, 1)
  const at = vec2(mod(i, 2) < 0.5 ? vec2(s, SKYLINE + 0.05 + 0.6 * noise(i, 2)) : vec2(0.3 + s * 0.4 - off / ratio(), 0.45 + s * 0.4 * ratio() * 0.8 + off))
  const power = pow(noise(i, 3), 6)
  const wide = 2 + 4.5 * power
  const near = length(vec2((at.x - o.x) * ratio(), at.y - o.y))
  const high = at.y - SKYLINE
  // By day only a few, far from the sun and high up.
  const day = smoothstep(1.05, 1.6, near + high * 0.5) * smoothstep(0.1, 0.5, high) * (0.12 + power)
  const show = mix(day, smoothstep(0.25, 0.8, near) * smoothstep(0, 0.25, high) * (0.3 + 1.6 * power), night())
  // They twinkle, and go out behind the clouds, the far giant and the rocks.
  const shine = show * (0.85 + 0.15 * sin(time * (0.7 + noise(i, 5) * 1.6) + i)) * (1 - skyAt(at).a)
  return { at: vec2(vec2(at + vec2(cx, cy) * wide / res) * 2 - 1), a: vec4(cx * wide, cy * wide, 0, 0), b: vec4(shine, mix(0.66, 1, noise(i, 4)), power, 0), hide: shine < 0.01 }
}, s => {
  const x = s.a.x
  const y = s.a.y
  if (s.b.w < 0.5) {
    const r = length(s.a.xy)
    const spikes = exp(-min(abs(x), abs(y)) * 2.4 - r * 0.6) * s.b.z * 0.6
    return vec4(vec3(s.b.y, 0.8, 1.66 - s.b.y) * ((exp(-r * r * (1.4 - s.b.z * 0.8)) + spikes) * s.b.x), 0)
  }
  // The light that hangs before both.
  const beam = beams(s.uv, s.a.z)
  if (s.b.w < 1.5) {
    // The sun's disc, pale on top and deeper below. At night that is a moon with its seas. Alpha 0: light still comes past it from the sky.
    const o = sun()
    const back = skyAt(s.uv)
    const u = (s.uv.x - o.x) * ratio() / o.z
    const v = (s.uv.y - o.y) / o.z
    const r = length(vec2(u, v))
    const day = vec3(tint(SUN) * vec3(1.6, 1.3, 0.95) + vec3(0.1, 0.34, 0.16) * smoothstep(-1, 0.9, v))
    const moon = vec3(mix(vec3(1, 0.8, 0.74), vec3(0.7, 0.85, 1), night() * 2 - 1) * (sq(wall.sample(vec2(0.5 + u / 2.1, 0.5 + v / 2.1)).w) * (1.2 - r * r * 0.3)) + back.rgb * (1.1 - 1.1 * night()))
    return vec4(vec3(vec3(mix(day, moon, smoothstep(0.1, 0.5, night()))) + beam - back.rgb) * (smoothstep(1 + s.b.x, 1 - s.b.x, r) * (1 - back.w)), 0)
  }
  const k = sun().z / 0.118
  const t = rocks.sample(vec2(s.uv.x * ratio() / (2.88 * k) + s.b.x, (s.uv.y - 0.405) / (0.34375 * k) + 0.0192))
  return solidStone(t, s.a.z, airOf(s.a.z), 0.56, s.uv.y - 0.405, beam)
})

// Nine ruins and the cloth on them, row by row, so that what is nearer stands in front: 0-3 the far ruins, 4-8 their cloth,
// 9-10 those half way, 11 a ribbon, 12-14 the near ones, 15-16 their cloth.
const far = shapes({ count: 4, instances: 17, cover: 0.31, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  if (abs(i - 6) < 2.5 || abs(i - 11) < 0.5 || i > 14.5) {
    // Ribbons that stream from the staffs and towers, banners that hang from the arches.
    const n = i < 8.5 ? i - 4 : i < 11.5 ? 5 : i - 9
    const on = [2, 0, 0, 3, 3, 5, 6, 7]
    const x = [0.66, -0.69, -0.02, -0.69, -0.02, 0.2, 0.2, -0.6]
    const y = [1.86, 1.1, 1.1, 1.1, 1.1, 1.14, 1.14, 1.44]
    const hangs = [0, 1, 1, 1, 1, 0, 0, 1]
    const hang = hangs[n]!
    const it = placeOf(on[n]!)
    const along = (cx * 0.5 + 0.5) * mix(1.1, 0.8, hang)
    const wide = mix(0.075, 0.11, hang)
    const soft = 1.4 / (wide * it.z * res.y)
    // How far to the side the waves carry it, in half widths: little where it is tied.
    const sway = (cx < 0 ? mix(0.95, 1.03, hang) : mix(2.55, 1.75, hang)) + soft
    const side = cy * wide * sway
    const at = vec2((it.x + (x[n]! + mix(along, side, hang)) * it.z) / ratio(), it.y + (y[n]! + mix(side, -along, hang)) * it.z)
    return { at: vec2(at * 2 - 1), a: vec4(cx * 0.5 + 0.5, cy * sway, n * 1.7, aside(at.x)), b: vec4(it.w, soft, smoothstep(0.08, 0.2, it.x - front()), 3 + hang), hide: it.x < front() || it.x > ratio() + it.z }
  }
  // Which ruin of the sheets, how far each of them reaches to the left and to the right, and how tall it is.
  const kind = [1, 2, 0, 1, 4, 3, 3, 5, 6]
  const left = [0.81, 1.68, 0.41, 0.56, 0.91, 1, 0.83]
  const right = [0.81, 1.64, 0.47, 0.54, 1, 1, 0.6]
  const tall = [1.92, 1.56, 1.4, 1.93, 1.7, 1.73, 1.23]
  const n = i < 3.5 ? i : i < 11.5 ? i - 5 : i - 6
  const which = kind[n]!
  const me = placeOf(n)
  const x0 = clamp((me.x - left[which]! * me.z) / ratio(), 0, 1)
  const x1 = clamp((me.x + right[which]! * me.z) / ratio(), 0, 1)
  const low = under(x0, x1, 0)
  const foot = min(low.x, low.y) > me.y ? (cx < 0 ? low.x : low.y) : me.y
  const at = vec2(cx < 0 ? x0 : x1, cy < 0 ? foot : me.y + tall[which]! * me.z)
  return { at: vec2(at * 2 - 1), a: vec4(me.w, me.y, 0, aside(at.x)), b: vec4(middleOf(which) - me.x * 192 / me.z, 0, 0, planOf(n)), hide: x1 - x0 < 0.0001 }
}, s => {
  const n = s.b.w
  const air = airOf(s.a.w)
  if (n > 2.5) {
    const x = s.a.x
    const hang = n - 3
    const light = tint(SUN)
    const turn = x * 6.5 - time * 1.7 + s.a.z
    // A ribbon is narrow where it is tied.
    const v = abs((s.a.y - sin(turn) * x * mix(1.5, 0.7, hang)) * (1 + 3.5 * (1 - hang) * exp(-x * 13)))
    const solid = smoothstep(1 + s.b.y, 1 - s.b.y, v) * smoothstep(0, 0.03, 0.97 - 0.14 * (1 - v) - x) * s.b.z
    // The same golden signs as on the traveller's scarf.
    const rune = smoothstep(0.1 + s.b.y, 0.05, abs(abs(fract(x * mix(7, 3.6, hang)) - 0.5) * 2 + v - 0.56)) * step(x, 0.86)
    const gold = max(rune, smoothstep(0.1 + s.b.y, 0.04, abs(v - 0.87)) * 0.7)
    const color = vec3(vec3(mix(tint(SCARF), vec3(light * vec3(0.95, 0.72, 0.4)), gold * 0.5)) * (dot(light, vec3(0.5, 0.7, 0.3)) * (0.42 + 0.26 * cos(turn)) + 0.05))
    return vec4(vec3(mix(color, air, s.b.x * 0.5)) * solid, solid)
  }
  // The size and the place of the foot are the same for a whole row.
  let t = vec4(0, 0, 0, 0)
  if (n < 0.5) {
    t = vec4(ruins.sample(placeIn(s.uv, s.b.x, unitOf(0), 0.405, 1168)))
  } else if (n < 1.5) {
    t = vec4(giants.sample(placeIn(s.uv, s.b.x, unitOf(1), 0.387, 1304)))
  } else {
    t = vec4(giants.sample(placeIn(s.uv, s.b.x, unitOf(2), 0.371, 1304)))
  }
  return solidStone(t, s.a.w, air, s.a.x, s.uv.y - s.a.y, beams(s.uv, s.a.w))
})

// ---------------------------------------------------------------- life between the ruins

// A bird that flies away to the right: how much of the pixel it covers at x, y (-1 to 1). The hand of each wing follows
// its arm a little later (beat, late: -1 to 1).
const bird = (x: number, y: number, beat: number, late: number, px: number): number => {
  const wing = abs(x) * (x < 0 ? 1.18 : 1)
  const hand = max(wing - 0.42, 0)
  const line = (0.1 + 0.62 * beat) * (wing - hand) + (late * 0.55 - 0.3) * hand - 0.12 * beat
  const thick = 0.15 * (1 - wing) * (1 - 0.35 * wing) + 0.012
  const wings = smoothstep(px, -px, abs(y - line + thick * 0.5) - thick) * smoothstep(1, 0.94, wing)
  return max(wings, smoothstep(px, -px, (length(vec2((x - 0.05) / 0.2, (y + 0.12 * beat + 0.07) / 0.1)) - 1) * 0.1))
}

// 0-4 lantern balloons, 5-16 a flock, 17-18 a sand devil: its foot in the dust, and the rope above.
const life = shapes({ count: 4, instances: 19, cover: 0.063, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const pose = game.at(vec2(5, 0))
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  if (i < 4.5) {
    const big = [0.05, 0.026, 0.036, 0.019, 0.023]
    const x = [1.45, 1.16, 0.62, 0.5, 1.68]
    const y = [0.8, 0.7, 0.87, 0.68, 0.66]
    // How often each of them passes in a whole round of the ride: never a part of a time, or it would jump at the end.
    const laps = [4, 2, 3, 1, 2]
    const r = big[i]! * sun().z / 0.118
    const wide = ratio() + 0.4
    const at = vec2(mod(x[i]! * ratio() / 1.78 + 0.2 - pose.w / 2048 * laps[i]! * wide, wide) - 0.2, y[i]! + 0.006 * sin(time * 0.5 + i * 2))
    return { at: vec2((at.x + cx * r * 1.15) / ratio() * 2 - 1, (at.y + (cy * 1.55 - 0.45) * r) * 2 - 1), a: vec4(cx * 1.15, cy * 1.55 - 0.45, r * res.y, 0), b: vec4(mod(i, 3), 0, 0, 0) }
  }
  if (i < 16.5) {
    // Two lines of birds that drift along.
    const n = i - 5
    const row = floor((n + 1) / 2) * (mod(n, 2) * 2 - 1)
    const at = vec2(mod(1.2 - time * 0.006, 1.6) - 0.3 + abs(row) * 0.009 + 0.002 * sin(time * 0.6 + n), 0.8 + row * 0.011 - abs(row) * 0.003 + 0.003 * sin(time * 0.8 + n * 2))
    const wide = 0.0055 + 0.002 * noise(i, 3)
    return { at: vec2(at.x * 2 - 1 + cx * wide * 2 / ratio(), (at.y + cy * wide) * 2 - 1), a: vec4(cx, cy, sin(time * 5.5 * (0.8 + noise(i, 5) * 0.4) + i * 2), wide * res.y), b: vec4(0, 0, sin(time * 5.5 * (0.8 + noise(i, 5) * 0.4) + i * 2 - 1.1), 1) }
  }
  // A sand devil dances beside the near giant.
  const k = sun().z / 0.118
  const x = placeOf(6).x + (0.045 * sin(time * 0.23) - 0.33) * k
  const foot = i < 17.5
  const u = foot ? cx * 0.68 : cy < 0 ? cx * 0.17 : cx < 0 ? -0.49 : 0.93
  const y = foot ? cy * 0.14 + 0.14 : cy < 0 ? 0.28 : 0.98
  return { at: vec2((x + u * 0.11 * k) / ratio() * 2 - 1, (0.38 + y * 0.36 * k) * 2 - 1), a: vec4(u, y, 0, 0), b: vec4(smoothstep(0.08, 0.25, x - front()), 0, 0, 2) }
}, s => {
  const kind = s.b.w
  const light = tint(SUN)
  const x = s.a.x
  const y = s.a.y
  if (kind < 0.5) {
    // Balloons as large as houses, with a fire inside. The sun lights them from the right, each has its own cloth.
    const px = 1.2 / s.a.z
    const w = y > 0 ? sqrt(max(1 - y * y, 0)) : 1 - 0.62 * smoothstep(0, -1.25, y)
    const body = smoothstep(px, -px, max(abs(x) - w, -1.2 - y))
    const n = clamp(x / max(w, 0.05), -1, 1)
    const deep = sqrt(1.02 - n * n)
    const gore = atan(n, deep) * 3.1831 + 0.5
    const fine = px * 3.5 / (max(w, 0.05) * deep)
    const seam = smoothstep(0.05 + fine, 0, abs(fract(gore + 0.5) - 0.5)) * clamp(0.3 / fine, 0, 1)
    const odd = smoothstep(-fine, fine, sin(gore * 3.1416) * 0.32)
    const trim = smoothstep(0.022 + px, 0.022 - px, min(abs(y - 0.5 + 0.08 * abs(fract(gore) - 0.5)), abs(y + 0.42)))
    const dye = s.b.x < 0.5 ? vec3(0.78, 0.15, 0.06) : s.b.x < 1.5 ? vec3(0.62, 0.07, 0.09) : vec3(0.74, 0.31, 0.09)
    const fire = exp(-(x * x * 1.6 + sq(y + 0.78) * 0.85))
    const paper = vec3(mix(dye, vec3(1, 0.45, 0.13), fire * 0.85) * (1 - 0.34 * odd * (1 - 0.6 * fire)) * (1 - 0.3 * seam))
    const form = smoothstep(-0.9, 1.1, n + 0.35 * y)
    const color = vec3(paper * (0.08 + 1.05 * fire + tint(SHADE) * 1.5 + light * (0.42 * form)) + light * (0.32 * smoothstep(0.6, 1, n) * (1 - fire) + 0.3 * trim * (0.35 + 0.65 * form)))
    const basket = smoothstep(px, -px, max(abs(x) - 0.15, abs(y + 1.75) - 0.11))
    const cords = smoothstep(px, 0, min(abs(abs(x) - mix(0.14, 0.36, clamp((y + 1.64) / 0.44, 0, 1))), abs(x))) * step(-1.64, y) * step(y, -1.2) * 0.55
    const solid = max(body, max(basket, cords))
    const wicker = vec3(vec3(0.1, 0.045, 0.02) + light * vec3(0.2, 0.12, 0.08) * smoothstep(-0.05, 0.15, x))
    return vec4(vec3(mix(vec3(mix(wicker, color, body)), airOf(aside(s.uv.x)), 0.16)) * solid, solid)
  }
  if (kind < 1.5) {
    const solid = bird(x, y, s.a.z, s.b.z, 1 / s.a.w) * 0.85
    return vec4(tint(SHADE) * 0.45 * solid, solid)
  }
  // A rope of sand that turns, wider and paler towards the top, with a cloud of dust round its foot.
  const wide = 0.05 + 0.34 * y * y
  const u = (x - 0.16 * y * sin(y * 4.5 - time * 0.7) - 0.22 * y * y) / wide
  const girth = clamp(u, -1, 1) / sqrt(1.3 - min(u * u, 1))
  const swirl = mist.sample(vec2(girth * 0.1 - time * 0.16, y * 0.55 - girth * 0.035 * (1 + 2 * y) - time * 0.02), 0)
  const band = smoothstep(0.32, 0.66, swirl.w)
  const tube = smoothstep(1, 0.5, abs(u) + (swirl.y - 0.5) * 0.8) * (0.42 + 0.75 * band) * smoothstep(1, 0.3, y) * smoothstep(0, 0.1, y)
  const dust = exp(-sq(x * 3.4) - sq((y - 0.06) * 11)) * (0.2 + 1.5 * swirl.y) * smoothstep(1, 0.7, abs(x)) * smoothstep(0, 0.06, y)
  const solid = min(tube * 0.9 + dust * 0.8, 1) * s.b.x
  const color = vec3(tint(SHADE) * 0.9 + light * vec3(mix(vec3(1, 0.66, 0.42), vec3(0.8, 0.85, 0.9), night())) * (0.2 + 0.28 * smoothstep(-0.6, 1, u) + 0.16 * band))
  return vec4(vec3(mix(color, airOf(aside(s.uv.x)), 0.25)) * solid, solid)
})

// ---------------------------------------------------------------- the dunes

// Rows of dunes, far to near: dunes for every unit of the ride, how long and how tall they look, where their feet stand.
// (The far ones repeat after 32 dunes, the ride after 2048 units: so every number here is a whole part of 1/64.)
const rowOf = (i: number): vec4 => {
  const rate = [0.0625, 0.09375, 0.140625, 0.21875, 0.5]
  const span = [0.65, 0.85, 1.1, 1.45, LONG]
  const tall = [0.05, 0.075, 0.1, 0.15, TALL]
  const foot = [0.41, 0.388, 0.348, 0.275, FOOT]
  const k = zoom()
  return vec4(rate[i]!, span[i]! * k, tall[i]! * k, foot[i]!)
}

// Where the ride stands along a row.
const wayOf = (i: number, rate: number): number => {
  return i > 3.5 ? game.at(vec2(2, 0)).x / LONG : game.at(vec2(5, 0)).w * rate + i * 7.3
}

// The view follows the traveller up and down: fully where he is, less and less ahead of him, so that the land there stays calm.
const sink = (x: number): number => {
  return game.at(vec2(4, 0)).x * zoom() * mix(1, 0.3, clamp((x - seat()) / (1 - seat()), 0, 1))
}

const topOf = (x: number, i: number): number => {
  const r = rowOf(i)
  const q = wayOf(i, r.x) + (x - seat()) * ratio() / r.y
  const d = duneAt(q, 4 - i)
  return r.w - sink(x) * r.x * LONG + r.z * d.w * rise(clamp(q < d.y ? (q - d.x) / (d.y - d.x) : (d.z - q) / (d.z - d.y), 0, 1))
}

// The highest straight line from x0 to x1 that nowhere rises over the sand of row i or of a nearer one: its two ends.
// What stands farther away is hidden below it.
const under = (x0: number, x1: number, i: number): vec2 => {
  let line = vec2(0, 0)
  for (let j = 0; j < 5; j++) {
    if (j >= i) {
      const a = topOf(x0, j) - 1 / res.y
      const b = topOf(x1, j) - 1 / res.y
      let drop = 0
      for (let k = 1; k < 8; k++) {
        const x = mix(x0, x1, k / 8)
        drop = min(drop, topOf(x, j) - 1 / res.y - mix(a, b, k / 8))
      }
      if (a + b + drop * 2 > line.x + line.y) {
        line = vec2(a + drop, b + drop)
      }
    }
  }
  return line
}

// The columns the sand is cut into. One line always stands where the traveller is, as the view bends there.
const COLUMNS = 10

const lineOf = (n: number): number => {
  const left = floor(COLUMNS * seat() + 0.5)
  return n < left ? seat() * n / left : mix(seat(), 1, (n - left) / (COLUMNS - left))
}

// Row by row and column by column, each column in two parts: the line between them is a crest, or the end of the sand that blows off it.
// A part reaches from just above its row down to the nearer rows, so nearly every pixel of sand is painted once.
const land = shapes({ count: 4, instances: 100, cover: 0.674, draw: 'strip', into: stage, blend: 'over' }, (v, n) => {
  const i = floor(n / COLUMNS / 2)
  const column = floor(mod(n / 2, COLUMNS))
  const r = rowOf(i)
  const way = wayOf(i, r.x)
  const wide = r.y / ratio()
  const from = lineOf(column)
  const to = lineOf(column + 1)
  const q0 = way + (from - seat()) / wide
  const q1 = way + (to - seat()) / wide
  // How far the blown sand flies, in dune lengths.
  const fly = 0.34 * zoom() / r.y
  const d0 = duneAt(q0, 4 - i)
  const d1 = duneAt(q1, 4 - i)
  const crest = d0.y > q0 ? d0.y : d1.y
  const last = i > 1.5 && d0.y <= q0 ? d0.y + fly : 0
  const cut = crest > q0 && crest < q1 ? crest : last > q0 && last < q1 ? last : q1
  const middle = seat() + (cut - way) * wide
  const x0 = mod(n, 2) < 0.5 ? from : middle
  const x1 = mod(n, 2) < 0.5 && cut < q1 ? middle : to
  // The dune of this part, and whether sand blows here.
  const d = duneAt(way + ((x0 + x1) * 0.5 - seat()) / wide, 4 - i)
  const px = 1 / res.y
  const blows = i > 1.5 && way + ((x0 + x1) * 0.5 - seat()) / wide < d.y + fly
  // Straight edges that nowhere cut into the sand: over it, and under the nearest row in front of it.
  let high = vec2(0, 0)
  const low = under(x0, x1, i + 1)
  let lift = 0
  for (let k = 0; k < 9; k++) {
    const x = k < 0.5 ? x0 : k < 1.5 ? x1 : mix(x0, x1, (k - 1) / 8)
    const past = (way + (x - seat()) / wide - d.y) * r.y / zoom()
    const y = max(topOf(x, i) + px, blows && past > -0.05 ? r.w - sink(x) * r.x * LONG + r.z * d.w + (0.02 + max(past, 0) * 0.2) * zoom() : 0)
    if (k < 0.5) {
      high.x = y
    } else if (k < 1.5) {
      high.y = y
    } else {
      lift = max(lift, y - mix(high.x, high.y, (k - 1) / 8))
    }
  }
  const x = v < 1.5 ? x0 : x1
  const top = (v < 1.5 ? high.x : high.y) + lift
  const foot = v < 1.5 ? low.x : low.y
  const haze = [0.7, 0.46, 0.26, 0.09, 0]
  const fine = [0, 0.1, 0.45, 0.85, 1]
  return { at: vec2(x * 2 - 1, (mod(v, 2) > 0.5 ? top : min(foot, top)) * 2 - 1), a: vec4(way + (x - seat()) / wide, way + (0.5 - seat()) / wide, i + 0.1 + haze[i]! * 0.5, r.y), b: vec4(r.z, r.w - sink(x) * r.x * LONG, aside(x), fine[i]!), hide: x1 - x0 < 0.00001 || high.x + lift < low.x && high.y + lift < low.y }
}, s => {
  // The number of the row, and the haze before it, share a lane.
  const row = floor(s.a.z)
  const haze = (s.a.z - row) * 2 - 0.2
  const id = 4 - row
  const span = s.a.w
  const fine = s.b.w
  const first = fine > 0.9 ? 1 : 0
  const light = tint(SUN)
  const shade = tint(SHADE)
  const keen = crisp()
  const q0 = s.a.x
  const d0 = duneAt(q0, id)
  const hill = s.b.x * d0.w
  const off = abs(q0 - d0.y)
  const side = 1 / (q0 < d0.y ? d0.y - d0.x : d0.z - d0.y)
  const t0 = clamp(1 - off * side, 0, 1)
  const bowl = t0 * t0 * (3 - 2 * t0)
  const deep = s.b.y + hill * mix(bowl, t0 * sqrt(t0), KNIFE) - s.uv.y
  const below = max(deep, 0)
  const cover = clamp(deep * res.y * 0.67 + 0.5, 0, 1)
  const speed = game.at(vec2(2, 0)).z
  // How near to the sun we look: there everything glows.
  const bright = exp(-s.b.z * s.b.z * 0.4)
  const g3 = bright * bright * bright
  const glow = g3 * g3
  const road = sq(sq(glow)) * g3
  // Down the side that faces us things come closer, so they grow and pass faster.
  const near = 1 + below * 1.5 / span
  const down = log(near) * 1.1111
  const q1 = s.a.y + (q0 - s.a.y) / near
  // The ridges wind down towards us. (Every wave of q here fits a whole number of times into the 32 dunes, and so does the
  // picture of the sand: else they would jump where the dunes begin again.)
  const q = q1 + down * (0.55 * sin(q1 * 2.3562 + down * 5 + row) + 0.3 * sin(q1 * 5.1051 - down * 9 + 2) - 0.3)
  const d = duneAt(q, id)
  const up = q < d.y
  const flank = 1 / (up ? d.y - d.x : d.z - d.y)
  const t = clamp((up ? q - d.x : d.z - q) * flank, 0, 1)
  const root = sqrt(t)
  const flat = exp(down * 2.2)
  const calmer = 1 / flat
  const tilt = d.w * mix(6 * t * (1 - t), 1.5 * root, KNIFE) * (up ? flank : -flank) * calmer
  const high = d.w * mix(t * t * (3 - 2 * t), t * root, KNIFE)
  // The next crest on the sun's side throws its shadow this way.
  const next = game.at(vec2(cellOf(floor(d.z)), 3 + id))
  const over = max(up ? d.w - (d.y - q) * flat : -1, next.z - (floor(d.z) + mix(next.x, next.w + 1, next.y) - q) * flat) - high
  // Wind ripples along the slope, finer up the hill, in patches, on long low waves.
  // On the rows behind they are smaller, and drawn bolder, since the haze takes most of them. Below a crest they run on without a kink.
  const small = 1.4 - 0.4 * first
  const bold = 1.5 - 0.5 * first
  const laps = floor(span * small * 28.8 + 0.5)
  const lap = q * PART
  const along = lap * laps
  const bend = hill * bowl * (off + 0.12 - sqrt(off * off + 0.0144)) * side
  const across = (down * span * 3.1 + bend * 4.65 * calmer + high * 0.16 * calmer + 0.05 * sin(q * 9.0321 + row)) * small
  const g = grit.sample(vec2(along, across), 0.1 + speed * fine * 0.3)
  const big = grit.sample(vec2(lap * floor(laps * 0.21 + 0.5) + 0.4, across * 0.17 + lap * floor(laps * 0.1 + 0.5)), 0)
  // The nearest sweep past many times a second: there they are weaker, or they would flicker, and right below the sun too.
  const keep = fine * keen
  const rip = (g.x - 0.5) * bold * (1 - 0.6 * road) * (0.3 + 0.7 * smoothstep(0.35, 0.65, g.z)) * keep
  const swell = ((big.x - 0.5) * 1.4 + big.z - 0.5) * keen
  // The farther a shadow falls, the softer its edge.
  const soft = 0.012 + down * 0.05 + 0.03 * abs(q - d.y)
  const lit = (1 - smoothstep(-soft, soft, over + rip * 0.014 + swell * 0.018)) * (up ? 0 : smoothstep(0, 1.5 / (res.y * span) + down * 0.05, q - d.y))
  // The sun is low: what leans towards it burns, what lies flat stays deep orange.
  const face = clamp(0.1 - tilt * 0.36 + rip * 0.21 * bold + swell * 0.2, 0, 1)
  const warm = vec3(mix(tint(FLAT), tint(STEEP), smoothstep(0.1, 0.75, face)))
  const grain = 1 + (g.y - 0.5) * 0.3 * keep
  // The shade: cold sky from above, warm light that comes back from the valley.
  const dim = grain * (1 - 0.6 * lit)
  let color = vec3(warm * (lit * (0.07 + 0.72 * face) * (0.44 + 0.5 * glow + 0.5 * road) * grain) + shade * ((0.72 + min(down, 0.3) + (rip * 0.42 + swell * 0.36) * bold) * dim) + light * vec3(1, 0.7, 0.7) * (0.03 * (1 - high) * (0.4 + 0.6 * glow) * dim))
  // Grains that catch the sun, below it.
  const cell = vec2(along * 400, across * 110)
  const spot = vec2(fract(cell) - 0.5)
  const pick = noise(floor(fract(along) * 400), floor(fract(across * 1.134) * 97))
  const glint = step(0.982, pick) * (pick - 0.98) * 100 * sq(max(1 - 4 * dot(spot, spot), 0))
  // And the very edge lets the light through.
  color = vec3(color + light * (glint * lit * first * road * (0.8 + 0.8 * sin(time * 2 + pick * 900)) + (0.16 + 0.4 * glow) * exp(-below * res.y * 0.5556) * (0.35 + 0.65 * lit)))
  // At night the crests of the ripples glow a little by themselves, in slow waves.
  color = vec3(color + tint(SHIMMER) * (sq(clamp((g.x - 0.45) * 2.6, 0, 1)) * keep * (0.5 + 0.5 * sin(q * 3.927 - time * 0.7 + down * 9))))
  // Dust lies in the valleys between the rows, and a little of it glows along every crest.
  const dust = min((1 - fine) * 4.9, 1)
  const thin = haze + (1 - haze) * (0.1 + 0.25 * dust) * glow
  color = vec3(mix(color, airAt(bright), thin + (1 - thin) * (dust * (0.05 + 0.34 * smoothstep(0, 0.13, deep)) + 0.16 * exp(-below * 26))))
  // Sand streams off the crest with the wind, lit from behind.
  const scale = 1 / zoom()
  const past = (q0 - d0.y) * span * scale
  const from = max(past, 0)
  const above = (s.uv.y - s.b.y - hill) * scale
  const curl = mist.sample(vec2(past * 0.7 - time * 0.22 + d0.y * 0.375, above * 1.7 + past * 0.35), 0)
  const body = exp(-sq((above - 0.004 - from * 0.07) / (0.004 + from * 0.075)) - from * 5) * smoothstep(-0.05, 0, past) * smoothstep(0.35, 0.22, from)
  const veil = body * smoothstep(0.2, 0.8, curl.w) * (0.4 + 0.6 * curl.y) * clamp(fine * 1.6 - 0.2, 0, 1) * (1 - haze) * (0.45 + 1.6 * glow) * keen
  return vec4(vec3(color * (cover * (1 - veil * 0.7)) + light * vec3(1, 0.85, 0.7) * (veil * 0.8)), max(cover, veil * 0.7))
})

// ---------------------------------------------------------------- from the ride to the window

// A place of the ride, x counted from the traveller.
const spotOf = (x: number, y: number): vec2 => {
  const at = seat() + x * zoom() / ratio()
  return vec2(at, FOOT + y * zoom() - sink(at))
}

// A point of the body, with the board under it and the lean of the hill.
const bodyAt = (x: number, y: number): vec2 => {
  const lean = game.at(vec2(5, 0)).x
  return vec2((x * cos(lean) - y * sin(lean)) * BODY, game.at(vec2(2, 0)).y + (x * sin(lean) + y * cos(lean)) * BODY)
}

// The board follows the sand, the traveller on it stays more upright: how far a part of him at this height moves forward for that.
const upright = (y: number): number => {
  return 0.6 * sin(game.at(vec2(5, 0)).x) * (y - 0.06)
}

// How far behind the traveller a place of the ride lies.
const behind = (x: number): number => {
  return mod(x - game.at(vec2(2, 0)).x + 32, MANY * LONG) - 32
}

// ---------------------------------------------------------------- the storm

// Where its front stands (in heights of the window), and how far it leans over at a height.
const front = (): number => {
  return seat() * ratio() - 0.13 - game.at(vec2(4, 0)).w * 0.2
}

const towerAt = (y: number): number => {
  return 0.1 + 0.12 * exp(-y * 7) + 0.1 * y - 0.9 * sq(max(y - 0.62, 0))
}

// How far to the right it can reach.
const breadth = (): number => {
  return seat() * ratio() + 0.26
}

// Where a place of the storm (0 to 1 to the right and upwards) lies in its picture, and the other way round. The storm is taller than wide,
// so in a wide window its picture lies on its side.
const lying = (at: vec2): vec2 => {
  return ratio() > 1 ? at.yx : at
}

// A towering wall of dust: three faces of rolling heads, one behind the other. The sun lights its edge, deep inside it glows,
// and thin dust runs ahead of it over the ground. It is soft: its picture is painted smaller than it is seen.
const gale = buffer({ scale: 0.44, float: 16 }, p => {
  const at = lying(p.uv)
  const x = at.x * breadth()
  const y = at.y
  const low = tint(THIN)
  const high = tint(THICK)
  const thin = mist.sample(vec2(x * 1.9 - time * 0.05, y * 1.9 - time * 0.02), 0)
  const ahead = x - front() - towerAt(y)
  const veil = 0.55 * exp(-max(ahead, 0) * 8) * smoothstep(0.2, 0.08, ahead) * smoothstep(0.25, 0.75, thin.w + 0.25 * exp(-y * 3)) * (0.35 + 0.65 * exp(-y * 2.5))
  let c = vec4(tint(VEIL) * veil, veil)
  const open = tint(OPEN)
  const haze = tint(HAZE)
  const fire = tint(FIRE)
  const coal = tint(COAL)
  // What the three faces share. Each lies a little deeper than the one before, is drawn a little larger and drifts at its own pace.
  const wave = y * 5 + x * 3 + time * 0.13
  const pulse = y * 5 - x * 4 + time * 0.4
  const depth = thin.z * 0.06 - 0.225 - ahead
  const shine = 0.6 + 0.8 * thin.y
  let fine = 1.5
  let from = vec2(vec2(-0.004, -0.007) * time)
  const next = vec2(vec2(0.31, 0.57) - vec2(0.003, 0.004) * time)
  for (let k = 0; k < 3; k++) {
    const roll = sin(wave + k * 2)
    const w = wall.sample(vec2((x + roll * 0.012) * fine + from.x, (y - roll * 0.01) * fine + from.y))
    const e = depth - k * 0.085 + 0.035 * roll + w.z * 0.45
    const cover = smoothstep(-0.012, 0.03 + 0.015 * k, e)
    const outer = exp(-max(e, 0) * 5)
    const rim = sq(sq(outer)) * outer
    const l = w.x * (0.12 + 0.9 * outer) * shine
    const lit = vec3(vec3(mix(low, high, l)) * (l * (1.25 + rim * 1.1)))
    const ember = sq(0.5 + 0.5 * sin(pulse + k * 2.4)) * (1 - w.y)
    const color = vec3(mix(vec3(lit + open * (w.y * (0.4 + 0.75 * outer)) + fire * ember + coal * sq(ember)), haze, 0.3 - k * 0.12))
    // What lies behind stands in the shadow of this one.
    c = vec4(vec3(mix(vec3(c.rgb * vec3(1 - vec3(0.5, 0.64, 0.54) * exp(min(e, 0) * 18))), color, cover)), mix(c.a, 1, cover))
    fine -= 0.25
    from = vec2(from + next)
  }
  return c
})

const storm = shapes({ count: 8, instances: 1, cover: 0.65, draw: 'strip', into: stage, blend: 'over' }, v => {
  // Four corners on the right, a little outside of towerAt plus 0.19: farther ahead there is no dust.
  const y = [0, 0.24, 0.75, 1]
  const wide = [0.411, 0.337, 0.361, 0.28]
  const at = vec2(mod(v, 2) * min((front() + wide[floor(v / 2)]!) / ratio(), 1), y[floor(v / 2)]!)
  return { at: vec2(at * 2 - 1), a: vec4(0, 0, 0, 0), b: vec4(0, 0, 0, 0) }
}, s => gale.sample(lying(vec2(s.uv.x * ratio() / breadth(), s.uv.y))))

// Long soft bands: 0 the shadow on the sand, 1 the track of the board, 2 the sand it throws up, 3 the crown of dust where it landed,
// 4-5 the ends of the scarf. What lies on the sand fades where the storm swallows it.
const cloth = shapes({ count: 82, instances: 6, cover: 0.168, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const me = game.at(vec2(2, 0))
  const pose = game.at(vec2(5, 0))
  const side = mod(v, 2) * 2 - 1
  // The shadow and the crown of dust are plain: they need fewer pieces.
  const s = floor(v / 2) / (i < 0.5 ? 10 : i > 2.5 && i < 3.5 ? 20 : 40)
  if (i < 0.5) {
    // Long, since the sun is low: it falls down the side that faces us, towards the left.
    const over = me.y - sand(me.x)
    const x = (side * (0.05 + s * 0.03) - s * 0.15 + 0.012) * (1 + over)
    return { at: vec2(spotOf(x, sand(me.x + side * 0.05) - over * 0.5 - s * 0.11 + 0.004) * 2 - 1), a: vec4(side, s, exp(-over * 7), 0), b: vec4(0, 0, 0, 0), hide: s > 1 }
  }
  if (i < 2.5) {
    // Where the board slid: a line in the sand, and the sand that still flies above it.
    const n = s * 56
    const p = game.at(vec2(floor(n), 1))
    const q = game.at(vec2(floor(n) + 1, 1))
    const x = mix(behind(p.x), behind(q.x), fract(n))
    let on = 0
    for (let k = 0; k < 6; k++) {
      on += game.at(vec2(max(floor(n) + k - 2, 0), 1)).w * clamp(min(k + 1 - fract(n), 5 + fract(n) - k), 0, 1) / 5
    }
    const age = n / 60
    const base = sand(x + me.x)
    if (i < 1.5) {
      const spot = vec2(spotOf(x, base - 0.008 + side * 0.0045 * (1 - s)))
      return { at: vec2(spot * 2 - 1), a: vec4(side, s, smoothstep(0, 0.1, on) * smoothstep(0.18, 0.31, spot.x * ratio() - front()), 0), b: vec4(0, 0, 0, 1) }
    }
    const high = 0.014 + 0.17 * on * (1 - exp(-age * 8))
    const spot = vec2(spotOf(x - side * high * 0.35 - high * 0.35, base + (side * 0.5 + 0.5) * high - 0.006))
    const show = on * exp(-age * 2.4) * smoothstep(0, 0.07, s) * smoothstep(1, 0.7, s) * smoothstep(0.1, 0.32, spot.x * ratio() - front())
    return { at: vec2(spot * 2 - 1), a: vec4((side * 0.5 + 0.5) * high, s, show, x + me.x), b: vec4(high, 0, 0, 2) }
  }
  if (i < 3.5) {
    // It rises where the flight ended and runs to both sides.
    const e = game.at(vec2(3, 0))
    const good = step(0.5, e.x) * step(e.x, 3.5) * (0.6 + 0.4 * step(1.5, e.x))
    const w = s * 2 - 1
    const x = e.w + w * (0.05 + 0.36 * (1 - exp(-e.y * 3)))
    const high = (0.03 + 0.18 * (1 - exp(-e.y * 6)) * (1 - 0.6 * w * w)) * exp(-e.y * 0.6)
    const thick = smoothstep(0, 0.18, e.y) * exp(-e.y * 1.6) * 1.5 * smoothstep(1, 0.75, abs(w)) * (0.9 + 1.1 * abs(w))
    const up = side * 0.5 + 0.5
    const spot = vec2(spotOf(behind(x) + up * w * high * 0.7, sand(x) + up * high - 0.006))
    return { at: vec2(spot * 2 - 1), a: vec4(up * high, s, good * thick * smoothstep(0.1, 0.32, spot.x * ratio() - front()), x * 1.3), b: vec4(high, 0, 0, 2), hide: good < 0.5 || e.y > 2.6 || s > 1 }
  }
  // The scarf follows the way of the air behind the traveller, and slow waves run down it.
  const end = i - 4
  const neck = bodyAt(upright(0.62 + pose.y * 0.14) - 0.03, 0.62 + pose.y * 0.14)
  let x = neck.x
  let y = neck.y
  let a = 0
  const span = 0.0092 - end * 0.0024
  for (let k = 0; k < 41; k++) {
    const t = k / 40
    a = game.at(vec2(floor(k * 0.7), 1)).z + (0.06 + 0.3 * t) * sin(t * (7.5 + end) - time * 1.9 + end * 0.4) + 0.06 * sin(t * 15 - time * 2.9 + end) - 0.08 * t
    if (t >= s) {
      break
    }
    x -= cos(a) * span
    y += sin(a) * span
  }
  const twist = s * 6 - time * 0.9 + end * 1.4
  const wide = (0.0155 - end * 0.004) * (0.62 + 0.38 * abs(cos(twist))) * smoothstep(0, 0.08, s + 0.03) * (1 - s * 0.4)
  return { at: vec2(spotOf(x + sin(a) * side * wide, y + cos(a) * side * wide) * 2 - 1), a: vec4(side, s, sin(twist), cos(a * 2 + twist)), b: vec4(0, 0, 0, 3) }
}, s => {
  const kind = s.b.w
  const light = tint(SUN)
  if (kind < 0.5) {
    const dark = (1 - s.a.x * s.a.x) * (1 - s.a.y) * s.a.z * 0.45
    return vec4(tint(SHADE) * 0.4 * dark, dark)
  }
  if (kind < 1.5) {
    const dark = (1 - s.a.x * s.a.x) * s.a.z * (1 - s.a.y) * smoothstep(0, 0.05, s.a.y) * 0.45
    return vec4(tint(SHADE) * 0.3 * dark, dark)
  }
  if (kind < 2.5) {
    // Thrown sand flies in streaks. Thick and pale at the bottom, thin and golden at the top, where the sun shines through.
    const h = s.a.x / max(s.b.x, 0.001)
    const curl = mist.sample(vec2(s.a.w * 1.1875 + h * 0.35, h * 0.55 - time * 0.12 + s.a.y * 0.4), 0)
    const jet = mist.sample(vec2(s.a.w * 0.4375 + h * 0.25 - time * 0.1, h * 0.6 + s.a.w * 0.078125), 0).w
    const veil = s.a.z * smoothstep(0.92, 0.15, h + (0.5 - curl.y) * 0.95 + (0.5 - jet) * 0.6) * (0.3 + 0.55 * curl.z + 0.55 * jet) * smoothstep(0, 0.12, h) * smoothstep(1, 0.7, h)
    return vec4(vec3(light * vec3(mix(vec3(1, 0.88, 0.74), vec3(1, 0.68, 0.42), h)) * (0.62 + 0.4 * h + 0.42 * smoothstep(0.38, 0.66, curl.y)) + tint(SHADE) * 0.8) * veil, veil * 0.85)
  }
  const fold = 0.5 + 0.5 * s.a.w
  const joy = game.at(vec2(1, 0)).w
  const wave = joy * exp(-sq((s.a.y - game.at(vec2(3, 0)).y * 1.4) * 4))
  const edge = smoothstep(0.5, 1, s.a.x)
  // Cut like a swallow's tail, with a golden hem and a row of golden signs: as many of them glow as the combo is long.
  const tail = s.a.y + 0.045 * (1 - abs(s.a.x))
  const ends = smoothstep(1, 0.985, tail)
  const rune = smoothstep(0.18, 0.05, abs(abs(fract(s.a.y * 20) - 0.5) * 1.5 + abs(s.a.x) * 0.8 - 0.36)) * step(0.1, s.a.y) * step(s.a.y, 0.9)
  const gold = max(rune * 0.7, smoothstep(0.012, 0.004, abs(tail - 0.95)))
  const lit = smoothstep(0, 1, game.at(vec2(0, 0)).y - s.a.y * 11)
  const color = vec3(vec3(tint(SCARF) * (0.13 + 0.42 * fold * fold + 0.3 * max(s.a.z, 0) + wave * 1.5) + light * (edge * (0.12 + fold * 0.3))) * (1 - 0.7 * gold) + vec3(light * vec3(1, 0.72, 0.36) * (0.1 + 0.3 * fold) + tint(GLOW) * (rune * (0.9 * lit + wave))) * gold)
  const cover = ends * smoothstep(1, 0.75, abs(s.a.x))
  return vec4(color * cover, cover)
})

// ---------------------------------------------------------------- the traveller

// One limb, round like a pipe: which way it faces at a point (x, y), how much of the pixel it covers, how far along it is.
const pipe = (p: vec2, a: vec2, b: vec2, ra: number, rb: number, soft: number): vec4 => {
  const u = vec2(b - a)
  const t = clamp(dot(vec2(p - a), u) / dot(u, u), 0, 1)
  const r = mix(ra, rb, t)
  const v = vec2((p - a - u * t) / r)
  return vec4(v, smoothstep(1 + soft / r, 1 - soft / r, length(v)), t)
}

// Lays a limb over what is there: dark cloth, warmer where it turns to the sun, with a thin bright line at the edge.
const laid = (old: vec4, part: vec4, sunny: vec2, stuff: vec3): vec4 => {
  const turn = max(dot(part.xy, sunny), 0)
  const color = vec3(stuff * (tint(SHADE) * (0.6 + 0.4 * part.y) + tint(SUN) * (0.05 + 0.3 * turn * turn)) + tint(SUN) * vec3(1, 0.85, 0.7) * (smoothstep(0.55, 1, turn) * 0.5))
  return vec4(vec3(mix(old.rgb, color, part.z)), max(old.a, part.z))
}

// The traveller, from the side: x forward, y up. crouch 0 to 1, fly 0 to 1: in the air the cloak opens like a wing.
const traveller = (from: vec2, crouch: number, fly: number, soft: number, sunny: vec2): vec4 => {
  const p = vec2(from.x - upright(from.y), from.y)
  const dark = vec3(0.6, 0.34, 0.42)
  const robe = vec3(1.35, 0.24, 0.26)
  const wood = vec3(1.2, 0.75, 0.5)
  const gold = vec3(tint(SUN) * vec3(1, 0.85, 0.6) * 0.34 + tint(SHADE))
  const flap = 0.03 * sin(time * 6) + 0.012 * sin(time * 11)
  const hip = vec2(-0.04 - 0.09 * crouch, 0.45 - 0.17 * crouch)
  const chest = vec2(hip.x + 0.05 + 0.14 * crouch, hip.y + 0.23 - 0.07 * crouch)
  const head = vec2(chest.x + 0.06 + 0.06 * crouch, chest.y + 0.18 - 0.02 * crouch)
  const toe = vec2(0.21, 0.06)
  const heel = vec2(-0.19, 0.06)
  const knee = vec2((toe.x + hip.x) * 0.5 + 0.09 + 0.05 * crouch, (toe.y + hip.y) * 0.5 + 0.04)
  const back = vec2((heel.x + hip.x) * 0.5 - 0.01 - 0.05 * crouch, (heel.y + hip.y) * 0.5 + 0.02)
  let c = vec4(0, 0, 0, 0)
  // The staff on the back, with a ring like the halo of the giants.
  const top = vec2(chest.x - 0.25, chest.y + 0.36)
  c = vec4(laid(c, pipe(p, vec2(chest.x + 0.13, chest.y - 0.33), top, 0.01, 0.01, soft), sunny, wood))
  const loop = vec2(p - top - vec2(-0.035, 0.05))
  c = vec4(laid(c, vec4(vec2(loop * (length(loop) > 0.055 ? 18 : -18)), smoothstep(0.01 + soft, 0.01 - soft, abs(length(loop) - 0.055)), 0), sunny, wood))
  // Two thin legs in boots.
  c = vec4(laid(c, pipe(p, heel, back, 0.02, 0.026, soft), sunny, dark))
  c = vec4(laid(c, pipe(p, back, hip, 0.026, 0.05, soft), sunny, dark))
  c = vec4(laid(c, pipe(p, toe, knee, 0.02, 0.026, soft), sunny, dark))
  c = vec4(laid(c, pipe(p, knee, hip, 0.026, 0.05, soft), sunny, dark))
  c = vec4(laid(c, pipe(p, vec2(heel.x - 0.02, heel.y - 0.012), vec2(heel.x + 0.065, heel.y - 0.018), 0.027, 0.018, soft), sunny, dark))
  c = vec4(laid(c, pipe(p, vec2(toe.x - 0.02, toe.y - 0.012), vec2(toe.x + 0.065, toe.y - 0.018), 0.027, 0.018, soft), sunny, dark))
  // The cloak: one piece of cloth from the neck to the knees. The wind draws it back, folds run down it, gold lines its hem.
  const neck = vec2(head.x - 0.035, head.y - 0.075)
  const hem = vec2(hip.x - 0.13 - 0.05 * crouch - 0.16 * fly, hip.y - 0.17 + 0.07 * crouch + 0.13 * fly + flap)
  const reach = length(vec2(hem - neck))
  const down = vec2((hem - neck) / reach)
  const over = vec2(-down.y, down.x)
  const t = dot(vec2(p - neck), down) / reach
  const wide = 0.045 + 0.055 * smoothstep(0, 0.22, t) + (0.105 + 0.09 * fly) * max(t, 0)
  const v = (dot(vec2(p - neck), over) - 0.035 * t * sin(t * 5 - time * 5)) / wide
  const end = 1 + 0.05 * sin(v * 6 + time * 5) - 0.09 * v
  const turn = clamp(v * 0.8 + t * (0.5 * sin(v * 8 + t * 3 - time * 2) + 0.2 * sin(v * 17 - t * 5)), -1, 1)
  const cover = smoothstep(soft / wide, -soft / wide, abs(v) - 1) * smoothstep(soft, -soft, (t - end) * reach) * smoothstep(-0.12, -0.08, t)
  const cloak = laid(vec4(0, 0, 0, 0), vec4(vec2(over * turn - down * 0.25), 1, t), sunny, robe)
  const through = vec3(tint(SUN) * vec3(0.95, 0.13, 0.07) * (0.34 * smoothstep(0.15, 1, t) * (0.65 + 0.35 * turn)))
  const trim = smoothstep(0.009 + soft, 0.009 - soft, abs((end - t) * reach - 0.032))
  c = vec4(vec3(mix(c.rgb, vec3(mix(vec3(cloak.rgb + through), vec3(gold * (0.7 + 0.5 * turn)), trim)), cover)), max(c.a, cover))
  // The near arm keeps the balance.
  const elbow = vec2(chest.x + 0.12, chest.y - 0.02 + 0.08 * fly)
  const hand = vec2(elbow.x + 0.12, elbow.y + 0.035 + 0.07 * fly)
  c = vec4(laid(c, pipe(p, elbow, hand, 0.021, 0.014, soft), sunny, dark))
  c = vec4(laid(c, pipe(p, vec2(chest.x + 0.02, chest.y + 0.05), vec2(mix(elbow, hand, 0.3)), 0.035, 0.036, soft), sunny, robe))
  // The pointed hood with a golden seam, the scarf round the neck, two eyes that glow a little in the dark.
  c = vec4(laid(c, pipe(p, vec2(head.x - 0.15, head.y + 0.065), vec2(head.x - 0.27, head.y + 0.015 + flap), 0.034, 0.004, soft), sunny, robe))
  c = vec4(laid(c, pipe(p, vec2(head.x - 0.012, head.y + 0.016), vec2(head.x - 0.155, head.y + 0.066), 0.086, 0.033, soft), sunny, robe))
  c = vec4(laid(c, pipe(p, head, vec2(head.x - 0.02, head.y - 0.03), 0.08, 0.078, soft), sunny, robe))
  c = vec4(laid(c, pipe(p, vec2(neck.x - 0.05, neck.y + 0.005), vec2(neck.x + 0.055, neck.y - 0.005), 0.042, 0.036, soft), sunny, vec3(tint(SCARF) * 3.6)))
  const face = length(vec2((p.x - head.x - 0.042) / 0.037, (p.y - head.y + 0.008) / 0.05))
  c = vec4(vec3(mix(c.rgb, gold, smoothstep(1.17 + soft * 22, 1.17 - soft * 22, face) * smoothstep(-0.02, 0.05, p.x - head.x + (p.y - head.y) * 0.5))), c.a)
  c = vec4(vec3(mix(c.rgb, vec3(0.006, 0.005, 0.01), smoothstep(1 + soft * 22, 1 - soft * 22, face))), c.a)
  const eyes = min(length(vec2(p.x - head.x - 0.033, (p.y - head.y) * 0.7)), length(vec2(p.x - head.x - 0.061, (p.y - head.y) * 0.7)))
  c = vec4(vec3(c.rgb + tint(GLOW) * (0.6 * smoothstep(0.008 + soft, 0.008 - soft, eyes))), c.a)
  // The board with its tips turned up.
  const lift = from.y - 0.024 - 1.9 * sq(max(abs(from.x) - 0.33, 0))
  return vec4(laid(c, vec4(0.45, lift / 0.016, smoothstep(soft, -soft, max(abs(lift) - 0.016, abs(from.x) - 0.56)), 0), sunny, wood))
}

// A number with so many digits: how far a point lies from its lines. Every digit is one wide and one tall.
const digit = (x: number, y: number, value: number, count: number): number => {
  const col = floor(x)
  if (col < 0 || col >= count || y < -0.2 || y > 1.2) {
    return 1
  }
  const n = mod(floor(value / pow(10, count - 1 - col) + 0.0005), 10)
  return sq(grit.sample(vec2((mod(n, 8) + clamp(fract(x), 0.02, 0.98)) / 8, (step(8, n) + clamp((y - 0.5) / 1.4 + 0.5, 0.01, 0.99)) * 0.375), 0).w)
}

// In front of all else: first the traveller, then 0 the points, the combo, the best and the level, right of the message box,
// 1-8 birds that take off, 9-118 grains from the board, 119-178 grains that fly before the storm.
const hud = shapes({ count: 4, instances: 180, cover: 0.0615, draw: 'strip', into: stage, blend: 'over' }, (v, n) => {
  const i = n - 1
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2) * 2 - 1
  if (i < -0.5) {
    const at = bodyAt(cx * 0.66, cy * 0.62 + 0.55)
    return { at: vec2(spotOf(at.x, at.y) * 2 - 1), a: vec4(cx * 0.66, cy * 0.62 + 0.55, 1 - game.at(vec2(5, 0)).y, smoothstep(0.02, 0.2, game.at(vec2(3, 0)).z)), b: vec4(0.9 / (BODY * zoom() * res.y), 0, 0, 3) }
  }
  if (i < 0.5) {
    const from = composer.z > 0.1 ? composer.z : 0.8
    const tall = min(0.05, (1 - from) * ratio() * 0.24)
    const hx = cx * 2.5
    const hy = cy * 1.6 + 0.4
    return { at: vec2(((from + 1) * 0.5 + hx * tall / ratio()) * 2 - 1, (max((composer.y + composer.w) * 0.5, 0.075) + hy * tall) * 2 - 1), a: vec4(hx, hy, 0.9 / (tall * size.y), 0), b: vec4(0, 0, 0, 0) }
  }
  const me = game.at(vec2(2, 0))
  const e = game.at(vec2(3, 0))
  const r1 = noise(i, 3)
  const r2 = noise(i, 5)
  const r3 = noise(i, 8)
  if (i < 8.5) {
    // Birds that sat in the sand where a perfect slide began. They spread like a fan, so no two take the same way.
    const age = max(e.y - r2 * 0.25, 0)
    const start = 0.28 + (i - 1) * 0.07 + r1 * 0.1
    const at = vec2(spotOf(behind(e.w) + start + e.y * (0.42 + (i - 1) * 0.1), sand(e.w + start) + 0.02 + age * (0.27 + 0.17 * r3)))
    const wide = (0.0085 + 0.005 * r1) * (0.3 + 0.7 * zoom()) * smoothstep(0, 0.25, age)
    const show = step(1.5, e.x) * step(e.x, 2.5) * smoothstep(2.6, 1.8, age)
    return { at: vec2(at.x * 2 - 1 + cx * wide * 2 / ratio(), (at.y + cy * wide) * 2 - 1), a: vec4(cx, cy, sin(time * 11 * (0.8 + r2 * 0.4) + i * 2), wide * res.y), b: vec4(show, sin(time * 11 * (0.8 + r2 * 0.4) + i * 2 - 1.1), 0, 1), hide: show < 0.01 }
  }
  if (i < 118.5) {
    // Every past place throws a few grains.
    const slot = floor((i - 9) / 2)
    const from = game.at(vec2(slot, 1))
    const born = game.at(vec2(slot, 2))
    // Only a part of a second counts here: after hours the clock is too large a number for noise.
    const seed = fract(born.x) * 60
    const q1 = noise(seed, i)
    const q2 = noise(seed + 9, i)
    const age = time - born.x
    const last = 0.3 + 0.4 * noise(seed + 4, i)
    const vx = born.y * (0.75 + 0.35 * q2) - me.z
    const vy = 0.1 + 0.55 * q1 * (0.4 + from.w * 0.6)
    const x = behind(from.x) + (vx + me.z - born.y * 0.1) * age * 0.3 - 0.02
    const y = from.y + vy * age - 1.1 * age * age
    const go = normalize(vec2(vx - 0.2, vy - 2.2 * age))
    const show = from.w * smoothstep(last, last * 0.5, age) * step(sand(x + me.x), y)
    const at = vec2(spotOf(x, y))
    const span = 0.0011 + 0.0022 * q2
    const thin = 0.0007 + 0.0005 * q1
    return { at: vec2((at.x + (go.x * cx * span - go.y * cy * thin) / ratio()) * 2 - 1, (at.y + go.y * cx * span + go.x * cy * thin) * 2 - 1), a: vec4(cx, cy, show * 0.6 * crisp(), 0), b: vec4(0, 0, 0, 2), hide: show < 0.02 }
  }
  // Grains that fly before the storm when it is near.
  const close = smoothstep(1.1, 0.35, game.at(vec2(4, 0)).w)
  const u = fract(r1 + time * (0.22 + 0.2 * r2))
  const at = vec2((front() - 0.05 + u * 0.9) / ratio(), 0.2 + 0.6 * r3 + 0.03 * sin(u * 9 + i))
  const show = close * smoothstep(0, 0.12, u) * smoothstep(1, 0.5, u) * step(i - 119, close * 60)
  return { at: vec2((at.x + cx * (0.006 + 0.01 * r2) / ratio()) * 2 - 1, (at.y + cy * 0.0012 + cx * 0.0012 * cos(u * 9 + i)) * 2 - 1), a: vec4(cx, cy, show * 0.5, 0), b: vec4(0, 0, 0, 2), hide: show < 0.02 }
}, s => {
  const kind = s.b.w
  if (kind > 2.5) {
    const lean = game.at(vec2(5, 0)).x
    const c = traveller(s.a.xy, s.a.z, s.a.w, s.b.x, vec2(cos(lean) * 0.86 + sin(lean) * 0.5, cos(lean) * 0.5 - sin(lean) * 0.86))
    return vec4(c.rgb * c.a, c.a)
  }
  const light = tint(SUN)
  const x = s.a.x
  const y = s.a.y
  if (kind > 1.5) {
    const grain = (1 - x * x) * (1 - y * y) * s.a.z
    return vec4(light * vec3(1, 0.88, 0.75) * grain, grain * 0.4)
  }
  if (kind > 0.5) {
    const solid = bird(x, y, s.a.z, s.b.y, 1 / s.a.w) * s.b.x
    return vec4((tint(SHADE) * 0.4 + light * (0.16 * smoothstep(0, 0.5, y - x * 0.2))) * solid, solid)
  }
  const now = game.at(vec2(0, 0))
  const soft = s.a.z
  const cool = tint(GLOW)
  const big = digit(x / 0.74 + 2, y, now.x, 4)
  const small = digit((x + 1.42) / 0.33, (y + 0.78) / 0.46, now.w, 4) * 0.46
  const level = digit((x - 0.86) / 0.33, (y + 0.78) / 0.46, min(1 + floor(now.x / 50), 99), 2) * 0.46
  const mark = min(stroke(x, y, 0.52, -0.62, 0.64, -0.46), stroke(x, y, 0.64, -0.46, 0.76, -0.62))
  const lit = smoothstep(0.062 + soft, 0.062 - soft, big)
  const thin = smoothstep(0.034 + soft, 0.034 - soft, small)
  const high = smoothstep(0.034 + soft, 0.034 - soft, min(level, mark))
  const bar = smoothstep(soft, -soft, max(abs(y - 1.36) - 0.028, abs(x) - 1.42)) * (0.16 + 0.84 * step(x, now.y * 0.284 - 1.42))
  const halo = exp(-max(big - 0.05, 0) * 15) * 0.3 * (1 + game.at(vec2(1, 0)).w) * smoothstep(-0.2, 0.05, y) * smoothstep(1.2, 0.95, y) * smoothstep(1.48, 1.3, abs(x))
  const plate = smoothstep(1.2, 0.1, length(vec2(x / 2.1, (y - 0.3) / 1.4)))
  const ink = vec3(vec3(mix(vec3(1, 1, 1), cool, 0.12)) * lit * 0.95 + cool * halo + vec3(0.5, 0.56, 0.66) * thin * 0.75 + cool * (high * 0.9 + bar * 0.8))
  const solid = clamp(lit + thin + high + bar, 0, 1)
  return vec4(ink * (0.55 + 0.45 * solid), max(plate * 0.45, solid))
})

// ---------------------------------------------------------------- the picture

// The picture at a quarter of its sharpness, as the light that spreads: bright things in full, a hundredth of the rest,
// so that the picture itself can be worked out again. w: what stands before the sky.
const spark = buffer({ scale: 0.25, float: 16, filter: 'mipmap' }, p => {
  const o = vec2(0.25 / res)
  const sum = vec4((stage.sample(vec2(p.uv - o)) + stage.sample(vec2(p.uv + o)) + stage.sample(vec2(p.uv.x + o.x, p.uv.y - o.y)) + stage.sample(vec2(p.uv.x - o.x, p.uv.y + o.y))) * 0.25)
  const top = max(sum.r, max(sum.g, sum.b))
  return vec4(vec3(sum.rgb * min(1, 0.01 + 1.5 * sq(max(top - 0.55, 0)) / max(top, 0.0001))), sum.a)
})

// The way back.
const plain = (c: vec3): vec3 => {
  const y = max(c.r, max(c.g, max(c.b, 0.000001)))
  return vec3(c * (y > 1.567 ? 1 : y < 0.0055 ? 100 : (0.5467 + sqrt(0.0001 + 6 * (y - 0.0055)) / 3) / y))
}

// Darker under the message box, with round corners.
const boxed = (uv: vec2): number => {
  const q = vec2(max(abs(uv - (composer.xy + composer.zw) * 0.5) * size - (composer.zw - composer.xy) * 0.5 * size + 18, vec2(0, 0)))
  return 1 - 0.6 * clamp((361 - dot(q, q)) / 72, 0, 1)
}

// Light spreads: ever wider and fainter. After a loss the edges turn red. w: how much of the light the window lets through here.
const bloom = buffer({ scale: 0.25, float: 16 }, p => {
  let sum = vec3(0, 0, 0)
  for (let k = 0; k < 6; k++) {
    const w = pow(2, k) / size.y * 3.4
    const o = vec2(w / ratio(), w)
    sum = vec3(sum + (spark.sample(vec2(p.uv + o), k).rgb + spark.sample(vec2(p.uv - o), k).rgb + spark.sample(vec2(p.uv.x + o.x, p.uv.y - o.y), k).rgb + spark.sample(vec2(p.uv.x - o.x, p.uv.y + o.y), k).rgb) / (1.35 + k * 0.35))
  }
  const rim = length(vec2((p.uv - 0.5) * vec2(1, 0.8)))
  const hurt = game.at(vec2(1, 0)).y * 0.25 * smoothstep(0.3, 0.8, rim * 1.2)
  const side = 1 - smoothstep(430, 170, p.uv.x * size.x) * step(900, size.x) * 0.66
  return vec4(vec3(sum * 0.07 + vec3(hurt, hurt * 0.03, hurt * 0.03)), side * (1.12 - rim * rim * 0.9))
})

// The finished picture: soft light over it, then as a film would take it.
const film = (c: vec3, soft: vec4): vec3 => {
  const color = vec3((c + soft.rgb) * soft.a)
  return vec3(clamp(color * (color * 2.51 + 0.03) / (color * (color * 2.43 + 0.59) + 0.14), 0, 1))
}

// ---------------------------------------------------------------- the guard against flashing

// The usual light of every point, as in a long exposure. w: how bright it is now.
const calm: Buffer = buffer({ scale: 0.25, float: 16 }, p => {
  const now = film(plain(spark.sample(p.uv, 0).rgb), bloom.sample(p.uv))
  return vec4(vec3(mix(calm.sample(p.uv).rgb, now, 1 - exp(-dt * 2))), dot(now, vec3(0.32, 0.55, 0.22)))
})

// How often each point swings between light and dark: x its last extreme, y direction and the swings of the last
// three half seconds (one digit each, and a thousand in the odd ones), z whether that is too often. Where a large
// patch does, w says how firmly the picture is held.
const guard: Buffer = buffer({ scale: 0.125, float: 16, filter: 'mipmap' }, p => {
  const old = guard.at(p.cell)
  const v = calm.sample(p.uv).w
  const way = old.y < 0 ? -1 : 1
  const swings = abs(old.x - v) > 0.075 && (old.x - v) * way > 0
  const beat = fract(time * 2)
  const odd = mod(floor(time * 2), 2)
  const kept = floor(max(abs(old.y) - 0.5, 0))
  const all = abs(step(999.5, kept) - odd) > 0.5 ? mod(kept, 100) * 10 : mod(kept, 1000)
  const next = swings && mod(all, 10) < 8.5 ? all + 1 : all
  const count = mod(next, 10) + mod(floor(next / 10), 10) + floor(next / 100) * (1 - beat)
  const far = vec2(48 / size)
  const here = (guard.sample(vec2(p.uv.x - far.x, p.uv.y - far.y), 3).z + guard.sample(vec2(p.uv.x + far.x, p.uv.y - far.y), 3).z + guard.sample(vec2(p.uv.x - far.x, p.uv.y + far.y), 3).z + guard.sample(vec2(p.uv.x + far.x, p.uv.y + far.y), 3).z) * 0.25
  const want = smoothstep(0.15, 0.25, guard.sample(p.uv, 4.5).z) * smoothstep(0, 0.15, here)
  return vec4(swings ? v : way > 0 ? max(old.x, v) : min(old.x, v), (swings ? -way : way) * (1 + next + odd * 1000), smoothstep(6, 7, count), mix(old.w, want, 1 - exp(-dt * (want > old.w ? 60 : 3.5))))
})

export default shader({
  fps: 60,
  passes: [game, mist, wall, grit, clouds, ruins, giants, rocks, rays, heaven, stage, horizon, far, life, land, gale, storm, cloth, hud, spark, bloom, calm, guard, picture(p => {
    const light = film(stage.sample(p.uv).rgb, vec4(bloom.sample(p.uv) * vec4(1, 1, 1, boxed(p.uv))))
    // Where a large patch flashes too often, every point keeps near its usual light for a moment. What stands still does not change.
    const usual = calm.sample(p.uv).rgb
    const far = vec3(abs(light - usual) * vec3(25, 50, 18.18) * guard.sample(p.uv).w)
    const c = vec3(pow(vec3(mix(usual, light, 1 / max(1, max(far.x, max(far.y, far.z))))), vec3(0.4545, 0.4545, 0.4545)))
    // A little grain, against bands.
    return vec4(vec3(c + (fract(52.9829 * fract(p.pixel.x * 0.06711 + p.pixel.y * 0.00584)) - 0.5) * 0.008), 1)
  })],
})

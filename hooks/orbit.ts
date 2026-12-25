import { type Buffer, abs, atan, buffer, clamp, composer, cos, dot, dt, dx, dy, exp, floor, fract, length, log, max, min, mix, mod, normalize, picture, pointers, pow, res, shader, shapes, sign, sin, size, smoothstep, sqrt, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Orbit: circle a world, let go at the right moment, and leap to the next one.
const TAU = 6.2831853

// Where the star stands: far away, up on the left, a little on our side.
const SUN = vec3(-0.78, 0.5, 0.376)

const sq = (x: number): number => {
  return x * x
}

const ratio = (): number => {
  return size.x / size.y
}

const noise = (a: number, b: number): number => {
  return fract(sin(a * 127.1 + b * 311.7) * 43758.5453)
}

// How hard it has become: 0 at the start, towards 1 as the score grows.
const hard = (): number => {
  const points = game.at(vec2(0, 0)).x
  return points / (points + 260)
}

// Every 50 points a new sky: gold and rust, blue and cyan, crimson and ember, emerald and teal, violet and magenta. The sixth colour is the first again.
const blend = (a: vec3, b: vec3, c: vec3, d: vec3, e: vec3): vec3 => {
  const n = mod(game.at(vec2(1, 0)).x, 5)
  const ink = [a, b, c, d, e, a]
  return vec3(mix(ink[floor(n)]!, ink[floor(n) + 1]!, smoothstep(0, 1, fract(n))))
}

// The six colours of the hour, mixed once a frame.
const mixed = (k: number): vec3 => {
  if (k < 0.5) {
    return blend(vec3(1, 0.62, 0.27), vec3(0.42, 0.68, 1), vec3(1, 0.36, 0.16), vec3(0.5, 0.95, 0.66), vec3(0.86, 0.55, 1))
  }
  if (k < 1.5) {
    return blend(vec3(1, 0.84, 0.6), vec3(0.62, 0.86, 1), vec3(1, 0.7, 0.55), vec3(0.6, 0.95, 0.82), vec3(0.88, 0.78, 1))
  }
  if (k < 2.5) {
    return blend(vec3(0.0062, 0.0042, 0.0026), vec3(0.0018, 0.0036, 0.0095), vec3(0.0072, 0.0022, 0.0024), vec3(0.0012, 0.0062, 0.0052), vec3(0.0042, 0.0022, 0.0092))
  }
  if (k < 3.5) {
    return blend(vec3(0.5, 0.17, 0.035), vec3(0.018, 0.085, 0.5), vec3(0.4, 0.012, 0.03), vec3(0.008, 0.2, 0.13), vec3(0.15, 0.035, 0.45))
  }
  if (k < 4.5) {
    return blend(vec3(1, 0.62, 0.2), vec3(0.1, 0.62, 0.95), vec3(1, 0.25, 0.05), vec3(0.16, 0.8, 0.5), vec3(0.85, 0.16, 0.62))
  }
  return blend(vec3(1.08, 0.98, 0.83), vec3(0.88, 0.99, 1.14), vec3(1.14, 0.92, 0.8), vec3(0.97, 1.03, 0.94), vec3(1.03, 0.96, 1.09))
}

// Sparks and engine light.
const hot = (): vec3 => {
  return vec3(sight.at(vec2(18, 0)).rgb)
}

// Lines and numbers.
const cold = (): vec3 => {
  return vec3(sight.at(vec2(19, 0)).rgb)
}

// The dark between the stars.
const deep = (): vec3 => {
  return vec3(sight.at(vec2(20, 0)).rgb)
}

// The two colours of the great cloud.
const mist = (): vec3 => {
  return vec3(sight.at(vec2(21, 0)).rgb)
}

const fire = (): vec3 => {
  return vec3(sight.at(vec2(22, 0)).rgb)
}

// The colour of the near star's light.
const day = (): vec3 => {
  return vec3(sight.at(vec2(23, 0)).rgb)
}

// ---------------------------------------------------------------- the rules

// Ten kinds: 0 seas and land, 1 a pale giant with great rings, 2 fire, 3 ice, 4 a stirred giant, 5 rust, 6 living light, 7 a blue giant, 8 a veil of clouds, 9 bare rock.
const ringOf = (kind: number): number => {
  const row = [-1, 0, -1, -1, -1, -1, -1, 1, -1, 2]
  return row[kind]!
}

// Lengths are measured with the ruler of the world you circle: 1 is a window's height (less in narrow windows). The next world is farther away, so its own ruler is shorter.
const SMALL = 0.66
const GAP = 0.055
const SPEED = 0.86
const GLIDE = 0.25

const ruler = (): number => {
  return clamp(0.3 + 0.5 * ratio(), 0.5, 1)
}

const openness = (): number => {
  return clamp((ratio() - 0.7) / 0.8, 0, 1)
}

// Where the world you circle rests in the window: left of the middle, but with its whole orbit in sight.
const home = (): vec2 => {
  return vec2(max((composer.z > 0.1 ? (composer.x + composer.z) * 0.5 : 0.56) - 0.1 - 0.095 * openness(), 0.02 + 0.36 * ruler() / ratio()), 0.375)
}

// From world n to the next one.
const leap = (n: number): vec2 => {
  const h = home()
  return vec2((0.73 + 0.12 * openness() - h.x) * ratio() / ruler() + (noise(n, 3) - 0.5) * 0.06, (0.72 - h.y) / ruler() + (noise(n, 4) - 0.5) * 0.13)
}

// Radius and reach of world n. Later worlds are smaller and harder to catch.
const girth = (n: number): number => {
  return 0.24 + 0.035 * noise(n, 5) - min(n, 120) * 0.0006
}

const reach = (n: number): number => {
  return girth(n) + 0.105 - min(n, 80) * 0.0006
}

// How world n is rolled in the window: its bands and rings lie along the journey, so they glide by and make a strong diagonal.
const rollOf = (n: number): number => {
  const from = leap(n - 1)
  const to = leap(n)
  return (noise(n, 22) - 0.5) * 0.08 - atan(from.y + to.y, from.x + to.x)
}

// How far one of its poles leans to us; more with rings, so that they open.
const tipOf = (n: number): number => {
  return (ringOf(max(mod(n, 10), 0)) < -0.5 ? 0.12 + noise(n, 21) * 0.2 : 0.22 + noise(n, 21) * 0.19) * (noise(n, 23) < 0.35 ? -1 : 1)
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

const watched = (): number => {
  let on = 0
  for (const q of pointers) {
    if (q.gone <= 0) {
      on = 1
    }
  }
  return on
}

// Row 0: 0 points, combo, combo time, best. 1 light, hurt, glow, joy. 2 the craft: place xy, angle, 1 in flight.
//        3 speed xy (on an orbit: outward and turning), world, way round. 4 what happened last, how long ago, waiting or flying time, width of the orbit (in flight: how far the shot is off, 1 is just within reach).
//        5 the view: shift xy, zoom (as a logarithm), how well the craft is seen. 6 speed of the view. 7 the whole journey xy, how well the world you left is still seen (it dissolves with the next leap). 8 how far three worlds have rolled.
// Row 1: where the craft was in the last 64 frames.
// Events: 1 caught, 2 caught well, 3 lost, 4 waited too long.
const flight = (cell: number): vec4 => {
  const me = game.at(vec2(2, 0))
  const go = game.at(vec2(3, 0))
  const e = game.at(vec2(4, 0))
  const eye = game.at(vec2(5, 0))
  const drift = game.at(vec2(6, 0))
  const trip = game.at(vec2(7, 0))
  const n = go.z
  if (go.w * go.w < 0.5) {
    return cell < 2.5 ? vec4(0.3, 0, 0, 0) : cell < 3.5 ? vec4(0, 0, 0, 1) : cell < 4.5 ? vec4(0, 9, 0, 0.36) : cell < 5.5 ? vec4(0, 0, 0.05, 0) : vec4(0, 0, 0, 0)
  }
  const lap = 2.1 + hard() * 2.4
  const limit = 9 - hard() * 5.5
  const w = leap(n)
  let at = vec2(me.xy)
  let move = vec2(go.xy)
  let angle = me.z
  let flying = me.w
  let world = n
  let circling = go.w
  let event = e.x
  let age = min(e.y + max(dt, 0.001), 9)
  let wait = e.z + dt
  let wide = e.w
  let shift = vec2(eye.xy)
  let zoom = eye.z
  let pan = vec3(drift.xyz)
  let shown = eye.w
  let gone = vec2(trip.xy)
  let last = trip.z
  if (flying < 0.5) {
    // On an orbit: the width settles softly, the turning speeds up to its pace.
    const goal = girth(n) + GAP
    const k = move.x + 8 * (wide - goal)
    const f = exp(-8 * dt)
    wide = goal + (wide - goal + k * dt) * f
    move = vec2((move.x - 8 * k * dt) * f, mix(move.y, circling * lap, 1 - exp(-dt * 4)))
    angle = mod(angle + move.y * dt, TAU)
    at = vec2(cos(angle) * wide, sin(angle) * wide)
    shown = mix(shown, 1, 1 - exp(-dt * 3))
    const to = vec2(w - at)
    const along = vec2(-sin(angle) * circling, cos(angle) * circling)
    const off = abs(to.x * along.y - to.y * along.x)
    const ready = step(off, reach(n + 1) * SMALL * 0.35) * step(0, dot(to, along)) * step(min(2.4, limit * 0.4), wait) * step(length(shift), 0.3 + 0.2 * hard())
    if (max(clicked(), step(watched(), 0.5) * ready) > 0.5 && wait > 0.12) {
      flying = 1
      wait = 0
      wide = off / (reach(n + 1) * SMALL)
      move = vec2(along * SPEED)
    } else if (wait > limit) {
      event = 4
      age = 0
      wait = 0
    }
  } else {
    // In flight. A good shot is led into the orbit of the next world so that it meets it at a tangent; a poor one feels only a gentle pull.
    at = vec2(at + move * dt)
    last = max(last - dt * 1.7, 0)
    const to = vec2(w - at)
    const far = length(to)
    const speed = max(length(move), 0.01)
    const u = vec2(move / speed)
    const sense = to.x * u.y - to.y * u.x > 0 ? -1 : 1
    if (wide < 1) {
      const aim = vec2(to + vec2(u.y, -u.x) * (sense * (girth(n + 1) + GAP) * SMALL))
      const led = vec2(mix(u, vec2(aim / max(length(aim), 0.001)), 1 - exp(-dt * 5)))
      move = vec2(led / length(led) * speed)
    } else {
      move = vec2(move + to * dt * 0.5)
    }
    shown = shown * exp(-dt * 5 * step(1.05, wait))
    if (far < reach(n + 1) * SMALL) {
      const q = vec2(to / -SMALL)
      const swift = vec2(move / SMALL)
      const r = far / SMALL
      const scale = exp(zoom)
      event = wide < 0.55 ? 2 : 1
      age = 0
      wait = 0
      flying = 0
      world = mod(n + 1, 900)
      wide = r
      angle = atan(q.y, q.x)
      circling = q.x * swift.y - q.y * swift.x > 0 ? 1 : -1
      move = vec2(dot(q, swift) / r, (q.x * swift.y - q.y * swift.x) / (r * r))
      at = vec2(q)
      shift = vec2(shift + w * scale)
      pan = vec3(pan.xy + w * scale * pan.z, pan.z)
      zoom = zoom + log(SMALL)
      gone = vec2(gone + w)
      last = 1
    } else if (wait > 1.6) {
      event = 3
      age = 0
      wait = 0
      flying = 0
      angle = angle + circling * 1.2
      wide = girth(n) + GAP * 2.4
      move = vec2(0, circling * lap * 0.4)
      shown = 0
    }
  }
  // The view follows like a heavy camera on rails: it gathers way with the craft, glides evenly and settles softly. After a poor shot it waits to see.
  const ahead = flying * smoothstep(0.1, 0.4, wait) * (wide < 1 ? 1 : 0.25)
  const left = vec3(vec3(shift, zoom) + vec3(w / SMALL, log(SMALL)) * ahead)
  const rest = max(length(left.xy), 0.0001)
  // Seas and clouds are the richest sight of all, so they come and go more slowly.
  const next = mod(world + flying, 10)
  const even = (GLIDE + 0.03 * hard()) * (next < 0.5 ? 0.6 : next < 1.5 ? 0.82 : 1)
  const pace = min(rest * 1.8, even * length(w) * (1 + 2 * smoothstep(1.4, 2.6, rest / length(w))))
  pan = vec3(mix(pan, vec3(left * (-pace / rest)), 1 - exp(-dt * 4)))
  const view = vec3(vec3(shift, zoom) + pan * dt)
  return cell < 2.5 ? vec4(at, angle, flying) : cell < 3.5 ? vec4(move, world, circling) : cell < 4.5 ? vec4(event, age, wait, wide) : cell < 5.5 ? vec4(view, shown) : cell < 6.5 ? vec4(pan, 0) : vec4(gone, last, 0)
}

// The places in the row of three worlds: yours, the next, and the one you left; once that one is out of sight, the one after the next.
const role = (i: number): number => {
  const n = game.at(vec2(3, 0)).z
  const j = mod(i - n, 3)
  if (j < 1.5) {
    return j
  }
  const old = slot(-1)
  const at = seen(old.x, old.y)
  const big = girth(n - 1) * old.z * exp(game.at(vec2(5, 0)).z) * ruler() * (ringOf(max(mod(n - 1, 10), 0)) < -0.5 ? 1.1 : 2.4)
  return n < 0.5 || game.at(vec2(7, 0)).z <= 0 || at.x * ratio() + big < 0 || at.y + big < 0 ? 2 : -1
}

// While the view glides, every world rolls like a ball on a table, only a little faster: so all over the disc its ground nearly stands still in the window, and the eye can follow it.
const rolling = (): vec4 => {
  const spin = game.at(vec2(8, 0))
  const drift = game.at(vec2(6, 0))
  const scale = exp(game.at(vec2(5, 0)).z)
  let turn = vec3(0, 0, 0)
  for (let i = 0; i < 3; i++) {
    const j = role(i)
    const n = game.at(vec2(3, 0)).z + j
    const at = slot(j)
    const run = vec2(at.xy * (scale * drift.z) + drift.xy)
    const roll = rollOf(n)
    const pace = 1.25 * (run.x * cos(roll) - run.y * sin(roll)) / (girth(n) * at.z * scale * cos(tipOf(n)) * 3.14159265)
    turn = vec3(turn + vec3(i < 0.5 ? pace : 0, i > 0.5 && i < 1.5 ? pace : 0, i > 1.5 ? pace : 0))
  }
  return vec4(fract(vec3(spin.xyz + turn * dt)), 0)
}

const wake = (cell: number): vec4 => {
  const me = game.at(vec2(2, 0))
  const e = game.at(vec2(4, 0))
  if (cell < 0.5) {
    return vec4(me.xy, game.at(vec2(5, 0)).w, me.w)
  }
  const old = game.at(vec2(cell - 1, 1))
  if (e.y <= 0) {
    // A new world: from now on its ruler counts.
    return e.x < 2.5 ? vec4((old.xy - leap(game.at(vec2(3, 0)).z - 1)) / SMALL, old.zw) : vec4(old.xy, e.x < 3.5 ? 0 : old.z, old.w)
  }
  return old
}

const game: Buffer = buffer({ size: [64, 2], float: 32, filter: 'nearest' }, p => {
  if (p.cell.y > 0.5) {
    return wake(p.cell.x)
  }
  if (p.cell.x > 7.5) {
    return p.cell.x < 8.5 ? rolling() : vec4(0, 0, 0, 0)
  }
  if (p.cell.x > 1.5) {
    return flight(p.cell.x)
  }
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  const e = game.at(vec2(4, 0))
  let points = now.x
  let combo = now.y
  let hurt = 0
  let joy = 0
  let glow = 0
  if (e.y <= 0) {
    if (e.x > 2.5) {
      points = max(points - 10, 0)
      combo = 0
      hurt = 1
    } else {
      combo = e.x > 1.5 ? min(combo + 1, 10) : max(combo - 1, 0)
      points += 2 + e.x + floor(combo / 2)
      joy = 1
      glow = e.x > 1.5 ? 1 : 0
    }
  }
  if (p.cell.x < 0.5) {
    return vec4(min(points, 9999), combo, 0, max(now.w, min(points, 9999)))
  }
  const goal = floor(points / 50)
  return vec4(abs(goal - mood.x) > 1.6 ? goal : mix(mood.x, goal, 1 - exp(-dt * 0.7)), max(hurt, mood.y * exp(-dt * 2.2)), max(glow, mood.z * exp(-dt * 1.1)), max(joy, mood.w * exp(-dt * 4)))
})

// From the ruler of the world you circle to the window (0 to 1).
const seen = (x: number, y: number): vec2 => {
  const eye = game.at(vec2(5, 0))
  const h = home()
  const k = ruler()
  return vec2(h.x + (x * exp(eye.z) + eye.x) * k / ratio(), h.y + (y * exp(eye.z) + eye.y) * k)
}

// Place xy and scale z of a world: -1 the one you left, 0 the one you circle, 1 and 2 the next ones.
const slot = (k: number): vec3 => {
  const n = game.at(vec2(3, 0)).z
  if (k < -0.5) {
    return vec3(leap(n - 1) / -SMALL, 1 / SMALL)
  }
  if (k < 0.5) {
    return vec3(0, 0, 1)
  }
  return k < 1.5 ? vec3(leap(n), SMALL) : vec3(leap(n) + leap(n + 1) * SMALL, SMALL * SMALL)
}

// ---------------------------------------------------------------- chance

// A table of chance. Every cell holds two numbers (y and w) and the same two of the slice above it (x and z), so four cells make noise in space.
const grit = buffer({ size: [257, 257], once: true, filter: 'nearest' }, p => {
  const x = mod(p.cell.x, 256)
  const y = mod(p.cell.y, 256)
  const u = mod(p.cell.x + 37, 256)
  const v = mod(p.cell.y + 17, 256)
  return vec4(noise(u, v), noise(x, y), noise(u + 300, v), noise(x + 300, y))
})

const gritAt = (i: vec3): vec2 => {
  return vec2(fract(vec2(i.x + i.z * 37, i.y + i.z * 17) / 256) * 256)
}

// Two kinds of soft noise in space at once.
const lumps = (q: vec3): vec2 => {
  const i = vec3(floor(q))
  const f = vec3(q - i)
  const u = vec3(f * f * f * (f * (f * 6 - 15) + 10))
  const c = gritAt(i)
  const low = vec4(mix(grit.at(c), grit.at(vec2(c.x + 1, c.y)), u.x))
  const high = vec4(mix(grit.at(vec2(c.x, c.y + 1)), grit.at(vec2(c.x + 1, c.y + 1)), u.x))
  const m = vec4(mix(low, high, u.y))
  return vec2(mix(m.yw, m.xz, u.z))
}

// The same noise with its slope: slope xyz, value w.
const rise = (q: vec3): vec4 => {
  const i = vec3(floor(q))
  const f = vec3(q - i)
  const u = vec3(f * f * f * (f * (f * 6 - 15) + 10))
  const d = vec3(f * f * (f * (f - 2) + 1) * 30)
  const c = gritAt(i)
  const a = grit.at(c).yx
  const b = grit.at(vec2(c.x + 1, c.y)).yx
  const e = grit.at(vec2(c.x, c.y + 1)).yx
  const g = grit.at(vec2(c.x + 1, c.y + 1)).yx
  const x0 = vec2(mix(a, b, u.x))
  const x1 = vec2(mix(e, g, u.x))
  const y0 = vec2(mix(x0, x1, u.y))
  const across = vec2(mix(vec2(b - a), vec2(g - e), u.y))
  const upward = vec2(x1 - x0)
  return vec4(mix(across.x, across.y, u.z) * d.x, mix(upward.x, upward.y, u.z) * d.y, (y0.y - y0.x) * d.z, mix(y0.x, y0.y, u.z))
}

// Turned and twice as fine: the step from one octave to the next.
const finer = (q: vec3): vec3 => {
  return vec3(q.y * 1.62 + q.z * 1.22, q.x * -1.62 + q.y * 0.73 - q.z * 0.97, q.x * -1.22 - q.y * 0.97 + q.z * 1.3)
}

// Many octaves of the soft noise, 0 to 1.
const cloudy = (from: vec3, turns: number): vec2 => {
  let q = vec3(from)
  let sum = vec2(0, 0)
  let a = 0.5
  for (let i = 0; i < turns; i++) {
    sum = vec2(sum + lumps(q) * a)
    a = a * 0.5
    q = vec3(finer(q) + 7.3)
  }
  return vec2(sum / (1 - a * 2))
}

// Worn land: fine detail lies on the crests and leaves the slopes smooth, as water and wind do. Height x, and how it climbs to the east and to the north.
const crust = (from: vec3, east: vec3, north: vec3, turns: number, wear: number): vec3 => {
  let q = vec3(from)
  let e = vec3(east)
  let n = vec3(north)
  let sum = vec3(0, 0, 0)
  let a = 0.5
  let slope = vec3(0, 0, 0)
  for (let i = 0; i < turns; i++) {
    const g = rise(q)
    slope = vec3(slope + g.xyz)
    sum = vec3(sum + vec3(g.w, dot(g.xyz, e), dot(g.xyz, n)) * (a / (1 + dot(slope, slope) * wear)))
    a = a * 0.5
    q = vec3(finer(q) + 7.3)
    e = finer(e)
    n = finer(n)
  }
  return sum
}

// Noise along a line.
const strand = (x: number, row: number): number => {
  const i = floor(x)
  const f = x - i
  const at = mod(i, 256)
  return mix(grit.at(vec2(at, row)).y, grit.at(vec2(at + 1, row)).y, f * f * (3 - 2 * f))
}

// ---------------------------------------------------------------- the skins of the worlds

// Every skin repeats after half a turn, so a map holds half a ball. This point lies on a spindle with the same measures as the ball, so nothing is stretched.
const spindle = (lon: number, lat: number): vec3 => {
  return vec3(cos(lon * 2) * cos(lat) * 0.5, sin(lon * 2) * cos(lat) * 0.5, lat * 0.9346 + 0.0332 * sin(lat * 2))
}

const eastward = (lon: number): vec3 => {
  return vec3(-sin(lon * 2), cos(lon * 2), 0)
}

const northward = (lon: number, lat: number): vec3 => {
  return vec3(sin(lat) * cos(lon * 2) * -0.5, sin(lat) * sin(lon * 2) * -0.5, sqrt(1 - 0.25 * sin(lat) * sin(lat)))
}

// From one longitude to another, the short way.
const around = (from: number, to: number): number => {
  return fract((to - from) / 3.14159265 + 0.5) * 3.14159265 - 1.5707963
}

// A step up from 0 to 1 over a width: how high x, how steep y.
const climb = (x: number, wide: number): vec2 => {
  const t = clamp(x / wide, 0, 1)
  return vec2(t * t * (3 - 2 * t), 6 * t * (1 - t) / wide)
}

// Craters: bowls with raised rims, at most one in each cell of space. The answer is a height and its climb to the east and to the north; the ball has radius 1.
const pits = (q: vec3, east: vec3, north: vec3, fine: number, seed: number, chance: number): vec3 => {
  const g = vec3(q * fine + seed)
  const base = vec3(floor(g - 0.5))
  let sum = vec3(0, 0, 0)
  for (let i = 0; i < 8; i++) {
    const c = vec3(base + vec3(mod(i, 2), mod(floor(i / 2), 2), floor(i / 4)))
    const h = grit.at(gritAt(c))
    if (fract(h.x * 7.3 + h.y * 3.9) < chance) {
      const wide = 0.12 + 0.32 * h.z * h.z
      const to = vec3(g - c - 0.5 - (h.xyw - 0.5) * 0.5)
      const d = max(length(to) / wide, 0.001)
      if (d < 1.7) {
        const worn = 0.3 + 0.7 * fract(h.w * 9.7)
        const steep = d < 1 ? 60 : 14
        const rim = exp((d - 1) * (d - 1) * -steep) * 0.075
        const bowl = climb(0.98 - d, 0.6)
        const lean = (0.17 * bowl.y - rim * 2 * steep * (d - 1)) * worn / (d * wide)
        sum = vec3(sum + vec3((rim - bowl.x * 0.17) * wide * worn / fine, dot(to, east) * lean, dot(to, north) * lean))
      }
    }
  }
  return sum
}

// Broken plates: how far the nearest crack is, in cells (x), a number for the plate (y), and how that distance grows to the east and to the north.
const plates = (q: vec3, east: vec3, north: vec3): vec4 => {
  const i = vec3(floor(q))
  const f = vec3(q - i)
  let one = 9
  let two = 9
  let who = 0
  let near = vec3(0, 0, 1)
  let next = vec3(0, 0, 1)
  for (let k = 0; k < 27; k++) {
    const c = vec3(mod(k, 3) - 1, mod(floor(k / 3), 3) - 1, floor(k / 9) - 1)
    const h = grit.at(gritAt(vec3(i + c)))
    const d = vec3(c + 0.5 + (h.xyw - 0.5) * 0.85 - f)
    const m = dot(d, d)
    if (m < one) {
      two = one
      next = vec3(near)
      one = m
      near = vec3(d)
      who = h.z
    } else if (m < two) {
      two = m
      next = vec3(d)
    }
  }
  const lean = vec3(near / max(sqrt(one), 0.001) - next / max(sqrt(two), 0.001))
  return vec4(sqrt(two) - sqrt(one), who, dot(lean, east), dot(lean, north))
}

// A map stores for every spot: tone, mask, and the lean of the ground to the east and to the north. What tone and mask mean depends on the world.
const packed = (tone: number, mask: number, slope: vec2): vec4 => {
  return vec4(clamp(tone, 0, 1), clamp(mask, 0, 1), vec2(slope / sqrt(1 + dot(slope, slope)) * -0.5 + 0.5))
}

// Seas and land. Tone up to 0.5 is water, above it land; the mask is drought up to 0.5, ice above.
const earthly = (q: vec3, e: vec3, n: vec3, lat: number): vec4 => {
  const w = cloudy(vec3(q * 1.9 + 3), 6)
  // Broad continents, with bays and capes along their coasts.
  const land = cloudy(vec3(q * 1.45 + vec3(w.x, w.y, w.x - w.y) * 0.8), 10).x - 0.51 + (cloudy(vec3(q * 13 + 41), 6).x - 0.5) * 0.07
  const wild = smoothstep(0.45, 0.62, cloudy(vec3(q * 2.3 + 20), 4).y)
  const range = crust(vec3(q * 3.4 + 9), vec3(e * 3.4), vec3(n * 3.4), 9, 0.4)
  const damp = cloudy(vec3(q * 3.1 + 31), 7).x - 0.5
  const dry = smoothstep(0.32, 0.8, exp(-sq((abs(lat) - 0.42) * 3.6)) * 0.62 + damp * 2) * 0.47
  const inland = smoothstep(-0.005, 0.06, land)
  const frost = smoothstep(1.08, 1.15, abs(lat) + damp * 0.7 + range.x * 0.16 * inland)
  const high = (0.02 + wild * 0.06) * inland * (1 - 0.6 * frost)
  return packed(land < 0 ? 0.47 * exp(land * 15) : 0.52 + 0.46 * clamp((land * 0.8 + range.x * wild * 1.3) * smoothstep(0, 0.03, land), 0, 1), mix(dry, 1, frost), vec2(range.yz * high))
}

// A desert: craters of every size, a great canyon, a shield volcano, dunes, frost at the poles.
const rusty = (q: vec3, e: vec3, n: vec3, lon: number, lat: number): vec4 => {
  const w = cloudy(vec3(q * 2.1 + 5), 7)
  const rough = crust(vec3(q * 2.8 + 4), vec3(e * 2.8), vec3(n * 2.8), 9, 0.7)
  const old = smoothstep(0.42, 0.58, cloudy(vec3(q * 1.2 + 14), 4).x)
  const holes = vec3(pits(q, e, n, 3.1, 2.7, 0.25 + 0.4 * old) + pits(q, e, n, 6.7, 9.1, 0.15 + 0.5 * old) + pits(q, e, n, 14, 4.3, 0.12 + 0.5 * old) + pits(q, e, n, 31, 1.9, 0.08 + 0.5 * old) + pits(q, e, n, 66, 6.1, 0.4 * old))
  // The canyon runs along a wavy line and frays at its edges.
  const line = lat + 0.12 - 0.09 * sin(lon * 3.1) + (w.x - 0.5) * 0.36
  const stretch = 1 - sq(around(1.45, lon) / 0.76)
  const cut = climb(0.05 * max(stretch, 0) - abs(line), 0.026)
  // The volcano: a wide shield, a cliff around its foot, a hollow at the top.
  const vx = around(2.62, lon) * cos(lat)
  const vy = lat - 0.36
  const far = max(length(vec2(vx, vy)) * (1 + (w.x - 0.5) * 0.9 + (rough.x - 0.35) * 0.5), 0.001)
  const foot = climb(0.205 - far, 0.012)
  const top = climb(0.03 - far, 0.008)
  const cone = -0.13 * smoothstep(0.21, 0.17, far) - foot.y * 0.0025 + top.y * 0.007
  const sand = smoothstep(0.52, 0.6, w.y) * (1 - old * 0.7)
  const phase = dot(q, vec3(210, 330, 260)) + w.x * 60 + w.y * 40
  const ripple = cos(phase) * sand * smoothstep(1.2, 0.9, abs(lat)) * 0.00016
  const cap = abs(lat) + (w.x - 0.5) * 0.3 + (rough.x - 0.35) * 0.35
  const frost = smoothstep(1.24, 1.28, cap)
  const slope = vec2(rough.yz * (0.05 - sand * 0.025) + holes.yz * 1.2 + vec2(vx, vy) / far * cone + vec2(dot(vec3(210, 330, 260), e), dot(vec3(210, 330, 260), n)) * ripple + vec2(0, sign(line) * cut.y * 0.012))
  return packed(0.56 + (w.x - 0.5) * 2.5 + (w.y - 0.5) * 0.7 - cut.x * 0.25 + foot.x * (0.2 - far) * 0.9 + holes.x * 9, max(frost, sand * 0.25), slope)
}

// Bare rock under an old rain of stones: seas of dark lava, a few young craters with bright rays.
const barren = (q: vec3, e: vec3, n: vec3, lon: number, lat: number): vec4 => {
  const w = cloudy(vec3(q * 1.5 + 25), 8)
  const sea = smoothstep(0.52, 0.57, w.x)
  const many = 0.75 - sea * 0.5
  const holes = vec3(pits(q, e, n, 2.2, 5.7, many) + pits(q, e, n, 4.6, 3.1, many) + pits(q, e, n, 9.7, 8.3, many) + pits(q, e, n, 21, 1.3, many) + pits(q, e, n, 45, 7.7, many) + pits(q, e, n, 96, 2.9, many))
  const rough = crust(vec3(q * 5 + 2), vec3(e * 5), vec3(n * 5), 8, 0.4)
  const dirt = cloudy(vec3(q * 17 + 9), 5)
  let rays = 0
  let slope = vec2(rough.yz * (0.03 - 0.018 * sea) + holes.yz * 1.3)
  for (let i = 0; i < 4; i++) {
    const h = grit.at(vec2(i * 3 + 5, 40))
    const x = around(h.x * 3.14159, lon) * cos(lat)
    const y = lat - (h.y - 0.5) * 2
    const wide = 0.022 + 0.04 * h.w * h.w
    const far = max(length(vec2(x, y)) / wide, 0.01)
    const a = atan(y, x) + (dirt.x - 0.5) * 0.5
    const streak = strand(a * 5 + 90, 50 + i) * 0.6 + strand(a * 17 + 90, 60 + i) * 0.4 + (dirt.y - 0.5) * 0.9
    rays = max(rays, smoothstep(0.42, 0.8, streak + exp(-far * 0.5)) * exp(-far * 0.13) * smoothstep(0.5, 1, far))
    if (far < 2.4) {
      const bowl = climb(1 - far, 0.6)
      const rim = exp(sq(far - 1) * (far < 1 ? -60 : -8)) * 0.12
      slope = vec2(slope * smoothstep(0.7, 1.6, far) + vec2(x, y) / (far * wide) * (0.36 * bowl.y - rim * (far < 1 ? 120 : 16) * (far - 1)))
    }
  }
  return packed(0.6 - sea * 0.4 + (w.y - 0.5) * 0.7 + (dirt.x - 0.5) * 0.35 + holes.x * 14, rays, slope)
}

// Black rock over a sea of fire. The mask is heat.
const burning = (q: vec3, e: vec3, n: vec3): vec4 => {
  const w = cloudy(vec3(q * 3 + 1), 7)
  const at = vec3(q + vec3(w.x - 0.5, w.y - 0.5, w.x - w.y) * 0.26)
  const big = plates(vec3(at * 2.5), vec3(e * 2.5), vec3(n * 2.5))
  const small = plates(vec3(at * 9 + 4), vec3(e * 9), vec3(n * 9))
  const tiny = plates(vec3(at * 24 + 8), vec3(e * 24), vec3(n * 24))
  const rough = crust(vec3(q * 4.4 + 12), vec3(e * 4.4), vec3(n * 4.4), 9, 0.4)
  const live = smoothstep(0.42, 0.62, cloudy(vec3(q * 1.7 + 41), 5).x)
  const trunk = exp(big.x * -46) * (0.35 + 0.65 * live)
  const side = exp(small.x * -30) * (0.16 + 0.22 * live)
  const web = exp(tiny.x * -16) * smoothstep(0.5, 1, live) * smoothstep(0.2, 0.03, big.x) * 0.45
  const lake = smoothstep(0.88, 0.9, small.y) * live * smoothstep(0.08, 0.2, small.x)
  const heat = max(max(trunk, side), web) + lake * (0.35 + 0.5 * exp(tiny.x * -9))
  const one = climb(big.x, 0.2)
  const two = climb(small.x, 0.2)
  const slope = vec2(rough.yz * 0.06 + big.zw * one.y * 0.012 + small.zw * two.y * 0.006 + tiny.zw * climb(tiny.x, 0.3).y * 0.0012)
  return packed(rough.x * 0.9 + (w.y - 0.5) * 1.5 + (big.y - 0.5) * 0.3 - heat * 0.3 + 0.1, heat, slope)
}

// A dark world: black seas and jungle, with living light along the shores and in threads over the land. The mask is that light.
const alive = (q: vec3, e: vec3, n: vec3): vec4 => {
  const w = cloudy(vec3(q * 2.2 + 50), 6)
  const bend = vec3(vec3(w.x - 0.5, w.y - 0.5, w.x - w.y) * 0.34)
  const land = cloudy(vec3((q + bend) * 1.6 + 8), 10).x - 0.5
  const rough = crust(vec3(q * 4 + 22), vec3(e * 4), vec3(n * 4), 9, 0.4)
  const far = plates(vec3((q + bend) * 8), vec3(e * 8), vec3(n * 8))
  const near = plates(vec3((q + bend) * 22 + 5), vec3(e * 22), vec3(n * 22))
  const rich = smoothstep(0.42, 0.62, cloudy(vec3(q * 2.7 + 77), 5).x)
  const spores = smoothstep(0.7, 0.8, cloudy(vec3(q * 60), 2).x)
  const whirl = 1 - abs(cloudy(vec3((q + bend * 1.6) * vec3(5, 5, 9) + 30), 7).y * 2 - 1)
  const inland = smoothstep(0, 0.03, land)
  const threads = (exp(far.x * -30) * 0.7 + exp(near.x * -18) * 0.6 * rich + spores * rich * 0.8) * (0.2 + 0.8 * rich) * inland
  const shore = exp(abs(land) * -60) * (0.25 + rich * 0.6)
  const plankton = smoothstep(0.86, 1, whirl) * smoothstep(-0.2, -0.03, land) * (1 - inland) * 0.7
  return packed(land < 0 ? 0.3 * exp(land * 10) : 0.4 + 0.5 * clamp(rough.x * 1.2 + (w.y - 0.5), 0, 1), threads + shore + plankton, vec2(rough.yz * 0.07 * inland))
}

// Ice, crossed by long double ridges. The mask is the stain along them.
const frozen = (q: vec3, e: vec3, n: vec3, lon: number, lat: number): vec4 => {
  const w = cloudy(vec3(q * 3.1 + 17), 7)
  const region = cloudy(vec3(q * 1.4 + 60), 4)
  const rough = crust(vec3(q * 5.5 + 3), vec3(e * 5.5), vec3(n * 5.5), 9, 0.3)
  const net = plates(vec3((q + vec3(w.x, w.y, w.x) * 0.1) * 11), vec3(e * 11), vec3(n * 11))
  const holes = pits(q, e, n, 15, 3.3, 0.1)
  const broken = smoothstep(0.46, 0.56, region.x)
  let slope = vec2(rough.yz * 0.024 + holes.yz + net.zw * climb(net.x, 0.12).y * 0.0014 * broken)
  let stain = exp(net.x * -22) * broken * 0.2
  let groove = 0
  for (let i = 0; i < 48; i++) {
    const h = grit.at(vec2(i * 3 + 1, 90))
    const k = grit.at(vec2(i * 3 + 2, 97))
    const y = lat - (h.y - 0.5) * 2.7
    const x = around(h.x * 3.14159, lon) * cos(lat)
    const aim = k.x * 3.14159
    const c = cos(aim)
    const s = sin(aim)
    const run = (x * c + y * s) / (0.3 + 0.95 * k.y)
    if (run * run < 1) {
      const wide = (i < 9 ? 0.013 + 0.009 * h.w : i < 26 ? 0.0085 : 0.0065) * (0.7 + 0.6 * strand(run * 5 + 40 + i, 33))
      const off = y * c - x * s + (k.z - 0.5) * 0.9 * run * run + (w.x - 0.5) * (0.03 + 0.05 * h.w)
      if (abs(off) < wide * 4) {
        const o = abs(off) / wide
        const fade = 1 - run * run * run * run
        // Only the wide ones have two crests; the narrow ones are plain furrows.
        const crest = i < 9 ? exp(sq(o - 0.8) * -5) * 0.3 : 0
        const dip = exp(o * o * (i < 9 ? -5 : -2)) * (i < 9 ? 0.32 : 0.2)
        slope = vec2(slope + vec2(-s, c) * (sign(off) * fade * (dip * (i < 9 ? 10 : 4) * o - crest * 10 * (o - 0.8)) * 0.8))
        stain = max(stain, exp(o * o * -0.5) * fade * (i < 6 ? 0.5 + 0.5 * k.w : 0.12 + 0.12 * k.w))
        groove = max(groove, exp(o * o * -7) * fade)
      }
    }
  }
  return packed(0.7 + (w.y - 0.5) * 0.6 + (region.y - 0.5) * 0.9 - stain * 0.1 - groove * 0.12 - broken * 0.1, stain, slope)
}

const belts = (y: number): number => {
  return smoothstep(0.1, 0.9, 0.5 + 0.44 * sin(y * 15 + 0.9 * sin(y * 6.3 + 1) + 0.6) + (strand(y * 31 + 60, 3) - 0.5) * 0.5) + (strand(y * 90 + 150, 4) - 0.5) * 0.24
}

// Winds followed backwards: a plain pattern comes out stirred like real weather. x and y are longitude and latitude; the wind is made of slopes of noise, turned by a quarter (wide and middle whirls take turns), of a jet for each band, and of storms.
// Kind 0: a gas giant with one great storm. 1: a quiet giant. 2: an earth-like world, wound up by lows.
const stirred = (lon: number, lat: number, kind: number, turns: number): vec2 => {
  let a = lon
  let b = lat
  const pace = 0.7 / turns
  for (let i = 0; i < turns; i++) {
    const sa = sin(a * 2)
    const ca = cos(a * 2)
    const sb = sin(b)
    const cb = max(cos(b), 0.1)
    const q = vec3(ca * cb * 0.5, sa * cb * 0.5, b * 0.9346 + 0.0664 * sb * cb)
    const odd = mod(i, 2)
    let g = vec3(rise(vec3(q * (kind < 0.5 ? 6 + odd * 8 : 4 + odd * 7) + 3 + odd * 6)).xyz * (kind < 0.5 ? 0.84 - odd * 0.12 : kind < 1.5 ? 1.2 - odd * 0.4 : 0.55 - odd * 0.15))
    if (kind < 0.5) {
      g = vec3(g + rise(vec3(q * 34 + 5)).xyz * 0.25)
    }
    let east = g.x * sb * ca * 0.5 + g.y * sb * sa * 0.5 - g.z * sqrt(1 - 0.25 * sb * sb)
    let north = g.y * ca - g.x * sa
    if (kind > 1.5) {
      const side = b < 0 ? -1 : 1
      east += 0.4 * sin(b * 3)
      for (let k = 0; k < 3; k++) {
        const h = grit.at(vec2(k * 5 + 3, 120 + side))
        const x = around((k + h.x * 0.7) * 1.0472, a) * cb
        const y = b - side * (0.7 + h.y * 0.38)
        const spin = 8 * exp((x * x + y * y) / sq(0.12 + 0.14 * h.w) * -0.9) * side
        east -= y * spin
        north += x * spin
      }
    } else {
      const wave = b * 15 + 0.9 * sin(b * 6.3 + 1)
      const push = kind > 0.5 ? 0.14 : 0.42 + 0.5 * smoothstep(-0.2, 0.9, sin(wave + 2.2)) + smoothstep(0.85, 1.2, abs(b)) * 0.3
      const x = around(1.2, a) * cb / 0.21
      const y = (b + 0.36) / 0.12
      const r = x * x + y * y
      const hold = kind > 0.5 ? 0 : exp(r * -0.42)
      const spin = 1.9 * exp(r * -0.25)
      east = mix(east * push + cos(wave + 0.6) * 0.6, y * spin * 0.21, hold)
      north = mix(north * push, x * spin * -0.12, hold)
    }
    a -= east * pace / cb
    b = clamp(b - north * pace, -1.57, 1.57)
  }
  return vec2(a, b)
}

const gassy = (lon: number, lat: number): vec4 => {
  const at = stirred(lon, lat, 0, 30)
  const fine = cloudy(vec3(spindle(at.x, at.y) * 11 + 2), 7)
  const polar = smoothstep(0.75, 1.2, abs(at.y))
  const x = around(1.2, lon) * cos(lat) / 0.21
  const y = (lat + 0.36) / 0.12
  const r = x * x + y * y
  const storm = smoothstep(1.35, 0.7, r + (fine.x - 0.5) * 0.6)
  const tone = clamp(mix(belts(at.y), 0.42, polar * 0.6) + (fine.x - 0.5) * 0.75 - 0.05, 0, 1)
  const collar = exp(sq(sqrt(r) - 1.35) * -11) * 0.4
  return vec4(clamp(mix(tone, 0.45 + (fine.y - 0.5) * 0.9, storm) + collar, 0, 1), max(storm, clamp((fine.y - 0.5) * 1.6 + 0.25 - polar * 0.2, 0, 0.5)), polar, 1)
}

// A quieter giant: hundreds of thin bands (x) and white streaks of ice high above (y). In the two free places: the clouds of an earth-like world (z) and its lights at night (w).
const veiled = (lon: number, lat: number): vec4 => {
  const at = stirred(lon, lat, 1, 14)
  const y = at.y
  const bands = 0.55 + (strand(y * 7 + 30, 11) - 0.5) * 0.75 + (strand(y * 19 + 30, 12) - 0.5) * 0.4 + (strand(y * 52 + 90, 13) - 0.5) * 0.22 + (strand(y * 130 + 220, 14) - 0.5) * 0.1
  const q = spindle(at.x, at.y)
  const streak = cloudy(vec3(q * vec3(4, 4, 26) + 12), 7)
  const cirrus = smoothstep(0.58, 0.78, streak.x) * smoothstep(0.45, 0.65, cloudy(vec3(q * 2.2 + 90), 3).x)
  const here = spindle(lon, lat)
  const low = stirred(lon, lat, 2, 24)
  const wind = spindle(low.x, low.y)
  const part = spindle(lon + (low.x - lon) * 0.16, lat + (low.y - lat) * 0.16)
  const mass = cloudy(vec3(wind * vec3(2.2, 2.2, 3.4) + 70), 3).x
  const fine = cloudy(vec3(part * 40 + 5), 6)
  const feather = cloudy(vec3(wind * vec3(26, 26, 40) + 40), 5).x
  // Much of it near the equator and where the lows pass, little over the dry belts. Broad shapes with finely frayed edges.
  const damp = 0.17 * exp(-sq((abs(lat) - 0.95) * 2.4)) + 0.14 * exp(-sq((lat - 0.08) * 7)) - 0.12 * exp(-sq((abs(lat) - 0.42) * 5))
  const wet = (mass - 0.5) * 3.6 + damp + (fine.x - 0.5) * 1.5 + (feather - 0.5) * 1.1 - 0.1
  const puffs = smoothstep(0, 0.4, wet) * (0.62 + 0.38 * smoothstep(0.3, 1, wet))
  const haze = smoothstep(-0.6, 0.4, wet) * 0.16
  const town = grit.at(vec2(fract(vec2(floor(vec2(lon, lat) * 159)) / 256) * 256))
  const homes = smoothstep(0.52, 0.72, cloudy(vec3(here * 6 + 33), 5).x) * smoothstep(0.6, 1, town.y) * exp(-sq(length(vec2(fract(vec2(lon, lat) * 159) - 0.5 - (town.xw - 0.5) * 0.4))) * 16)
  return vec4(clamp(bands + (streak.y - 0.5) * 0.16, 0, 1), cirrus, clamp(max(puffs, haze), 0, 1), clamp(homes * 2, 0, 1))
}

const TILE = 1024
const RIM = 12

// Which of the four skins of a map a texel belongs to (z), and its place on the ball: longitude x (half a turn), latitude y. Each skin has a rim that repeats its other side.
const plot = (pixel: vec2): vec3 => {
  const g = vec2(pixel / TILE)
  const s = vec2((fract(g) * TILE - RIM) / (TILE - RIM * 2))
  return vec3(s.x * 3.14159265, (clamp(s.y, 0.001, 0.999) - 0.5) * 3.14159265, floor(g.x) + floor(g.y) * 2)
}

const lands = buffer({ size: [2048, 2048], once: true }, p => {
  const at = plot(p.pixel)
  const q = spindle(at.x, at.y)
  const e = eastward(at.x)
  const n = northward(at.x, at.y)
  if (at.z < 0.5) {
    return earthly(q, e, n, at.y)
  }
  if (at.z < 1.5) {
    return rusty(q, e, n, at.x, at.y)
  }
  if (at.z < 2.5) {
    return barren(q, e, n, at.x, at.y)
  }
  return burning(q, e, n)
})

const skies = buffer({ size: [2048, 2048], once: true }, p => {
  const at = plot(p.pixel)
  if (at.z < 0.5) {
    return gassy(at.x, at.y)
  }
  if (at.z < 1.5) {
    return veiled(at.x, at.y)
  }
  const q = spindle(at.x, at.y)
  const e = eastward(at.x)
  const n = northward(at.x, at.y)
  if (at.z < 2.5) {
    return frozen(q, e, n, at.x, at.y)
  }
  return alive(q, e, n)
})

// ---------------------------------------------------------------- air, rings, night

const THIN = 0.016

// Light scattered by the air of a ball, seen from far away. Marched once with care: blue where the light is high, red where it has come a long way.
// Across: how much the ground faces us, 0 at the edge. Up: the way round the edge, 1 on the side of the star; eight times, from a star far behind the ball to one high in front of it.
const air = buffer({ size: [128, 384], float: 16, once: true }, p => {
  const z = max((p.cell.x - 0.5) / 126.5, 0.012)
  const star = floor(p.cell.y / 48) * 0.2 - 0.8
  const turned = (clamp((mod(p.cell.y, 48) - 0.5) / 46.5, 0, 1) * 2 - 1) * sqrt(1 - star * star)
  const side = sqrt(1 - z * z)
  const from = sqrt(0.2 + z * z)
  const run = (from - z) / 36
  const ink = vec3(3.6, 8.6, 20.5)
  let thick = 0
  let sum = vec3(0, 0, 0)
  for (let i = 0; i < 36; i++) {
    const h = from - run * (i + 0.5)
    const r = sqrt(side * side + h * h)
    const here = exp((1 - r) / THIN) * run
    thick += here
    const up = side * turned + h * star
    const low = r * r - up * up
    const lit = up < 0 ? smoothstep(0.972, 1.004, low) : 1
    const piece = (sqrt(max(1.2 - low, 0)) - up) / 12
    let path = 0
    for (let k = 0; k < 12; k++) {
      const s = up + piece * (k + 0.5)
      path += exp(clamp((1 - sqrt(low + s * s)) / THIN, -30, 3)) * piece
    }
    sum = vec3(sum + exp(vec3(ink * (-0.7 * (thick + path)))) * (here * lit))
  }
  return vec4(vec3(sum * ink), 1)
})

// The glow of the air: how much the ground faces us, the way round the edge, how far the star stands in front.
const scattered = (z: number, turn: number, star: number): vec3 => {
  const k = clamp((star + 0.8) / 0.2, 0, 6.99)
  const at = vec2(z * 0.988 + 0.006, (turn * 0.5 + 0.5) * 46.5 / 384 + 1 / 384)
  return vec3(mix(air.sample(vec2(at.x, at.y + floor(k) * 0.125)).rgb, air.sample(vec2(at.x, at.y + floor(k) * 0.125 + 0.125)).rgb, fract(k)))
}

// How many grooves of each size fit between the inner and the outer edge of a ring.
const COARSE = 72
const FINE = 165

// The rings, from the inner edge to the outer one: how dense x, how bright y; and their grooves: the wider ones z, the finest w (0.5 is none).
// Many hair-fine grooves over calm, broad tones: so a ring stays rich close up and quiet when it glides by.
const grooves = buffer({ size: [1024, 4], once: true }, p => {
  const x = p.uv.x
  const row = p.cell.y
  const r = x * 1.15 + 1.2
  const slow = strand(x * 9, 28 + row) - 0.5
  const mid = strand(x * COARSE * 2, 20 + row)
  const fine = strand(x * FINE * 2, 24 + row)
  if (row < 0.5) {
    // Like Saturn's: a dim veil, the broad bright ring, a gap, the smooth outer ring with one thin cut. Its steps go up and then down, with small dips only: so it glides by without flicker.
    const veil = smoothstep(1.23, 1.34, r) * smoothstep(1.535, 1.51, r)
    const broad = smoothstep(1.51, 1.54, r) * smoothstep(1.96, 1.945, r)
    const gap = smoothstep(1.945, 1.96, r) * smoothstep(2.03, 2.015, r)
    const border = smoothstep(2.015, 2.03, r) * smoothstep(2.28, 2.27, r) * (1 - 0.38 * smoothstep(0.009, 0.004, abs(r - 2.2)))
    return vec4(clamp(veil * 0.3 + broad * (0.92 + slow * 0.12) + gap * 0.36 + border * (0.56 + slow * 0.08), 0, 1), clamp(veil * 0.5 + broad * (0.9 + slow * 0.2) + gap * 0.48 + border * 0.52, 0, 1), mid, fine)
  }
  if (row < 1.5) {
    // Thin dark threads.
    const t = smoothstep(0.74, 0.9, strand(x * 34, 32)) * (0.4 + 0.6 * strand(x * 9, 33)) + 0.05
    return vec4(clamp(t * smoothstep(0, 0.1, x) * smoothstep(1, 0.93, x), 0, 1), 0.3, mid, fine)
  }
  // Wide and dusty.
  return vec4(clamp((0.45 + slow * 0.16) * smoothstep(0.02, 0.4, x) * smoothstep(1, 0.6, x), 0, 1), 0.48, mid, fine)
})

// Soft noise on a plane: four kinds at once.
const cloth = (x: number, y: number): vec4 => {
  const i = floor(x)
  const j = floor(y)
  const u = smoothstep(0, 1, x - i)
  const v = smoothstep(0, 1, y - j)
  const x0 = mod(i, 256)
  const y0 = mod(j, 256)
  return vec4(mix(vec4(mix(grit.at(vec2(x0, y0)), grit.at(vec2(x0 + 1, y0)), u)), vec4(mix(grit.at(vec2(x0, y0 + 1)), grit.at(vec2(x0 + 1, y0 + 1)), u)), v))
}

// Many octaves of it: soft billows x and z, and thin bright threads y and w, all 0 to 1.
const smoke = (x: number, y: number, turns: number): vec4 => {
  let sum = vec4(0, 0, 0, 0)
  let part = 0.5
  let u = x
  let v = y
  for (let i = 0; i < turns; i++) {
    const n = cloth(u, v)
    sum = vec4(sum + vec4(n.x, 1 - abs(n.y * 2 - 1), n.z, 1 - abs(n.w * 2 - 1)) * part)
    part = part * 0.53
    const w = u * 1.62 + v * 1.21 + 17.3
    v = v * 1.62 - u * 1.21 + 5.7
    u = w
  }
  return vec4(sum / 1.05)
}

// Five skies, painted once: two on each sheet, one above the other. x to the right (0 to 1.78) and y up (0 to 1), as in a wide window.
// For each a soft body and bright details (as roots): 0 a wall of dust with glowing edges, 1 the bright band of our galaxy, 2 the torn shell of a star that burst, 3 silk veils, 4 a spiral galaxy (its heart and its haze lie beside it).
const night = buffer({ size: [1536, 2048], once: true }, p => {
  const sheet = floor(p.uv.y * 3)
  const x = p.uv.x * 1.7778
  const y = (p.uv.y * 3 - sheet - 0.004) / 0.992
  const w = cloth(x * 1.7 + sheet * 40 + 3.3, y * 1.7 + 9.1)
  const z = cloth(x * 4.1 + sheet * 40 + 8.7, y * 4.1 + 2.9)
  const bent = vec2(x + (w.x - 0.5) * 0.3 + (z.x - 0.5) * 0.11, y + (w.y - 0.5) * 0.3 + (z.y - 0.5) * 0.11)
  // The band: along and across.
  const run = (x - 1.45) * -0.6428 + (y - 0.62) * 0.766
  const off = (x - 1.45) * 0.766 + (y - 0.62) * 0.6428
  // The veils hang along a winding line.
  const wind = x - 1.52 + (y - 0.6) * 0.42 + sin(y * 4.2 + 0.6) * 0.13 + (w.x - 0.5) * 0.34 + (z.x - 0.5) * 0.09
  // The galaxy: turned and tilted.
  const gx = (x - 1.5) * 0.9063 + (y - 0.38) * 0.4226
  const gy = ((y - 0.38) * 0.9063 - (x - 1.5) * 0.4226) / 0.44
  const gr = max(length(vec2(gx, gy)), 0.002)
  const ga = atan(gy, gx)
  const wound = ga - log(gr / 0.05) * 3.1
  // Where the two skies of this sheet read the noise; the third look gives light and shade, or finer threads.
  const one = vec2(sheet < 0.5 ? vec2(bent * 2.6) : sheet < 1.5 ? vec2(bent * 3.4) : vec2(cos(wound) * gr * 11 + 60, sin(wound) * gr * 11 + 60))
  const two = vec2(sheet < 0.5 ? vec2(run * 2.6 + w.z * 0.7, off * 5 + w.w * 0.9) : sheet < 1.5 ? vec2(y * 1.3 + w.y * 0.5, wind * 6) : vec2(bent * 2.2))
  const a = smoke(one.x, one.y, 7)
  const b = smoke(two.x + 90, two.y + 50, 7)
  const c = smoke(sheet < 0.5 ? one.x - 0.03 : one.x * 2.7 + 30, sheet < 0.5 ? one.y + 0.045 : one.y * 2.7, 6)
  // Thin haze everywhere.
  const haze = 0.2 * smoothstep(0.42, 0.76, a.z) * (0.4 + 0.6 * a.y)
  let paint = vec4(0, 0, 0, 0)
  if (sheet < 0.5) {
    const far = ((x - 1.33) + (y - 0.6) * 0.62) / 1.17 + (a.x - 0.5) * 0.62 + (w.z - 0.5) * 0.24
    const face = clamp((a.x - c.x) * 9 + 0.35, 0, 1)
    const wall = smoothstep(-0.015, 0.04, far)
    const edge = wall * exp(max(far, 0) * -17)
    const mass = wall * (0.12 + 0.88 * face) * (0.25 + 0.75 * smoothstep(0.3, 0.75, a.z)) * exp(max(far, 0) * -1.2)
    const clear = exp(min(far, 0) * 7) * (1 - wall)
    const heart = exp(-sq(off / (0.1 + 0.05 * w.x)))
    const band = heart * 0.6 + exp(-sq(off / 0.25)) * 0.36
    const lane = max(smoothstep(0.6, 0.8, b.y + exp(-sq((off + 0.02) / 0.06)) * 0.13), smoothstep(0.62, 0.84, a.w) * 0.8) * exp(-sq(off / 0.22))
    paint = vec4(mass * 0.7 + clear * 0.2 + haze * (1 - wall), edge * (0.12 + 0.8 * a.y * a.y) + mass * smoothstep(0.66, 0.92, a.y) * 0.4, band * (0.15 + 1.1 * smoothstep(0.25, 0.75, b.x)) * (1 - lane * 0.86) + haze, heart * (0.1 + 1.1 * smoothstep(0.36, 0.72, b.z)) * (1 - lane * 0.93))
  } else if (sheet < 1.5) {
    const r = length(vec2(x - 1.53, y - 0.76)) + (w.z - 0.5) * 0.2 + (a.x - 0.5) * 0.13
    const shell = exp(-sq((r - 0.36) / 0.05)) + exp(-sq((r - 0.27) / 0.05)) * 0.5
    const inner = smoothstep(0.42, 0.24, r)
    const thread = smoothstep(0.7, 0.93, a.y) * 0.9 + smoothstep(0.7, 0.92, c.y) * 0.7 + smoothstep(0.72, 0.92, c.w) * 0.5
    const where = exp(-sq(wind / 0.17)) + exp(-sq((wind + 0.24) / 0.07)) * 0.35
    const silk = smoothstep(0.34, 0.74, b.x) * 0.6 + smoothstep(0.4, 0.8, b.z) * 0.4
    paint = vec4(shell * (0.1 + 0.42 * a.z * a.z) + inner * 0.07 * a.z + haze, (shell + inner * 0.14) * thread * (0.3 + 0.7 * a.z), where * silk * (0.25 + 0.5 * b.y) + haze, where * (smoothstep(0.66, 0.9, b.y) + smoothstep(0.68, 0.92, b.w) * 0.7) * (0.25 + 0.75 * silk))
  } else {
    const arm = 0.5 + 0.5 * cos(ga * 2 - log(gr / 0.05) * 6.2 + (a.x - 0.5) * 2.6)
    const disc = exp(gr * -7.5) * smoothstep(0.5, 0.3, gr)
    const lane = smoothstep(0.55, 0.8, a.y) * smoothstep(0.02, 0.07, gr)
    paint = vec4(disc * (0.3 + 1.5 * arm * arm) * (0.5 + a.z) * (1 - lane * 0.6), disc * arm * arm * (smoothstep(0.58, 0.82, a.w) + smoothstep(0.74, 0.92, c.y)) * 1.3, exp(gr * -34) + exp(gr * -13) * 0.35, smoothstep(0.38, 0.75, b.x) * (0.2 + 0.8 * b.y * b.y))
  }
  return vec4(sqrt(clamp(paint, 0, 1)))
})

// ---------------------------------------------------------------- the sky

// How far the camera has come on its journey.
const travel = (): vec2 => {
  return vec2(game.at(vec2(7, 0)).xy - game.at(vec2(5, 0)).xy)
}

// The painted sky number n at a place of the window: its colours, laid over the dark. Narrow windows show the right part of it.
const painted = (n: number, uv: vec2): vec3 => {
  const x = 1 - (1 - uv.x) * min(ratio() / 1.7778, 1)
  const t = vec4(night.sample(vec2(x, (floor(clamp(n, 0, 4) / 2) + 0.004 + uv.y * 0.992) / 3)))
  const paint = vec4(t * t)
  const body = mod(n, 2) > 0.5 ? paint.z : paint.x
  const rim = mod(n, 2) > 0.5 ? paint.w : paint.y
  const pearl = vec3(day() * 0.6 + 0.4)
  const extra = vec3(n > 3.5 ? vec3(pearl * paint.z + mist() * (paint.w * 0.12 * smoothstep(0.7, 1.1, uv.x + uv.y * 0.3))) : vec3(0, 0, 0))
  return vec3(mist() * (body * (0.4 + 0.9 * body)) + fire() * (rim * 0.75) + pearl * (rim * rim * 0.25) + extra)
}

// Behind the words the sky is calm and dark; its glow lies to the right, around the next world, and along the top.
const spread = (uv: vec2): number => {
  return 0.12 + 0.88 * smoothstep(0.58, 0.9, uv.x + (uv.y - 0.5) * 0.12) + 0.2 * smoothstep(0.7, 1, uv.y)
}

const stage = buffer({ float: 16 }, p => {
  const n = mod(game.at(vec2(1, 0)).x, 5)
  const glow = vec3(mix(painted(floor(n), p.uv), painted(mod(floor(n) + 1, 5), p.uv), smoothstep(0, 1, fract(n))) * spread(p.uv))
  // Single faint stars, more of them where the sky glows.
  const c = vec3(fract(vec3(p.cell.x, p.cell.y, p.cell.x) * 0.1031))
  const d = vec3(c + dot(c, vec3(c.yzx + 33.33)))
  const g = fract((d.x + d.y) * d.z)
  const h = fract(g * 7919.3)
  const faint = step(1 - 0.0035 - dot(glow, vec3(0.04, 0.05, 0.05)), g) * (0.1 + 0.9 * h * h * h * h * h)
  return vec4(vec3(deep() + glow + vec3(day() * 0.5 + 0.3) * (faint * 0.42)), 1)
})

// Near stars, in two layers that slide at their own pace.
const stars = shapes({ count: 4, instances: 620, cover: 0.107, draw: 'strip', into: stage, blend: 'add' }, (v, i) => {
  const go = travel()
  const near = 0.035 + 0.03 * mod(i, 2)
  const at = vec2(fract(noise(i, 1) - go.x * near / ratio()), fract(noise(i, 2) - go.y * near))
  const power = pow(noise(i, 3), 9)
  const wide = 2 + 7 * power
  const side = vec2(mod(v, 2) * 2 - 1, floor(v / 2) * 2 - 1)
  return { at: vec2(vec2(at * 1.04 - 0.02 + side * wide / res) * 2 - 1), a: vec4(side * wide, 1.7 - power * 1.1, 0.22 + 1.5 * power), b: vec4(vec3(mix(vec3(mix(vec3(0.66, 0.8, 1), vec3(1, 0.77, 0.52), smoothstep(0.35, 1, noise(i, 4)))), cold(), 0.55)), power) }
}, s => {
  const r = length(s.a.xy)
  const rays = exp(-min(abs(s.a.x), abs(s.a.y)) * 2.4) * exp(-r * 0.6) * s.b.w * 0.5
  return vec4(s.b.rgb * (exp(-r * r * s.a.z) + rays) * s.a.w, 1)
})

// ---------------------------------------------------------------- the worlds

// Which of the eight skins a kind wears.
const skinOf = (kind: number): number => {
  const row = [0, 5, 3, 6, 4, 1, 7, 5, 5, 2]
  return row[kind]!
}

// What the painters must know of three worlds, worked out once a frame. Every world keeps its place in the row for as long as it is seen: yours, the next, and the one you left (or the one after the next). Six cells for each:
// 0 place xy in the window, radius in window heights, kind. 1 cosine and sine of its roll and of its tip. 2 the star seen from there (to its side, along its axis, to its front) and its spin. 3 hue, which of the eight skins it wears, glow, how well it is seen. 4 its moon: place xyz and radius, measured in radii of the world. 5 the star seen from our side, and how many texels its unrolled face is wide.
const sight = buffer({ size: [24, 1], float: 32, filter: 'nearest' }, p => {
  if (p.cell.x > 17.5) {
    return vec4(mixed(p.cell.x - 18), 1)
  }
  const part = mod(p.cell.x, 6)
  const own = game.at(vec2(3, 0)).z
  const j = role(floor(p.cell.x / 6))
  const n = own + j
  const kind = max(mod(n, 10), 0)
  const s = slot(j)
  const at = seen(s.x, s.y)
  const big = girth(n) * s.z * exp(game.at(vec2(5, 0)).z) * ruler()
  if (part < 0.5) {
    return vec4(at, big, kind)
  }
  if (part > 2.5 && part < 3.5) {
    return vec4(n < 9.5 ? 0 : noise(n, 26) * 0.3, skinOf(kind), j == 0 ? game.at(vec2(1, 0)).z : 0, step(-0.5, n) * (j < -0.5 ? game.at(vec2(7, 0)).z : 1))
  }
  const roll = rollOf(n)
  const tip = tipOf(n)
  const turned = vec4(cos(roll), sin(roll), cos(tip), sin(tip))
  if (part < 1.5) {
    return turned
  }
  if (part > 3.5 && part < 4.5) {
    const far = 1.75 + 0.6 * noise(n, 31)
    const a = noise(n, 32) * TAU + time * 0.11
    const u = cos(a) * far
    const w = sin(a) * far
    return vec4(turned.x * u - turned.y * turned.w * w, turned.y * -u - turned.x * turned.w * w, turned.z * w, 0.05 + 0.035 * noise(n, 33))
  }
  // The star is the same for all; only when we have flown past a world, we look back at its night side.
  const e = game.at(vec2(4, 0))
  const z = mix(SUN.z, -0.6, j < -0.5 ? (e.x < 2.5 ? smoothstep(0, 1.5, e.y) : 1) : 0)
  const star = vec3(vec2(-0.8419, 0.5397) * sqrt(1 - z * z), z)
  if (part > 4.5) {
    return vec4(star, clamp(big * 5200, 64, WIDE))
  }
  const rolled = game.at(vec2(8, 0))
  const up = star.x * turned.y + star.y * turned.x
  return vec4(star.x * turned.x - star.y * turned.y, up * turned.z + star.z * turned.w, star.z * turned.z - up * turned.w, fract(noise(n, 24) + time * (0.008 + 0.005 * noise(n, 25)) + (p.cell.x < 6 ? rolled.x : p.cell.x < 12 ? rolled.y : rolled.z)))
})

// The unrolled faces: this many texels across and up for each world.
const WIDE = 576
const TALL = 896

// The latitudes on them: from a little above one pole, over the other one that leans to us, and down its far side.
const LOW = -1.48
const OVER = 3.75

// The side of each world that we see, unrolled: across as in the picture, up along the latitude (and over the pole that leans to us). Reading the skins this way is cheap, and there is time to look at them carefully.
// Tone, mask, sunlight (as a root; at night the lights of towns), clouds.
const faces = buffer({ size: [WIDE * 3, TALL] }, p => {
  const j = floor(p.pixel.x / WIDE)
  const pose = vec4(j < 0.5 ? sight.at(vec2(1, 0)) : j < 1.5 ? sight.at(vec2(7, 0)) : sight.at(vec2(13, 0)))
  const star = vec4(j < 0.5 ? clamp(sight.at(vec2(2, 0)), -1, 1) : j < 1.5 ? clamp(sight.at(vec2(8, 0)), -1, 1) : clamp(sight.at(vec2(14, 0)), -1, 1))
  const more = vec4(j < 0.5 ? clamp(sight.at(vec2(3, 0)), 0, 7) : j < 1.5 ? clamp(sight.at(vec2(9, 0)), 0, 7) : clamp(sight.at(vec2(15, 0)), 0, 7))
  const across = j < 0.5 ? sight.at(vec2(5, 0)).w : j < 1.5 ? sight.at(vec2(11, 0)).w : sight.at(vec2(17, 0)).w
  const x = (p.pixel.x - (j + 0.5) * WIDE) / across * 2.02
  const over = p.uv.y * OVER + LOW
  const flip = pose.w < 0 ? -1 : 1
  const cl = max(abs(cos(over)), 0.002)
  const sl = sin(over) * flip
  const t = more.y
  // The longitude: x is known, the rest follows; behind the pole it is the far side.
  const a = clamp(x / cl, -1, 1)
  const deepness = sqrt(max(1 - a * a, 0.0004))
  const near = over > 1.5707963 ? -1 : 1
  // Off the ball, or turned away from us: nothing to do.
  if (abs(x) > cl + 0.06 || cl * deepness * near * pose.z + sin(over) * abs(pose.w) < -0.12) {
    return vec4(0, 0, 0, 0)
  }
  const lon = atan(a, deepness * near) / 3.14159265 + star.w
  const wide = clamp(2.02 / (across * cl * deepness * 3.14159265), 0, 0.03)
  const high = OVER / TALL / 3.14159265
  const lat = clamp((over > 1.5707963 ? 3.14159265 - over : over) * flip / 3.14159265 + 0.5, 0, 1)
  // How the star stands over this spot.
  const cn = deepness * near
  const top = cl * (a * star.x + cn * star.z) + sl * star.y
  const east = cn * star.x - a * star.z
  const north = cl * star.y - sl * (a * star.x + cn * star.z)
  const side = clamp(east / cl, -3, 3) * 0.006
  // The skin lies in one of the two maps; an earth-like world takes its clouds and its towns from the other one.
  const earth = t < 0.5
  const row = mod(t, 4) < 1.5 ? 0 : 0.5
  const col = mod(t, 2) * 0.5
  const above = earth ? 0 : row
  const beside = earth ? 0.5 : col
  const drift = earth ? fract(time * 0.0017) : 0
  let g = vec4(0, 0, 0, 0)
  let h = vec4(0, 0, 0, 0)
  let shade = 0
  for (let i = 0; i < 3; i++) {
    // The last look goes towards the star: a cloud there throws its shadow here.
    const u = lon + (i < 1.5 ? wide * (i - 0.5) / 2 : side)
    const w = (clamp(lat + (i < 1.5 ? high * (i - 0.5) * 0.5 : star.y * 0.005), 0, 1) * 1000 + 12) / 2048
    const other = skies.sample(vec2(beside + (fract(u + drift) * 1000 + 12) / 2048, above + w))
    if (i < 1.5) {
      g = vec4(g + lands.sample(vec2(col + (fract(u) * 1000 + 12) / 2048, row + w)) * 0.5)
      h = vec4(h + other * 0.5)
    } else {
      shade = other.z
    }
  }
  g = t < 3.5 ? g : h
  const lean = vec2((g.zw * 2 - 1) * (t > 3.5 && t < 5.5 ? 0 : 1.6))
  let light = max((top + lean.x * east + lean.y * north) / sqrt(1 + dot(lean, lean)), 0) * smoothstep(-0.16, 0.02, top)
  if (earth) {
    // What the star lights is cloud or ground; clouds have a lit and a dark side.
    light = mix(light * (1 - shade * 0.55), max(top + 0.03, 0) * clamp(0.95 + (h.z - shade) * 1.1, 0.55, 1.15), h.z)
    if (top < -0.05) {
      light = h.w * smoothstep(0.5, 0.53, g.x) * smoothstep(0.78, 0.55, g.x) * smoothstep(0.6, 0.4, g.y) * smoothstep(-0.05, -0.2, top) * (1 - h.z * 0.8)
    }
  }
  return vec4(g.xy, sqrt(clamp(light, 0, 1)), earth ? h.z : 0)
})

// Colours of a world's ground from low tone to high; w is where the next colour begins.
const ground = (kind: number, tone: number): vec3 => {
  const one = [vec4(0.006, 0.02, 0.055, 0.47), vec4(0.42, 0.27, 0.14, 0.3), vec4(0.006, 0.006, 0.007, 0.35), vec4(0.1, 0.2, 0.3, 0.3), vec4(0.2, 0.095, 0.045, 0.3), vec4(0.045, 0.028, 0.026, 0.3), vec4(0.005, 0.013, 0.019, 0.32), vec4(0.012, 0.05, 0.17, 0.35), vec4(0.3, 0.27, 0.29, 0.35), vec4(0.068, 0.064, 0.062, 0.35)]
  const two = [vec4(0.02, 0.11, 0.14, 0.51), vec4(0.62, 0.45, 0.26, 0.62), vec4(0.029, 0.026, 0.026, 0.7), vec4(0.34, 0.46, 0.55, 0.62), vec4(0.45, 0.26, 0.14, 0.55), vec4(0.2, 0.082, 0.038, 0.62), vec4(0.017, 0.042, 0.039, 0.65), vec4(0.03, 0.12, 0.33, 0.65), vec4(0.5, 0.46, 0.48, 0.7), vec4(0.172, 0.165, 0.157, 0.65)]
  const three = [vec3(0.06, 0.08, 0.028), vec3(0.8, 0.64, 0.43), vec3(0.084, 0.07, 0.06), vec3(0.56, 0.63, 0.68), vec3(0.72, 0.55, 0.38), vec3(0.42, 0.185, 0.08), vec3(0.056, 0.074, 0.058), vec3(0.075, 0.24, 0.5), vec3(0.7, 0.66, 0.67), vec3(0.26, 0.248, 0.237)]
  const four = [vec3(0.34, 0.27, 0.19), vec3(0.92, 0.83, 0.67), vec3(0.3, 0.215, 0.14), vec3(0.72, 0.75, 0.77), vec3(0.9, 0.82, 0.69), vec3(0.64, 0.36, 0.18), vec3(0.17, 0.165, 0.14), vec3(0.22, 0.45, 0.65), vec3(0.86, 0.83, 0.82), vec3(0.42, 0.405, 0.39)]
  const a = one[kind]!
  const b = two[kind]!
  if (tone < a.w) {
    return vec3(mix(a.rgb, b.rgb, tone / a.w))
  }
  return tone < b.w ? vec3(mix(b.rgb, three[kind]!, (tone - a.w) / max(b.w - a.w, 0.01))) : vec3(mix(three[kind]!, four[kind]!, (tone - b.w) / max(1 - b.w, 0.01)))
}

// What an unrolled face shows at a place of the window: two looks for each point keep fine marks steady. The middle of the face in texels, its width, the row on it.
const facing = (at: vec4, pose: vec4, middle: number, across: number, uv: vec2, row: number): vec4 => {
  const wide = clamp(across / 2.02 / at.z, 0, 2600)
  const x = ((uv.x - clamp(at.x, -3, 4)) * ratio() * clamp(pose.x, -1, 1) - (uv.y - clamp(at.y, -3, 4)) * clamp(pose.y, -1, 1)) * wide
  const pixel = 1 / res.y
  let sum = vec4(0, 0, 0, 0)
  for (let k = 0; k < 2; k++) {
    const u = middle + clamp(x + (k - 0.5) * 0.5 * pixel * wide, across * -0.5 + 1, across * 0.5 - 1)
    sum = vec4(sum + faces.sample(vec2(u / (WIDE * 3), row + (k - 0.5) * 0.5 * pixel / at.z / OVER)) * 0.5)
  }
  return sum
}

// The three worlds.
const worlds = shapes({ count: 4, instances: 3, cover: 0.52, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const s = sight.at(vec2(i * 6, 0))
  const cx = (mod(v, 2) * 2 - 1) * 1.1
  const cy = (floor(v / 2) * 2 - 1) * 1.1
  return { at: vec2((s.x + cx * s.z / ratio()) * 2 - 1, (s.y + cy * s.z) * 2 - 1), a: vec4(i, s.w, 0, 0), b: vec4(sight.at(vec2(i * 6 + 3, 0))), hide: sight.at(vec2(i * 6 + 3, 0)).w < 0.01 }
}, s => {
  const j = floor(s.a.x + 0.5)
  const kind = floor(s.a.y + 0.5)
  const spot = sight.at(vec2(j * 6, 0))
  const sun = vec3(sight.at(vec2(j * 6 + 5, 0)).xyz)
  const pose = sight.at(vec2(j * 6 + 1, 0))
  const big = spot.z
  const px = (s.uv.x - spot.x) * ratio() / big
  const py = (s.uv.y - spot.y) / big
  const far = max(length(vec2(px, py)), 0.0001)
  const inside = clamp((1 - far) * big * res.y + 0.5, 0, 1)
  // Air: its colour and strength.
  const breath = [vec4(0.5, 0.75, 1, 1), vec4(1, 0.8, 0.55, 0.42), vec4(1, 0.45, 0.25, 0.35), vec4(0.6, 0.8, 1, 0.16), vec4(0.85, 0.85, 0.95, 0.42), vec4(1, 0.72, 0.5, 0.34), vec4(0.5, 0.85, 0.8, 0.6), vec4(0.5, 0.78, 1, 0.75), vec4(0.95, 0.85, 0.9, 0.8), vec4(0, 0, 0, 0)]
  const gasp = breath[kind]!
  const z = sqrt(max(1 - far * far, 0))
  const haze = scattered(z, (px * -0.8419 + py * 0.5397) / far, sun.z)
  const glow = vec3(mix(haze, vec3(gasp.rgb * dot(haze, vec3(0.3, 0.4, 0.3))), 0.65) * (gasp.w * (0.42 + s.b.z * 0.8)))
  const outside = vec3(glow * (1.5 * exp((1 - max(far, 1)) / (0.013 + 0.012 * s.b.z)) * (1 - inside)))
  if (inside <= 0) {
    return vec4(outside * s.b.w, 0)
  }
  const nrm = vec3(vec2(px, py) / max(far, 1), z)
  const x = px * pose.x - py * pose.y
  const y = nrm.x * pose.y + nrm.y * pose.x
  const flip = pose.w < 0 ? -1 : 1
  const up = (y * pose.z + z * pose.w) * flip
  const front = z * pose.z - y * pose.w
  const lat = atan(up, sqrt(max(1 - up * up, 0.0001)))
  // A map read is cheap as long as its place follows from the window and from fixed numbers, so each world has its own.
  const row = ((front < 0 && lat > 0.9 ? 3.14159265 - lat : lat) - LOW) / OVER
  let t = vec4(0, 0, 0, 0)
  if (j < 0.5) {
    t = facing(sight.at(vec2(0, 0)), sight.at(vec2(1, 0)), WIDE * 0.5, clamp(sight.at(vec2(5, 0)).w, 64, WIDE), s.uv, row)
  } else if (j < 1.5) {
    t = facing(sight.at(vec2(6, 0)), sight.at(vec2(7, 0)), WIDE * 1.5, clamp(sight.at(vec2(11, 0)).w, 64, WIDE), s.uv, row)
  } else {
    t = facing(sight.at(vec2(12, 0)), sight.at(vec2(13, 0)), WIDE * 2.5, clamp(sight.at(vec2(17, 0)).w, 64, WIDE), s.uv, row)
  }
  const high = dot(nrm, sun)
  const beam = vec3(vec3(day() * 0.6 + 0.4) * exp(vec3(vec3(0.05, 0.13, 0.3) * (gasp.w * (0.8 - 1.1 / (max(high, 0) + 0.09))))))
  let lit = high < -0.05 && kind < 0.5 ? 0 : t.z * t.z
  const ring = ringOf(kind)
  const moon = sight.at(vec2(j * 6 + 4, 0))
  const to = vec3(moon.xyz - nrm)
  const along = dot(to, sun)
  lit = lit * (along > 0 ? smoothstep(moon.w * 0.75, moon.w * 1.15, length(vec3(to - sun * along))) : 1)
  if (ring > -0.5 && lit > 0) {
    // The shadow of the rings: follow the light back to their plane.
    const star = sight.at(vec2(j * 6 + 2, 0))
    const go = -up * flip / star.y
    const r = length(vec2(x + star.x * go, front + star.z * go))
    lit = lit * (1 - (go > 0 ? grooves.sample(vec2((r - 1.2) / 1.15, (ring + 0.5) / 4)).x * step(1.2, r) * step(r, 2.35) * 0.9 : 0))
  }
  let paint = ground(kind, t.x)
  // Hue differs from world to world.
  paint = vec3(mix(paint, paint.brg, s.b.x))
  const mask = [vec3(0.4, 0.27, 0.15), vec3(0.62, 0.62, 0.58), vec3(1, 0.24, 0.04), vec3(0.3, 0.15, 0.08), vec3(0.46, 0.15, 0.07), vec3(0.86, 0.84, 0.8), vec3(0.2, 0.95, 0.75), vec3(0.8, 0.88, 0.94), vec3(0.8, 0.77, 0.78), vec3(0.56, 0.55, 0.54)]
  const m = mask[kind]!
  const heat = kind == 2 || kind == 6 ? t.y : 0
  let gloss = 0
  if (kind < 0.5) {
    const land = smoothstep(0.475, 0.518, t.x)
    paint = vec3(mix(paint, m, smoothstep(0, 0.44, t.y) * land))
    paint = vec3(mix(paint, vec3(0.8, 0.85, 0.9), smoothstep(0.55, 0.8, t.y)))
    gloss = (1 - max(land, smoothstep(0.55, 0.8, t.y))) * lit / max(high, 0.05)
  } else if (heat <= 0) {
    paint = vec3(mix(paint, m, t.y * 0.8))
  }
  const dusk = smoothstep(-0.22, 0.25, high)
  let color = vec3(paint * (beam * (lit * 1.7) + vec3(gasp.rgb * (0.03 * gasp.w * dusk)) + 0.002))
  if (kind < 0.5) {
    // The star on the water, the towns at night, the clouds.
    const mirror = max(dot(nrm, normalize(vec3(sun.x, sun.y, sun.z + 1))), 0)
    color = vec3(color + beam * (gloss * (pow(mirror, 70) * 0.5 + pow(mirror, 14) * 0.035) * smoothstep(0, 0.2, high)))
    color = vec3(color + vec3(1, 0.62, 0.28) * (high < -0.05 ? t.z * t.z * 1.3 * smoothstep(0, 0.4, z) : 0))
    color = vec3(mix(color, vec3(beam * (lit * 0.95) + vec3(0.002, 0.003, 0.005)), t.w * 0.95))
  }
  if (heat > 0) {
    const shown = 1 - (kind < 4 ? 0.75 : 0.93) * smoothstep(-0.1, 0.4, high)
    color = vec3(color + (kind < 4 ? vec3(vec3(1.5, 0.3, 0.05) * heat + vec3(1.6, 1.1, 0.4) * (heat * heat * heat * heat)) : vec3(vec3(0.1, 0.24, 0.17) * (heat * heat) + vec3(0.62, 0.6, 0.3) * (heat * heat * heat * heat))) * shown)
  }
  color = vec3(color * exp(vec3(vec3(0.05, 0.13, 0.3) * (gasp.w * (0.6 - 1 / (z + 0.12))))) + glow)
  return vec4(vec3(color * inside + outside) * s.b.w, inside * s.b.w)
})

// A moon for each world.
const moons = shapes({ count: 4, instances: 3, cover: 0.007, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const s = sight.at(vec2(i * 6, 0))
  const m = sight.at(vec2(i * 6 + 4, 0))
  const cx = (mod(v, 2) * 2 - 1) * 1.1
  const cy = (floor(v / 2) * 2 - 1) * 1.1
  const x = m.x + cx * m.w
  const y = m.y + cy * m.w
  return { at: vec2((s.x + x * s.z / ratio()) * 2 - 1, (s.y + y * s.z) * 2 - 1), a: vec4(cx, cy, x, y), b: vec4(m.w * s.z * res.y, s.z * res.y, m.z, i), hide: sight.at(vec2(i * 6 + 3, 0)).w < 0.01 }
}, s => {
  const sun = vec3(sight.at(vec2(floor(s.b.w + 0.5) * 6 + 5, 0)).xyz)
  const far = length(s.a.xy)
  const disc = clamp((1 - far) * s.b.x + 0.5, 0, 1) * (s.b.z < 0 ? clamp((length(s.a.zw) - 1) * s.b.y + 0.5, 0, 1) : 1) * sight.at(vec2(floor(s.b.w + 0.5) * 6 + 3, 0)).w
  const n = vec3(s.a.xy / max(far, 1), sqrt(max(1 - far * far, 0)))
  const skin = cloudy(vec3(n * 2.6 + s.b.w * 9), 5)
  const face = normalize(vec3(n + vec3(skin.x - 0.5, skin.y - 0.5, 0) * 0.9))
  // It can stand in the shadow of its world.
  const p = vec3(s.a.zw, s.b.z)
  const along = dot(p, sun)
  const lit = max(dot(face, sun), 0) * smoothstep(-0.05, 0.12, dot(n, sun)) * (along < 0 ? smoothstep(0.95, 1.05, length(vec3(p - sun * along))) : 1)
  return vec4(vec3(vec3(0.42, 0.39, 0.36) * day() * (lit * (0.35 + skin.x * 0.9)) + 0.002) * disc, disc)
})

const SPOKES = 128

// Rings, as flat bands around the worlds.
const rings = shapes({ count: 258, instances: 3, cover: 0.495, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const at = sight.at(vec2(i * 6, 0))
  const pose = sight.at(vec2(i * 6 + 1, 0))
  const a = floor(v / 2) / SPOKES * TAU
  const r = mod(v, 2) > 0.5 ? 2.36 : 1.18
  const u = cos(a) * r
  const w = sin(a) * r
  const y = w * pose.w
  const wx = pose.x * u - pose.y * y
  const wy = -pose.y * u - pose.x * y
  return { at: vec2((at.x + wx * at.z / ratio()) * 2 - 1, (at.y + wy * at.z) * 2 - 1), a: vec4(u, w, 1 / (at.z * res.y), ringOf(at.w)), b: vec4(wx, wy, w * pose.z, i), hide: sight.at(vec2(i * 6 + 3, 0)).w < 0.01 || ringOf(at.w) < 0 }
}, s => {
  const r = length(s.a.xy)
  const t = grooves.sample(vec2((r - 1.2) / 1.15, (floor(s.a.w + 0.5) + 0.5) / 4))
  // Grooves fade out where a pixel, or half a frame of the glide, is wider than they are; else they would flicker.
  const run = vec2(game.at(vec2(6, 0)).xy * (ruler() * res.y / 120))
  const wide = (sqrt(sq(dx(r)) + sq(dy(r))) + abs(dx(r) * run.x + dy(r) * run.y)) / 1.15
  const groove = (t.z - 0.5) * smoothstep(0.75, 0.3, wide * COARSE) + (t.w - 0.5) * smoothstep(0.75, 0.3, wide * FINE)
  const g = vec2(t.x * (1 + groove * 0.9), t.y + groove * 0.35)
  const hidden = s.b.z < 0 ? smoothstep(1 - s.a.z, 1 + s.a.z, length(s.b.xy)) : 1
  // The ball's shadow lies across the ring; its edge is soft and a little red from the air.
  const sun = vec3(sight.at(vec2(floor(s.b.w + 0.5) * 6 + 5, 0)).xyz)
  const along = dot(s.b.xyz, sun)
  const off = length(vec3(s.b.xyz - sun * along))
  const lit = along < 0 ? smoothstep(0.965, 1.02, off) : 1
  const blush = along < 0 ? exp(-sq((off - 0.985) * 40)) * 0.25 : 0
  const star = sight.at(vec2(floor(s.b.w + 0.5) * 6 + 2, 0))
  const pose = sight.at(vec2(floor(s.b.w + 0.5) * 6 + 1, 0))
  // Seen against the light a ring is dim, and thin parts shine more than dense ones. It fades with the world that we leave behind.
  const shown = mix(0.32 + 0.4 * (1 - g.x), 1, smoothstep(-0.05, 0.12, star.y * sign(pose.w))) * mix(0.3, 1, smoothstep(-0.5, 0.35, sun.z))
  const ink = vec3(vec3(mix(vec3(0.72, 0.6, 0.46), vec3(0.98, 0.92, 0.82), g.y)) * day() * (g.y * 0.72 * shown * lit) + vec3(0.9, 0.35, 0.14) * blush)
  const cover = g.x * hidden * smoothstep(1.2, 1.22, r) * smoothstep(2.35, 2.33, r) * sight.at(vec2(floor(s.b.w + 0.5) * 6 + 3, 0)).w
  return vec4(vec3(ink + 0.004) * cover, cover * 0.95)
})

// 0 the reach of the next world: a hair-thin circle with fine marks. 1 the time left here: an arc on the orbit. 2 the thin light behind the craft.
const lines = shapes({ count: 194, instances: 3, cover: 0.22, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const part = floor(v / 2)
  const side = mod(v, 2) * 2 - 1
  const go = game.at(vec2(3, 0))
  const e = game.at(vec2(4, 0))
  const me = game.at(vec2(2, 0))
  const eye = game.at(vec2(5, 0))
  const scale = exp(eye.z) * ruler()
  if (i > 1.5) {
    const k = min(part, 62)
    const fresh = e.y <= 0 && e.x < 2.5 ? 1 : 0
    const pa = k < 0.5 ? me : game.at(vec2(k - 1, 1))
    const pb = game.at(vec2(k, 1))
    const last = vec2(leap(go.z - 1))
    const a = vec2(k > 0.5 && fresh > 0.5 ? vec2((pa.xy - last) / SMALL) : pa.xy)
    const b = vec2(fresh > 0.5 ? vec2((pb.xy - last) / SMALL) : pb.xy)
    const run = vec2(b - a)
    const unit = vec2(run / max(length(run), 0.00001))
    const at = seen(a.x, a.y)
    const old = k / 62
    const thick = 5 / res.y
    return { at: vec2((at.x - unit.y * side * thick / ratio()) * 2 - 1, (at.y + unit.x * side * thick) * 2 - 1), a: vec4(side * 5, old, 2, 0), b: vec4(cold(), (1 - old) * (1 - old) * pb.z * eye.w * (k > 61.5 ? 0 : 1)) }
  }
  const s = slot(1 - i)
  const n = go.z + 1 - i
  const r = i < 0.5 ? reach(n) * s.z : girth(n) + GAP
  const band = 0.016 / ruler()
  const a = part / 96 * TAU
  const mid = seen(s.x, s.y)
  const far = (r + band * side) * scale
  const left = 1 - e.z / (9 - hard() * 5.5)
  const along = vec2(-sin(me.z) * go.w, cos(me.z) * go.w)
  const to = vec2(leap(go.z) - me.xy)
  const good = (1 - me.w) * step(abs(to.x * along.y - to.y * along.x), reach(go.z + 1) * SMALL) * step(0, dot(to, along))
  const power = i < 0.5 ? smoothstep(1.05, 0.35, length(eye.xy)) * (0.1 + 0.26 * good) : (1 - me.w) * eye.w * 0.13
  return { at: vec2((mid.x + cos(a) * far / ratio()) * 2 - 1, (mid.y + sin(a) * far) * 2 - 1), a: vec4(side * band * scale * res.y, part / 96, i, left), b: vec4(vec3(i < 0.5 ? cold() : vec3(mix(vec3(1, 0.3, 0.14), cold(), smoothstep(0.08, 0.4, left)))), power) }
}, s => {
  if (s.a.z > 1.5) {
    const x = s.a.x * (1.05 + s.a.y * 1.1)
    return vec4((s.b.rgb * exp(x * x * -0.35) * 0.75 + exp(x * x * -1.4) * 0.5) * s.b.w, 0)
  }
  const hair = exp(s.a.x * s.a.x * -1.1)
  if (s.a.z > 0.5) {
    return vec4(s.b.rgb * (hair * s.b.w * smoothstep(s.a.w, s.a.w - 0.02, s.a.y)), 0)
  }
  const tick = abs(fract(s.a.y * 72 + 0.5) - 0.5)
  const major = step(abs(fract(s.a.y * 12 + 0.5) - 0.5), 0.05)
  const mark = smoothstep(0.035, 0.015, tick) * smoothstep(4 + major * 5, 3 + major * 5, abs(s.a.x - 4 - major * 3)) * 0.5
  return vec4(s.b.rgb * ((hair + mark * step(0, s.a.x)) * s.b.w), 0)
})

// 0-15 the way ahead: soft dots that fade out. 16-105 dust and light thrown along the orbit by a catch.
const lights = shapes({ count: 4, instances: 106, cover: 0.019, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const side = vec2(mod(v, 2) * 2 - 1, floor(v / 2) * 2 - 1)
  const me = game.at(vec2(2, 0))
  const go = game.at(vec2(3, 0))
  const e = game.at(vec2(4, 0))
  const eye = game.at(vec2(5, 0))
  if (i < 15.5) {
    const along = vec2(-sin(me.z) * go.w, cos(me.z) * go.w)
    const run = 0.05 + i * 0.03
    const to = vec2(leap(go.z) - me.xy)
    const good = step(abs(to.x * along.y - to.y * along.x), reach(go.z + 1) * SMALL) * step(0, dot(to, along))
    const at = seen(me.x + along.x * run, me.y + along.y * run)
    const power = (1 - me.w) * eye.w * (1 - i / 16) * (0.16 + 0.5 * good)
    const wide = 3.4 / res.y
    return { at: vec2((at.x + side.x * wide / ratio()) * 2 - 1, (at.y + side.y * wide) * 2 - 1), a: vec4(side, power, 0), b: vec4(cold(), 0), hide: power < 0.01 }
  }
  const k = i - 16
  const a = noise(k, 3 + go.z) * TAU
  const open = 1 - exp(e.y * -1.6)
  const r = girth(go.z) + GAP + (noise(k, 5) - 0.5) * (0.015 + 0.09 * open) + 0.03 * open
  const from = atan(me.y, me.x)
  const turned = mix(from + (a - 3.1416) * 0.1, a, open)
  const at = seen(cos(turned) * r, sin(turned) * r)
  const wide = (1.6 + 2.6 * noise(k, 7) * noise(k, 7)) / res.y
  const power = step(e.x, 2.5) * step(0.5, e.x) * exp(e.y * -1.5) * smoothstep(0, 0.15, e.y) * (0.2 + 0.6 * noise(k, 9)) * (0.6 + 0.4 * step(1.5, e.x))
  return { at: vec2((at.x + side.x * wide / ratio()) * 2 - 1, (at.y + side.y * wide) * 2 - 1), a: vec4(side, power, 0), b: vec4(vec3(mix(hot(), vec3(1, 0.95, 0.88), 0.5)), 0), hide: power < 0.01 }
}, s => {
  const r = dot(s.a.xy, s.a.xy)
  return vec4(s.b.rgb * (exp(r * -3.4) * smoothstep(1, 0.7, r) * s.a.z), 0)
})

// ---------------------------------------------------------------- the craft

const block = (q: vec3, bounds: vec3, edge: number): number => {
  const d = vec3(abs(q) - bounds)
  return length(vec3(max(d, vec3(0, 0, 0)))) + min(max(d.x, max(d.y, d.z)), 0) - edge
}

const rod = (q: vec3, a: vec3, b: vec3, thick: number): number => {
  const to = vec3(b - a)
  const p = vec3(q - a)
  return length(vec3(p - to * clamp(dot(p, to) / dot(to, to), 0, 1))) - thick
}

// A probe in its own measures: 1 is half the span of its wings, the nose looks to +x. How far x, what y: 0 foil, 1 wing, 2 white paint, 3 dark metal.
const probe = (q: vec3): vec2 => {
  const m = vec3(q.x, abs(q.y), q.z)
  let near = vec2(block(vec3(q - vec3(0.03, 0, 0)), vec3(0.19, 0.11, 0.1), 0.02), 0)
  const wing = block(vec3(m - vec3(-0.02, 0.62, 0)), vec3(0.17, 0.36, 0.004), 0.004)
  near = wing < near.x ? vec2(wing, 1) : near
  // The dish: a shell cut from a ball, looking ahead and up.
  const d = vec3(q - vec3(0.13, 0, 0.2))
  const look = dot(d, vec3(0.6, 0, 0.8))
  const side = sqrt(max(dot(d, d) - look * look, 0))
  const shell = max(abs(length(vec2(side, look - 0.26)) - 0.3) - 0.007, side - 0.2)
  const dish = max(shell, look - 0.06)
  near = dish < near.x ? vec2(dish, 2) : near
  // Engine, struts and booms.
  const bell = max(abs(length(q.yz) - 0.045 - clamp(-0.17 - q.x, 0, 0.16) * 0.45) - 0.009, abs(q.x + 0.25) - 0.08)
  const bones = min(rod(m, vec3(-0.02, 0.1, 0), vec3(-0.02, 0.3, 0), 0.013), min(rod(q, vec3(0.13, 0, 0.1), vec3(0.29, 0, 0.41), 0.008), rod(q, vec3(0.2, -0.08, -0.05), vec3(0.6, -0.14, -0.07), 0.008)))
  const dark = min(bell, bones)
  return dark < near.x ? vec2(dark, 3) : near
}

// From the window to the craft: turned by its heading (c and n are cosine and sine), then leaning, so that we see it from above and a little from the side.
const aboard = (w: vec3, c: number, n: number): vec3 => {
  const a = w.x * c + w.y * n
  const b = w.y * c - w.x * n
  const z = w.z * 0.8253 - b * 0.5646
  return vec3(a * 0.9553 + z * 0.2955, b * 0.8253 + w.z * 0.5646, z * 0.9553 - a * 0.2955)
}

// One ray: colour and cover. The star, the light that comes back from the world below, and how much of the star is seen.
const glance = (o: vec3, d: vec3, star: vec3, below: vec3, lit: number): vec4 => {
  let t = 0
  let near = vec2(1, 0)
  for (let i = 0; i < 26; i++) {
    near = probe(vec3(o + d * t))
    if (near.x < 0.003 || t > 2.6) {
      break
    }
    t += near.x * 0.95
  }
  if (near.x > 0.012) {
    return vec4(0, 0, 0, 0)
  }
  const q = vec3(o + d * t)
  const e = 0.004
  let n = normalize(vec3(vec3(1, -1, -1) * probe(vec3(q + vec3(e, -e, -e))).x + vec3(-1, -1, 1) * probe(vec3(q + vec3(-e, -e, e))).x + vec3(-1, 1, -1) * probe(vec3(q + vec3(-e, e, -e))).x + vec3(1, 1, 1) * probe(vec3(q + vec3(e, e, e))).x))
  if (near.y < 0.5) {
    // Foil is never flat.
    const w = lumps(vec3(q * 17))
    n = normalize(vec3(n + vec3(w.x - 0.5, w.y - 0.5, w.x - w.y) * 0.9))
  } else if (near.y < 1.5) {
    // The wings are bent a little: so the sun runs over them as a streak.
    n = normalize(vec3(n + vec3((q.x + 0.02) * 0.5, (q.y - (q.y < 0 ? -0.62 : 0.62)) * 0.55, 0)))
  }
  // Its own shadow.
  let free = lit
  let far = 0.03
  for (let i = 0; i < 8; i++) {
    const h = probe(vec3(q + n * 0.01 + star * far)).x
    free = min(free, clamp(h * 14, 0, 1) * lit)
    far += clamp(h, 0.03, 0.16)
  }
  const bright = max(dot(n, star), 0) * free
  const bounce = max(dot(n, below) * 0.6 + 0.4, 0)
  const gleam = max(dot(n, normalize(vec3(star - d))), 0)
  const base = near.y < 0.5 ? vec3(1, 0.62, 0.2) : near.y < 1.5 ? vec3(0.022, 0.05, 0.15) : near.y < 2.5 ? vec3(0.82, 0.81, 0.78) : vec3(0.2, 0.195, 0.19)
  const shine = near.y < 0.5 ? pow(gleam, 16) * 2.6 : near.y < 1.5 ? pow(gleam, 260) * 2.2 + pow(gleam, 24) * 0.22 : near.y < 2.5 ? pow(gleam, 12) * 0.2 : pow(gleam, 20) * 0.8
  // On the night side a thin rim in the colour of the sky keeps its outline clear.
  const rim = pow(1 - max(-dot(n, d), 0), 3)
  let color = vec3(base * (bright * 2.1 + bounce * 0.13 + 0.035) + mix(vec3(1, 1, 1), base, near.y < 0.5 ? 0.65 : 0) * (shine * free) + cold() * (rim * 0.3 + (near.y < 0.5 ? 0.02 : 0.006)))
  if (near.y > 0.5 && near.y < 1.5) {
    // Cells and frames.
    const m = vec2(q.x + 0.02, abs(q.y) - 0.62)
    const frame = max(smoothstep(0.15, 0.165, abs(m.x)), smoothstep(0.012, 0.005, abs(abs(abs(m.y) - 0.18) - 0.18) - 0.004))
    color = vec3(color + vec3(0.7, 0.69, 0.66) * (frame * (bright * 0.9 + 0.07)))
  }
  return vec4(color, 1)
}

const craft = shapes({ count: 4, instances: 1, cover: 0.016, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const me = game.at(vec2(2, 0))
  const go = game.at(vec2(3, 0))
  const eye = game.at(vec2(5, 0))
  const at = seen(me.x, me.y)
  const side = vec2(mod(v, 2) * 2 - 1, floor(v / 2) * 2 - 1)
  const big = 0.066 * (0.3 + 0.7 * ruler())
  const head = me.w > 0.5 ? atan(go.y, go.x) : me.z + 1.5707963 * go.w
  // In the shadow of its world the star is hidden.
  const p = vec3(me.xy / girth(go.z), 0)
  const along = dot(p, SUN)
  const lit = me.w > 0.5 || along > 0 ? 1 : smoothstep(0.92, 1.08, length(vec3(p - SUN * along)))
  return { at: vec2((at.x + side.x * big * 1.1 / ratio()) * 2 - 1, (at.y + side.y * big * 1.1) * 2 - 1), a: vec4(side * 1.1, eye.w, 1 / (big * res.y)), b: vec4(head, lit, me.x, me.y), hide: eye.w < 0.01 }
}, s => {
  const c = cos(s.b.x)
  const n = sin(s.b.x)
  const star = aboard(SUN, c, n)
  const below = aboard(vec3(vec2(s.b.zw / max(length(s.b.zw), 0.001) * -1), 0), c, n)
  const d = aboard(vec3(0, 0, -1), c, n)
  let sum = vec4(0, 0, 0, 0)
  // Three rays for each pixel keep its thin parts steady.
  for (let k = 0; k < 3; k++) {
    const x = s.a.x + (k - 1) * 0.33 * s.a.w
    const y = s.a.y + (k == 1 ? 0.33 : -0.17) * s.a.w
    sum = vec4(sum + glance(aboard(vec3(x, y, 1.3), c, n), d, star, below, s.b.y) / 3)
  }
  // Its warm lamp, and the light of the engine.
  const o = aboard(vec3(s.a.xy, 1.3), c, n)
  const lamp = length(vec3(vec3(-0.1, 0, 0.15) - o - d * dot(vec3(-0.1, 0, 0.15) - o, d)))
  const jet = length(vec3(vec3(-0.36, 0, 0) - o - d * dot(vec3(-0.36, 0, 0) - o, d)))
  const power = game.at(vec2(2, 0)).w
  const glow = vec3(vec3(1, 0.56, 0.22) * (exp(lamp * lamp * -520) * 2.2 + exp(lamp * -12) * 0.2) + mix(hot(), vec3(1, 0.95, 0.9), 0.4) * ((exp(jet * jet * -260) * 2.4 + exp(jet * -9) * 0.3) * (0.45 + 0.55 * power)))
  const edge = smoothstep(1.1, 0.8, length(s.a.xy))
  return vec4(vec3(sum.rgb + glow * edge) * s.a.z, sum.a * s.a.z)
})

// ---------------------------------------------------------------- numbers

const stroke = (x: number, y: number, ax: number, ay: number, bx: number, by: number): number => {
  const ux = bx - ax
  const uy = by - ay
  const t = clamp(((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy), 0, 1)
  return length(vec2(x - ax - ux * t, y - ay - uy * t))
}

// Part of a ring, from one angle to another, in turns.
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

// Ten digits, as distances to their lines.
const font = buffer({ size: [640, 96], once: true }, p => {
  const n = floor(p.uv.x * 10)
  return vec4(glyph(n, (fract(p.uv.x * 10) - 0.5) * 1.05, (p.uv.y - 0.5) * 1.4), 0, 0, 1)
})

const digit = (x: number, y: number, value: number, count: number): number => {
  const col = floor(x)
  if (col < 0 || col >= count || y < -0.2 || y > 1.2) {
    return 1
  }
  const n = mod(floor(value / pow(10, count - 1 - col) + 0.0005), 10)
  return font.sample(vec2((n + clamp(fract(x), 0.02, 0.98)) / 10, clamp((y - 0.5) / 1.4 + 0.5, 0.01, 0.99))).x
}

// Score to the right of the message box: points, combo, best and level.
const hud = shapes({ count: 4, instances: 1, cover: 0.028, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const from = composer.z > 0.1 ? composer.z : 0.8
  const tall = min(0.05, (1 - from) * ratio() * 0.24)
  const hx = (mod(v, 2) * 2 - 1) * 2.5
  const hy = floor(v / 2) * 3.2 - 1.2
  return { at: vec2(((from + 1) * 0.5 + hx * tall / ratio()) * 2 - 1, (max((composer.y + composer.w) * 0.5, 0.075) + hy * tall) * 2 - 1), a: vec4(hx, hy, 0.9 / (tall * size.y), 0) }
}, s => {
  const now = game.at(vec2(0, 0))
  const x = s.a.x
  const y = s.a.y
  const soft = s.a.z
  const cool = cold()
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

const spark = buffer({ scale: 0.25, float: 16, filter: 'mipmap' }, p => {
  const o = vec2(0.25 / res)
  const all = vec3((stage.sample(vec2(p.uv - o)).rgb + stage.sample(vec2(p.uv + o)).rgb + stage.sample(vec2(p.uv.x + o.x, p.uv.y - o.y)).rgb + stage.sample(vec2(p.uv.x - o.x, p.uv.y + o.y)).rgb) * 0.25)
  return vec4(vec3(all * smoothstep(0.55, 1.7, max(all.x, max(all.y, all.z)))), 1)
})

// Light spreads: ever wider and fainter.
const bloom = buffer({ scale: 0.25, float: 16 }, p => {
  let sum = vec3(0, 0, 0)
  for (let k = 0; k < 6; k++) {
    const w = pow(2, k) / size.y * 3.4
    const o = vec2(w / ratio(), w)
    sum = vec3(sum + (spark.sample(vec2(p.uv + o), k).rgb + spark.sample(vec2(p.uv - o), k).rgb + spark.sample(vec2(p.uv.x + o.x, p.uv.y - o.y), k).rgb + spark.sample(vec2(p.uv.x - o.x, p.uv.y + o.y), k).rgb) / (1.35 + k * 0.35))
  }
  return vec4(sum * 0.07, 1)
})

// Darker where words have no box of their own: the sidebar and the message box.
const quiet = (uv: vec2): number => {
  const side = smoothstep(430, 170, uv.x * size.x) * step(900, size.x) * 0.66
  const q = vec2(abs(uv - (composer.xy + composer.zw) * 0.5) * size - (composer.zw - composer.xy) * 0.5 * size + 18)
  const boxed = step(0.1, composer.z) * smoothstep(1, -1, length(max(q, vec2(0, 0))) + min(max(q.x, q.y), 0) - 18) * 0.6
  return 1 - max(side, boxed)
}

// The finished picture, as light.
const film = (uv: vec2): vec3 => {
  const rim = length(vec2((uv - 0.5) * vec2(1, 0.8)))
  const hurt = game.at(vec2(1, 0)).y * 0.055 * smoothstep(0.35, 0.9, rim * 1.2)
  const color = vec3((stage.sample(uv).rgb + bloom.sample(uv).rgb + fire() * hurt) * (quiet(uv) * (1.12 - rim * rim * 0.9)))
  return vec3(clamp(color * (color * 2.51 + 0.03) / (color * (color * 2.43 + 0.59) + 0.14), 0, 1))
}

// ---------------------------------------------------------------- the guard against flashing

// A large window shows the same flicker on more points, so there the guard acts earlier.
const early = (): number => {
  return clamp(1.27 - 0.27 * size.x * size.y / 1000000, 0.35, 1)
}

// How often each point swings between light and dark: x its last extreme, y direction and the swings of the last
// three half seconds (one digit each), z whether that is too often, w whether this half second is an odd one.
const guard: Buffer = buffer({ scale: 0.125, float: 16, filter: 'mipmap' }, p => {
  const old = guard.at(p.cell)
  const o = vec2(min(size.x, size.y) / 800 / size.x, min(size.x, size.y) / 800 / size.y)
  const mean = vec3(film(vec2(p.uv.x - o.x, p.uv.y - o.y)) + film(vec2(p.uv.x + o.x, p.uv.y - o.y)) + film(vec2(p.uv.x - o.x, p.uv.y + o.y)) + film(vec2(p.uv.x + o.x, p.uv.y + o.y)))
  const v = dot(mean, vec3(0.32, 0.55, 0.22)) * 0.25
  const way = old.y < 0 ? -1 : 1
  const swings = abs(old.x - v) > 0.07 && (old.x - v) * way > 0
  const beat = fract(time * 2)
  const odd = mod(floor(time * 2), 2)
  const kept = floor(max(abs(old.y) - 0.5, 0))
  const all = abs(old.w - odd) > 0.5 ? mod(kept, 100) * 10 : kept
  const next = swings && mod(all, 10) < 8.5 ? all + 1 : all
  const count = mod(next, 10) + mod(floor(next / 10), 10) + floor(next / 100) * (1 - beat)
  return vec4(swings ? v : way > 0 ? max(old.x, v) : min(old.x, v), (swings ? -way : way) * (1 + next), smoothstep(4.5, 6, count + (1 - early()) * 2.5), odd)
})

// Only where a large patch flashes too often, its brightest light is held back for a moment. The picture stays sharp and the dark parts do not change.
const calm: Buffer = buffer({ scale: 0.0625, float: 16 }, p => {
  const old = calm.sample(p.uv).x
  const o = vec2(48 / size)
  const here = (guard.sample(vec2(p.uv.x - o.x, p.uv.y - o.y), 3).z + guard.sample(vec2(p.uv.x + o.x, p.uv.y - o.y), 3).z + guard.sample(vec2(p.uv.x - o.x, p.uv.y + o.y), 3).z + guard.sample(vec2(p.uv.x + o.x, p.uv.y + o.y), 3).z) * 0.25
  const wide = early()
  const want = smoothstep(0.2 * wide, 0.4 * wide, guard.sample(p.uv, 4.5 + min(log(min(size.x, size.y) / 800) * 1.4427, 0)).z) * smoothstep(0, 0.22, here)
  return vec4(mix(old, want, 1 - exp(-dt * (want > old ? 18 : 1.1))), 0, 0, 1)
})

export default shader({
  fps: 60,
  passes: [game, font, grit, lands, skies, air, grooves, night, sight, faces, stage, stars, worlds, moons, rings, lines, lights, craft, hud, spark, bloom, guard, calm, picture(p => {
    const light = film(p.uv)
    const c = vec3(pow(vec3(light / (1 + calm.sample(p.uv).x * 11 * dot(light, vec3(0.3, 0.5, 0.2)))), vec3(0.4545, 0.4545, 0.4545)))
    // A little grain, against bands.
    return vec4(vec3(clamp(c + (fract(52.9829 * fract(p.pixel.x * 0.06711 + p.pixel.y * 0.00584)) - 0.5) * 0.008, 0, 1)), 1)
  })],
})

import { type Buffer, abs, atan, buffer, clamp, composer, cos, dot, dt, exp, first, floor, fract, fresh, fwidth, length, max, min, mix, mod, normalize, picture, pointers, pow, res, shader, shapes, sign, sin, size, smoothstep, sqrt, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Crystals: three marbles of light, one bar of glass and a wall of cut glass, in a cathedral at night.
const TAU = 6.2831853

// The nave, in steps of a man's height or so: how far the great window is, how high the eye, the piers, the bays, the window.
const END = 10
const EYE = 1.7
const WIDE = 4.2
const BAY = 1.9
const ROSE = 3.6
const RIM = 2.7

// The moon stands behind it, up on the right: how far the light moves sideways and down for each step towards us.
const SLANT = 0.45
const TOP = 0.95

// How long a block of glass is, for one half of its height; and half the gap between two blocks, in window heights.
const LONG = 1.95
const GAP = 0.0024

// How much each colour counts in a flash.
const GLARE = vec3(0.32, 0.55, 0.22)

const ratio = (): number => {
  return size.x / size.y
}

const noise = (a: number, b: number): number => {
  return fract(sin(a * 127.1 + b * 311.7) * 43758.5453)
}

// Where all lines into the depth meet: on the right, clear of the words; in a narrow window in the middle.
const eyeAt = (): vec2 => {
  return vec2(mix(0.5, 0.83, clamp((ratio() - 0.8) / 0.7, 0, 1)), 0.47)
}

const lens = (): number => {
  return mix(0.78, 1, clamp((ratio() - 0.6) / 0.9, 0, 1))
}

// From the window to a direction in the nave (x, y, 1).
const look = (uv: vec2): vec2 => {
  const c = eyeAt()
  return vec2((uv.x - c.x) * ratio() / lens(), (uv.y - c.y) / lens())
}

// Eighteen candles: thirteen on the steps, five on tall stands along the piers. The foot of each flame.
const flameAt = (n: number): vec3 => {
  if (n > 12.5) {
    return vec3(-3.3, 1.18, END - (n - 12) * BAY)
  }
  return vec3((n - 6) * 0.41, 0.4 + 0.15 * noise(n, 5) + 0.1 * mod(n, 2), END - 1 + 0.3 * mod(n, 2))
}

// How hard it has become: 0 at the start, towards 1 as the score grows.
const hard = (): number => {
  const points = game.at(vec2(0, 0)).x
  return points / (points + 260)
}

// Every wall has its own four lights: the deep glass, the warm glass, the moon, and a rare one for a few panes.
const lightsOf = (which: number, n: number): vec3 => {
  const k = floor(n)
  const t = smoothstep(0, 1, n - k)
  if (which < 0.5) {
    const ink = [vec3(0.004, 0.42, 0.22), vec3(0.76, 0.01, 0.035), vec3(0.02, 0.1, 0.88), vec3(0.46, 0.085, 0.13), vec3(0.09, 0.4, 0.6), vec3(0.004, 0.42, 0.22)]
    return vec3(mix(ink[k]!, ink[k + 1]!, t))
  }
  if (which < 1.5) {
    const ink = [vec3(1, 0.5, 0.07), vec3(1, 0.32, 0.025), vec3(0.88, 0.8, 0.72), vec3(0.95, 0.52, 0.36), vec3(0.98, 0.37, 0.12), vec3(1, 0.5, 0.07)]
    return vec3(mix(ink[k]!, ink[k + 1]!, t))
  }
  if (which < 2.5) {
    const ink = [vec3(0.62, 0.92, 0.95), vec3(0.9, 0.8, 0.88), vec3(0.62, 0.8, 1), vec3(0.92, 0.85, 0.86), vec3(0.78, 0.94, 1), vec3(0.62, 0.92, 0.95)]
    return vec3(mix(ink[k]!, ink[k + 1]!, t))
  }
  const ink = [vec3(0.015, 0.13, 0.8), vec3(0.1, 0.05, 0.75), vec3(0.42, 0.03, 0.5), vec3(0.19, 0.1, 0.5), vec3(0.01, 0.1, 0.62), vec3(0.015, 0.13, 0.8)]
  return vec3(mix(ink[k]!, ink[k + 1]!, t))
}

const deep = (): vec3 => {
  return game.at(vec2(6, 0)).rgb
}

const warm = (): vec3 => {
  return game.at(vec2(7, 0)).rgb
}

const pale = (): vec3 => {
  return game.at(vec2(8, 0)).rgb
}

const rare = (): vec3 => {
  return game.at(vec2(10, 0)).rgb
}

// Everything made once knows only how much there is of each light; the colours come here.
const dye = (v: vec4): vec3 => {
  return vec3(deep() * v.x + warm() * v.y + pale() * v.z + rare() * v.w)
}

// ---------------------------------------------------------------- the game

// The play field, in window heights from the left edge: its middle and its width. It leaves out the sidebar.
const field = (): vec2 => {
  const mid = composer.z > 0.1 ? (composer.x + composer.z) * 0.5 : 0.5
  const left = clamp(mid * 2 - 1, 0, 0.4)
  return vec2((0.5 + left * 0.5) * ratio(), (1 - left) * ratio())
}

// The room a brick has in the wall: 12 across, 6 down.
const cellOf = (): vec2 => {
  const wide = field().y * 0.94 / 12
  return vec2(wide, min(0.058, wide * 0.56))
}

const seatOf = (col: number, row: number): vec2 => {
  const c = cellOf()
  return vec2(field().x + (col - 5.5) * c.x, TOP - (row + 0.5) * c.y)
}

const orbSize = (): number => {
  return min(0.02, cellOf().x * 0.3)
}

const barSize = (): number => {
  return min(0.112, field().y * 0.13)
}

const low = (): number => {
  return max(composer.w, 0.1) + 0.1
}

// Where something at x is after it has bounced between the side walls.
const fold = (x: number): number => {
  const wide = field().y - 2 * orbSize()
  const left = field().x - wide * 0.5
  return left + wide - abs(mod(x - left, wide * 2) - wide)
}

// Row 0: 0 points, combo, -, best. 1 light, hurt, the next light, joy. 2 bricks left, number of the wall, how long it has been empty, and the joy about it.
//        3 the bar: place, speed, restlessness, 1 + its way since it last turned. 4 its last hit: where, how long ago; and its haste, in its own lengths.
//        5 a brick to aim at, and how many catches there were.
//        6-8 and 10 the four lights. 9 how many bricks broke, how many just now, and for how long none has.
// Row 1: three orbs: place xy, speed zw; from 8 on, the last sixteen breaks: number, where it was hit, how long ago; from 24 on, the candles. Row 2: what last happened to each: where, how long ago, what.
// Events: 1 brick (and 8 times its number), 2 bar, 3 lost, 4 wall.
// Rows 3-8: the bricks, 12 across: 1 whole or 0 gone, and since when. Beside them, 12 and 24 further on, what is special about each: see blockOf.
// Rows 9-11: where each orb has been: place xy, 0 where it jumped, how big it was.
const whole = (col: number, row: number): boolean => {
  const b = game.at(vec2(col, 3 + row))
  return col > -1 && col < 12 && row > -1 && row < 6 && b.x > 0.5 && b.y > 0.45
}

// The brick that a marble at (x, y) runs into: its number, or -1, the way out of it, and how deep it is in.
const touched = (x: number, y: number, vx: number, vy: number): vec4 => {
  const c = cellOf()
  const big = orbSize()
  let near = big
  let found = vec4(-1, 0, 0, 0)
  // A marble is smaller than a brick, so it meets four of them at most.
  for (let k = 0; k < 4; k++) {
    const col = floor((x + (mod(k, 2) * 2 - 1) * big - field().x) / c.x + 6)
    const row = floor((TOP - y - (floor(k / 2) * 2 - 1) * big) / c.y)
    const seat = seatOf(col, row)
    const ox = x - clamp(x, seat.x - c.x * 0.5 + GAP, seat.x + c.x * 0.5 - GAP)
    const oy = y - clamp(y, seat.y - c.y * 0.5 + GAP, seat.y + c.y * 0.5 - GAP)
    const far = length(vec2(ox, oy))
    if (whole(col, row) && far < near && (ox * vx + oy * vy < 0 || far < 0.0001)) {
      near = far
      found = far < 0.0001 ? vec4(row * 12 + col, 0, -sign(vy), abs(vy) * dt) : vec4(row * 12 + col, ox / far, oy / far, big - far)
    }
  }
  return found
}

const orbOf = (i: number, row: number): vec4 => {
  const me = game.at(vec2(i, 1))
  const last = game.at(vec2(i, 2))
  const bar = game.at(vec2(3, 0))
  const f = field()
  const big = orbSize()
  // In a tall window the way up is long, so everything is a little faster. Each orb has a pace of its own.
  const speed = (0.58 + hard() * 0.55) * (1 + 0.4 * smoothstep(1.1, 0.5, f.y)) * (0.94 + 0.06 * i)
  const base = low()
  let vx = me.z
  let vy = me.w
  let x = me.x + vx * dt
  let y = me.y + vy * dt
  let kind = 0
  let spot = vec2(x, y)
  if (abs(vy) < 0.01) {
    x = f.x + (i - 1) * f.y * 0.16
    y = mix(base + 0.03, TOP - 6 * cellOf().y, i * 0.33)
    vx = (i - 1) * 0.2 + 0.1
    vy = 0.5
  } else if (y < base - 0.13) {
    kind = 3
    spot = vec2(x, y)
    x = bar.x
    y = base + big + 0.014
    vx = (i - 1) * 0.28 + 0.07
    vy = 0.5
  }
  const wall = f.y * 0.5 - big
  if (abs(x - f.x) > wall) {
    vx = -sign(x - f.x) * abs(vx)
    x = clamp(x, f.x - wall, f.x + wall)
    kind = max(kind, 4)
    spot = vec2(x - sign(vx) * big, y)
  }
  if (y > 1 - big && vy > 0) {
    vy = -vy
    kind = 4
    spot = vec2(x, 1)
  }
  const top = base + 0.012 + big
  if (vy < 0 && y < top && y > base - 0.03 && abs(x - bar.x) < barSize() + big * 0.95) {
    // It stands on the bar for a moment. One that is caught late, from the side, comes up quickly.
    y = min(y + 0.03, top)
    vy = -vy
    vx = (x - bar.x) * 5.5 + bar.y * 0.12
    // Two that are caught at the same spot, one after the other, part.
    for (let n = 0; n < 3; n++) {
      const q = game.at(vec2(n, 1))
      if (abs(n - i) > 0.5 && q.w > 0 && q.y < y + 0.3 && abs(q.x - q.z / q.w * (q.y - y) - x) < 3 * big && abs(q.z - vx) < 0.3) {
        vx = q.z + (vx < q.z ? -0.3 : 0.3)
      }
    }
    // The last bricks of a wall are hard to find: the bar helps a little, and more when nothing has broken for a while.
    // With no wall there, it sends every marble another way.
    const aim = game.at(vec2(5, 0))
    const left = game.at(vec2(2, 0)).x
    const luck = left < 0.5 ? 0.7 : max(0.8 * smoothstep(12, 4, left), smoothstep(3, 8, game.at(vec2(9, 0)).z))
    // One that is too far away to be hit at once: first over to its side.
    const lead = (aim.x - x) / max(aim.y - base, 0.1)
    vx = mix(vx, lead * (abs(lead) > 1.9 ? 0.35 : 1) * abs(vy), luck)
    kind = 2
    spot = vec2(x, base)
  }
  const hit = touched(x, y, vx, vy)
  if (hit.x > -0.5) {
    const into = vx * hit.y + vy * hit.z
    vx -= 2 * into * hit.y
    vy -= 2 * into * hit.z
    x += hit.w * hit.y
    y += hit.w * hit.z
    kind = 1 + 8 * hit.x
    spot = vec2(x - hit.y * big, y - hit.z * big)
  }
  if (vy < 0 && (me.w > 0 || hit.x > -0.5)) {
    // On its way down. Marbles that would land at the same time do not land too far apart: the bar cannot be everywhere.
    // A player gets most of this help at the start, less and less as the score grows.
    let help = 0.95
    let pace = 11
    for (const q of pointers) {
      if (q.gone <= 0) {
        help = 0.75 - 0.45 * hard()
        pace = 3 + 4 * hard()
      }
    }
    for (let n = 0; n < 6; n++) {
      const q = game.at(vec2(mod(n, 3), 1))
      const other = q.w < -0.01 ? (q.y - base) / -q.w : -1
      if (abs(mod(n, 3) - i) > 0.5 && other > 0) {
        // It always has the same pace, so a slanting way takes longer.
        const slope = vx / -vy
        const fall = (y - base) * sqrt(1 + slope * slope) / speed
        const theirs = fold(q.x + q.z * other)
        const reach = barSize() * (0.75 + pace * abs(other - fall))
        const goal = theirs + clamp(fold(x + slope * (y - base)) - theirs, -reach, reach)
        vx = mix(slope, clamp((goal - x) / (y - base), -1.7, 1.7), help) * -vy
      }
    }
  }
  if (row > 1.5) {
    return kind > 0.5 ? vec4(spot, 0, kind) : vec4(last.xy, min(last.z + max(dt, 0.001), 9), last.w)
  }
  // Never quite level, and never quite upright: it does not fall back into the track it came up on. Where it rattles
  // between the bricks it leans more.
  const least = last.z < 0.35 && kind > 0.5 && abs(kind - 2.5) > 1 ? 0.35 : 0.12
  const lean = (vx < 0 ? -1 : 1) * max(abs(vx), abs(vy) * least)
  const way = normalize(vec2(lean, (vy < 0 ? -1 : 1) * max(abs(vy), abs(lean) * 0.45 + 0.05)))
  return vec4(x, y, way.x * speed, way.y * speed)
}

// Every wall has openings of its own. The first one leaves a pointed arch free before the great window;
// then come an arcade, a lattice, and a gate with steps.
const openAt = (col: number, row: number, wall: number): number => {
  const kind = mod(wall - 1, 4)
  const up = 5.5 - row
  if (kind < 0.5) {
    const mid = (eyeAt().x * ratio() - field().x) / cellOf().x + 6
    return step(abs(col + 0.5 - mid), 1.5 - up * up * 0.085)
  }
  if (kind < 1.5) {
    return step(abs(mod(col, 4) - 1.5), 0.6) * step(up, 2)
  }
  if (kind < 2.5) {
    return step(abs(mod(col + row, 4) - 2), 0.1) * step(abs(mod(col - row + 12, 4) - 2), 0.1)
  }
  return step(abs(col - 5.5) + up, 4.1)
}

const brickOf = (col: number, row: number): vec4 => {
  const me = game.at(vec2(col, 3 + row))
  const wall = game.at(vec2(2, 0))
  const c = cellOf()
  const seat = seatOf(col, row)
  const big = orbSize()
  if (wall.y < 0.5 || wall.z > 1.3) {
    // A new wall grows out of its middle.
    const gone = openAt(col, row, wall.y + 1)
    const late = 0.05 * length(vec2(col - 7, (row - 2.5) * 0.8)) + 0.12 * noise(col, row + 20)
    return vec4(1 - gone, gone > 0.5 ? 9 : -late * step(0.5, wall.y), 0, 0)
  }
  let near = 0
  let soon = 0
  for (let k = 0; k < 3; k++) {
    const h = game.at(vec2(k, 2))
    const q = game.at(vec2(k, 1))
    if (me.x > 0.5 && h.z <= 0 && abs(h.w - 1 - 8 * (row * 12 + col)) < 0.5) {
      return vec4(0, 0, 0, 0)
    }
    // How far beside the way of this marble it is: up through the wall to the ceiling, and down again.
    const up = q.w > 0 ? 1 : 0
    const foot = TOP - 6 * c.y - big
    const out = fold(q.x + q.z * (mix(q.y, 2 - 2 * big - q.y, up) - foot) / max(abs(q.w), 0.01))
    const beside = abs(seat.x - (q.x + out) * 0.5) - abs(q.x - out) * 0.5 - c.x * 0.5 - big
    const ahead = step(seat.y - c.y * 0.5 - big, mix(q.y, 1, up))
    near = max(near, ahead * step(foot, q.y) * step(beside, 0))
    soon = max(soon, ahead * step(foot - 0.4 * max(q.w, 0), q.y) * step(beside, c.x))
  }
  // It waits as a seed while a marble is about, and stops growing while one is in its way: none is caught in a new wall.
  const wait = me.x > 0.5 && (near > 0.5 && me.y < 0.45 || soon > 0.5 && me.y < 0.051)
  return vec4(me.x, min(me.y + dt, wait ? max(me.y, 0.05) : 9), 0, 0)
}

// The bar goes where the mouse is. With no mouse it goes where the next orb will come down, leans towards the one after it, and aims at a brick.
const barOf = (old: vec4): vec4 => {
  const f = field()
  let soon = 9
  let then = 9
  let one = f.x
  let two = f.x
  for (let k = 0; k < 3; k++) {
    const q = game.at(vec2(k, 1))
    const wait = q.w < -0.01 ? max(q.y - low() - orbSize(), 0) / -q.w : 8 + k
    const x = q.w < -0.01 ? fold(q.x + q.z * wait) : mix(f.x, q.x, 0.4)
    if (q.y > low() - 0.02 && wait < soon) {
      then = soon
      two = one
      soon = wait
      one = x
    } else if (q.y > low() - 0.02 && wait < then) {
      then = wait
      two = x
    }
  }
  const aim = game.at(vec2(5, 0))
  const both = smoothstep(0.75, 0.25, then - soon) * step(then, 7)
  const far = barSize() * 0.72
  const side = clamp((aim.x - one) / max(aim.y - low(), 0.1) * 0.1, -far * 0.6, far * 0.6)
  let goal = one + clamp((two - one) * both - side, -far, far) * step(soon, 7)
  let quick = clamp(5 / max(soon, 0.1), 8, 24)
  for (const q of pointers) {
    if (q.gone <= 0) {
      goal = q.where.x * ratio()
      quick = 28
    }
  }
  // It has some weight: it starts and stops softly.
  const reach = f.y * 0.5 - barSize()
  const stop = clamp(goal, f.x - reach, f.x + reach)
  const pull = old.y + (old.x - stop) * quick
  const x = first ? f.x : stop + (old.x - stop + pull * dt) * exp(-dt * quick)
  const v = first ? 0 : (old.y - pull * quick * dt) * exp(-dt * quick)
  // How often it turned back lately, long ways counting more.
  const turned = v * old.y < 0
  const way = max(old.w - 1, 0) + abs(v) * dt
  return vec4(x, v, old.z * exp(-dt * 1.2) + (turned ? min(way * 0.22 / barSize(), 1) : 0), turned ? 1 : 1 + way)
}

// The last sixteen bricks that broke: number, where it was hit, how long ago.
const breakOf = (n: number): vec4 => {
  const me = game.at(vec2(n + 8, 1))
  let next = game.at(vec2(9, 0)).x
  let mine = vec4(me.xyz, first ? 9 : min(me.w + max(dt, 0.001), 9))
  for (let k = 0; k < 3; k++) {
    const h = game.at(vec2(k, 2))
    if (h.z <= 0 && h.w > 0.5 && mod(h.w, 8) < 1.5) {
      if (abs(mod(next, 16) - n) < 0.5) {
        const id = floor(h.w / 8)
        const row = floor(id / 12)
        const c = cellOf()
        const at = vec2((h.xy - seatOf(id - row * 12, row)) / c * 2)
        mine = vec4(id, clamp(at.x, -0.9, 0.9), clamp(at.y, -0.9, 0.9), 0)
      }
      next += 1
    }
  }
  return mine
}

// How far the back of a block lies behind its face, as the eye sees it: towards the point where all lines meet.
const leanOf = (seat: vec2): vec2 => {
  const e = eyeAt()
  return vec2((e.x * ratio() - seat.x) * 0.035, (e.y - seat.y) * 0.05)
}

// What is special about a block. First cell: how its glass wobbles, where in the grain it was cut, and how it bends what is behind.
// Second cell, in half heights of its face: how far its back leans, where the seed is that it grows from, and half its width.
const blockOf = (col: number, row: number, second: boolean): vec4 => {
  const id = row * 12 + col
  if (second) {
    const c = cellOf()
    const tall = c.y * 0.5 - GAP
    const wide = (c.x * 0.5 - GAP) / tall
    return vec4(leanOf(seatOf(col, row)) / tall, (noise(id, 5) - 0.5) * wide, wide)
  }
  return vec4(noise(id, 3), noise(id, 8), (noise(id, 11) - 0.5) * 0.03, (noise(id, 12) - 0.5) * 0.03)
}

// The flame of a candle in the window: where it is, how many steps of the nave a window height is there, and how bright it is: it breathes.
const candleOf = (n: number): vec4 => {
  const f = flameAt(n)
  const e = eyeAt()
  const near = lens() / f.z
  return vec4(e.x * ratio() + f.x * near, e.y + (f.y + 0.03 - EYE) * near, 1 / near, 1 + 0.08 * sin(time * 2.3 + n * 2) * sin(time * 1.4 + n))
}

const game: Buffer = buffer({ size: [48, 12], float: 32, filter: 'nearest' }, p => {
  const i = p.cell.x
  const j = p.cell.y
  if (j > 8.5) {
    const q = game.at(vec2(j - 9, 1))
    const e = game.at(vec2(j - 9, 2))
    const lost = e.w > 2.5 && e.w < 3.5
    // One that falls past the bar dwindles, and grows again where it comes back.
    return i < 0.5 ? vec4(q.xy, lost && e.z <= 0 ? 0 : 1, smoothstep(-0.13, -0.03, q.y - low()) * (lost ? smoothstep(0, 0.3, e.z) : 1)) : game.at(vec2(i - 1, j))
  }
  if (j > 2.5) {
    return i < 11.5 ? brickOf(i, j - 3) : i < 35.5 ? blockOf(mod(i, 12), j - 3, i > 23.5) : vec4(0, 0, 0, 0)
  }
  if (j > 0.5) {
    return i < 2.5 ? orbOf(i, j) : j < 1.5 && i > 7.5 && i < 40.5 ? (i < 23.5 ? breakOf(i - 8) : candleOf(i - 24)) : vec4(0, 0, 0, 0)
  }
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  const wall = game.at(vec2(2, 0))
  if (i > 5.5) {
    if (i < 8.5) {
      return vec4(lightsOf(i - 6, mod(mood.x, 5)), 1)
    }
    const old = game.at(vec2(9, 0))
    let more = 0
    for (let k = 0; k < 3; k++) {
      const h = game.at(vec2(k, 2))
      more += h.z <= 0 && h.w > 0.5 && mod(h.w, 8) < 1.5 ? 1 : 0
    }
    return i < 9.5 ? vec4(mod(old.x + more, 1600), old.y * exp(-dt * 1.6) + more, more > 0 || wall.x < 0.5 ? 0 : old.z + dt, 0) : vec4(lightsOf(3, mod(mood.x, 5)), 1)
  }
  if (i > 4.5) {
    // Any brick that is left will do; with none left, a place on the left, in the middle or on the right. After every
    // catch it is another one, so that the marbles go different ways.
    const seed = game.at(vec2(5, 0)).z + (game.at(vec2(4, 0)).y <= 0 ? 1 : 0)
    let best = -1
    let spot = vec2(field().x + (mod(seed, 3) - 1) * field().y * 0.3, 0.8)
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 12; c++) {
        const rank = noise(c + mod(seed, 64), r) + r * 0.1
        if (game.at(vec2(c, 3 + r)).x > 0.5 && rank > best) {
          best = rank
          spot = vec2(seatOf(c, r))
        }
      }
    }
    return vec4(spot, seed, 0)
  }
  if (i > 2.5) {
    const bar = game.at(vec2(3, 0))
    if (i < 3.5) {
      return barOf(bar)
    }
    let hit = game.at(vec2(4, 0))
    const haste = max(hit.z * exp(-dt * 2.5), abs(bar.y) * 0.112 / barSize())
    hit = vec4(hit.x, first ? 9 : min(hit.y + max(dt, 0.001), 9), haste, 0)
    for (let k = 0; k < 3; k++) {
      const h = game.at(vec2(k, 2))
      if (h.z <= 0 && h.w > 1.5 && h.w < 2.5) {
        hit = vec4((h.x - bar.x) / barSize(), 0, haste, 0)
      }
    }
    return hit
  }
  if (i > 1.5) {
    let left = 0
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 12; c++) {
        left += game.at(vec2(c, 3 + r)).x
      }
    }
    if (wall.y < 0.5 || wall.z > 1.3) {
      return vec4(72, wall.y + 1, 0, wall.w)
    }
    return vec4(left, wall.y, left < 0.5 ? wall.z + dt : 0, mix(wall.w, left < 0.5 ? 1 : 0, 1 - exp(-dt * (left < 0.5 ? 2.2 : 1))))
  }
  let points = now.x
  let combo = now.y
  let hurt = 0
  let joy = 0
  for (let k = 0; k < 3; k++) {
    const h = game.at(vec2(k, 2))
    const lost = h.w > 2.5 && h.w < 3.5
    hurt = lost && h.z < 0.12 ? 1 : hurt
    if (h.z <= 0) {
      if (lost) {
        points = max(points - 10, 0)
        combo = 0
      } else if (mod(h.w, 8) > 0.5 && mod(h.w, 8) < 1.5) {
        combo = min(combo + 0.5, 10)
        points += 1 + floor(combo / 3)
        joy = 1
      }
    }
  }
  if (i < 0.5) {
    return vec4(min(points, 9999), combo, 0, max(now.w, min(points, 9999)))
  }
  // The light changes with every new wall. (A game that starts with points starts with their light.)
  const goal = time < 0.6 ? floor(now.x / 50) : mood.z + step(1.3, wall.z)
  return vec4(time < 0.6 ? goal : mix(mood.x, goal, 1 - exp(-dt * 0.8)), hurt > 0.5 ? min(mood.y + dt * 9, 1) : mood.y * exp(-dt * 2.2), goal, max(joy, mood.w * exp(-dt * 4)))
})

// ---------------------------------------------------------------- made once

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

// Soft noise that repeats every (wx, wy) steps.
const tile = (x: number, y: number, wx: number, wy: number): number => {
  const i = floor(x)
  const j = floor(y)
  const u = smoothstep(0, 1, x - i)
  const v = smoothstep(0, 1, y - j)
  const a = noise(mod(i, wx) + 3, mod(j, wy) + 7)
  const b = noise(mod(i + 1, wx) + 3, mod(j, wy) + 7)
  const c = noise(mod(i, wx) + 3, mod(j + 1, wy) + 7)
  const d = noise(mod(i + 1, wx) + 3, mod(j + 1, wy) + 7)
  return mix(mix(a, b, u), mix(c, d, u), v)
}

// What is in the glass: slow ripples, bubbles, fine streaks; and clouds.
const grain = buffer({ size: [480, 256], once: true, wrap: 'repeat' }, p => {
  const x = p.uv.x
  const y = p.uv.y
  let ripple = 0
  let clouds = 0
  let a = 0.5
  let f = 1
  for (let i = 0; i < 4; i++) {
    ripple += a * tile(x * 7 * f + 3 * i, (y + 0.05 * sin(x * TAU)) * 13 * f, 7 * f, 13 * f)
    clouds += a * tile(x * 4 * f + 7 * i, y * 4 * f + 5, 4 * f, 4 * f)
    a = a * 0.5
    f = f * 2
  }
  let bubble = 0.5
  for (let k = 0; k < 2; k++) {
    const many = 14 + k * 14
    const cx = floor(x * many)
    const cy = floor(y * many)
    const seed = cx * 7 + cy * 131 + k * 53
    const r = 0.05 + 0.2 * pow(max(noise(seed, 5), 0.0001), 3)
    const q = vec2(fract(x * many) - 0.3 - 0.4 * noise(seed, 1), fract(y * many) - 0.3 - 0.4 * noise(seed, 2))
    const d = length(q) / r
    const on = step(0.45, noise(seed, 9))
    const skin = (d - 0.85) * 5
    const spot = vec2(q / r + vec2(0.3, 0.35))
    bubble += on * (exp(-skin * skin) * (0.12 + 0.25 * smoothstep(-0.6, 0.8, (q.y + q.x * 0.6) / r)) + exp(dot(spot, spot) * -10.24) * 0.3 - 0.14 * smoothstep(1, 0.8, d))
  }
  const lines = tile(x * 5, y * 120, 5, 120) * 0.6 + tile(x * 11 + 5, y * 60, 11, 60) * 0.4
  return vec4(ripple, clamp(bubble, 0, 1), lines, clouds)
})

// How far to the nearest line of a lattice of lozenges, and which lozenge.
const lozenge = (u: number, v: number, wide: number): vec3 => {
  const a = (u + v) / wide
  const b = (v - u) / wide
  return vec3(min(0.5 - abs(fract(a) - 0.5), 0.5 - abs(fract(b) - 0.5)) * wide * 0.7071, floor(a), floor(b))
}

// The great window, x and y from -1 to 1: how far inside its glass a spot is. Below 0 it is in the stone.
const opening = (x: number, y: number): number => {
  const r = length(vec2(x, y))
  const turn = atan(x, y) / TAU + 1
  if (r < 0.155) {
    // The heart: a disc and eight small foils.
    const a = (fract(turn * 8 + 0.5) - 0.5) * TAU / 8
    return max(0.053 - r, 0.036 - length(vec2(r * sin(a), r * cos(a) - 0.104)))
  }
  if (r < 0.505) {
    // Twelve tall lights, and a small round one between their heads.
    const a = (fract(turn * 12 + 0.5) - 0.5) * TAU / 12
    const b = TAU / 24 - abs(a)
    const v = r * cos(a)
    const head = v > 0.36 ? 0.132 - length(vec2(r * abs(sin(a)) + 0.045, v - 0.36)) : 1
    return max(min(min(r * sin(b) - 0.011, head), v - 0.178), 0.036 - length(vec2(r * sin(b), r * cos(b) - 0.452)))
  }
  if (r < 0.925) {
    // Twenty-four lights with three-lobed heads, and round ones between them.
    const a = (fract(turn * 24 + 0.5) - 0.5) * TAU / 24
    const b = TAU / 48 - abs(a)
    const u = r * sin(a)
    const v = r * cos(a)
    const body = v > 0.768 ? -1 : min(r * sin(b) - 0.009, v - 0.533)
    const lobes = max(0.051 - length(vec2(u, v - 0.826)), 0.05 - length(vec2(abs(u) - 0.041, v - 0.77)))
    return max(max(body, lobes), 0.04 - length(vec2(r * sin(b), r * cos(b) - 0.872)))
  }
  // A border of beads.
  const a = (fract(turn * 72) - 0.5) * TAU / 72
  return min(min(r - 0.937, 0.985 - r), r * (TAU / 144 - abs(a)) - 0.004)
}

// How much of each of the four lights comes through its glass.
const rose = (x: number, y: number, soft: number): vec4 => {
  const r = length(vec2(x, y))
  const turn = atan(x, y) / TAU + 1
  const glass = opening(x, y)
  let lead = 1
  let ink = vec4(0, 0, 0, 0)
  let id = 0
  if (r < 0.155) {
    const n = floor(turn * 8 + 0.5)
    lead = min(abs(r - 0.036), r > 0.06 ? abs(glass - 0.011) : 1)
    ink = r < 0.036 ? vec4(0, 0.35, 0.9, 0) : r < 0.06 ? vec4(0, 1, 0, 0) : glass > 0.011 ? vec4(0, 0.25, 0.75, 0) : vec4(0.2, 0, 0, 1)
    id = r < 0.06 ? 3 : 10 + mod(n, 8)
  } else if (r < 0.505) {
    const n = floor(turn * 12 + 0.5)
    const a = (turn * 12 - n) * TAU / 12
    const u = r * sin(a)
    const v = r * cos(a)
    const b = TAU / 24 - abs(a)
    const q = length(vec2(r * sin(b), r * cos(b) - 0.452))
    if (q < 0.04) {
      lead = abs(q - 0.017)
      ink = q < 0.017 ? vec4(0, 0.2, 0.75, 0) : vec4(0.1, 0, 0, 1)
      id = 40 + floor(turn * 12)
    } else {
      const m = length(vec2(u, v - 0.315))
      const m2 = length(vec2(u, v - 0.418))
      const net = lozenge(u, v, 0.052)
      if (glass < 0.0135) {
        // A string of beads along the stone.
        const bead = mod(floor(v * 26), 3)
        lead = min(abs(glass - 0.0135), (0.5 - abs(fract(v * 26) - 0.5)) / 26)
        id = 60 + n * 40 + floor(v * 26) + step(0, u) * 20
        ink = bead < 0.5 ? vec4(0, 1, 0, 0) : bead < 1.5 ? vec4(1, 0, 0, 0) : vec4(0, 0.1, 0.55, 0)
      } else if (m < 0.062) {
        const petals = 0.5 + 0.5 * cos(atan(u, v - 0.315) * 6)
        const leaf = 0.024 + 0.02 * petals
        lead = min(min(abs(m - 0.062), abs(m - 0.049)), min(abs(m - leaf) * 0.8, abs(m - 0.011)))
        ink = m > 0.049 ? vec4(0, 1, 0, 0) : m > leaf ? vec4(0.12, 0, 0, 1) : m > 0.011 ? vec4(0.05, 0.12, 0.7, 0) : vec4(0, 1, 0, 0)
        id = 500 + n + (m > 0.049 ? 20 : m > leaf ? 40 : m > 0.011 ? 60 : 80)
      } else if (m2 < 0.03) {
        lead = min(abs(m2 - 0.03), abs(m2 - 0.014))
        ink = m2 > 0.014 ? vec4(0.1, 0, 0, 1) : vec4(0, 1, 0.1, 0)
        id = 600 + n
      } else {
        lead = min(net.x, min(m - 0.062, m2 - 0.03))
        id = 700 + n * 13 + net.y * 7 + net.z * 3 + step(0, u) * 50
        ink = mod(net.y + net.z, 3) < 0.5 ? vec4(0.25, 0.75, 0, 0) : vec4(1, 0.02, 0.02, 0)
      }
    }
  } else if (r < 0.925) {
    const n = floor(turn * 24 + 0.5)
    const a = (turn * 24 - n) * TAU / 24
    const u = r * sin(a)
    const v = r * cos(a)
    const b = TAU / 48 - abs(a)
    const odd = mod(n, 2)
    const q = length(vec2(r * sin(b), r * cos(b) - 0.872))
    if (q < 0.044) {
      const four = 0.012 + 0.01 * abs(cos(atan(r * sin(b), r * cos(b) - 0.872) * 2))
      lead = min(abs(q - four), abs(q - 0.032))
      ink = q < four ? vec4(0, 0.25, 0.7, 0) : q < 0.032 ? vec4(0.1, 0, 0, 1) : vec4(0, 0.95, 0, 0)
      id = 900 + floor(turn * 24)
    } else {
      const m = length(vec2(u, v - 0.62))
      const m2 = length(vec2(u, v - 0.722))
      const m3 = length(vec2(u, v - 0.822))
      const net = lozenge(u, v, 0.046)
      if (glass < 0.0115 && v < 0.768) {
        const bead = mod(floor(v * 27), 3)
        lead = min(abs(glass - 0.0115), (0.5 - abs(fract(v * 27) - 0.5)) / 27)
        id = 1000 + n * 40 + floor(v * 27) + step(0, u) * 20
        ink = bead < 0.5 ? vec4(0, 1, 0, 0) : bead < 1.5 ? vec4(1, 0, 0, 0) : vec4(0, 0.1, 0.5, 0)
      } else if (min(m, m2) < 0.046) {
        const c = min(m, m2)
        const w = m < m2 ? v - 0.62 : v - 0.722
        const petals = 0.017 + 0.013 * abs(cos(atan(u, w) * (m < m2 ? 2 : 2.5)))
        lead = min(min(abs(c - 0.046), abs(c - 0.036)), min(abs(c - petals) * 0.8, abs(c - 0.0075)))
        ink = c > 0.036 ? vec4(0, 1, 0, 0) : c > petals ? (odd > 0.5 ? vec4(0.1, 0, 0, 1) : vec4(0.9, 0, 0.02, 0)) : c > 0.0075 ? vec4(0.05, 0.12, 0.62, 0) : vec4(0, 1, 0, 0)
        id = 2000 + n * 3 + (m < m2 ? 100 : 200) + (c > 0.036 ? 20 : c > petals ? 40 : 60)
      } else if (m3 < 0.027) {
        lead = min(abs(m3 - 0.027), abs(m3 - 0.013))
        ink = m3 > 0.013 ? vec4(0.02, 0.95, 0, 0) : vec4(0, 0.1, 0.6, 0)
        id = 2600 + n
      } else {
        lead = min(net.x, min(min(m, m2) - 0.046, m3 - 0.027))
        id = 3000 + n * 17 + net.y * 7 + net.z * 3 + step(0, u) * 50
        ink = mod(net.y - net.z, 3) < 0.5 ? (odd > 0.5 ? vec4(0.3, 0.6, 0, 0) : vec4(0.2, 0, 0, 0.9)) : vec4(1, 0.015, 0.01, 0)
      }
    }
  } else {
    const n = floor(turn * 72)
    const a = (turn * 72 - n - 0.5) * TAU / 72
    const m = length(vec2(r * sin(a), r * cos(a) - 0.961))
    const odd = mod(n, 3)
    lead = odd < 0.5 ? abs(m - 0.016) : 1
    ink = odd < 0.5 ? (m < 0.016 ? vec4(0, 0.2, 0.65, 0) : vec4(0, 0.95, 0, 0)) : odd < 1.5 ? vec4(0.95, 0.02, 0.01, 0) : vec4(0.25, 0, 0, 0.85)
    id = 4000 + n
  }
  // Every piece of glass has its own depth of colour, streaks, and dirt along the lead.
  const own = noise(id, 3)
  const tone = noise(id, 7)
  const way = noise(id, 11) * TAU
  const streak = tile((x * cos(way) + y * sin(way)) * 90 + id, (y * cos(way) - x * sin(way)) * 22 + 90, 1e4, 1e4)
  ink = vec4(ink * (1 - 0.25 * tone) + vec4(0, 0, 0.05 * tone * tone, 0))
  const body = (0.3 + 1.1 * own * own) * (0.7 + 0.55 * streak)
  const dirt = 1 - 0.6 * exp(-min(lead, glass) * 130)
  // The moon stands behind it.
  const moon = vec2(x - 0.1, y - 0.04)
  const near = dot(moon, moon)
  const light = 0.75 + 1.5 * exp(-near * 2.6) + 2.2 * exp(-near * 16)
  const clear = smoothstep(-soft, soft, glass) * smoothstep(0.0027 - soft, 0.0027 + soft, lead)
  return vec4(vec4(ink * (body * dirt) + vec4(0, 0.03, 0.2, 0) * exp(-near * 12)) * (light * clear))
}

// The window again, small, for its light on the stone and in the air.
const pane = buffer({ size: [1024, 1024], once: true, filter: 'mipmap' }, p => {
  const x = (p.uv.x * 2 - 1) * 1.04
  const y = (p.uv.y * 2 - 1) * 1.04
  return vec4(rose(x, y, 0.003) * (0.4 * step(length(vec2(x, y)), 1)))
})

const paneAt = (x: number, y: number, lod: number): vec4 => {
  return vec4(pane.sample(vec2(x / RIM / 2.08 + 0.5, (y - ROSE) / RIM / 2.08 + 0.5), lod + 1) * (2.5 * step(length(vec2(x, y - ROSE)), RIM * 1.03)))
}

// Distance to the stone of the nave. x from its middle, y up from the floor, z away from the eye.
const hall = (q: vec3): number => {
  const x = abs(q.x)
  const side = x - WIDE
  const near = mod(q.z - END + BAY * 0.5, BAY) - BAY * 0.5
  const w = BAY * 0.5 - abs(near)
  const y = q.y
  // A pier: a core with eight thin shafts, a wide foot and a capital.
  const r = length(vec2(side, near))
  const a = mod(atan(near, side) + 0.3927, 0.7854) - 0.3927
  const flare = 0.11 * smoothstep(0.56, 0.3, y) + 0.05 * smoothstep(0.66, 0.63, y) + 0.05 * smoothstep(0.27, 0.25, y) + 0.13 * smoothstep(2.78, 3.05, y) + 0.05 * smoothstep(3.05, 3.07, y) + 0.035 * smoothstep(0.05, 0.03, abs(y - 2.74))
  const pier = max(min(length(vec2(r * cos(a) - 0.245, r * sin(a))) - 0.062, r - 0.2) - flare, y - 3.2)
  // The wall above, with a pointed opening in every bay, in two steps.
  const v = max(y - 3.15, 0)
  const open = v > 0 ? length(vec2(w + 0.48, v)) - 1.1 : w - 0.62
  const wall = min(max(max(abs(side) - 0.3, -open), 3.12 - y), max(max(abs(side) - 0.17, -open - 0.1), 3.12 - y))
  const roll = max(length(vec2(open - 0.015, abs(side) - 0.29)) - 0.035, 3.1 - y)
  // Thin shafts that run up to the ribs, and a string course.
  const lift = max(min(length(vec2(side + 0.33, near)) - 0.075, length(vec2(side + 0.3, abs(near) - 0.13)) - 0.05), 3.1 - y)
  const course = length(vec2(side + 0.32, y - 4.75)) - 0.055
  // High windows.
  const high = length(vec2(w + 0.45, max(y - 6.2, 0))) - 0.85
  const upper = max(wall, -max(high, 5.35 - y))
  // The vault: a pointed barrel with ribs.
  const vault = y > 4.6 ? 5.4 - length(vec2(x + 1.45, y - 4.6)) : 3.95 - x
  const ribs = min(length(vec2(max(abs(near) - 0.05, 0), vault)) - 0.11, length(vec2(abs(near) - BAY * 0.5 * (1 - min(x / 3.95, 1)), vault)) - 0.07)
  const top = min(max(vault, 4.6 - y), max(ribs, 4.5 - y))
  // The aisles behind the piers.
  const aisle = min(7.4 - x, max(WIDE + 0.3 - x, 4.7 - y))
  // The end wall with the round opening, a row of niches below it, and steps.
  const rr = length(vec2(q.x, y - ROSE))
  const nx = abs(mod(q.x, 0.46) - 0.23)
  const niche = max(length(vec2(nx + 0.08, max(y - 0.6, 0))) - 0.24, 0.33 - y)
  const post = max(length(vec2(0.23 - nx, q.z - END)) - 0.03, y - 0.62)
  const last = min(min(max(max(END - q.z, RIM + 0.03 - rr), -niche), END + 0.3 - q.z), post)
  const rings = min(length(vec2(rr - RIM - 0.1, q.z - END)) - 0.055, length(vec2(rr - RIM - 0.26, q.z - END)) - 0.035)
  const steps = min(length(vec2(max(END - 1.1 - q.z, 0), max(y - 0.13, 0))), length(vec2(max(END - 0.6 - q.z, 0), max(y - 0.26, 0))))
  return min(min(min(pier, min(upper, roll)), min(lift, course)), min(min(top, aisle), min(min(last, rings), min(steps, y))))
}

// The stone of the nave, half size: how much of the three lights every spot gives back; w is how far away it is.
const nave = buffer({ float: 16, once: true, scale: 0.5 }, p => {
  const d = vec3(look(p.uv), 1)
  const long = length(d)
  // The middle of the nave is empty, so a look starts where it can first meet stone.
  let z = 0.97 * min(min(3.6 / max(abs(d.x), 0.001), d.y < 0 ? EYE / -d.y : 4.2 / max(d.y, 0.001)), 8.8)
  for (let i = 0; i < 38; i++) {
    z += hall(vec3(d.x * z, EYE + d.y * z, z)) * 0.95 / long
  }
  const q = vec3(d.x * z, EYE + d.y * z, z)
  const e = 0.0015 * z + 0.001
  let n = vec3(0, 0, 0)
  for (let i = 0; i < 4; i++) {
    const s = i < 0.5 ? vec3(1, -1, -1) : i < 1.5 ? vec3(-1, -1, 1) : i < 2.5 ? vec3(-1, 1, -1) : vec3(1, 1, 1)
    n = vec3(n + s * hall(vec3(q + s * e)))
  }
  n = normalize(n)
  let shut = 0
  for (let i = 0; i < 5; i++) {
    const h = 0.05 + 0.14 * i
    shut += max(h - hall(vec3(q + n * h)), 0) / pow(2, i * 0.7)
  }
  const free = clamp(1 - shut * 1.4, 0, 1)
  // The window as a wide lamp, and the moon through it.
  const to = vec3(-q.x, ROSE - q.y, END - 0.1 - q.z)
  const far = length(to)
  const l = vec3(to / far)
  const m = normalize(vec3(SLANT, 1, 1))
  let lit = 1
  let beam = 1
  let s = 0.08
  let k = 0.05
  for (let i = 0; i < 15; i++) {
    if (s < far) {
      const g = hall(vec3(q + n * 0.03 + l * s))
      lit = min(lit, 0.5 + 4 * g / s)
      s += clamp(g, 0.08, 1.5)
    }
    if (q.z + k * m.z < END) {
      const g = hall(vec3(q + n * 0.02 + m * k))
      beam = min(beam, 0.5 + 14 * g / k)
      k += clamp(g, 0.06, 1.5)
    }
  }
  lit = smoothstep(0, 1, lit)
  beam = smoothstep(0, 1, beam)
  const back = END - q.z
  const wide = max((dot(n, l) + 0.3) / 1.3, 0) * lit * max(l.z, 0) * 14 / (far * far + 5) * free
  const straight = vec4(paneAt(q.x + back * SLANT, q.y + back, 1) * (max(dot(n, m), 0) * beam * step(0.02, q.y)))
  // Rows of candles: on the steps, and by the piers.
  const c1 = vec3(clamp(q.x, -2.5, 2.5) - q.x, 0.62 - q.y, END - 1 - q.z)
  const c2 = vec3(sign(q.x) * 3.3 - q.x, 1.22 - q.y, floor((q.z - END) / BAY + 0.5) * BAY + END - q.z)
  const flame = (max(dot(n, normalize(c1)), 0) + 0.15) * 0.05 / (dot(c1, c1) + 0.06) + (max(dot(n, normalize(c2)), 0) + 0.1) * 0.045 / (dot(c2, c2) + 0.05)
  // Blocks of stone.
  const course = q.y / 0.38
  const joint = min(0.5 - abs(fract(course) - 0.5), (0.5 - abs(fract((q.z + q.x) / 0.8 + 0.5 * mod(floor(course), 2)) - 0.5)) * 2)
  const stone = (0.7 + 0.45 * tile(q.x * 3 + q.z * 5 + 90, q.y * 4, 1e4, 1e4) * tile(q.x * 17 + 200, q.y * 13 + q.z * 17, 1e4, 1e4)) * mix(1, 0.72 + 0.28 * smoothstep(0.02, 0.06, joint), step(0.02, q.y))
  let light = vec3((vec3(0.34, 0.03, 0.56) * wide * 0.42 + straight.xyz * 0.3 + vec3(0.12, 0, 0.12) * straight.w + vec3(0.03, 1, 0.02) * flame * free + vec3(0.003, 0.0005, 0.007) * free * (0.6 + 0.4 * n.y)) * stone)
  // The tall windows of the aisles shine on the outer sides of the piers.
  light = vec3(light + vec3(0.1, 0.024, 0.036) * (max(n.x * sign(q.x), 0) * free * stone * exp(-abs(abs(q.x) - 4.4) * 1.4) * smoothstep(0.2, 1.4, q.y) * smoothstep(5, 3.2, q.y)))
  // Windows high up.
  if (abs(q.x) > WIDE + 0.28 && q.y > 5.36) {
    light = vec3(vec3(0.1, 0.05, 0.3) * (0.7 + 0.6 * noise(floor(q.y * 5), floor(q.z * 5))))
  }
  return vec4(vec3(light * step(z, END + 0.2)), min(z, END + 0.3))
})

// A tall window in the outer walls: u from its middle, v up from the floor.
const lancet = (u: number, v: number, seed: number): vec4 => {
  const inside = min(0.6 - length(vec2(abs(u) + 0.31, max(v - 2.7, 0))), v - 1.1)
  const mv = mod(v + 0.1, 0.62) - 0.31
  const m = length(vec2(u, mv))
  const leaf = 0.06 + 0.04 * abs(cos(atan(u, mv) * 2))
  const net = lozenge(u, v, 0.115)
  const id = net.y * 7 + net.z * 3 + seed
  const hue = noise(id, 5)
  const lead = m < 0.2 ? min(abs(m - 0.18), abs(m - leaf)) : min(net.x, abs(inside - 0.045))
  const ink = m < leaf ? vec4(0, 0.25, 0.5, 0) : m < 0.18 ? vec4(0.1, 0, 0, 0.9) : m < 0.2 ? vec4(0, 0.9, 0, 0) : hue < 0.6 ? vec4(1, 0, 0.02, 0) : hue < 0.78 ? vec4(0.1, 0.7, 0, 0) : vec4(0.2, 0, 0.05, 0.8)
  const body = m < 0.2 ? 0.8 : 0.2 + 1.2 * noise(id, 9) * noise(id, 9)
  return vec4(ink * (body * step(0, inside) * smoothstep(0.004, 0.012, lead) * (0.25 + 0.75 * smoothstep(1, 3.4, v))))
}

// The whole picture of the nave: how much of the four lights. Kept as a cube root, so that the dark parts stay smooth.
const room = buffer({ once: true }, p => {
  const d = look(p.uv)
  const from = nave.sample(p.uv).w
  const fine = 1 / res.y / lens()
  let stone = vec3(0, 0, 0)
  for (let i = 0; i < 12; i++) {
    const r = sqrt((i + 0.5) / 12) * (2 + 2.2 * exp(-from * 0.25))
    // The clamp changes nothing. It shows the app that this looks nearby, which is quick.
    stone = vec3(stone + nave.sample(vec2(p.uv + clamp(vec2(cos(i * 2.4), sin(i * 2.4)) * r / size, -0.02, 0.02))).rgb / 12)
  }
  let light = vec4(stone, 0)
  // Tall windows in the outer walls, seen between the piers. The nearer, the softer: the eye is on the great window.
  const wz = 7.4 / max(abs(d.x), 0.01)
  const wy = EYE + d.y * wz
  if (abs(from - wz) < 0.14 && wy > 0.7 && wy < 3.9) {
    const w = abs(mod(wz - END, BAY) - BAY * 0.5) - 0.36
    const seed = floor((wz - END) / BAY) * 90 + step(0, mod(wz - END, BAY) - BAY * 0.5) * 50
    let glass = vec4(0, 0, 0, 0)
    for (let i = 0; i < 40; i++) {
      const r = sqrt((i + 0.5) / 40) * (0.012 + 0.075 * (1 - wz / END))
      glass = vec4(glass + lancet(w + cos(i * 2.4) * r, wy + sin(i * 2.4) * r, seed) / 40)
    }
    const inside = min(0.6 - length(vec2(abs(w) + 0.31, max(wy - 2.7, 0))), wy - 1.1)
    light = vec4(light + glass * 0.5 + vec4(0.55, 0.04, 0.12, 0.3) * (0.03 * exp(min(inside, 0) * 7) * smoothstep(0.6, 3, wy)))
  }
  // The floor: dark polished marble, laid in lozenges. The moon draws the great window on it, and it mirrors what shines.
  const z = EYE / max(-d.y, 0.0001)
  const ground = smoothstep(0.35, 0.05, abs(z - from)) * step(z, END - 1.08)
  const x = d.x * z
  const u = (x + z) / 0.66
  const v = (x - z) / 0.66
  const slab = floor(u) * 13 + floor(v) * 37
  const graze = pow(1 - abs(d.y) / length(vec3(d, 1)), 4)
  const lean = vec2((noise(slab, 3) - 0.5) * 0.05 + (tile(x * 3 + 90, z * 3, 1e4, 1e4) - 0.5) * 0.05, (noise(slab, 4) - 0.5) * 0.09)
  if (ground > 0) {
    const joint = min(0.5 - abs(fract(u) - 0.5), 0.5 - abs(fract(v) - 0.5))
    const vein = abs(tile(u * 1.7 + noise(slab, 5) * 50 + 60, v * 1.7 + 60, 1e4, 1e4) + 0.5 * tile(u * 4.3 + 90, v * 4.3 + noise(slab, 6) * 30 + 60, 1e4, 1e4) - 0.75)
    const tone = mix(1, (0.6 + 0.42 * mod(floor(u) + floor(v), 2) + 0.25 * noise(slab, 7)) * (0.84 + 0.22 * smoothstep(0, 0.16, vein)) * (0.45 + 0.55 * smoothstep(0.008, 0.03 + z * 0.003, joint)), ground)
    const back = END - z
    let mirror = vec4(0, 0, 0, 0)
    for (let i = 0; i < 9; i++) {
      const o = i - 4
      mirror = vec4(mirror + paneAt(d.x * (END + 0.2) + lean.x * back, (back + 0.2) * -d.y + lean.y * back + o * (0.03 + 0.014 * back), 1.3 + 0.35 * back) * (exp(-o * o * 0.1) / 5.2))
    }
    // It is seen so flat that every point takes the mean of a few looks.
    let drawn = vec4(0, 0, 0, 0)
    for (let i = 0; i < 8; i++) {
      const far = EYE / max((3.5 - i) / 8 * fine - d.y, 0.0001)
      drawn = vec4(drawn + paneAt((d.x + (mod(i * 3, 8) - 3.5) / 8 * fine) * far + (END - far) * SLANT, END - far, 0) * (smoothstep(-4.05, -3.75, x) / 8))
    }
    light = vec4(light * tone + (drawn * (0.62 * tone) + mirror * (0.03 + 0.75 * graze)) * ground)
  }
  // The candles: their light in the floor, then what they stand on, the wax that glows near the flame, and the wick.
  for (let i = 0; i < 18; i++) {
    const f = flameAt(i)
    const qx = d.x * f.z - f.x
    const foot = EYE + d.y * f.z
    const away = f.z - z
    if (ground > 0 && away > 0) {
      const mx = (qx + lean.x * away) / (0.018 + 0.006 * away)
      const my = away * -d.y + lean.y * away - f.y
      light = vec4(light + vec4(0.02, 1, 0.12, 0) * (exp(-mx * mx) * exp(-my * my * 9) * (0.05 + 1.1 * graze) * ground))
    }
    if (abs(qx) < 0.2 && foot > -0.02 && foot < f.y + 0.01 && f.z < from + 0.1) {
      const pan = i > 12.5 ? f.y - 0.3 : 0.15
      let on = 0
      let sum = vec4(0, 0, 0, 0)
      for (let j = 0; j < 4; j++) {
        const h = foot + (j - 1.5) * 0.25 * fine * f.z
        const knob = (h - 0.34) * 34
        const stand = (0.012 + 0.024 * exp(-knob * knob) + 0.02 * exp(-abs(h - 0.6) * 30) + 0.13 * exp(-h * 20) + 0.03 * exp(-abs(pan - h) * 26)) * step(12.5, i)
        const wax = step(pan, h)
        const lip = (h - pan + 0.008) / 0.012
        const r = wax > 0.5 ? (h < f.y - 0.035 ? 0.021 : 0.0025) : abs(lip) < 1 ? (i > 12.5 ? 0.085 : 0.05) * sqrt(1 - lip * lip) : stand
        const part = smoothstep(fine * f.z * 0.7, -fine * f.z * 0.7, abs(qx) - r) * step(0.001, r) * step(h, f.y) * 0.25
        const n = clamp(qx / max(r, 0.001), -1, 1)
        const glow = exp((h - f.y) * 8)
        const iron = vec4(vec4(0.02, 0.5, 0.06, 0) * (0.03 + 0.5 * exp(-(n + 0.35) * (n + 0.35) * 14) * (0.12 + glow)) + vec4(0.02, 0.05, 0.3, 0) * (smoothstep(0.35, 0.95, n) * 0.4))
        sum = vec4(sum + (wax > 0.5 ? vec4(vec4(0.01, 0.62, 0.12, 0) * ((glow * 0.75 + 0.9 * exp((h - f.y) * 34) + 0.03) * (1 - 0.35 * n * n))) : iron) * part)
        on += part
      }
      light = vec4(light * (1 - on) + sum)
    }
  }
  // Light in the dusty air, from the great window down to the floor, in streaks. It is thickest right behind the window.
  let air = vec4(0, 0, 0, 0)
  const near = min(from, END)
  for (let i = 0; i < 40; i++) {
    const k = (i + 0.5) / 40
    const s = near - (near - 1.5) * k * k
    air = vec4(air + paneAt(d.x * s + (END - s) * SLANT, EYE + d.y * s + END - s, 1.3 + 3.4 * k) * (k * (near - 1.5) * (0.12 + exp(s - END)) / 20))
  }
  const turn = atan(d.x - SLANT, 1 - d.y)
  const streak = tile(turn * 11 + 90, 3, 1e4, 1e4) * 0.6 + tile(turn * 37 + 90, 7, 1e4, 1e4) * 0.4
  const gx = d.x * (END + 0.2)
  const gy = d.y * (END + 0.2) + EYE - ROSE
  const r = length(vec2(gx, gy)) / RIM
  light = vec4(light + air * (0.5 * (0.2 + 1.7 * streak * streak)) + vec4(0.02, 0.004, 0.02, 0) * exp(-max(r - 0.9, 0) * 2.6) + vec4(0.0012, 0.0001, 0.0018, 0) * (from * 0.25))
  // The great window, and a small one at each of its corners.
  const cx = (abs(gx) - 3.12) / 0.86
  const cy = (abs(gy) - 1.98) / 0.86
  const small = length(vec2(cx, cy)) / 0.505
  if (r < 1.02 || small < 1 && from > END - 0.4) {
    const big = r < 1.02 ? 1 : 0
    const wide = mix(11.9, 3.8, big) * fine
    const skew = [-1, 3, -3, 1]
    const at = vec2(mix(cx, gx / RIM, big), mix(cy, gy / RIM, big))
    let sum = vec4(0, 0, 0, 0)
    for (let i = 0; i < 4; i++) {
      sum = vec4(sum + rose(at.x + skew[floor(i)]! / 8 * wide, at.y + (i * 2 - 3) / 8 * wide, 0.38 * wide) * 0.25)
    }
    // The stone between the panes is round: the candles light it from below, the glass from beside.
    const depth = opening(at.x, at.y)
    const g = vec2(clamp(vec2(vec2(opening(at.x + 0.002, at.y) - depth, opening(at.x, at.y + 0.002) - depth) / 0.002), vec2(-1, -1), vec2(1, 1)))
    const side = exp(min(depth + 0.002, 0) * 110) * step(depth, 0.002)
    const lower = exp(-(at.y + 1) * 1.1)
    const rib = vec4(vec4(0, 0.2, 0, 0) * (max(-g.y, 0) * lower + 0.05) + vec4(0.03, 0.01, 0.05, 0) * (max(g.y * 0.6 + g.x * 0.6, 0)))
    light = vec4(mix(light, vec4(light * 0.3 + sum * mix(0.34, 1, big) + rib * side), big > 0.5 ? smoothstep(1.004 + 3 * fine, 1.004 - 3 * fine, r) : 1))
  } else if (from > END - 0.4) {
    light = vec4(light * (1 - 0.55 * exp(-abs(small - 1.06) * 26)) + vec4(0.01, 0.02, 0.02, 0) * exp(-abs(small - 1.18) * 30))
  }
  const dither = (noise(p.pixel.x * 0.137, p.pixel.y * 0.173) - 0.5) / 255
  return vec4(pow(vec4(max(light * 0.25, vec4(0.000001, 0.000001, 0.000001, 0.000001))), vec4(0.3333, 0.3333, 0.3333, 0.3333)) + dither)
})

const roomAt = (uv: vec2): vec4 => {
  const g = room.sample(uv)
  return vec4(g * g * g * 4)
}

// The same, small and soft, for what is seen bent in glass.
const haze = buffer({ size: [512, 288], once: true, float: 16, filter: 'mipmap' }, p => {
  let sum = vec4(0, 0, 0, 0)
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      sum = vec4(sum + roomAt(vec2(p.uv + vec2((i - 1.5) / 2048, (j - 1.5) / 1152))) / 16)
    }
  }
  return sum
})

// One face of a block cut by hand: eight directions around, four slopes; then the two flat ones. xyz is where it looks, w how far it is.
const facet = (n: number, kind: number): vec4 => {
  if (n > 31.5) {
    return n < 32.5 ? vec4(0, 0, 1, 0.58) : vec4(0, 0, -1, 0.54)
  }
  const k = mod(n, 8)
  const ring = floor(n / 8)
  const odd = noise(n, kind) - 0.5
  const angle = k * 0.7853982 + odd * (ring < 0.5 ? 0.02 : 0.09)
  const way = vec2(cos(angle), sin(angle))
  const reach = mod(k, 2) > 0.5 ? (LONG + 0.7) * 0.7071 : abs(way.x) > 0.5 ? LONG : 1
  const run = ring < 0.5 ? 0.17 : ring < 1.5 ? 0.23 : ring < 2.5 ? 0.3 : 0.38
  const rise = (ring < 0.5 ? 0.26 : ring < 1.5 ? 0.14 : ring < 2.5 ? -0.3 : -0.14) * (1 + 0.5 * (noise(n, kind + 9) - 0.5))
  const inset = (ring < 0.5 ? 0 : ring < 1.5 ? 0.17 : ring < 2.5 ? 0 : 0.3) + (ring < 0.5 ? 0 : 0.08 * odd)
  const z = ring < 0.5 ? 0.18 : ring < 1.5 ? 0.44 : ring < 2.5 ? -0.1 : -0.4
  const normal = vec3(vec3(way * abs(rise), run * sign(rise)) / length(vec2(run, rise)))
  return vec4(normal, dot(normal, vec3(way * (reach - inset), z)))
}

// The glass was poured, so its faces are not quite flat.
const wave = (x: number, y: number, kind: number): vec3 => {
  return vec3(tile(x * 1.7 + kind * 7 + 20, y * 1.9 + 20, 1e4, 1e4) - 0.5, tile(x * 1.5 + kind * 5 + 60, y * 2.3 + 70, 1e4, 1e4) - 0.5, 0)
}

// What a look out of the glass sees. x: the moon and the great window behind, up on the right, tall windows on the left,
// and light on the floor; y: rows of candles.
const outside = (d: vec3): vec2 => {
  const c = max(dot(d, normalize(vec3(0.42, 0.75, -0.6))), 0.0001)
  const turn = atan(d.x, -d.z)
  const u = d.x / max(-d.z, 0.05) - 0.45
  const v = d.y / max(-d.z, 0.05) - 0.3
  const r = sqrt(u * u + v * v)
  const petals = smoothstep(0.1, 0.35, abs(sin(atan(v, u) * 6))) * smoothstep(0.02, 0.05, abs(r - 0.24)) * smoothstep(0.02, 0.04, abs(r - 0.1))
  const slots = smoothstep(0.55, 0.75, cos(turn * 11)) * smoothstep(-0.45, -0.6, turn) * smoothstep(-1.7, -1.5, turn) * smoothstep(0, 0.04, d.y) * smoothstep(0.5, 0.44, d.y)
  const ground = smoothstep(-0.3, -0.5, d.y) * smoothstep(0.2, -0.4, d.z) * (0.5 + 0.5 * cos(d.x / d.y * 15) * cos(d.z / d.y * 15))
  const flames = pow(max(0.5 + 0.5 * cos(turn * 20), 0.0001), 6) * exp(-(d.y + 0.2) * (d.y + 0.2) * 300) * smoothstep(0.4, 0, d.z)
  return vec2(pow(c, 60) * 9 + pow(c, 9) * 1.5 + pow(c, 2.5) * 0.35 + 0.02 + step(d.z, 0) * smoothstep(0.42, 0.4, r) * (0.15 + petals) + slots * 0.7 + ground * 0.4, flames * 9)
}

// Four blocks of cut glass, no two alike, with the light followed through them:
// x light that comes through, y light on the edges of the cuts, z the fire of the candles.
const gem = buffer({ size: [480, 256], once: true }, p => {
  const kind = floor(p.uv.x * 2) + 2 * floor(p.uv.y * 2)
  const tilt = vec2(noise(kind, 1) - 0.5, noise(kind, 2) - 0.5)
  let light = vec2(0, 0)
  let edges = 0
  for (let j = 0; j < 4; j++) {
    const px = (fract(p.uv.x * 2) * 2 - 1 + (mod(j, 2) - 0.5) / 240) * LONG
    const py = fract(p.uv.y * 2) * 2 - 1 + (floor(j / 2) - 0.5) / 128
    let d = normalize(vec3(tilt * 0.3 + vec2(px, py) * 0.16, -1))
    let z = 9
    let next = 9
    let n = vec3(0, 0, 1)
    let beside = vec3(0, 0, 1)
    for (let i = 0; i < 17; i++) {
      const f = facet(i < 15.5 ? i : 32, kind)
      const h = (f.w - f.x * px - f.y * py) / f.z
      if (h < z) {
        next = z
        beside = n
        z = h
        n = vec3(f.xyz)
      } else if (h < next) {
        next = h
        beside = vec3(f.xyz)
      }
    }
    // An edge is a little round, so it finds the light more often than a face.
    const round = normalize(vec3(n + beside))
    edges += exp(-(next - z) * 42) * (0.12 + pow(max(dot(round, normalize(vec3(-0.25, 0.72, 0.62))), 0.0001), 5)) * 0.25
    let o = vec3(px, py, z)
    n = normalize(vec3(n + wave(px, py, kind) * 0.22))
    let c = -dot(d, n)
    d = normalize(vec3(d / 1.52 + n * (c / 1.52 - sqrt(1 - (1 - c * c) / 2.31))))
    let left = 0.96
    let way = 0
    for (let b = 0; b < 6; b++) {
      let t = 9
      for (let i = 0; i < 34; i++) {
        const f = facet(i, kind)
        const toward = dot(f.xyz, d)
        const h = toward > 0.0001 ? (f.w - dot(f.xyz, o)) / toward : 9
        if (h < t) {
          t = h
          n = vec3(f.xyz)
        }
      }
      t = max(t, 0)
      o = vec3(o + d * t)
      way += t
      n = normalize(vec3(n + wave(o.x, o.y, kind + 3) * 0.2))
      c = dot(d, n)
      const out = 1 - 2.31 * (1 - c * c)
      let kept = 1
      if (out > 0 && c > 0) {
        const r = (1.52 * c - sqrt(out)) / (1.52 * c + sqrt(out))
        kept = clamp(r * r, 0.03, 1)
        light = vec2(light + outside(normalize(vec3(d * 1.52 - n * (1.52 * c - sqrt(out))))) * (left * (1 - kept) * exp(-way * 0.2) * 0.25))
      }
      left = left * kept
      d = vec3(d - n * (2 * c))
    }
  }
  return vec4(sqrt(light.x * 0.25), edges, sqrt(light.y * 0.25), 1)
})

// ---------------------------------------------------------------- light through the wall

// The glass of a brick: how much of the deep, the warm and the pale colour it has. Every wall is laid in its own pattern.
const inkOf = (col: number, row: number, wall: number): vec3 => {
  const own = noise(col + wall * 3, row + 11)
  const kind = mod(wall - 1, 4)
  const a = mod(col + row, 4)
  const b = mod(col - row + 12, 4)
  const mid = abs(col - 5.5)
  let gold = 0
  let clear = 0
  if (kind < 0.5) {
    gold = a < 0.5 && b < 0.5 ? 1 : 0
    clear = a > 1.5 && a < 2.5 && b > 1.5 && b < 2.5 ? 1 : 0
  } else if (kind < 1.5) {
    gold = mod(floor(mid) + row, 3) < 0.5 ? 1 : 0
    clear = mod(floor(mid) + row, 6) > 4.5 ? 1 : 0
  } else if (kind < 2.5) {
    gold = mod(row, 2) > 0.5 && mod(col + row * 0.5, 3) < 1 ? 1 : 0
    clear = mod(row, 2) < 0.5 && mod(col, 6) < 0.5 ? 1 : 0
  } else {
    gold = mod(col, 3) < 0.5 ? 1 : 0
    clear = mod(col, 3) > 1.5 && mod(row, 3) < 0.5 ? 1 : 0
  }
  const plain = 1 - max(gold, clear)
  return vec3(plain * (0.62 + 0.6 * own) + clear * 0.25, gold * (0.8 + 0.3 * own) + plain * 0.1 * step(0.75, own), clear * 0.6 + plain * 0.05 * own)
}

// Light behind every brick, which comes and goes softly; one cell of plain moonlight all around.
const lamp: Buffer = buffer({ size: [14, 8], float: 16 }, p => {
  const col = p.cell.x - 1
  const row = 6 - p.cell.y
  const old = lamp.at(p.cell)
  // When a wall is cleared, nothing holds the moonlight back.
  let goal = vec4(pale() * (0.07 + 0.36 * game.at(vec2(2, 0)).w), 0)
  if (col > -0.5 && col < 11.5 && row > -0.5 && row < 5.5) {
    const b = game.at(vec2(col, 3 + row))
    const on = b.x * smoothstep(0, 0.7, b.y)
    const ink = inkOf(col, row, game.at(vec2(2, 0)).y)
    goal = vec4(mix(goal, vec4(vec3(dye(vec4(ink, 0)) * (0.5 + 1.3 * noise(col, row + 30) + 1.2 * ink.y)), 1), on))
  }
  return vec4(mix(old, goal, 1 - exp(-dt * 4)))
})

// Where the light comes from, on the screen, in window heights: far up on the right.
const moonAt = (): vec2 => {
  const c = eyeAt()
  return vec2(c.x * ratio() + SLANT * lens(), c.y + lens())
}

// Shafts of light: from the moon through every row of bricks, down through the dusty air.
const beams = buffer({ scale: 0.25, float: 16 }, p => {
  const x = p.uv.x * ratio()
  const y = p.uv.y
  const m = moonAt()
  const c = cellOf()
  const f = field()
  let sum = vec3(0, 0, 0)
  for (let r = 0; r < 6; r++) {
    const h = TOP - (r + 0.5) * c.y
    if (h > y) {
      const u = (m.x + (x - m.x) * (m.y - h) / (m.y - y) - f.x) / c.x + 6
      const far = h - y
      const side = abs(fract(u) - 0.5)
      // How many bricks a point of this small picture covers: never sharper than that.
      const blur = (m.y - h) / (m.y - y) * (1 + abs(x - m.x) / (m.y - y)) / (c.x * res.y)
      const near = vec3(lamp.at(vec2(clamp(floor(u), -1, 12) + 1, 6 - r)).rgb * smoothstep(0.5, 0.38 - min(far + blur * 3, 0.36), side))
      const wide = vec3(lamp.sample(vec2((u + 1) / 14, (6.5 - r) / 8)).rgb)
      sum = vec3(sum + mix(near, wide, max(min(far * 1.3, 0.7), smoothstep(0.03, 0.12, blur))) * smoothstep(0, 0.03, far))
    }
  }
  const turn = atan(x - m.x, m.y - y)
  const dust = grain.sample(vec2(turn * 2.3 + time * 0.004, 0.3 + time * 0.007)).x * 0.7 + grain.sample(vec2(turn * 5.3 - time * 0.006, 0.7)).x * 0.35
  const cloud = grain.sample(vec2(x * 0.55 + time * 0.008, y * 0.7 - time * 0.005)).w
  const fall = exp(-max(TOP - 6 * c.y - y, 0) * 1.5) * smoothstep(-0.12, 0.34, y)
  return vec4(vec3(sum / 6 * fall * (0.25 + 1.5 * smoothstep(0.3, 0.85, dust)) * (0.5 + cloud)), 1)
})

// Orb 0 is gold, 1 is moonlight, 2 is copper; the bar shines like the last one.
const lightOf = (i: number): vec3 => {
  return vec3(i < 0.5 ? mix(vec3(1, 0.5, 0.1), warm(), 0.45) : i < 1.5 ? mix(vec3(0.72, 0.88, 1), pale(), 0.35) : mix(vec3(1, 0.5, 0.32), warm(), 0.15))
}

// How bright the bar shines: less while it is shaken, and while it is so fast that its light is spread over its way.
const shine = (): number => {
  const rush = max(game.at(vec2(4, 0)).z - 0.8, 0) / 1.3
  return (1 - 0.9 * smoothstep(1.8, 3.2, game.at(vec2(3, 0)).z)) / (1 + rush * rush)
}

// How far the light of something at (x, y) reaches to a spot.
const reached = (x: number, y: number): number => {
  const r = max(1 - x * x - y * y, 0)
  return r * r
}

// Light so soft that it is painted small: rgb what the marbles and the bar throw on the stone, w the air around the candles.
const halos = buffer({ scale: 0.25, float: 16 }, p => {
  const x = p.uv.x * ratio()
  const y = p.uv.y
  let light = vec3(lightOf(3) * (shine() * reached((x - game.at(vec2(3, 0)).x) / 0.3, (y - low()) / 0.16)))
  for (let i = 0; i < 3; i++) {
    const q = game.at(vec2(i, 1))
    light = vec3(light + lightOf(i) * (game.at(vec2(0, 9 + i)).w * reached((x - q.x) / 0.2, (y - q.y) / 0.2)))
  }
  let halo = 0
  // A halo ends before the second candle beside it: the five nearest on the steps, and the four by the piers that can be seen.
  const mid = floor((x - eyeAt().x * ratio()) / lens() * (END - 0.85) / 0.41 + 6.5)
  for (let i = 0; i < 9; i++) {
    const n = i < 5 ? mid + i - 2 : i + 8
    if (n > -0.5 && (n < 12.5 || i > 4.5)) {
      const c = game.at(vec2(24 + n, 1))
      const r = length(vec2(x - c.x, y - c.y)) * c.z
      // Its bright middle is drawn with the flame.
      halo += c.w * (r < 0.2 ? 0.0658 - 0.8 * r * r : (exp(-r * 9) * 0.2 + exp(-r * 30) * 0.3) * smoothstep(0.7, 0.3, r))
    }
  }
  return vec4(light, halo)
})

// ---------------------------------------------------------------- the room

// The light of a flame.
const fire = (): vec3 => {
  return vec3(mix(vec3(1, 0.48, 0.12), warm(), 0.4))
}

// One light-valued picture, float 16: the room, and every shape drawn over it, opaque things with alpha 1, glowing ones with alpha 0.
const stage = buffer({ float: 16 }, p => {
  const d = look(p.uv)
  // The light swells when a wall is cleared.
  const stone = roomAt(p.uv)
  const bare = vec4(stone * (1 + 0.45 * game.at(vec2(2, 0)).w))
  const much = bare.x + bare.y * 0.4 + bare.z
  const light = vec3(dye(bare))
  // The great window shines by itself; clouds pass behind it.
  const g = vec2(d * (END + 0.2) + vec2(0, EYE - ROSE))
  const own = smoothstep(1.02, 0.98, dot(g, g) / RIM / RIM)
  let color = vec3(beams.sample(p.uv).rgb * ((0.2 + much * 1.7) * (1 - own * 0.7)))
  if (own > 0) {
    color = vec3(color + light * (own * (0.72 + 0.56 * grain.sample(vec2(p.uv.x * 0.5 + time * 0.006, p.uv.y * 0.5 + time * 0.004)).w)))
  }
  if (own < 1) {
    // Where a look meets the floor or the row of piers; there the light of the moon falls through the wall of glass.
    const c = cellOf()
    const e = eyeAt()
    const z = min(min(EYE / max(-d.y, 0.001), 3.95 / max(-d.x, 0.001)), END)
    const up = 9 - z
    // Which brick stands between that spot and the moon.
    const k = lens() / 9
    const at = vec2((e.x * ratio() - field().x + (d.x * z + up * SLANT) * k) / c.x + 7, ((d.y * z + up) * k + e.y - TOP) / c.y + 7)
    const pool = vec4(lamp.sample(vec2(at.x / 14, at.y / 8)) * smoothstep(END - 0.2, END - 2.6, z))
    color = vec3(color + (light * (1 - 0.5 * pool.a) + pool.rgb * (much * 1.5)) * (1 - own))
  }
  // Along the way of the bar the light on the floor is held back, so that the bar stands out and nothing flickers.
  const rail = (p.uv.y - low()) * 24
  const held = 1 + 12 * much * exp(-rail * rail)
  // Dark stone takes more of the light of the marbles than bright glass.
  const near = halos.sample(p.uv)
  const some = stone.x + stone.y + stone.z
  return vec4(vec3(color / held + near.rgb * ((some / (1 + some * 16) + 0.0015) * 0.8) + fire() * near.w), 1)
})

// ---------------------------------------------------------------- small life in the air

// 0-89 dust that shines where a shaft of light passes. 90-106 the flames of the candles.
const air = shapes({ count: 4, instances: 107, cover: 0.066, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const side = vec2(mod(v, 2) * 2 - 1, floor(v / 2) * 2 - 1)
  if (i < 89.5) {
    const near = pow(max(noise(i, 4), 0.0001), 6)
    const x = fract(noise(i, 1) + time * (0.004 + 0.006 * noise(i, 6)) * (noise(i, 7) - 0.6) + 0.012 * sin(time * 0.3 + i))
    const y = fract(noise(i, 2) - time * (0.003 + 0.008 * noise(i, 8)) + 0.01 * sin(time * 0.23 + i * 2))
    const wide = (0.0011 + 0.0012 * noise(i, 3) + 0.008 * near) * step(0.02, y)
    const light = vec3(beams.sample(vec2(x, y)).rgb * 2.2 + pale() * 0.012)
    return { at: vec2((x + side.x * wide / ratio()) * 2 - 1, (y + side.y * wide) * 2 - 1), a: vec4(side, 0, 0), b: vec4(light * (0.35 + 0.65 * noise(i, 9)) * (1 - near * 0.93) * smoothstep(0, 0.05, y) * smoothstep(1, 0.95, y), 0) }
  }
  const c = game.at(vec2(i - 66, 1))
  const wide = 0.2 / c.z
  // It leans a little with the air.
  const sway = 0.65 * sin(time * 0.9 + i * 2.4) + 0.35 * sin(time * 2.1 + i * 5.1)
  return { at: vec2((c.x + side.x * wide) / ratio() * 2 - 1, (c.y + side.y * wide) * 2 - 1), a: vec4(side * 0.2, 1, sway * 0.4), b: vec4(fire() * c.w, c.w) }
}, s => {
  const x = s.a.x
  const y = s.a.y
  if (s.a.z < 0.5) {
    const r = dot(s.a.xy, s.a.xy)
    return vec4(s.b.rgb * exp(-r * 3) * smoothstep(1, 0.6, r), 0)
  }
  // The bright middle of its halo, and the flame.
  const r = min(length(vec2(x, y)), 0.2)
  const halo = exp(-r * 9) * 0.2 + exp(-r * 30) * 0.3 - 0.0658 + 0.8 * r * r
  const tall = clamp((y + 0.035) / 0.135, 0, 1)
  const body = abs(x - 0.05 * tall * tall * s.a.w) - 0.049 * sqrt(tall) * (1 - tall) + 0.006 * tall * tall * tall
  const fine = fwidth(y)
  const flame = smoothstep(fine + 0.003, -fine - 0.003, body) * step(0.001, tall) * step(tall, 0.999)
  return vec4(s.b.rgb * halo + vec3(mix(vec3(vec3(1, 0.72, 0.32) * s.b.w), s.b.rgb, 0.3)) * (flame * (1.2 + 1.6 * smoothstep(0, 0.4, tall))), 0)
})

// ---------------------------------------------------------------- the wall of glass

// Seventy-two blocks, each cut in two steps along its edge. The near ones hide the sides of the far ones.
// a: where, from its middle, and where in the picture of its cut; b: its colour, its number and how far it has grown.
const wall = shapes({ count: 4, instances: 72, cover: 0.55, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const row = floor(i / 12)
  const col = i - row * 12
  const b = game.at(vec2(col, 3 + row))
  const c = cellOf()
  const seat = seatOf(col, row)
  const lean = leanOf(seat)
  const x = mod(v, 2) < 0.5 ? min(lean.x, 0) - c.x * 0.5 : max(lean.x, 0) + c.x * 0.5
  const y = v < 1.5 ? min(lean.y, 0) - c.y * 0.5 : max(lean.y, 0) + c.y * 0.5
  // Four blocks, and the same four turned round.
  const kind = floor(noise(i, 7) * 7.99)
  const ink = inkOf(col, row, game.at(vec2(2, 0)).y)
  const tint = vec3(deep() * ink.x + warm() * ink.y + pale() * ink.z)
  const cut = vec2((mod(kind, 2) + x / (c.x - 2 * GAP) * (kind > 3.5 ? -1 : 1) + 0.5) * 0.5, (floor(mod(kind, 4) / 2) + y / (c.y - 2 * GAP) + 0.5) * 0.5)
  return { at: vec2((seat.x + x) / ratio() * 2 - 1, (seat.y + y) * 2 - 1), a: vec4(x, y, cut), b: vec4(tint, i + 0.05 + clamp(b.y / 0.75, 0, 1) * 0.9), hide: b.x < 0.5 || b.y <= 0 }
}, s => {
  const tint = vec3(s.b.rgb)
  const pearl = pale()
  const id = floor(s.b.w)
  const grown = (s.b.w - id - 0.05) / 0.9
  const row = floor(id / 12)
  const cell = vec2(id - row * 12 + 12, row + 3)
  const own = game.at(cell)
  const more = game.at(vec2(cell.x + 12, cell.y))
  // In half heights of the block: one point of the screen, where this is, and half the width.
  const fine = fwidth(s.a.w) * 4
  const x = s.a.x * fine * res.y
  const y = s.a.y * fine * res.y
  const wide = more.w
  const q = vec2(abs(x) - wide, abs(y) - 1)
  const flat = max(q.x, q.y)
  const cut = (q.x + q.y + 0.3) * 0.7071
  const e = -max(flat, cut)
  // It grows from a seed, with slanting fronts, like a crystal.
  const sx = abs(x - more.z)
  const sy = abs(y + 0.5)
  const front = max(sx * 0.75 + sy * 0.8, sy * 1.15 + sx * 0.2) - grown * (wide * 1.3 + 1.2)
  const face = smoothstep(fine, -fine, max(-e, front))
  // The cut edges of its face and of its back push aside what is behind.
  const corner = step(flat, cut)
  const way = vec2(sign(x) * mix(step(q.y, q.x), 0.707, corner), sign(y) * mix(step(q.x, q.y), 0.707, corner))
  const push = 0.008 * step(e, 0.17) + 0.012 * step(e, 0.4) + 0.01 * step(e, 0.68)
  // The clamp changes nothing. It shows the app that this looks nearby, which is quick.
  const bend = vec2(clamp(own.zw, -0.015, 0.015) - way * push - s.a.xy * 0.4 + vec2(sin(s.a.y * 170 + own.x * 40), sin(s.a.x * 110 + own.x * 70)) * 0.0016)
  const behind = vec3(dye(roomAt(vec2(s.uv.x + bend.x / ratio(), s.uv.y + bend.y))))
  const g = grain.sample(vec2(s.a.x * 2.1 + own.x * 7, s.a.y * 2.1 + own.y))
  let color = vec3(0, 0, 0)
  let on = face
  if (face < 1) {
    // Its side, seen where no neighbour hides it: how far back the eye meets it, on the flat parts and on the cut corners.
    const run = vec2(sign(x) * more.x, sign(y) * more.y)
    const slant = cut / max((run.x + run.y) * 0.7071, 0.001)
    const end = q.x / max(run.x, 0.001)
    const under = q.y / max(run.y, 0.001)
    const level = max(end, under)
    const need = clamp(max(slant, level), 0, 1)
    const tone = slant > level ? 1.5 : end > under ? 1 : 0.55
    const bx = abs(x - more.x * need) - wide
    const by = abs(y - more.y * need) - 1
    const body = smoothstep(fine, -fine, max(max(max(bx, by), (bx + by + 0.3) * 0.7071), front))
    color = vec3(((behind * (tint * 1.7 + 0.06) + tint * (0.015 + 0.16 * (1 - need) * g.x + 0.3 * exp(need * -16))) * tone + (tint * 0.16 + pearl * 0.03) * max(exp(abs(slant - level) * -16) * (1 - need * 0.6), exp((need - 1) * 24))) * body)
    on = max(face, body)
  }
  if (face > 0) {
    // Light from the moon that comes through the glass, followed once and for all.
    const lit = gem.sample(s.a.zw)
    const here = vec2(s.uv.x * ratio(), s.uv.y)
    const near = exp(length(vec2(here.x - eyeAt().x * ratio(), here.y - 0.7)) * -1.2)
    const bright = step(e, 0.4) * 12
    let glow = 0
    for (let k = 0; k < 3; k++) {
      const to = vec2(game.at(vec2(k, 1)).xy - here)
      glow += exp(dot(to, to) * -200) * (0.16 + max(dot(way, to), 0) * bright)
    }
    const thick = smoothstep(0, 0.6, e)
    const glass = vec3(behind * vec3(mix(vec3(tint * 1.3 + 0.06), vec3(tint + 0.01), thick)) * 1.5 + tint * (lit.x * lit.x * 4 * (0.45 + 1.1 * near) * (0.75 + 0.5 * g.x) + max(g.y - 0.52, 0) * 0.6 * thick))
    const gleam = vec3((tint + vec3(0.32, 0.15, 0.04)) * (lit.z * lit.z * 1.6) + vec3(mix(pearl, tint, 0.3)) * (lit.y * (0.12 + 0.4 * near)) + (tint * 0.9 + 0.05) * glow)
    color = vec3(mix(color, vec3(glass + gleam + pearl * (exp(abs(front) * -9) * step(grown, 0.999) * 0.35)), face))
  }
  return vec4(color, on)
})

// ---------------------------------------------------------------- a brick breaks

// For each of the last breaks: 0-11 splinters, cut from where it was hit to the edge of the block; 12-21 glitter; 22 a ring.
const splinters = shapes({ count: 4, instances: 368, cover: 0.094, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const which = floor(i / 23)
  const n = i - which * 23
  const e = game.at(vec2(8 + which, 1))
  const t = e.w
  const row = floor(e.x / 12)
  const col = e.x - row * 12
  const c = cellOf()
  const h = vec2(c * 0.5)
  const seat = seatOf(col, row)
  const seed = e.x + e.y * 31
  const tint = vec3(dye(vec4(inkOf(col, row, game.at(vec2(2, 0)).y), 0)))
  const from = vec2(seat + h * e.yz)
  // When many break at once, each one shines less; and where the picture flashes too often.
  const crowd = max(game.at(vec2(9, 0)).y - 1.2, 0)
  const share = (1 - 0.8 * smoothstep(0.03, 0.075, guard.sample(vec2(from.x / ratio(), from.y), 5).z)) / (1 + 0.6 * crowd * crowd)
  if (n > 11.5) {
    const side = vec2(mod(v, 2) * 2 - 1, floor(v / 2) * 2 - 1)
    if (n > 21.5) {
      // Smaller in a tall window, like the blocks.
      const wide = (0.012 + 0.05 * (1 - exp(-t * 7))) * min(ratio(), 1)
      // Not drawn where it is too weak to be seen.
      const power = smoothstep(0.42, 0, t) * share
      return { at: vec2((from.x + side.x * wide) / ratio() * 2 - 1, (from.y + side.y * wide) * 2 - 1), a: vec4(side, power, 2), b: vec4(tint, 0), hide: power < 0.05 }
    }
    const a = noise(n, seed) * TAU
    const speed = (0.05 + 0.22 * noise(n + 3, seed)) * (1 - exp(-t * 2.6)) / 1.2
    const at = vec2(from.x + cos(a) * speed * 1.4 + (noise(n, seed + 5) - 0.5) * h.x, from.y + sin(a) * speed - 0.13 * t * t)
    // Finer grains in a large window, so that they do not flicker there.
    const wide = (0.0014 + 0.0018 * noise(n, seed + 9)) * min(1100 / size.y, 1)
    const power = smoothstep(1.25, 0.5, t) * (0.75 + 0.25 * sin(t * 7 + n * 2))
    return { at: vec2((at.x + side.x * wide) / ratio() * 2 - 1, (at.y + side.y * wide) * 2 - 1), a: vec4(side, power * share, 1), b: vec4(vec3(mix(tint, pale(), 0.35)), 0), hide: power <= 0 }
  }
  // Six wedges around the spot that was hit, each broken once across.
  const outer = floor(n / 6)
  const k = n - outer * 6
  const end = mod(v, 2)
  const far = floor(v / 2)
  let mid = vec2(0, 0)
  let mine = vec2(0, 0)
  for (let j = 0; j < 4; j++) {
    const jEnd = mod(j, 2)
    const jFar = floor(j / 2)
    const wedge = mod(k + jEnd, 6)
    const a = (wedge + 0.35 + 0.6 * noise(wedge, seed)) / 6 * TAU
    const way = vec2(cos(a), sin(a) + 0.001)
    const reach = min((1 - e.y * sign(way.x)) / max(abs(way.x), 0.001) * h.x, (1 - e.z * sign(way.y)) / max(abs(way.y), 0.001) * h.y)
    const part = outer > 0.5 ? mix(0.3 + 0.35 * noise(wedge + 7, seed), 1, jFar) : (0.3 + 0.35 * noise(wedge + 7, seed)) * jFar
    const spot = vec2(way * min(reach, h.x * 1.6) * part)
    mid = vec2(mid + spot * 0.25)
    if (abs(jEnd - end) < 0.5 && abs(jFar - far) < 0.5) {
      mine = vec2(spot)
    }
  }
  const spin = (noise(n, seed + 1) - 0.5) * 13
  const axis = noise(n, seed + 2) * TAU + t * (noise(n, seed + 3) - 0.5) * 3
  const u = vec2(cos(axis), sin(axis))
  const r = vec2(mine - mid)
  const along = dot(r, u)
  const across = dot(r, vec2(-u.y, u.x)) * cos(spin * t)
  const push = vec2(mid / max(length(mid), 0.004) * (0.1 + 0.16 * noise(n, seed + 4)) + vec2(0, 0.1))
  const at = vec2(from + mid + push * t + u * along + vec2(-u.y, u.x) * across + vec2(0, -0.62 * t * t))
  const power = smoothstep(1.15, 0.6, t) * (0.42 + 0.58 * smoothstep(0.42, 0.14, t)) * smoothstep(0.02, 0.14, abs(cos(spin * t)))
  return { at: vec2(at.x / ratio() * 2 - 1, at.y * 2 - 1), a: vec4(end, far, power * (0.2 + 0.8 * share), (0.1 + 0.35 * share) * (outer > 0.5 ? 1 : -1)), b: vec4(tint, spin * t + noise(n, seed + 6)), hide: power <= 0 }
}, s => {
  if (s.a.w > 1.5) {
    const r = (length(s.a.xy) - 0.85) * 9
    return vec4(s.b.rgb * exp(-r * r) * s.a.z * s.a.z * 0.14, 0)
  }
  if (s.a.w > 0.5) {
    const r = dot(s.a.xy, s.a.xy)
    return vec4((s.b.rgb + 0.1) * exp(-r * 4) * smoothstep(1, 0.6, r) * s.a.z * 0.9, 0)
  }
  // A flat piece of the same glass: clear in the middle, bright where it broke, thick on one side; a band of light runs over it as it turns.
  const tint = vec3(s.b.rgb)
  const px = vec2(fwidth(s.a.x), fwidth(s.a.y))
  const sides = min(min(s.a.x, 1 - s.a.x) / px.x, min(s.a.y, 1 - s.a.y) / px.y)
  // The inner ones are triangles: their third edge runs across.
  const edge = s.a.w > 0 ? sides : min(sides, (s.a.x + s.a.y - 1) / fwidth(s.a.x + s.a.y))
  const rest = (1 - s.a.y) / px.y
  const rim = exp(-abs(edge - 1.2) * 0.9) * 0.22 + exp(-abs(rest - 1.2) * 0.7) * 0.78
  const cut = smoothstep(res.y / 190, res.y / 220, rest)
  const face = abs(cos(s.b.w))
  const run = (s.a.x + s.a.y - 1) * 1.5 - 2.2 * sin(s.b.w)
  const behind = vec3(dye(roomAt(vec2(s.uv.x + 0.012 + 0.01 * cut, s.uv.y + 0.016 - 0.02 * cut))))
  const light = vec3(behind * (tint * 1.5 + 0.05) + tint * (0.05 + 0.3 * face * face * s.a.x * (1 - cut) + 0.5 * cut * (0.35 + 0.65 * s.a.x) + 0.45 * rim) + pale() * ((exp(-run * run * 40) * 0.5 * (1 - cut) + rim * 0.18 * face + 0.08 * cut) * (abs(s.a.w) * 2.5 - 0.25)))
  const on = s.a.z * smoothstep(0, 1.3, edge)
  return vec4(light * (on / (1 + 0.9 * dot(light, vec3(0.4, 0.4, 0.3)))), on * 0.85)
})

// ---------------------------------------------------------------- what plays

// A thread of light where each orb has been.
const threads = shapes({ count: 96, instances: 3, cover: 0.12, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const n = floor(v / 2)
  const here = game.at(vec2(n, 9 + i))
  const one = game.at(vec2(max(n - 1, 0), 9 + i))
  const two = game.at(vec2(min(n + 1, 47), 9 + i))
  const go = vec2(one.xy * (n < 0.5 ? 1 : one.z) + here.xy * (n < 0.5 ? 0 : 1 - one.z) - two.xy * here.z - here.xy * (1 - here.z))
  const way = vec2(go / max(length(go), 0.00001))
  const left = 1 - n / 47
  // At a bounce, where the orb stands still for a moment, it runs into a point.
  const from = length(vec2(one.xy - here.xy))
  const on = length(vec2(here.xy - two.xy))
  const bent = length(go) / max(from + on, 0.00001) * (n < 0.5 ? 1 : step(0.0008, min(from, on)))
  const side = (mod(v, 2) * 2 - 1) * smoothstep(0.55, 0.95, bent)
  const wide = (0.08 + 0.36 * left * left) * orbSize() * here.w * side
  return { at: vec2((here.x - way.y * wide) / ratio() * 2 - 1, (here.y + way.x * wide) * 2 - 1), a: vec4(side, left * here.w * two.w * here.z, 0, 0), b: vec4(lightOf(i), 0) }
}, s => {
  const y = s.a.x * s.a.x
  return vec4(s.b.rgb * ((exp(-y * 26) * 0.5 + exp(-y * 5) * 0.1) * (1 - y) * s.a.y * s.a.y * sqrt(max(s.a.y, 0))), 0)
})

// The three marbles: solid glass with a light inside, and the room upside down in them. Where the picture flashes too
// often the light goes down, and they are clear glass for a moment.
const orbs = shapes({ count: 4, instances: 3, cover: 0.058, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const q = game.at(vec2(i, 1))
  const side = vec2(mod(v, 2) * 2 - 1, floor(v / 2) * 2 - 1)
  const big = orbSize() * game.at(vec2(0, 9 + i)).w
  return { at: vec2((q.x + side.x * big * 3) / ratio() * 2 - 1, (q.y + side.y * big * 3) * 2 - 1), a: vec4(side * 3, 1 / max(big * res.y, 0.01), smoothstep(0.075, 0.04, guard.sample(vec2(q.x / ratio(), q.y), 5).z)), b: vec4(q.xy, i, 0) }
}, s => {
  const p2 = s.a.xy
  const r = length(p2)
  const r2 = min(r * r, 1)
  const ink = lightOf(s.b.z)
  const ball = smoothstep(1 + s.a.z, 1 - s.a.z, r)
  // Its glow; what is right behind it steps back a little, so that it stands out before the great window.
  const fade = smoothstep(3, 1.2, r)
  const halo = vec3(ink * (exp(-max(r - 1, 0) * 2.4) * 0.11 * fade * s.a.w))
  const shade = 0.72 * exp(-max(r - 1, 0) * 2.6) * fade * s.a.w
  if (ball <= 0) {
    return vec4(halo, shade)
  }
  const far = vec2(p2 * (-0.16 - 0.3 * r2 * r2))
  const seen = vec3(dye(haze.sample(vec2((s.b.x + far.x) / ratio(), s.b.y + far.y), 0.6 + 2.5 * r2)))
  // The light in its middle; what the glass gathers on the far side; the bright line of its edge.
  const glint = vec2(p2 - vec2(0.42, 0.5))
  const gather = smoothstep(0.4, 0.86, r) * smoothstep(1, 0.9, r) * max(dot(p2, vec2(-0.55, -0.8)), 0)
  const edge = pow(max(r2, 0.0001), 5)
  const light = vec3(seen * ((1.3 - 0.9 * r2) / (1 + 3 * max(seen.x, max(seen.y, seen.z))) * s.a.w) + ink * (exp(-r2 * (60 - 36 * s.a.w)) * 4 + (exp(-r2 * 3) * 0.55 + gather * 0.6 + 0.02) * s.a.w) + pale() * (edge * (0.12 + 0.5 * max(dot(p2, vec2(0.5, 0.8)), 0)) + exp(-dot(glint, glint) * 60) * 0.7))
  return vec4(light * ball + halo * (1 - ball), mix(shade, 0.1 + 0.9 * s.a.w, ball))
})

// The bar: clear glass with a glowing wire inside, held by two caps of brushed gold.
const bar = shapes({ count: 4, instances: 1, cover: 0.048, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const me = game.at(vec2(3, 0))
  const x = (mod(v, 2) * 2 - 1) * (barSize() + 0.034)
  const y = (floor(v / 2) * 2 - 1) * 0.055
  return { at: vec2((me.x + x) / ratio() * 2 - 1, (low() + y) * 2 - 1), a: vec4(x, y, barSize(), shine()), b: vec4(game.at(vec2(4, 0)).xyz, me.x) }
}, s => {
  // It gives a hair where it was hit, and comes back softly.
  const hit = s.a.x / s.a.z - s.b.x
  const x = s.a.x
  const y = s.a.y + 0.002 * s.b.y * 16 * exp(1 - s.b.y * 16 - hit * hit * 6)
  const fine = 0.7 / res.y
  const past = abs(x) - s.a.z + 0.026
  const heat = vec3(mix(warm(), vec3(1, 0.62, 0.26), 0.6) * s.a.w)
  const tube = 0.0125
  const cap = 0.016
  const d = past < 0 ? abs(y) - tube : length(vec2(max(past - 0.019, 0), max(abs(y) - cap + 0.007, 0))) - 0.007
  const body = smoothstep(fine, -fine, d)
  const away = length(vec2(max(abs(x) - s.a.z + 0.004, 0), max(abs(y) - 0.013, 0)))
  const halo = vec3(heat * (exp(-away * 130) * 0.09 * smoothstep(0.055, 0.03, abs(s.a.y)) * smoothstep(0.06, 0.02, past)))
  if (body <= 0) {
    return vec4(halo, 0)
  }
  // The light on the glass, and the light of the wire as the eye sees it in a quick bar: its turns melt together.
  const t = y / tube
  const line = (exp(-(t - 0.66) * (t - 0.66) * 220) * 0.5 + exp(-(t - 0.66) * (t - 0.66) * 24) * 0.14 + exp(-(t + 0.86) * (t + 0.86) * 130) * 0.14) * s.a.w
  const melted = exp(-y * y * y * y * 1.9e9) * 0.3
  const near = exp(-abs(y) * 260) * 0.34
  // The faster it is, the more its parts become one streak.
  const fast = smoothstep(0.8, 2.5, s.b.z) * 0.75
  const streak = vec3(heat * (melted + near) + pale() * line + vec3(1, 0.6, 0.2) * 0.04)
  if (past > 0) {
    // Gold, turned on a lathe: two grooves, fine lines, the light of the wire on its inner edge.
    const h = y / cap
    const groove = max(smoothstep(0.0016, 0.0005, abs(past - 0.0055)), smoothstep(0.0016, 0.0005, abs(past - 0.0185)))
    const brushed = grain.sample(vec2(y * 0.6, x * 1.3)).z
    const band = 0.09 + (0.6 * exp(-(h - 0.5) * (h - 0.5) * 24) + 0.09 * exp(-(h + 0.62) * (h + 0.62) * 20)) * s.a.w
    const gold = vec3(mix(vec3(1, 0.6, 0.2), warm(), 0.35) * (band * (0.7 + 0.55 * brushed) * (1 - 0.45 * groove)) + pale() * (0.4 * s.a.w * exp(-(h - 0.52) * (h - 0.52) * 190) * (1 - groove)) + heat * (exp(-past * 300) * 0.4 + exp(-past * 70) * (melted + near) * 0.7))
    return vec4(mix(gold, streak, fast) * body + halo * (1 - body), body * mix(1, 0.3 + 0.6 * s.a.w, fast))
  }
  const seen = vec3(dye(haze.sample(vec2((s.b.w + x) / ratio(), low() - t * (0.04 + 0.1 * t * t)), 1)))
  // The wire is wound like a spring. It is seen as if it stood still behind the bar, so its turns do not flicker.
  const turn = (x + s.b.w) * 640
  const wire = abs(y - 0.0038 * sin(turn)) / sqrt(1 + 3.9 * cos(turn) * cos(turn))
  // The turns in front are bright, those behind are seen through the glow.
  const front = 0.55 + 0.45 * cos(turn)
  const ends = 0.45 + 0.55 * smoothstep(0, 0.008, -past)
  // Every catch sends a pulse of light along it, both ways.
  const from = (abs(hit) - s.b.y * 3) * 4.5
  const pulse = exp(-from * from - s.b.y * 3.5) * smoothstep(1, 0.3, s.b.z)
  const glow = (mix(exp(-wire * wire * 1.6e6) * 3.4 * front + exp(-wire * wire * 2.4e5) * 0.3 * front, melted, smoothstep(0.3, 1, s.b.z)) + near + 0.02 + pulse * (0.06 + 0.5 * exp(-wire * wire * 3e5))) * ends
  // A thick rod: clear in the middle, dark along its edges.
  const glass = vec3(seen * (0.42 - 0.34 * t * t) + pale() * (line * smoothstep(0, 0.003, -past) + 0.05 * t * t * t * t) + heat * (glow + 0.05 * exp(-(t + 0.7) * (t + 0.7) * 26)))
  return vec4(mix(glass, streak, fast) * body + halo * (1 - body), body * (0.3 + 0.6 * s.a.w))
})

// ---------------------------------------------------------------- numbers

const digit = (x: number, y: number, value: number, count: number): number => {
  const col = floor(x)
  if (col < 0 || col >= count || y < -0.2 || y > 1.2) {
    return 1
  }
  const n = mod(floor(value / pow(10, count - 1 - col) + 0.0005), 10)
  return font.sample(vec2((n + clamp(fract(x), 0.02, 0.98)) / 10, clamp((y - 0.5) / 1.4 + 0.5, 0.01, 0.99))).x
}

// Points, combo, best and level: to the right of the message box, or above its right end where there is no room.
const hud = shapes({ count: 4, instances: 1, cover: 0.052, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const from = composer.z > 0.1 ? composer.z : 0.8
  const beside = (1 - from) * ratio()
  const tall = beside > 0.1 ? min(0.05, beside * 0.24) : 0.022
  const at = beside > 0.1 ? vec2((from + 1) * 0.5, max((composer.y + composer.w) * 0.5, 0.075)) : vec2(from - 1.6 * tall / ratio(), composer.w + 0.012 + 1.2 * tall)
  const hx = (mod(v, 2) * 2 - 1) * 2.5
  const hy = floor(v / 2) * 3.2 - 1.2
  return { at: vec2((at.x + hx * tall / ratio()) * 2 - 1, (at.y + hy * tall) * 2 - 1), a: vec4(hx, hy, 0.9 / (tall * size.y), 0) }
}, s => {
  const now = game.at(vec2(0, 0))
  const x = s.a.x
  const y = s.a.y
  const thick = s.a.z
  const gold = warm()
  const big = digit(x / 0.74 + 2, y, now.x, 4)
  const small = digit((x + 1.42) / 0.33, (y + 0.78) / 0.46, now.w, 4) * 0.46
  const level = digit((x - 0.86) / 0.33, (y + 0.78) / 0.46, min(1 + floor(now.x / 50), 99), 2) * 0.46
  const mark = min(stroke(x, y, 0.52, -0.62, 0.64, -0.46), stroke(x, y, 0.64, -0.46, 0.76, -0.62))
  const lit = smoothstep(0.062 + thick, 0.062 - thick, big)
  const thin = smoothstep(0.034 + thick, 0.034 - thick, small)
  const high = smoothstep(0.034 + thick, 0.034 - thick, min(level, mark))
  const bar = smoothstep(thick, -thick, max(abs(y - 1.36) - 0.028, abs(x) - 1.42)) * (0.16 + 0.84 * step(x, now.y * 0.284 - 1.42))
  const halo = exp(-max(big - 0.05, 0) * 15) * 0.3 * (1 + game.at(vec2(1, 0)).w) * smoothstep(-0.2, 0.05, y) * smoothstep(1.2, 0.95, y) * smoothstep(1.48, 1.3, abs(x))
  const plate = smoothstep(1.2, 0.1, length(vec2(x / 2.1, (y - 0.3) / 1.4)))
  const ink = vec3(vec3(mix(vec3(1, 1, 1), gold, 0.12)) * lit * 0.95 + gold * halo + vec3(0.5, 0.56, 0.66) * thin * 0.75 + gold * (high * 0.9 + bar * 0.8))
  const full = clamp(lit + thin + high + bar, 0, 1)
  return vec4(ink * (0.55 + 0.45 * full), max(plate * 0.45, full))
})

// ---------------------------------------------------------------- the picture

const spark = buffer({ scale: 0.25, float: 16, filter: 'mipmap' }, p => {
  const o = vec2(0.25 / res)
  const all = vec3((stage.sample(vec2(p.uv - o)).rgb + stage.sample(vec2(p.uv + o)).rgb + stage.sample(vec2(p.uv.x + o.x, p.uv.y - o.y)).rgb + stage.sample(vec2(p.uv.x - o.x, p.uv.y + o.y)).rgb) * 0.25)
  return vec4(vec3(all * smoothstep(0.55, 1.7, max(all.x, max(all.y, all.z)))), 1)
})

// One level of the bright spots without its squares: four looks that weigh the nine points around.
const spread = (uv: vec2, k: number): vec3 => {
  const many = vec2(max(floor(res / pow(2, k)), vec2(1, 1)))
  const at = vec2(uv * many)
  const near = vec2(floor(at) + 0.5)
  const more = vec2(at - near + 0.5)
  const a = vec2((near + at - 0.5) * 0.5 / many)
  const b = vec2(a + 0.5 / many)
  return mix(mix(spark.sample(a, k).rgb, spark.sample(vec2(b.x, a.y), k).rgb, more.x), mix(spark.sample(vec2(a.x, b.y), k).rgb, spark.sample(b, k).rgb, more.x), more.y)
}

// Light spreads, ever wider and fainter, and lingers for a moment.
const bloom: Buffer = buffer({ scale: 0.25, float: 16 }, p => {
  const much = [0.104, 0.186, 0.151, 0.127, 0.109, 0.096, 0.045]
  let sum = vec3(0, 0, 0)
  for (let k = 0; k < 7; k++) {
    sum = vec3(sum + spread(p.uv, k) * much[floor(k)]!)
  }
  return vec4(mix(bloom.sample(p.uv).rgb, sum, fresh ? 1 : 1 - exp(-dt * 24)), 1)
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
  const hurt = game.at(vec2(1, 0)).y * 0.15 * smoothstep(0.3, 0.8, rim * 1.2)
  const color = vec3((stage.sample(uv).rgb + bloom.sample(uv).rgb + vec3(hurt, hurt * 0.03, hurt * 0.03)) * (quiet(uv) * (1.12 - rim * rim * 0.9)))
  return vec3(clamp(color * (color * 2.51 + 0.03) / (color * (color * 2.43 + 0.59) + 0.14), 0, 1))
}

// ---------------------------------------------------------------- the guard against flashing

// 1 where the bar or a marble is. They are never held.
const plays = (uv: vec2): number => {
  const at = vec2(uv.x * ratio(), uv.y)
  let far = max(abs(at.x - game.at(vec2(3, 0)).x) - barSize(), abs(at.y - low()) - 0.016)
  for (let i = 0; i < 3; i++) {
    far = min(far, length(vec2(at - game.at(vec2(i, 1)).xy)) - orbSize())
  }
  return smoothstep(26, 14, far * size.y)
}

// The usual light of every point: what stood still there last, without the bar and the marbles, so that nothing that
// flies past leaves a trace in it. w is how bright the point is now.
const calm: Buffer = buffer({ scale: 0.33, float: 16 }, p => {
  const now = film(p.uv)
  const old = calm.sample(p.uv)
  const bright = dot(now, GLARE)
  const rest = smoothstep(0.03, 0.005, abs(bright - old.w))
  const pace = vec3((old.rgb * 1.2 + 0.1) * (dt * (0.5 + 11.5 * rest) * (1 - plays(p.uv))))
  return vec4(fresh ? now : clamp(now, vec3(old.rgb - pace), vec3(old.rgb + pace)), bright)
})

// How often each point swings between light and dark: x its last extreme, y direction and the swings of the last
// three half seconds (one digit each, and a thousand in the odd ones), z whether that is too often. Where some of a
// patch does, marbles and splinters are quieter; where much of it does, w says how firmly the picture is held.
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
  // A larger window shows the same flicker on more points, so there it acts earlier.
  const wide = smoothstep(2100000, 7000000, size.x * size.y)
  const share = guard.sample(p.uv, 5).z * (1 + 0.5 * wide)
  const want = smoothstep(0.1, 0.16, share) * smoothstep(0, 0.2, here)
  // The score always stays clear.
  const from = composer.z > 0.1 ? composer.z : 0.8
  const tall = max(min(0.05, (1 - from) * ratio() * 0.24), 0.01)
  const score = max(abs(p.uv.x - (from + 1) * 0.5) * ratio() / 1.6, abs(p.uv.y - max((composer.y + composer.w) * 0.5, 0.075) - tall * 0.3) / 1.3) / tall
  return vec4(swings ? v : way > 0 ? max(old.x, v) : min(old.x, v), (swings ? -way : way) * (1 + next + odd * 1000), smoothstep(4, 6, count + wide) * (1 - plays(p.uv)), mix(old.w, want, 1 - exp(-dt * (want > old.w ? 60 : 3.5))) * smoothstep(1, 1.35, score))
})

export default shader({
  fps: 60,
  passes: [game, font, grain, pane, nave, room, haze, gem, lamp, beams, halos, stage, air, wall, splinters, threads, orbs, bar, hud, spark, bloom, calm, guard, picture(p => {
    const light = film(p.uv)
    // Where a large patch flashes too often, every point keeps near its usual light for a moment. What stands still does not change.
    const usual = calm.sample(p.uv)
    const moved = smoothstep(0.01, 0.03, abs(usual.w - dot(usual.rgb, GLARE)))
    const far = vec3(abs(light - usual.rgb) / vec3(0.04, 0.02, 0.055) * moved * guard.sample(p.uv).w * smoothstep(0, 0.4, guard.sample(p.uv, 1).z))
    const c = vec3(pow(vec3(max(mix(usual.rgb, light, 1 / max(1, max(far.x, max(far.y, far.z)))), vec3(0.000001, 0.000001, 0.000001))), vec3(0.4545, 0.4545, 0.4545)))
    // A little grain, against bands.
    return vec4(vec3(clamp(c + (fract(52.9829 * fract(p.pixel.x * 0.06711 + p.pixel.y * 0.00584)) - 0.5) * 0.008, 0, 1)), 1)
  })],
})

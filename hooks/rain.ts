import { type Buffer, abs, atan, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, log, max, min, mix, mod, normalize, picture, pointers, pow, res, shader, shapes, sign, sin, size, smoothstep, sqrt, step, time, turn, vec2, vec3, vec4 } from 'claude-code/shader'

// Rain: a wet motorway at night. Graze the traffic to charge the nitro.
// Metres everywhere: x to the right of the middle lane, y up from the road, z ahead of the camera.
const TAU = 6.2831853
const LANE = 3.3
const EYE = 2
const AWAY = 7.8
const ROWGAP = 30
const POST = 80
const TURN = 0.022

const ratio = (): number => {
  return size.x / size.y
}

const sq = (x: number): number => {
  return x * x
}

const noise = (a: number, b: number): number => {
  return fract(sin(a * 127.1 + b * 311.7) * 43758.5453)
}

const middle = (): number => {
  return composer.z > 0.1 ? (composer.x + composer.z) * 0.5 : 0.56
}

// 0 in a tall window like that of a phone, 1 in a wide one.
const broad = (): number => {
  return smoothstep(0.65, 1.25, ratio())
}

// Where the road ends: a little right of the middle of the words, in a tall window in the middle.
const gate = (): vec2 => {
  const c = game.at(vec2(10, 0))
  return vec2(clamp(c.x, 0.3, 0.8), clamp(c.y, 0.45, 0.8))
}

// Every 50 points the light of the night changes. k: 0 lamps and windows, 1 the light of the town in the clouds, 2 cold windows and screens, 3 the shadows.
const inkOf = (k: number, light: number): vec3 => {
  const n = mod(light, 5)
  const lamps = [vec3(1, 0.5, 0.17), vec3(1, 0.6, 0.24), vec3(1, 0.74, 0.27), vec3(1, 0.6, 0.42), vec3(1, 0.62, 0.32), vec3(1, 0.5, 0.17)]
  const domes = [vec3(1, 0.47, 0.16), vec3(0.34, 0.52, 0.92), vec3(1, 0.76, 0.24), vec3(0.86, 0.36, 0.27), vec3(0.5, 0.66, 0.95), vec3(1, 0.47, 0.16)]
  const colds = [vec3(0.5, 0.86, 0.95), vec3(0.5, 0.72, 1), vec3(0.6, 0.95, 0.6), vec3(1, 0.77, 0.7), vec3(0.7, 0.84, 1), vec3(0.5, 0.86, 0.95)]
  const darks = [vec3(0.005, 0.02, 0.025), vec3(0.007, 0.017, 0.036), vec3(0.0055, 0.0145, 0.0095), vec3(0.02, 0.0075, 0.0105), vec3(0.011, 0.018, 0.029), vec3(0.005, 0.02, 0.025)]
  const i = floor(n)
  const t = smoothstep(0, 1, fract(n))
  if (k < 0.5) {
    return vec3(mix(lamps[i]!, lamps[i + 1]!, t))
  }
  if (k < 1.5) {
    return vec3(mix(domes[i]!, domes[i + 1]!, t))
  }
  if (k < 2.5) {
    return vec3(mix(colds[i]!, colds[i + 1]!, t))
  }
  return vec3(mix(darks[i]!, darks[i + 1]!, t))
}

const lamp = (): vec3 => {
  return game.at(vec2(6, 0)).rgb
}

const dome = (): vec3 => {
  return game.at(vec2(7, 0)).rgb
}

const cold = (): vec3 => {
  return game.at(vec2(8, 0)).rgb
}

const deep = (): vec3 => {
  return game.at(vec2(9, 0)).rgb
}

// ---------------------------------------------------------------- the camera

// A narrow window needs a wider lens.
const narrow = (): number => {
  return clamp(0.8 * sqrt(ratio()), 0.6, 1)
}

// The lens opens up with the nitro. (The limits here keep texture reads cheap.)
const lens = (): number => {
  return clamp(game.at(vec2(10, 0)).z, 0.6, 1.1)
}

// How far the camera may stay behind, aside of your car: the whole car stays in the picture.
const slack = (): number => {
  return max(3.6 * ratio() / lens() - 1.35, 0.7)
}

// The road bends: how far to the side it is, for each square metre of distance.
const bend = (): number => {
  return clamp(game.at(vec2(10, 0)).w, -0.0012, 0.0012)
}

// From the screen to a direction: how far aside and up it goes for each metre ahead. (0, 0) is where the road ends.
const look = (uv: vec2): vec2 => {
  return vec2((uv - gate()) * vec2(ratio(), 1) / lens())
}

const unlook = (d: vec2): vec2 => {
  return vec2(gate() + d * vec2(1 / ratio(), 1) * lens())
}

// From the road to the screen.
const project = (x: number, y: number, z: number): vec2 => {
  const far = max(z, 0.3)
  return unlook(vec2((x - game.at(vec2(2, 0)).z) / far + bend() * far, (y - EYE) / far))
}

// And back: which spot, that far away, is seen there. So a shape can end at the edge of the window and still show the right part of its picture.
const spotAt = (uv: vec2, z: number): vec2 => {
  const d = look(uv)
  return vec2((d.x - bend() * z) * z + game.at(vec2(2, 0)).z, d.y * z + EYE)
}

// The lamp posts, 0-4 on the right and 5-9 between the two roads: place, side of the lamp, distance, 1 with lamps on both sides.
const postOf = (i: number): vec4 => {
  const two = step(4.5, i)
  return vec4(mix(8.3, -6.6, two), mix(-1, 1, two), (5 - i + two * 5) * POST - mod(game.at(vec2(5, 0)).x + two * POST * 0.5, POST), two)
}

const lampLight = (z: number): number => {
  return smoothstep(11, 20, z) * exp(-z * 0.0022)
}

// 0 at the speed of a normal drive, 1 with the nitro: then things melt into lines instead of flying past one by one.
const fast = (): number => {
  return game.at(vec2(8, 0)).w
}

// 1 when the mouse is shaken: the car turns round several times a second, much more often than for any lane change.
const wild = (): number => {
  return smoothstep(2.6, 3.2, abs(game.at(vec2(9, 0)).w))
}

// How fast the camera moves to the side, in metres a second: then the grain of the road melts, as on film.
const drift = (): number => {
  return abs(game.at(vec2(5, 0)).w - game.at(vec2(2, 0)).w) * 3
}

// 1 while it moves aside quickly: then the bright lines on the road melt too.
const sweep = (): number => {
  return smoothstep(1, 4, drift())
}

// ---------------------------------------------------------------- the game

// Lane of the first and of the second car of a row; 90 means there is no second one.
const lane = (row: number, which: number): number => {
  const n = mod(row, 990)
  const first = floor(noise(n, 3) * 2.999) - 1
  if (which < 0.5) {
    return first * LANE
  }
  const more = mod(first + 2 + floor(noise(n, 8) * 1.999), 3) - 1
  return noise(n, 5) < 0.42 ? more * LANE : 90
}

// 1 when a car of this row stands in the way at the place c.
const taken = (row: number, c: number): number => {
  return max(step(abs(lane(row, 0) - c), 1.8), step(abs(lane(row, 1) - c), 1.8))
}

// The same for the three lanes at once.
const busy = (row: number): vec3 => {
  return vec3(taken(row, -LANE), taken(row, 0), taken(row, LANE))
}

// 1 when the next nine rows can be passed with steps of one lane.
const easy = (row: number, x: number): number => {
  let on = vec3(step(x, -1.7), step(abs(x), 1.7), step(1.7, x))
  for (let i = 0; i < 9; i++) {
    const free = vec3(1 - busy(row + i))
    on = vec3(free.x * max(on.x, on.y), free.y * max(on.x, max(on.y, on.z)), free.z * max(on.y, on.z))
  }
  return max(on.x, max(on.y, on.z))
}

// The side on which a car of the next row passes: it cannot change any more when that car is close.
const sideFrom = (x: number): number => {
  return x < game.at(vec2(6, 0)).w ? -1 : 1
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

// Where the mouse wants the car; y is 1 while there is a mouse. Close to either edge of the window it reaches the last lane.
const mouse = (): vec2 => {
  let spot = vec2(0, 0)
  for (const q of pointers) {
    if (q.gone <= 0) {
      const off = q.where.x - gate().x
      const room = off > 0 ? 0.92 - gate().x : gate().x - 0.08
      spot = vec2(clamp(off * max(ratio() * 9, 4.4 / max(room, 0.1)), -4.4, 4.4), 1)
    }
  }
  return spot
}

// Cells: 0 points, combo, how much you swerve, best. 1 light, hurt, nitro light, joy. 2 your car: place, side speed; the camera: place, place without the limit.
//        3 what last happened (1 passed, 2 grazed, 3 crash), how long ago, on which side, nitro charge.
//        4 speed, nitro time left (below 0: since when it is out), road between you and the traffic, 1 when you hit a car of the next row.
//        5 road driven, road driven by those who come towards you, height of the horizon, where the camera wants to be.
//        6-9 the four colours of the night; their last numbers: 6 where you were when the next row came close, 7 the side speed made soft,
//        8 what fast() gives, 9 how often you turned round lately (below 0: you went to the left last). 10 the view: end of the road, lens, bend.
//        11-66 the light on the other cars, four each: see tintCell(). 67-76 the two nearest of them, five each: see closeCell().
//        77-84 what sky, road, mist and the finished picture need in every point: see nightCell(). All these are worked out in a second run, from what the first one found.
const game: Buffer = buffer({ size: [85, 1], float: 32, filter: 'nearest', repeat: 2 }, p => {
  if (turn > 0.5) {
    return p.cell.x < 10.5 ? game.at(p.cell) : p.cell.x < 66.5 ? tintCell(p.cell.x - 11) : p.cell.x < 76.5 ? closeCell(p.cell.x - 67) : nightCell(p.cell.x - 77)
  }
  const now = game.at(vec2(0, 0))
  const mood = game.at(vec2(1, 0))
  const me = game.at(vec2(2, 0))
  const last = game.at(vec2(3, 0))
  const run = game.at(vec2(4, 0))
  const way = game.at(vec2(5, 0))
  const row = floor((run.z + AWAY) / ROWGAP) + 1
  const crossed = step(0.5, floor((run.z + AWAY + (run.x - 13) * dt) / ROWGAP) + 1 - row)
  const one = lane(row, 0) - me.x
  const two = lane(row, 1) - me.x
  const near = min(abs(one), abs(two))
  const what = near < 1.75 ? 3 : near < 3.9 ? 2 : 1
  // From the moment your nose reaches its tail, a car in your way is hit.
  const hit = (1 - run.w) * step(2.5, what) * max(crossed, step(row * ROWGAP - run.z, AWAY + 4.7))
  const passed = crossed * (1 - run.w)
  if (p.cell.x < 1.5) {
    let points = now.x
    let combo = now.y
    let hurt = 0
    let joy = 0
    const boost = step(0.01, run.y)
    if (last.y <= 0 && last.x > 0.5) {
      if (last.x > 2.5) {
        points = max(points - 15, 0)
        combo = 0
        hurt = 1
      } else if (last.x > 1.5) {
        combo = min(combo + 1, 10)
        points += (1 + floor(combo / 3)) * (1 + boost)
        joy = 1
      } else {
        points += 1 + boost
      }
    }
    if (p.cell.x < 0.5) {
      return vec4(min(points, 9999), combo, mix(now.z, abs(me.y), 1 - exp(-dt * 3)), max(now.w, min(points, 9999)))
    }
    const goal = floor(points / 50)
    const light = abs(goal - mood.x) > 1.6 ? goal : mix(mood.x, goal, 1 - exp(-dt * 0.7))
    return vec4(light, max(hurt, mood.y * exp(-dt * 2)), mix(mood.z, boost, 1 - exp(-dt * 2.6)), max(joy, mood.w * exp(-dt * 3.5)))
  }
  if (p.cell.x < 2.5) {
    const m = mouse()
    let goal = m.x
    if (m.y < 0.5) {
      // Nobody steers: take the way through the next three rows that asks for the smallest steps, and lean towards the next lane early.
      const first = busy(row)
      const second = busy(row + 1)
      const third = busy(row + 2)
      let best = 9999
      for (let i = 0; i < 9; i++) {
        const c = mod(i, 3)
        const n = floor(i / 3)
        const after = min(third.x * 14 + n * n, min(third.y * 14 + sq(n - 1), third.z * 14 + sq(n - 2)))
        const cost = first[c]! * 83 + second[n]! * 37 + sq(c - 1 - me.x / LANE) + 1.2 * sq(n - c) + after
        if (cost < best) {
          best = cost
          goal = (c - 1 + clamp(n - c, -1, 1) * 0.35) * LANE
        }
      }
    }
    // A spring with a limit: quick, but never a jump. Without a hand it is only as quick as the traffic asks.
    const stiff = m.y > 0.5 ? 8.4 : (run.x - 13) * 0.19
    const push = clamp((goal - me.x) * stiff * stiff - me.y * stiff * 1.8, -52, 52)
    const speed = clamp(me.y + push * dt, -10, 10)
    // The camera follows softly: when the mouse shakes, the world stays calm.
    const x = me.x + speed * dt
    const eye = mix(me.w, way.w, 1 - exp(-dt * 3))
    return vec4(x, speed, x - (x - eye) / sqrt(1 + sq((x - eye) / slack())), eye)
  }
  if (p.cell.x < 3.5) {
    let charge = last.w
    if (run.y > 0) {
      charge = max(charge - dt * 0.36, 0)
    }
    if (max(hit, passed) > 0.5) {
      return vec4(what, 0, sideFrom(abs(one) < abs(two) ? one + me.x : two + me.x), what > 1.5 && what < 2.5 ? min(charge + 0.2, 1) : charge)
    }
    return vec4(last.x, min(last.y + max(dt, 0.001), 9), last.z, charge)
  }
  if (p.cell.x < 4.5) {
    // Without a hand the car uses its nitro by itself, but not often, not when it is fast anyway, and only on an easy road.
    const press = max(clicked(), step(mouse().y, 0.5) * step(0.95, last.w) * step(run.y, -6) * step(now.x, 300) * easy(row, me.x))
    const left = press > 0.5 && last.w > 0.3 ? 2.6 : run.y > 0 ? max(run.y - dt, 0) * step(0.01, last.w) : max(run.y - dt, -9)
    const want = 38 + min(now.x * 0.02, 16) + step(0.01, left) * 26
    return vec4(max(mix(run.x, want, 1 - exp(-dt * 1.3)) * (1 - hit * 0.5), 14), left, mod(run.z + max(run.x - 13, 1) * dt, 29700), max(run.w, hit) * (1 - crossed))
  }
  // The message box must not hide your car: when it grows, the picture moves up a little, then the lens takes in more.
  const high = clamp(composer.w + 0.045 + 0.375 * narrow(), 0.55, 0.72)
  const up = way.z < 0.1 ? high : mix(way.z, high, 1 - exp(-dt * 4))
  if (p.cell.x < 5.5) {
    return vec4(mod(way.x + run.x * dt, 9600), mod(way.y + (run.x + 16) * dt, 9600), up, mix(way.w, me.x * 0.5, 1 - exp(-dt * 3)))
  }
  if (p.cell.x > 9.5) {
    return vec4(mix(0.5, middle() + 0.035, broad()), min(up, 0.575) + 0.0016 * sin(time * 1.3), (1.04 - 0.13 * mood.z) * (narrow() - max(up - 0.575, 0) / 0.375), 0.0007 * sin(time * 0.17) + 0.0004 * sin(time * 0.071 + 1))
  }
  const ahead = (floor((run.z + 4) / ROWGAP) + 1) * ROWGAP - run.z
  let held = ahead > AWAY + 7 ? me.x : game.at(vec2(6, 0)).w
  if (p.cell.x > 8.5) {
    const old = game.at(vec2(9, 0)).w
    const side = old < 0 ? -1 : 1
    const turned = step(me.y * side, -1.5)
    held = side * (1 - 2 * turned) * (abs(old) * exp(-dt) + turned)
  } else if (p.cell.x > 7.5) {
    held = mix(game.at(vec2(8, 0)).w, smoothstep(41, 56, run.x), 1 - exp(-dt * 2.5))
  } else if (p.cell.x > 6.5) {
    held = mix(game.at(vec2(7, 0)).w, me.y, 1 - exp(-dt * 7))
  }
  return vec4(inkOf(p.cell.x - 6, mood.x), held)
})

// ---------------------------------------------------------------- made once: numbers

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

// ---------------------------------------------------------------- made once: the town

// The picture of the town: from where it begins on the left of the road's end, how wide and how high it is.
const WEST = -1.32
const WIDE = 2.1
const HIGH = 0.48

// Half width of a tower at a height (0 at the foot, 1 at the top), for each style.
const outline = (style: number, up: number): number => {
  if (style < 0.5) {
    return 1
  }
  if (style < 1.5) {
    return up < 0.7 ? 1 : up < 0.88 ? 0.74 : up < 0.96 ? 0.42 : 0.07
  }
  if (style < 2.5) {
    return up < 0.93 ? 1 - 0.8 * pow(max(up, 0.0001), 1.3) : 0.05
  }
  if (style < 3.5) {
    return 0.88 + 0.12 * cos(up * 7)
  }
  return sqrt(max(1 - pow(max(up, 0.0001), 7), 0))
}

// A bridge that runs away to the left, smaller there: two pylons, two cables, a deck, lamps on everything.
// x: warm light, y: cold light, z: how light the wall is, w: cover.
const bridge = (x: number, y: number): vec4 => {
  const scale = 1 + 0.32 * x
  const v = y / scale
  const near = x > -0.32 ? -0.07 : -0.59
  const side = abs(x - near)
  const inner = (x - near) * (near > -0.3 ? -1 : 1)
  const hang = inner > 0 ? sq(1 - side / 0.26) : max(1 - side / 0.3, 0)
  const rope = 0.047 + 0.138 * hang
  const soft = 0.0009
  const pylon = smoothstep(soft, -soft, max(abs(side - 0.0055 * scale) - 0.0021 * scale, abs(v - 0.09) - 0.1)) + smoothstep(soft, -soft, max(side - 0.006, min(abs(v - 0.182), min(abs(v - 0.13), abs(v - 0.08))) - 0.0028))
  const deck = smoothstep(soft, -soft, abs(v - 0.04) - 0.0032)
  const string = smoothstep(0.0013, 0.0003, abs(v - rope)) * step(0.041, v)
  const beads = smoothstep(0.0021, 0.0004, length(vec2((fract(x / 0.0085) - 0.5) * 0.0085, (v - rope) * 0.6)))
  const lamps = smoothstep(0.0024, 0.0005, length(vec2((fract(x / 0.0125) - 0.5) * 0.0125, v - 0.0475)))
  const ropes = smoothstep(0.28, 0.1, abs(fract(x / 0.0066) - 0.5)) * step(v, rope) * step(0.043, v) * 0.16
  const flood = min(pylon, 1) * (0.14 + 0.6 * exp(-max(v - 0.045, 0) * 13) * step(0.043, v))
  return vec4(flood + lamps + beads * 0.7 + deck * 0.08, beads * 0.15, 0.5, clamp(pylon + deck + string * 0.8 + beads + lamps + ropes, 0, 1) * step(x, 0.23) * step(-0.89, x))
}

// One row of houses: 0 far, 1 nearer, 2 the towers. The same four values.
const houses = (x: number, y: number, band: number): vec4 => {
  const cell = band < 0.5 ? 0.0173 : band < 1.5 ? 0.028 : 0.048
  let u = 0
  let tall = 1
  let wide = 1
  let style = 0
  let seed = -1
  for (let k = 0; k < 3; k++) {
    const shift = k * 0.37
    const first = floor(x / cell - shift)
    for (let j = -1; j < 2; j++) {
      const id = first + j + k * 101 + band * 307 + 80
      const at = (first + j + shift + 0.5 + (noise(id, 1) - 0.5) * 0.5) * cell
      const w = cell * (0.28 + 0.34 * noise(id, 2))
      // The town is high on the right, with more hills to the left.
      const hill = band < 0.5 ? 0.45 + 0.55 * exp(-sq((at - 0.2) / 0.3)) : band < 1.5 ? 0.24 + 0.76 * exp(-sq((at - 0.34) / 0.2)) + 0.4 * exp(-sq((at + 0.33) / 0.1)) + 0.75 * exp(-sq((at + 1) / 0.14)) : 0.13 * step(0.02, at) + 0.86 * exp(-sq((at - 0.47) / 0.16)) + 0.3 * exp(-sq((at + 1.15) / 0.1))
      const h = (band < 0.5 ? 0.14 : 0.27) * hill * (0.3 + 0.7 * pow(max(noise(id, 3), 0.0001), 1.5)) * (1 - k * 0.24)
      const s = floor(noise(id, 4) * 3.3) + (noise(id, 5) > 0.87 ? 1 : 0)
      const a = y / h
      if (a < 1 && a > -0.1 && abs(x - at) < w * outline(s, a)) {
        u = (x - at) / w
        tall = h
        wide = w
        style = s
        seed = id
      }
    }
  }
  if (band > 1.5) {
    // The seven tallest, each with its own shape.
    const xs = [0.215, 0.315, 0.39, 0.485, 0.556, 0.612, 0.69]
    const hs = [0.25, 0.33, 0.235, 0.435, 0.27, 0.365, 0.22]
    const ws = [0.029, 0.024, 0.032, 0.034, 0.036, 0.024, 0.03]
    const ss = [4, 3, 1, 2, 0, 1, 4]
    for (let i = 0; i < 7; i++) {
      const a = y / hs[i]!
      if (a < 1 && a > -0.1 && abs(x - xs[i]!) < ws[i]! * outline(ss[i]!, a)) {
        u = (x - xs[i]!) / ws[i]!
        tall = hs[i]!
        wide = ws[i]!
        style = ss[i]!
        seed = 900 + i
      }
    }
  }
  if (seed < 0) {
    return vec4(0, 0, 0, 0)
  }
  // The wall has two sides; on the twisted tower the edge between them wanders.
  const a = y / tall
  const edge = style > 2.5 && style < 3.5 ? sin(a * 7 + 1) * 0.6 : (noise(seed, 6) - 0.5) * 1.3
  const turned = u < edge ? 1 : 0
  const face = mix(turned, 0.5 + 0.5 * cos(u * 1.4 + 0.6), step(3.5, style))
  const storey = (band < 0.5 ? 0.0021 : band < 1.5 ? 0.0032 : 0.0046) * (0.85 + 0.4 * noise(seed, 12))
  const across = u * wide / (storey * (0.85 - 0.25 * turned) * (0.8 + 0.5 * noise(seed, 7)))
  const level = y / storey
  const kind = noise(seed, 8)
  // Lights: single windows, whole floors, or lit fins from the foot to the top.
  const lone = noise(floor(across) + seed * 7, floor(level) + seed * 3 + turned * 50)
  const group = noise(floor(across / 6) + seed * 11, floor(level) + seed * 5 + turned * 70)
  const patches = tile(across / 7 + seed * 3, level / 9 + seed, 997, 997)
  const share = (0.05 + 0.3 * sq(noise(seed, 9))) * (0.2 + 1.7 * patches)
  const pane = smoothstep(0.42, 0.24, abs(fract(across) - 0.5)) * smoothstep(0.4, 0.2, abs(fract(level) - 0.5))
  const stripe = smoothstep(0.4, 0.2, abs(fract(level) - 0.5))
  let light = pane * step(lone, share) * (0.12 + 0.88 * pow(max(noise(lone * 91, 3), 0.0001), 3))
  if (kind > 0.6) {
    light = light * 0.7 + stripe * step(group, share * 0.7) * (0.1 + 0.45 * sq(noise(group * 77, 5)))
  }
  const fins = kind < 0.2 ? smoothstep(0.24, 0.1, abs(fract(across / 3) - 0.5)) : 0
  const wash = step(0.55, noise(seed, 13)) * (0.05 + 0.1 * stripe) * exp(-(1 - a) * 5) + fins * (0.05 + 0.3 * a * a)
  const crown = smoothstep(0.0032, 0.0018, tall - y) * step(0.5, noise(seed, 10)) * step(0.1, tall) * 0.4
  light += (wash + crown) * step(0.5, band)
  const cool = step(0.62, noise(seed, 11)) * (0.7 + 0.3 * lone)
  return vec4(light * (1 - cool), light * cool, (0.3 + 0.4 * face) * (0.55 + 0.9 * exp(-y * 12)) * (0.85 + 0.15 * stripe), 1)
}

// The whole town, each row in its own haze. x: warm light, y: cold light, z: haze and walls, which take the colour of the air
// (all three as square roots, z of a third), w: how much of the sky is seen through.
// It is a long strip, wound twice around the table like a screw thread: each round ends where the next one begins.
const town = buffer({ size: [1344, 1232], once: true, filter: 'mipmap', wrap: 'repeat' }, p => {
  const up = fract(p.uv.y - p.uv.x * 0.5) * 2
  const x = WEST + (p.uv.x + step(1, up)) * WIDE * 0.5
  const y = fract(up) * HIGH
  const fars = [0.62, 0.32, 0.3, 0.05]
  const mists = [0.3, 0, 0.4, 0.8]
  const lows = [9, 1, 14, 26]
  let sum = vec3(0, 0, 0)
  let open = 1
  for (let i = 0; i < 4; i++) {
    const t = i > 0.5 && i < 1.5 ? bridge(x, y) : houses(x, y, max(i - 1, 0))
    const far = fars[i]!
    const own = vec3(vec2(t.xy) * mix(1.6, 0.2, far), mix(0.25 + t.z * 0.5, 1, far))
    sum = vec3(mix(sum, own, t.w))
    sum.z += mists[i]! * exp(-y * lows[i]!)
    open = open * (1 - t.w)
  }
  return vec4(sqrt(vec3(clamp(vec3(sum.xy, sum.z / 3), 0, 1))), open)
})

// ---------------------------------------------------------------- made once: clouds, asphalt

// x: clouds, y: finer clouds, z: grain of the asphalt, drawn out by the speed, w: puddles.
const smoke = buffer({ size: [480, 256], once: true, filter: 'mipmap', wrap: 'repeat' }, p => {
  const x = p.uv.x
  const y = p.uv.y
  const wx = tile(x * 5 + 7, y * 3, 5, 3) - 0.5
  const wy = tile(x * 5, y * 3 + 9, 5, 3) - 0.5
  let big = 0
  let fine = 0
  let grain = 0
  let pool = 0
  let a = 0.5
  let f = 1
  for (let i = 0; i < 6; i++) {
    big += a * tile((x + wx * 0.09) * 5 * f + 3 * i, (y + wy * 0.12) * 3 * f + 5 * i, 5 * f, 3 * f)
    fine += a * tile((x + wy * 0.1) * 11 * f + 7 * i, (y + wx * 0.1) * 6 * f + i, 11 * f, 6 * f)
    grain += a * tile(x * 15 * f + 9 * i, y * 3 * (1 + i) + 3 * i, 15 * f, 3 * (1 + i))
    pool += a * tile(x * 4 * f + 13 * i, y * 3 * f + 11 * i, 4 * f, 3 * f)
    a = a * 0.52
    f = f * 2
  }
  return vec4(smoothstep(0.22, 0.78, big), smoothstep(0.2, 0.8, fine), smoothstep(0.25, 0.75, grain), smoothstep(0.3, 0.7, pool))
})

// ---------------------------------------------------------------- made once: cars

const smin = (a: number, b: number, k: number): number => {
  const h = max(k - abs(a - b), 0) / k
  return min(a, b) - h * h * k * 0.25
}

const smax = (a: number, b: number, k: number): number => {
  const h = max(k - abs(a - b), 0) / k
  return max(a, b) + h * h * k * 0.25
}

const block = (x: number, y: number, z: number, r: number): number => {
  return length(vec3(max(x, 0), max(y, 0), max(z, 0))) + min(max(x, max(y, z)), 0) - r
}

const inside = (d: number): number => {
  return smoothstep(0.006, -0.006, d)
}

const slab = (x: number, y: number, w: number, h: number): number => {
  return inside(max(abs(x) - w, abs(y) - h))
}

// The part of the view that a car takes up, in metres at the distance of its middle: middle x, half width, bottom, top.
// s: half length, half width, height of the window line, height of the roof. side: from which angle, and how far away.
const frameOf = (s: vec4, side: vec2): vec4 => {
  const c = cos(side.x)
  const n = sin(side.x)
  const near = side.y - s.x * c
  const right = (s.y * c + s.x * n) * side.y / (near + s.y * n)
  const left = max((s.y * c + s.x * n) * side.y / (side.y + s.x * c - s.y * n), (s.y * c - s.x * n) * side.y / (near - s.y * n))
  const over = (s.w - EYE) * side.y
  return vec4((right - left) * 0.5, (right + left) * 0.52 + 0.05, EYE - EYE * side.y / (near - s.y * n) - 0.05, EYE + max(over / near, over / (side.y + s.x * c * 0.4)) + 0.07)
}

// Distance to your car. The wheels stand on y = 0, z = 0 is its middle.
const racer = (q: vec3): number => {
  const x = abs(q.x)
  const y = q.y
  const z = q.z
  // Seen from above: wide hips, a waist at the doors, a tapered nose.
  const hips = exp(-sq((z + 1.15) / 0.62))
  const wing = exp(-sq((z - 1.32) / 0.52))
  const plan = 0.88 + 0.12 * hips + 0.1 * wing - 0.3 * sq(max(z - 1.55, 0)) - 0.22 * sq(max(-1.65 - z, 0))
  const flank = x - plan + 0.32 * sq(y - 0.6) + 0.1 * smoothstep(0.36, 0.18, y)
  // Seen from the side: bonnet, shoulder, tail with a lip that kicks up.
  const deck = 0.86 - 0.09 * sq(max(z - 0.45, 0)) + (0.075 * hips + 0.05 * wing) * smoothstep(0.35, 0.75, x) - 0.05 * sq(x / 0.9) + 0.1 * smoothstep(-1.8, -2.2, z)
  const nose = z - 2.24 + 0.42 * sq(x / 0.9) + 0.5 * sq(y - 0.45)
  // The tail leans in under the lip, holds the light bar, then swells to the bumper; black below.
  const under = smoothstep(0.905, 0.86, y) * smoothstep(0.7, 0.76, y)
  const valance = smoothstep(0.42, 0.385, y) * smoothstep(0.8, 0.74, x)
  const tail = -z - 2.23 + 0.26 * sq(sq(x / 0.95)) + 0.07 * sq(x) + 0.075 * under + 0.012 * smoothstep(0.7, 0.76, y) + 0.04 * valance + 1.7 * sq(max(0.36 - y, 0))
  let d = smax(smax(smax(flank, y - deck, 0.15), nose, 0.14), tail, 0.03)
  d = max(d, 0.15 + 0.13 * smoothstep(0.5, 0.74, x) * smoothstep(-1.4, -1.7, z) - y)
  d = max(d, -block(x - 0.27, abs(y - 0.55) - 0.065, abs(z + 2.24) - 0.035, 0.01))
  // The cabin: a long arc from the windscreen to the tail.
  const a = z + 0.1
  const roof = 1.2 - (a < 0 ? 0.094 : 0.36) * a * a
  const wide = 0.745 - 0.72 * (y - 0.88) - 0.27 * smoothstep(-0.35, -1.95, z) - 0.12 * smoothstep(0.3, 1.1, z)
  const cabin = smax((x - wide) * 0.82, y - roof + 0.09 * sq(x / 0.6), 0.12)
  d = smin(d, max(cabin, 0.7 - y), 0.06)
  // Wheel arches, wheels, mirrors.
  const back = step(z, 0.05)
  const round = length(vec2(z - 1.32 + back * 2.52, y - 0.345))
  d = max(d, -max(round - 0.385, 0.64 - x))
  const tyre = max(round - 0.345, abs(x - 0.775 - back * 0.055) - 0.12 - back * 0.03) - 0.01
  const mirror = min(block(abs(x - 0.945) - 0.05, abs(y - 0.92 - (x - 0.9) * 0.12) - 0.018, abs(z - 0.64 + (x - 0.95) * 0.3) - 0.04, 0.03), block(abs(x - 0.8) - 0.13, abs(y - 0.865) - 0.014, abs(z - 0.66) - 0.05, 0.008))
  // A pipe on each side, fins between them.
  const pipe = length(vec2(x - 0.6, y - 0.315))
  d = max(d, -max(pipe - 0.075, abs(z + 2.25) - 0.22))
  const pipes = max(abs(pipe - 0.056) - 0.006, abs(z + 2.07) - 0.12)
  const fins = max(max(abs(abs(x - 0.21) - 0.14) - 0.007, abs(y - 0.23) - 0.1), abs(z + 1.98 + (y - 0.2) * 0.6) - 0.13)
  return min(min(min(d * 0.8, tyre), mirror), min(pipes, fins))
}

const RACER = vec4(2.24, 1, 0.9, 1.2)

// What it is made of: x 0 glass, 0.5 rubber, 1 paint; y lamps; z bright metal and the number plate; w how deep a gap is.
const racerSkin = (q: vec3, n: vec3): vec4 => {
  const x = abs(q.x)
  const y = q.y
  const z = q.z
  const behind = step(z, -1.85)
  const curve = y - 0.815 - 0.035 * x * x
  const bar = inside(max(abs(curve) - 0.009, x - 0.885)) * behind
  const hollow = inside(max(abs(curve + 0.004) - 0.036, x - 0.935)) * behind
  const a = z + 0.1
  const pillar = 1.2 - (a < 0 ? 0.094 : 0.36) * a * a
  const rear = inside(length(vec2(max(x - 0.35 - (z + 1.6) * 0.07, 0), max(abs(z + 1.13) - 0.45, 0))) - 0.06) * step(0.88, y)
  const flank = inside(max(max(0.925 - y, y - pillar + 0.075), max((y - 0.93) * 1.4 - z - 1.02, z - 0.8))) * step(0.5, abs(n.x)) * step(x, 0.86)
  const low = inside(max(y - 0.4, x - 0.76)) * step(z, -1.7)
  const slot = slab(x - 0.835, y - 0.5, 0.014, 0.1) * step(z, -1.6)
  const slats = inside(max(x - 0.44, abs(z + 1.86) - 0.09)) * step(0.8, y) * smoothstep(0.2, 0.3, abs(fract(z * 24) - 0.5))
  const round = length(vec2(z - 1.32 + step(z, 0.05) * 2.52, y - 0.345))
  const wheel = step(round, 0.358) * step(y, 0.72) * step(0.62, x)
  const pipe = length(vec2(x - 0.6, y - 0.315))
  const metal = smoothstep(0.012, 0.004, abs(pipe - 0.056)) * step(z, -2.1) + wheel * step(0.5, abs(n.x)) * smoothstep(0.27, 0.24, round) * 0.4
  const plate = slab(x, y - 0.55, 0.262, 0.058) * step(z, -2.12) * 0.25
  // Reflectors at the corners, a small rain light in the middle of the black part.
  const extra = slab(x - 0.79, y - 0.47, 0.055, 0.009) * step(z, -1.6) * 0.1 + slab(x, y - 0.33, 0.045, 0.012) * step(z, -1.9) * 0.45
  const gap = max(smoothstep(0.007, 0.002, abs(y - 0.668 + x * x * 0.02)) * step(z, -1.5), smoothstep(0.007, 0.002, abs(x - 0.66)) * step(z, -1.75) * step(0.9, y))
  const black = clamp(low + slot + wheel + slats, 0, 1)
  return vec4(mix(1 - 0.5 * black, 0, clamp(rear + flank + hollow, 0, 1)), bar + hollow * exp(-abs(curve) * 70) * 0.35 + extra, max(metal * 0.45, plate * 0.6), gap)
}

// The twelve sides from which you see your car (0 to 14 degrees), twice: which way it faces and how open it is to the light; what it is made of.
// Each picture is 2.9 metres wide and 1.88 high.
const hero = buffer({ size: [1600, 1560], once: true, filter: 'mipmap' }, p => {
  const gx = p.uv.x * 4
  const gy = p.uv.y * 6
  const pose = floor(gx) + 4 * floor(gy)
  const a = mod(pose, 12) * TURN
  const sx = ((fract(gx) - 0.5) * 2.9 + 1.2 * a) / AWAY
  const sy = (fract(gy) * 1.88 - 0.62 - EYE) / AWAY
  const c = cos(a)
  const s = sin(a)
  const from = vec3(-s * AWAY, EYE, -c * AWAY)
  const ray = normalize(vec3(c * sx + s, sy, c - s * sx))
  // It starts where the look comes down to the height of the roof, or beside the cabin to that of the mirrors.
  const high = 0.79 / max(-ray.y, 0.01)
  const low = 1.025 / max(-ray.y, 0.01)
  let t = max(AWAY - 2.9, min(abs(from.x + ray.x * high), abs(from.x + ray.x * low)) > 0.69 ? low : high)
  let gap = 1
  let last = 2
  let stride = 1
  let near = 1
  let best = t
  for (let i = 0; i < 34; i++) {
    gap = racer(vec3(from + ray * t))
    if (abs(gap) < near) {
      near = abs(gap)
      best = t
    }
    if (abs(gap) < 0.0015 || t > AWAY + 2.6) {
      break
    }
    // Where the look slides along the car it comes nearer only slowly: there it takes longer steps, and comes back if it went too far.
    stride = gap / clamp((last - gap) / stride, gap < 0 ? 0.6 : min(0.15 + gap * 7, 0.85), 1)
    last = gap
    t += stride
  }
  const cover = smoothstep(0.005, 0.0015, near)
  if (cover <= 0) {
    return vec4(0, 0, 0, 0)
  }
  const q = vec3(from + ray * best)
  const ox = [1, -1, -1, 1]
  const oy = [-1, -1, 1, 1]
  const oz = [-1, 1, -1, 1]
  let slope = vec3(0, 0, 0)
  for (let i = 0; i < 4; i++) {
    const o = vec3(ox[i]!, oy[i]!, oz[i]!)
    slope = vec3(slope + o * racer(vec3(q + o * 0.006)))
  }
  const n = normalize(slope)
  // Four spots inside this point: so the edges of lamps, windows and gaps come out smooth.
  const tilt = dot(ray, n)
  let k = vec4(0, 0, 0, 0)
  for (let i = 0; i < 4; i++) {
    const ax = sx + ox[i]! * 0.0003
    const ay = sy + oy[i]! * 0.0003
    const aim = normalize(vec3(c * ax + s, ay, c - s * ax))
    k = vec4(k + racerSkin(vec3(from + aim * (best * clamp(tilt / min(dot(aim, n), -0.0001), 0.995, 1.005))), n) * 0.25)
  }
  if (pose > 11.5) {
    return vec4(k.xyz * cover, cover)
  }
  let shut = 0
  for (let i = 1; i < 5; i++) {
    shut += (i * 0.06 - racer(vec3(q + n * (i * 0.06)))) / i
  }
  return vec4(vec3((c * n.x - s * n.z) * 0.5 + 0.5, n.y * 0.5 + 0.5, clamp(1 - shut * 2, 0, 1) * (1 - 0.8 * k.w)) * cover, cover)
})

// The others: 0 saloon, 1 off-roader, 2 van, 3 lorry.
const sizeOf = (m: number): vec4 => {
  const all = [vec4(2.4, 0.93, 0.93, 1.42), vec4(2.3, 0.97, 1.08, 1.7), vec4(2.7, 0.99, 1.2, 2.35), vec4(3.6, 1.2, 1.02, 3.25)]
  return all[floor(m)]!
}

// Where the rear window starts, how much it leans, how much the sides lean in, how much the roof bends.
const cabinOf = (m: number): vec4 => {
  const all = [vec4(0.42, 1.9, 0.56, 0.045), vec4(0.12, 0.62, 0.34, 0.03), vec4(0.06, 0.1, 0.1, 0.006), vec4(0.02, 0, 0, 0)]
  return all[floor(m)]!
}

// Distance to one of them.
const other = (q: vec3, s: vec4, c: vec4, lorry: number): number => {
  const x = abs(q.x)
  const y = q.y
  const z = q.z
  const car = 1 - lorry
  // The body below the windows.
  const flank = x - s.y + 0.1 * lorry + car * (0.24 * sq(y - 0.66) - 0.03 * exp(-sq((abs(z) - s.x + 0.92) / 0.5))) + 0.14 * sq(max(abs(z) - s.x + 0.85, 0))
  const tail = -z - s.x + 0.13 * sq(x / s.y) * x + car * (0.05 - 0.05 * exp(-sq((y - 0.5) / 0.14)) + 0.05 * smoothstep(0.72, 1, y)) + 0.6 * sq(max(0.42 - y, 0))
  const lid = y - s.z + 0.06 * sq(x / s.y) + 0.07 * sq(max(z - 0.9, 0))
  let d = smax(smax(smax(flank, lid, 0.1), tail, 0.06), z - s.x + 0.2 * sq(x / s.y), 0.15)
  d = max(d, 0.22 + 0.25 * lorry - y)
  // The cabin, or the box of the lorry.
  const rise = y - s.z
  const wall = x - s.y + car * (0.07 + 0.05 * smoothstep(0, -1.6, z)) + c.z * rise
  const rear = (-z - s.x + c.x + c.y * rise + car * 0.1 * sq(x)) / (1 + 0.42 * c.y)
  const wind = (z - s.x + 1.05 - 0.4 * lorry + 1.45 * rise * car) * 0.6
  const cabin = smax(smax(smax(wall, y - s.w + 0.05 * sq(x) + c.w * sq(z - 0.2), 0.13 - 0.09 * lorry), rear, 0.09 - 0.06 * lorry), wind, 0.1)
  d = smin(d, max(cabin, s.z - 0.12 - y), 0.05)
  // Wheels; the bar at the back of the lorry and the panels between its wheels.
  const fat = 0.335 + 0.14 * lorry + 0.03 * step(1, s.z) * car
  const round = length(vec2(abs(z + 0.1 * lorry) - s.x + 0.92, y - fat))
  d = max(d, -max(round - fat - 0.045, s.y - 0.32 - x))
  const tyre = max(round - fat, abs(x - s.y + 0.15) - 0.11 - 0.05 * lorry) - 0.012
  const panel = max(max(abs(x - s.y + 0.15) - 0.03, abs(y - 0.68) - 0.4), abs(z + 0.1) - 2.12)
  return min(min(d * 0.8, tyre), min(max(max(x - 1.05, abs(y - 0.68) - 0.09), abs(z + 3.52) - 0.05), panel) + car * 9)
}

// A lamp: dark red glass with a bright line of light along its rim.
const lampAt = (x: number, y: number, w: number, h: number): number => {
  return slab(x, y, w, h) * (0.3 + 0.7 * exp(-sq((min(w - abs(x), h - abs(y)) - 0.014) / 0.01)))
}

// What a spot is made of: x paint, y bright things (plate, metal, tape), z lamps, w glass.
const otherSkin = (q: vec3, n: vec3, m: number, s: vec4, c: vec4): vec4 => {
  const x = abs(q.x)
  const y = q.y
  const rise = y - s.z
  const lorry = step(2.5, m)
  const behind = smoothstep(0.35, 0.55, -n.z)
  const round = length(vec2(abs(q.z + 0.1 * lorry) - s.x + 0.92, y - 0.335 - 0.14 * lorry - 0.03 * step(0.5, m) * (1 - lorry)))
  const wheel = step(round, 0.38 + 0.14 * lorry) * step(s.y - 0.32, x)
  const rim = wheel * smoothstep(0.25, 0.23, round) * smoothstep(0.3, 0.6, abs(n.x)) * (0.03 + 0.22 * exp(-sq((round - 0.22) / 0.018)) + 0.1 * exp(-sq(round / 0.05)))
  const plate = slab(q.x, y - (m < 0.5 ? 0.6 : m < 1.5 ? 0.82 : m < 2.5 ? 0.78 : 0.5), 0.26, 0.055) * behind
  if (m > 2.5) {
    // Two doors with lock bars, a frame, a line of tape, lamps on the bar, at the top and along the sides.
    const door = behind * step(1.05, y)
    const bars = exp(-sq((abs(x - 0.55) - 0.2) / 0.016)) + exp(-sq(q.x / 0.014)) * 2
    const edge = max(smoothstep(1.1, 1.13, x), max(smoothstep(1.16, 1.13, y), smoothstep(3.09, 3.12, y)))
    const tape = slab(x - 0.6, y - 1.2, 0.46, 0.014) * behind * 0.35 + (1 - behind) * step(abs(y - 1.14), 0.014) * 0.2
    const small = slab(x - 1.06, y - 3.17, 0.05, 0.02) * behind + (1 - behind) * step(0.6, abs(n.x)) * inside(length(vec2((fract(q.z / 1.4) - 0.5) * 1.4, y - 1.06)) - 0.03) * 0.8
    return vec4((1 - wheel) * step(1.02, y) * (1 - door * min(bars * 0.4 + edge * 0.45, 0.8)), rim + tape + plate * 0.4, lampAt(x - 0.86, y - 0.68, 0.16, 0.05) * behind + small, 0)
  }
  const seams = exp(-sq((x - s.y + 0.16) / 0.007)) * step(0.55, y) + exp(-sq((y - 0.52 - 0.12 * step(0.5, m)) / 0.007)) + step(1.5, m) * exp(-sq(q.x / 0.01))
  const paint = (1 - wheel) * (1 - behind * 0.75 * min(seams, 1)) * smoothstep(0.36 + 0.09 * m, 0.38 + 0.09 * m, y)
  // Windows at the back and at the sides.
  const tall = (s.w - s.z) * 0.5
  const pane = m > 1.5 ? inside(max(abs(y - 1.76) - 0.28, abs(x - 0.42) - 0.33)) * behind : inside(max(abs(rise - tall) - tall + 0.075, x - s.y + 0.2 + c.z * rise)) * step(0.3, n.y * 0.6 - n.z)
  const flank = step(0.62, abs(n.x)) * inside(abs(rise - tall * 0.96) - tall * 0.96 + 0.08) * step(-q.z, s.x - 0.8 - c.y * rise) * step(q.z, s.x - 1.25 - rise * 1.5)
  const glass = max(pane, flank)
  // Lamps: a thin line, a hook, or two uprights; and a small one high up.
  const lamps = m < 0.5 ? lampAt(x - 0.68, y - 0.8 - 0.05 * (x - 0.6), 0.2, 0.036) + slab(x, y - 0.8, 0.5, 0.007) * 0.8 : m < 1.5 ? max(lampAt(x - 0.76, y - 1, 0.17, 0.034), lampAt(x - 0.88, y - 0.9, 0.04, 0.134)) + slab(x, y - 1.6, 0.16, 0.01) * 0.6 : lampAt(x - 0.88, y - 1.05, 0.05, 0.24) + slab(x, y - 2.24, 0.12, 0.014) * 0.6
  return vec4(paint * (1 - glass), rim + plate * 0.6, min(lamps, 1) * step(0.15, -n.z), glass)
}

// The twelve sides from which each is seen: the angle, and how far away it then is.
const sideOf = (k: number): vec2 => {
  const a = 0.87 * pow(max(k / 11, 0.0001), 1.4)
  return vec2(a, clamp(3.3 / max(sin(a), 0.01), 5.4, 14))
}

// Four cars, twelve sides each. x: light on the paint, y: light on the rest and mirrored light, z: lamps, w: cover. Kept as square roots.
const fleet = buffer({ size: [1536, 1536], once: true, filter: 'mipmap' }, p => {
  const gx = p.uv.x * 6
  const gy = p.uv.y * 8
  const m = floor(gy / 2)
  const s = sizeOf(m)
  const c = cabinOf(m)
  const lorry = step(2.5, m)
  const side = sideOf(floor(gx) + 6 * mod(floor(gy), 2))
  const f = frameOf(s, side)
  const sx = (f.x + (fract(gx) * 2 - 1) * f.y) / side.y
  const sy = (mix(f.z, f.w, fract(gy)) - EYE) / side.y
  const co = cos(side.x)
  const si = sin(side.x)
  const from = vec3(-si * side.y, EYE, -co * side.y)
  const ray = normalize(vec3(co * sx + si, sy, co - si * sx))
  // Start close to the side of the car: looks that graze it would need very many steps.
  let t = max(side.y - 4.2, (-s.y - 0.04 - from.x) / max(ray.x, 0.001))
  let gap = 1
  let near = 1
  let best = t
  for (let i = 0; i < 44; i++) {
    gap = other(vec3(from + ray * t), s, c, lorry)
    if (gap < near) {
      near = gap
      best = t
    }
    if (gap < 0.0025 || t > side.y + 5) {
      break
    }
    t += gap * (1 + 0.25 * lorry)
  }
  const cover = smoothstep(f.y / 170, 0.0025, near)
  if (cover <= 0) {
    return vec4(0, 0, 0, 0)
  }
  const q = vec3(from + ray * best)
  const ox = [1, -1, -1, 1]
  const oy = [-1, -1, 1, 1]
  const oz = [-1, 1, -1, 1]
  let slope = vec3(0, 0, 0)
  for (let i = 0; i < 4; i++) {
    const o = vec3(ox[i]!, oy[i]!, oz[i]!)
    slope = vec3(slope + o * other(vec3(q + o * 0.005), s, c, lorry))
  }
  const n = normalize(slope)
  let shut = 0
  for (let i = 1; i < 4; i++) {
    shut += (i * 0.09 - other(vec3(q + n * (i * 0.09)), s, c, lorry)) / i
  }
  const open = clamp(1 - shut * 1.6, 0, 1)
  const r = vec3(ray - n * (2 * dot(ray, n)))
  const facing = clamp(-dot(ray, n), 0, 1)
  const tilt = dot(ray, n)
  let k = vec4(0, 0, 0, 0)
  for (let i = 0; i < 4; i++) {
    const ax = sx + ox[i]! * f.y / side.y * 0.0019
    const ay = sy + oy[i]! * (f.w - f.z) / side.y * 0.0013
    const aim = normalize(vec3(co * ax + si, ay, co - si * ax))
    k = vec4(k + otherSkin(vec3(from + aim * (best * clamp(tilt / min(dot(aim, n), -0.0001), 0.99, 1.01))), n, m, s, c) * 0.25)
  }
  // Your headlights from behind, and the lamps above.
  const lit = (0.4 * facing * (0.2 + 0.8 * smoothstep(1.4, 0.4, q.y)) + 0.36 * max(n.y, 0) + 0.04) * open
  // What the lacquer and the glass mirror: two rows of lamps, the glow over the horizon, the dark sky.
  const rows = exp(-sq((abs(r.x / max(r.y, 0.05) * 6 + q.x) - 5) / 1.5)) * smoothstep(0.08, 0.3, r.y)
  const mirror = (rows * 5 + exp(-sq((r.y - 0.08) / 0.12)) * 1.8 + 0.3 * smoothstep(-0.1, 0.9, r.y) + 0.02) * (0.05 + 0.95 * pow(max(1 - facing, 0.0001), 5))
  const rest = open * (mirror * mix(0.1 + 0.9 * k.x, 1.4, k.w) + k.y * (0.15 + 0.45 * facing) + 0.008 * (1 - k.x))
  return vec4(sqrt(vec3(clamp(vec3(lit * k.x, rest, k.z), 0, 1))) * cover, cover)
})

// ---------------------------------------------------------------- made once: the whale of light

// Distance to a humpback whale that swims to the left: the head at x = -1, the tail at x = 1.
const whaleAt = (q: vec3): number => {
  const s = clamp((q.x + 1) * 0.5, 0.0001, 0.9999)
  const bow = q.y + 0.3 * sq(s - 0.4) - 0.02
  // A flat brow, a deep throat, a long thin stem before the tail.
  const thick = 0.215 * pow(max(sin(3.1416 * pow(max(s, 0.0001), 0.55)), 0.0001), 0.9) + 0.02
  const brow = mix(1, 0.7, step(0, bow) * smoothstep(0.5, 0.15, s))
  const jaw = mix(1, 1.2, step(bow, 0) * smoothstep(0.02, 0.2, s) * smoothstep(0.62, 0.3, s))
  let d = max((length(vec2(bow / (brow * jaw), q.z * 1.1)) - thick) * 0.8, abs(q.x) - 0.985)
  // Two long arms, hanging down and swept back, thinner towards the end.
  const way = vec3(0.5, -0.74, 0.45)
  const arm = vec3(q.x + 0.42, bow + 0.13, abs(q.z) - 0.13)
  const along = clamp(dot(arm, way) / 0.66, 0, 1)
  const off = vec3(arm - way * dot(arm, way) - vec3(0.84, 0.54, 0) * (0.1 * along * along))
  const past = max(dot(arm, way) - 0.66, 0) + max(-dot(arm, way), 0)
  const across = off.x * 0.84 + off.y * 0.54
  const thin = length(vec3(off.x - across * 0.84, off.y - across * 0.54, off.z))
  d = smin(d, (length(vec3(across / (0.082 * (1.06 - 0.8 * pow(max(along, 0.0001), 3))), thin / 0.022, past / 0.03)) - 1) * 0.02, 0.05)
  // A small fin on the back.
  const fin = max(max(-0.52 * (q.x - 0.2) + 0.854 * (bow - 0.095), q.x - 0.4 - 0.5 * (bow - 0.1)), max(abs(q.z) - 0.01, 0.02 - bow))
  d = smin(d, fin, 0.04)
  // The wide tail, a little on its side.
  const w = q.z * 0.8 + bow * 0.6
  const h = bow * 0.8 - q.z * 0.6
  const lead = 0.8 + 2.1 * w * w - q.x
  const trail = q.x - 0.96 - 0.33 * abs(w) + 0.08 * exp(-sq(w / 0.05))
  return smin(d, max(max(lead, trail) * 0.55, abs(h) - 0.012), 0.05)
}

// x: a soft glow that is strongest at the edges, y: grooves and points of light. Seen from the side, a little from the front and from below.
const whale = buffer({ size: [768, 432], once: true, filter: 'mipmap' }, p => {
  const sx = (p.uv.x * 2 - 1) * 1.16 + 0.02
  const sy = (p.uv.y * 2 - 1) * 0.6525 - 0.08
  const ca = cos(0.36)
  const sa = sin(0.36)
  const cb = cos(0.3)
  const sb = sin(0.3)
  const ahead = vec3(sa * cb, sb, ca * cb)
  const from = vec3(ca * sx - sa * sb * sy - ahead.x * 2, cb * sy - ahead.y * 2, -sa * sx - ca * sb * sy - ahead.z * 2)
  let t = 0
  let near = 1
  let best = 0
  for (let i = 0; i < 64; i++) {
    const d = whaleAt(vec3(from + ahead * t))
    if (d < near) {
      near = d
      best = t
    }
    if (d < 0.0012 || t > 4) {
      break
    }
    t += d * 0.8
  }
  const mist = exp(-max(near, 0) * 24) * 0.3
  if (near > 0.006) {
    return vec4(mist, 0, 0, 1)
  }
  const q = vec3(from + ahead * best)
  const n = normalize(vec3(whaleAt(vec3(q.x + 0.004, q.y, q.z)) - whaleAt(vec3(q.x - 0.004, q.y, q.z)), whaleAt(vec3(q.x, q.y + 0.004, q.z)) - whaleAt(vec3(q.x, q.y - 0.004, q.z)), whaleAt(vec3(q.x, q.y, q.z + 0.004)) - whaleAt(vec3(q.x, q.y, q.z - 0.004))))
  const rim = pow(max(1 - clamp(-dot(ahead, n), 0, 1), 0.0001), 1.7)
  const s = (q.x + 1) * 0.5
  const bow = q.y + 0.3 * sq(s - 0.4) - 0.02
  const spin = atan(q.z, -bow)
  // Grooves from the chin to the belly, points of light everywhere else.
  const throat = smoothstep(0.6, 0.45, s) * smoothstep(1.3, 1.1, abs(spin)) * step(length(vec2(bow, q.z)), 0.275)
  const grooves = exp(-sq((fract(spin * 5.2) - 0.5) / 0.14)) * throat
  const gx = s * 88
  const gy = (spin + step(0.28, length(vec2(bow, q.z))) * length(vec2(bow, q.z)) * 9) * 11
  const one = noise(floor(gx) + 3, floor(gy) + 40)
  const dots = smoothstep(0.42, 0.1, length(vec2(fract(gx) - 0.3 - 0.4 * one, fract(gy) - 0.3 - 0.4 * fract(one * 7)))) * (0.15 + 0.85 * sq(fract(one * 31)))
  const eye = smoothstep(0.026, 0.012, length(vec3(q.x + 0.66, bow + 0.03, abs(q.z) - 0.165)))
  return vec4(clamp(0.1 + rim * 0.9 + eye, 0, 1), clamp(grooves * 0.75 + dots * (1 - throat) * (0.45 + 0.55 * rim), 0, 1), 0, 1)
})

// ---------------------------------------------------------------- the sky and the town

// One light-valued picture, float 16. Every shape is drawn into it: opaque things with alpha 1, glowing ones with alpha 0 (they add up).
const stage = buffer({ float: 16 })

// The town moves aside when the road bends; in a narrow window it comes in from the right.
const veer = (): number => {
  return bend() * 50 + 0.2 * smoothstep(1.6, 0.6, ratio())
}

// The far town stands still when the lens opens: its thousand windows would shimmer.
const skyLens = (): number => {
  return mix(narrow(), 1, 0.45) * 1.04 / lens()
}

// The haze: lit by the town, most behind the towers on the right and near the ground.
const airOf = (x: number, y: number, dark: vec3, light: vec3): vec3 => {
  const low = exp(-max(y, 0) * 4.5)
  return vec3(dark * (1 + low * 1.5) + light * ((0.12 + 0.88 * exp(-sq((x - 0.4) / 0.5))) * low * 0.15))
}

// The same for the lower edge of the sky, in two parts: 0 without the town, 1 what the town adds in the middle of its light; their last numbers: how far that middle is to the left, how much the lens stretches the window aside.
// 2 the wet concrete without lamps, how quickly you change lanes. 3 from the window to the sky: times this, plus that for x and for y; how far the grain melts.
// 4 from the window to how far aside and up you look: x times this, plus that; the same for y. 5 the mist without lamps.
// 6 the message box: its middle and half its size without the round corners, in points. 7 how dark the sidebar and that box are, how red the edge is after a hit.
const nightCell = (n: number): vec4 => {
  if (n < 0.5) {
    return vec4(deep() * 2.5 + dome() * 0.018, veer() - 0.4)
  }
  if (n < 1.5) {
    return vec4(dome() * 0.132, lens() / ratio())
  }
  if (n < 2.5) {
    return vec4(deep() * 1.5 + lamp() * 0.045, sweep())
  }
  if (n < 3.5) {
    const wide = 1 / (lens() * skyLens())
    return vec4(wide, veer() - gate().x * ratio() * wide, -gate().y * wide, drift() * 1.5)
  }
  if (n < 4.5) {
    return vec4(vec2(ratio(), -gate().x * ratio()) / lens(), vec2(1, -gate().y) / lens())
  }
  if (n < 5.5) {
    return vec4(deep() * 2.4 + dome() * 0.04, 0)
  }
  if (n < 6.5) {
    return vec4((composer.xy + composer.zw) * 0.5 * size, (composer.zw - composer.xy) * 0.5 * size - 18)
  }
  return vec4(step(900, size.x) * 0.66, step(0.1, composer.z) * 0.6, game.at(vec2(1, 0)).y * 0.12, 0)
}

const sky = shapes({ count: 4, instances: 1, cover: 0.4635, draw: 'strip', into: stage, blend: 'over', clear: true }, (v, i) => {
  // Is it the silver night, with a moon? How much smaller than its picture is the town? How bright does the whale shine?
  return {
    at: vec2(mod(v, 2) * 2 - 1, v > 1.5 ? 1 : gate().y * 2 - 1.002),
    a: vec4(max(1 - abs(mod(game.at(vec2(1, 0)).x, 5) - 4), 0), max(log(1140 / res.y) * 1.4427, 0), 0.275 + 0.01 * sin(time * 0.4), fract(time / 190 + 0.33) * 2.4 - 1),
  }
}, s => {
  const place = game.at(vec2(80, 0))
  const x = s.uv.x * ratio() * clamp(place.x, 0.9, 1.25) + clamp(place.y, -3, 3)
  const y = max(s.uv.y * clamp(place.x, 0.9, 1.25) + clamp(place.z, -1, 0), 0)
  const dark = deep()
  const light = dome()
  const cool = cold()
  const air = airOf(x, y, dark, light)
  // Low clouds, lit from below.
  const lift = 1 / (y + 0.16)
  const one = smoke.sample(vec2(x * lift * 0.12 + time * 0.002, lift * 0.16 + time * 0.004)).x
  const two = smoke.sample(vec2(x * lift * 0.31 - time * 0.003 + 0.3, lift * 0.4 + time * 0.007)).y
  const thick = smoothstep(0.25, 0.95, one * 0.75 + two * 0.35)
  const under = (0.1 + 0.9 * exp(-sq((x - 0.4) * 1.818))) * exp(-y * 2.2)
  let color = vec3(air * 0.8 + (dark * 1.1 + light * (under * 0.15)) * thick)
  // In the silver night there is a moon behind the clouds.
  const mr = length(vec2(x + 0.42, y - 0.3))
  const seas = smoke.sample(vec2(x * 2.6 + 0.14, y * 3.4), 0).x
  const moon = (smoothstep(0.029, 0.026, mr) * (0.44 - 0.26 * smoothstep(0.3, 0.62, seas) - 180 * mr * mr) + exp(-mr * 16) * 0.13 + exp(-mr * 4) * 0.05) * (1 - 0.8 * thick) * s.a.x
  // A whale made of light, high above the bay: it comes from behind the towers and swims to the left.
  const wx = (x + s.a.w) * 3.226
  const wy = (y - s.a.z) * 5.747
  let ghost = 0
  if (max(abs(wx), abs(wy)) < 1) {
    const w = whale.sample(vec2(wx, wy + (0.02 + 0.09 * smoothstep(-0.2, 1, wx)) * sin(time * 0.7 - wx * 1.7)) * 0.5 + 0.5)
    ghost = (w.x * 0.1 + w.y * 0.14) * (0.88 + 0.12 * cos(y * 1100)) * smoothstep(1, 0.85, max(abs(wx), abs(wy)))
  }
  color = vec3(color + cool * ghost + vec3(0.8, 0.9, 1) * moon)
  // The town, in its own haze.
  const far = clamp((x - WEST) * (2 / WIDE), 0.001, 1.999)
  const t = town.sample(vec2(far, (clamp(y * (1 / HIGH), 0.003, 0.997) + far) * 0.5), s.a.y)
  color = vec3(color * t.w + air * (t.z * t.z * 3) + (lamp() * vec3(1, 1.2, 1.5) + 0.02) * (t.x * t.x) + cool * (t.y * t.y))
  return vec4(color, 1)
})

// 0-9 the lamps, five on the right and five pairs between the roads, from far to near. 10-14 red lights on the towers.
const street = shapes({ count: 4, instances: 15, cover: 0.346, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const cx = mod(v, 2)
  const cy = floor(v / 2)
  if (i > 9.5) {
    const xs = [0.485, 0.612, 0.315, 0.69, 0.215]
    const ys = [0.447, 0.373, 0.337, 0.224, 0.254]
    const n = i - 10
    const at = unlook(vec2(vec2(xs[n]! - veer(), ys[n]!) * skyLens()))
    const wide = 0.012
    return { at: vec2((at.x + (cx * 2 - 1) * wide / ratio()) * 2 - 1, (at.y + (cy * 2 - 1) * wide) * 2 - 1), a: vec4(cx * 2 - 1, cy * 2 - 1, 0.6 + 0.4 * sin(time * 1.1 + n * 1.7), 2), b: vec4(1, 0.05, 0.02, 0) }
  }
  // From the horizon up: what is lower lies behind the road.
  const p = postOf(i)
  const at = vec2(clamp(project(p.x + mix(p.w > 0.5 ? -5.85 : -0.95, 5.85, cx) * p.y, EYE + cy * 10.2, p.z), 0, 1))
  const spot = spotAt(at, p.z)
  return { at: vec2(at * 2 - 1), a: vec4((spot.x - p.x) * p.y - 2.45, spot.y - 8.96, p.z / size.y * 5 + 0.05, p.w), b: vec4(lamp(), lampLight(p.z)), hide: lampLight(p.z) < 0.03 }
}, s => {
  if (s.a.w > 1.5) {
    const r = length(s.a.xy)
    return vec4(s.b.rgb * (exp(-r * r * 60) * 4 + exp(-r * 5) * 0.4 * (1 - r)) * s.a.z * step(r, 1), 0)
  }
  // A post at the edge of the road has one lamp, a post in the middle has two.
  const x = s.a.w > 0.5 ? abs(s.a.x + 2.45) - 2.45 : s.a.x
  const y = s.a.y
  const bulb = smoothstep(1 + s.a.z, 1 - s.a.z, length(vec2(x * 2.174, y * 11.11)))
  const r = length(vec2(x, y))
  const edge = smoothstep(3.7, 1.5, max(x, x * (s.a.w - 1))) * smoothstep(3.5, 1.6, y) * smoothstep(-7.3, -5, y)
  const halo = exp(-r * 1.5) * 0.55 + 0.05 * exp(-r * 0.45)
  const below = min(y, 0)
  const cone = exp(below * 0.3 - sq(x / (0.5 - below * 0.42))) * step(y, 0) * 0.11
  return vec4(vec3(s.b.rgb * ((halo + cone) * edge) + (s.b.rgb * 0.7 + 0.3) * bulb * 9) * s.b.a, 0)
})

// The upper picture of the last frame at a quarter of its size, folded at the horizon, for the wet road to mirror. Kept as a square root.
const fold: Buffer = buffer({ scale: 0.25, filter: 'mipmap' }, p => {
  const d = look(p.uv)
  const at = unlook(vec2(d.x, max(abs(d.y), 0.004)))
  // The lamps themselves are left out: their long images are drawn one by one.
  return vec4(sqrt(vec3(min(quarter.sample(at).rgb, vec3(0.6, 0.6, 0.6)) / 4)), 1)
})

// The same, drawn out up and down: how rough asphalt mirrors it, from the horizon (below) to the lower edge of the window (above).
const smear = buffer({ size: [480, 152] }, p => {
  const d = look(vec2(p.uv.x, gate().y * (1 - p.uv.y)))
  const y = max(-d.y, 0.006)
  // Each row looks at its own places; two rows together show no steps.
  const phase = mod(p.cell.y, 4) / 4
  const blur = clamp(log(y * size.y * 0.0125) * 1.4427, 0, 2.5)
  let sum = vec3(0, 0, 0)
  let all = 0
  for (let i = 0; i < 16; i++) {
    const k = (i + phase) / 8 - 1
    const w = exp(-k * k * 1.8)
    const at = unlook(vec2(d.x + (mod(i, 3) - 1) * 0.014, y * exp(k * 1.25)))
    const c = fold.sample(vec2(at.x, min(at.y, 0.99)), blur).rgb
    sum = vec3(sum + c * c * w)
    all += w
  }
  return vec4(sqrt(vec3(sum / all)), 1)
})

// ---------------------------------------------------------------- the road

// Where a look crosses a wall beside the road: how far ahead, and how high.
const wall = (dx: number, down: number, curve: number, k: number): vec2 => {
  const z = 2 * k / max(dx + sqrt(max(dx * dx - 4 * curve * k, 0)), 0.0001)
  return vec2(z, EYE - down * z)
}

const ground = shapes({ count: 4, instances: 1, cover: 0.5625, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const at = vec2(mod(v, 2), v > 1.5 ? gate().y + 0.0005 : 0)
  const d = look(at)
  return {
    at: at * 2 - 1,
    // How far aside and down you look; the same place above the horizon; the golden trails at full speed.
    a: vec4(d.x, -d.y, gate().y * 2 - at.y, fast() * (1 - 0.95 * sweep())),
    // How much the marks between the lanes stay apart, the water stirs, the grain melts; the place in the picture that is drawn out.
    b: vec4(smoothstep(80, 45, game.at(vec2(4, 0)).x), 1 - 0.85 * smoothstep(0.5, 3, drift()), drift() * 1.5, 1 - at.y / gate().y),
  }
}, s => {
  const me = game.at(vec2(2, 0))
  const way = game.at(vec2(5, 0)).x
  const haze = game.at(vec2(77, 0))
  const glow = game.at(vec2(78, 0))
  const wet = game.at(vec2(79, 0))
  const dark = deep()
  const warm = lamp()
  const curve = bend()
  const aim = s.a.x
  const down = max(s.a.y, 0.0015)
  const z = EYE / down
  const x = me.z + (aim - curve * z) * z
  const right = wall(aim, down, curve, 7.7 - me.z)
  const left = wall(-aim, down, -curve, me.z + 6)
  const outer = wall(-aim, down, -curve, me.z + 18.8)
  const beyond = max(right.y, outer.y)
  // 1 on the water of the harbour, which lies outside the walls.
  const sea = step(0.7, beyond)
  const fog = exp(-z * 0.004)
  const air = vec3(haze.rgb + glow.rgb * exp(-sq((aim + haze.w) * 2)))
  // Asphalt: grain drawn out by the speed, ruts where the water stands, long pools.
  const along = way + z
  const rough = smoke.sample(vec2(x * 0.1111, along * 0.0020833), clamp(z * 0.02 + s.b.z, 0, 5)).z
  const pool = smoothstep(0.52, 0.66, smoke.sample(vec2(x * 0.0588 + 0.2, along * 0.0016667), 2).w + 0.12 * exp(-sq((abs(fract(x * (1 / LANE) + 0.5) - 0.5) - 0.2424) * 11)))
  const ripple = sea > 0.5 ? vec2(aim * 1.5 + time * 0.01, z * 0.04762 - time * 0.02) : vec2(x * 0.4167 + time * 0.03, z * 0.03333 - time * 0.05)
  const stir = sea > 0.5 ? vec2(0.02, 1.2) : vec2(vec2(0.03, 0.7) * s.b.y)
  const wave = vec2((smoke.sample(ripple, min(sea > 0.5 ? z * 0.03 : z * 0.05 + 3, 4)).xy - 0.5) * stir)
  // What it mirrors: sharp in the pools, long and soft on the rest.
  const sharp = fold.sample(vec2(s.uv.x + wave.x * glow.w, s.a.z + (down * wave.y + 0.004 * sea) * lens())).rgb
  const far = s.uv.x + (rough - 0.5) * 0.02 * glow.w
  const long = vec3((smear.sample(vec2(far, s.b.w - 1 / 152)).rgb + smear.sample(vec2(far, s.b.w + 1 / 152)).rgb) * 0.5)
  const clear = vec3(sharp * sharp)
  const soft = vec3(long * long)
  const bare = vec3(mix(vec3(soft * (2.6 + 2.8 * rough)), vec3(clear * 4), pool * 0.8 * clamp(5.25 - down * 12.5, 0, 1)))
  // Dull light sinks into the asphalt, lamps do not.
  const strong = dot(bare, vec3(0.3, 0.5, 0.2))
  const steep = sq(sq(1 - down / sqrt(1 + down * down + aim * aim)))
  // Your headlights, and the pools of light below the lamps.
  const beam = smoothstep(9, 17, z) * exp(-max(z - 15, 0) * 0.04167 - sq((x - me.x) / (1.5 + 0.13 * z)))
  const lit = vec3(vec3(0.55, 0.5115, 0.451) * beam + warm * 0.05 + dark)
  // At full speed the images of the lamps melt into golden trails.
  const lz = z * 5.48
  const spread = (aim - curve * lz) * lz + me.z
  const trail = (exp(-sq((spread - 5.85) * 0.3846)) + 0.7 * exp(-sq((spread + 4.15) * 0.4167)) + 0.5 * exp(-sq((spread + 9.05) * 0.3333))) * smoothstep(20, 100, lz) * exp(-lz * 0.004) * s.a.w
  // Lines: solid at the edges, long soft marks between the lanes; the same on the road of those who come towards you.
  const over = abs(x < -6.4 ? x + 12.6 : x)
  const mark = 0.5 + 0.5 * cos(along * (TAU / 24))
  const fine = size.y * down * 0.25
  const paint = clamp((0.085 - abs(over - 4.95)) * fine + 0.5, 0, 1) + clamp((0.075 - abs(over - 1.65)) * fine + 0.5, 0, 1) * mix(0.4, smoothstep(0.35, 0.75, mark), s.b.x * fog * fog * fog)
  const mirror = strong / ((strong + 0.035) * (1 + strong * (1.3 + 2 * wet.w))) * (0.07 + 0.93 * steep) * (1 - 0.6 * paint) * (1 - 0.3 * game.at(vec2(1, 0)).z)
  let color = vec3(warm * (trail * (0.02 + 0.18 * rough * rough)) + lit * ((0.05 + 0.05 * rough) * (1 - pool * 0.7) + paint * (0.3 + 0.3 * smoothstep(12, 22, z)) * (1 - 0.4 * wet.w)) + bare * mirror)
  color = vec3(mix(air, color, fog))
  // Walls of wet concrete; outside lies the harbour, five metres lower.
  const side = right.y > -0.1 ? right : outer.y > -0.1 ? outer : left
  const edge = size.y * 0.625 / side.x
  if (side.y * edge > -0.5) {
    const high = clamp(side.y * 1.1765, 0, 1)
    const damp = smoke.sample(vec2((way + side.x) * 0.00083333, high * 0.05 + 0.3), 2).x
    const stone = vec3((wet.rgb + vec3(0.3, 0.279, 0.246) * exp(-sq((side.x - 26) * 0.0625))) * ((0.1 + 0.16 * high * high) * (0.75 + 0.5 * damp)) + warm * (0.055 * exp(-sq((high - 0.97) * 28.57))))
    color = vec3(mix(color, vec3(mix(air, stone, exp(-side.x * 0.004))), clamp(side.y * edge + 0.5, 0, 1) * clamp((0.85 - side.y) * edge + 0.5, 0, 1)))
    if (beyond > 0.7) {
      const water = vec3(dark * 0.7 + (clear + soft) * (0.56 + 1.04 * steep))
      color = vec3(mix(color, vec3(mix(air, water, fog * fog)), clamp((beyond - 0.85) * edge + 0.5, 0, 1)))
    }
  }
  return vec4(color, 1)
})

// ---------------------------------------------------------------- the other cars

// Two in each of seven rows, from far to near: place, distance, model (0 to 3), seed.
const carOf = (i: number): vec4 => {
  const run = game.at(vec2(4, 0)).z
  const row = floor(run / ROWGAP) + 7 - floor(i / 2)
  const z = row * ROWGAP - run
  const seed = mod(row, 990) * 2 + mod(i, 2)
  // Beside a lorry there is only room for a small car.
  const own = noise(seed, 11)
  const pick = noise(seed + 1 - 2 * mod(i, 2), 11) > max(own, 0.87) ? min(own, 0.69) : own
  const x = lane(row, mod(i, 2))
  // Drive into one, and it is thrown aside; one that you graze gives way.
  const side = sideFrom(x)
  const thrown = game.at(vec2(4, 0)).w * smoothstep(0, 0.12, game.at(vec2(3, 0)).y) * step(z, AWAY + 5)
  const push = side * max(2.15 - side * (x - game.at(vec2(2, 0)).x), 0) * max(smoothstep(AWAY + 4.7, AWAY + 1.5, z), thrown)
  return vec4(x + push, z, pick < 0.45 ? 0 : pick < 0.7 ? 1 : pick < 0.87 ? 2 : 3, seed)
}

const paintOf = (seed: number, m: number): vec3 => {
  const inks = [vec3(0.02, 0.022, 0.025), vec3(0.1, 0.11, 0.12), vec3(0.42, 0.44, 0.46), vec3(0.6, 0.58, 0.54), vec3(0.02, 0.045, 0.12), vec3(0.17, 0.012, 0.012), vec3(0.045, 0.07, 0.065), vec3(0.26, 0.19, 0.1), vec3(0.5, 0.5, 0.48), vec3(0.05, 0.13, 0.26), vec3(0.36, 0.09, 0.03)]
  const n = noise(seed, 12)
  return vec3(inks[m > 2.5 ? floor(8 + n * 2.999) : floor(n * 7.999)]!)
}

// From which side a car is seen, as a place in the list of twelve pictures; below 0 it is seen from the other side.
const keyOf = (c: vec4): number => {
  const a = (c.x - game.at(vec2(2, 0)).z) / c.y - bend() * c.y
  return sign(a) * min(11 * pow(max(abs(a) / 0.87, 0.0001), 0.714), 10.98)
}

// A look that crosses the picture of a car at x (metres aside, at the distance of its middle; c and n: cosine and sine of the side from which it is seen).
// Where it is aside of the middle line, at a spot that far behind the middle of the car.
const aside = (x: number, away: number, c: number, n: number, back: number): number => {
  return (x * (away - back * c) - away * back * n) / (away * c - x * n)
}

// How far behind the middle it meets the flank, for a car of that half width.
const behind = (x: number, away: number, c: number, n: number, wide: number): number => {
  return (x * (away - wide * n) + away * wide * c) / (x * c + away * n)
}

// The spot q of a car of the size t (model m), in the picture taken from the side k.
const fleetAt = (q: vec3, t: vec4, m: number, k: number, blur: number): vec4 => {
  const side = sideOf(k)
  const f = frameOf(t, side)
  const c = cos(side.x)
  const n = sin(side.x)
  const zoom = side.y / (side.y + q.x * n + q.z * c)
  const u = ((q.x * c - q.z * n) * zoom - f.x) / f.y * 0.5 + 0.5
  const v = (EYE + (q.y - EYE) * zoom - f.z) / (f.w - f.z)
  return fleet.sample(vec2((mod(k, 6) + clamp(u, 0.01, 0.99)) / 6, (m * 2 + floor(k / 6) + clamp(v, 0.01, 0.99)) / 8), blur)
}

// A corner of its picture in the window: cx -1 left, 1 right; y metres above the road.
const seat = (c: vec4, key: number, cx: number, y: number): vec2 => {
  const side = sideOf(abs(key))
  const f = frameOf(sizeOf(c.z), side)
  const across = (sign(key) * f.x + cx * f.y) / cos(side.x)
  return project(c.x + across, y, c.y)
}

// How far down the wheels stand, measured at the middle of the car.
const footOf = (c: vec4): number => {
  return EYE - EYE * c.y / max(c.y - 2.4, 1.6)
}

// Its picture is taken from farther away: this much it is lifted, so that the wheels stand on the road.
const liftOf = (c: vec4, side: vec2): number => {
  return max(footOf(c) - (EYE - EYE * side.y / (side.y - 2.4)), 0) * smoothstep(5, 9, c.y)
}

// Where the small pictures of a model begin in their table, how wide and how high each is.
const nookOf = (m: number): vec4 => {
  const all = [vec4(0, 0, 0.125, 0.228), vec4(0.5, 0, 0.125, 0.228), vec4(0, 0.228, 0.25, 0.243), vec4(0, 0.471, 0.25, 0.367)]
  return all[floor(m)]!
}

// Below: the cars far away, four sides each (0 to 12 degrees). Above: ten digits, as distances to their lines.
const small = buffer({ size: [480, 272], once: true, filter: 'mipmap' }, p => {
  if (p.uv.y > 0.838) {
    return vec4(glyph(floor(p.uv.x * 10), (fract(p.uv.x * 10) - 0.5) * 1.05, ((p.uv.y - 0.838) / 0.162 - 0.5) * 1.4), 0, 0, 1)
  }
  const m = p.uv.y > 0.471 ? 3 : p.uv.y > 0.228 ? 2 : floor(p.uv.x * 2)
  const nook = nookOf(m)
  const gx = (p.uv.x - nook.x) / nook.z
  const shape = sizeOf(m)
  const side = vec2(floor(gx) * 0.07, 14)
  const f = frameOf(shape, side)
  const n = sin(side.x)
  const o = cos(side.x)
  const x = f.x + (fract(gx) * 2 - 1) / 0.95 * f.y
  const h = mix(f.z, f.w, (p.uv.y - nook.y) / nook.w)
  // Which spot of the car is it: on its tail, or on the side that shows?
  const lean = cabinOf(m)
  const rise = max(EYE + (h - EYE) * (1 - shape.x / side.y) - shape.z, 0)
  const rear = shape.x - (lean.x + lean.y * rise) * step(0.01, rise)
  const back = aside(x, side.y, o, n, rear) < -shape.y ? clamp(behind(x, side.y, o, n, shape.y), -shape.x, shape.x) : rear
  const across = aside(x, side.y, o, n, back)
  const q = vec3(across, EYE + (h - EYE) * (side.y + across * n - back * o) / side.y, -back)
  const key = 11 * pow(max(side.x / 0.87, 0.0001), 0.714)
  const k = floor(key)
  const inner = step(abs(fract(gx) - 0.5), 0.49)
  return vec4(mix(fleetAt(q, shape, m, k, 2.2), fleetAt(q, shape, m, k + 1, 2.2), fract(key)) * inner)
})

const digit = (x: number, y: number, value: number, count: number): number => {
  const col = floor(x)
  if (col < 0 || col >= count || y < -0.2 || y > 1.2) {
    return 1
  }
  const n = mod(floor(value / pow(10, count - 1 - col) + 0.0005), 10)
  return small.sample(vec2((n + clamp(fract(x), 0.02, 0.98)) / 10, 0.838 + 0.162 * clamp((y - 0.5) / 1.4 + 0.5, 0.02, 0.98)), 0).x
}

// The light on a car, so that its picture only has to be multiplied by it: 0 the shadows, how much its bright and dark parts come nearer to each other;
// 1 the paint, the lamps; 2 the rest; 3 the haze in front of it, how much of it is seen.
const tintCell = (n: number): vec4 => {
  const c = carOf(floor(n / 4))
  const part = mod(n, 4)
  const z = c.y
  const clear = exp(-z * 0.004)
  const quick = 1 - 0.6 * fast()
  // Close by everything rushes past: there it stays dark and calm.
  const beam = smoothstep(8, 20 + 16 * fast(), z) * exp(-max(z - 20, 0) / 40)
  const rush = smoothstep(5, 20 + 26 * fast(), z)
  const base = vec3((deep() * 1.4 + dome() * 0.02) * clear)
  if (part < 0.5) {
    return vec4(base * 0.04, 8 * smoothstep(50, 20, z) / clear)
  }
  if (part < 1.5) {
    return vec4(base * 0.6 + paintOf(c.w, c.z) * ((0.05 + 0.5 * beam * quick) * clear), (0.5 + 1.9 * rush) * (1 - 0.5 * fast()) * clear)
  }
  if (part < 2.5) {
    return vec4((dome() * 0.6 + lamp() * 0.3 + 0.1) * ((0.2 + (0.18 * rush + beam * 0.12) * quick) * clear), 0)
  }
  const x = (c.x - game.at(vec2(2, 0)).z) / z + bend() * z
  // It is gone before its tail comes too close to the camera.
  return vec4(airOf(x + veer(), 0, deep(), dome()) * (1 - clear), smoothstep(210, 180, z) * smoothstep(3, 4.2, z - sizeOf(c.z).x))
}

// A spot of a car, a metres aside of its middle and b behind it: where it is seen from one side; where it is in the picture from another side; how much larger that one shows it.
const fitOf = (a: number, b: number, side: vec2, other: vec2, f: vec4): vec3 => {
  const near = side.y + a * sin(side.x) - b * cos(side.x)
  const zoom = other.y / (other.y + a * sin(other.x) - b * cos(other.x))
  return vec3((a * cos(side.x) + b * sin(side.x)) * side.y / near, ((a * cos(other.x) + b * sin(other.x)) * zoom - f.x) / f.y * 0.5 + 0.5, near / side.y * zoom / (f.w - f.z))
}

// The two nearest cars, as numbers for closeAt(). They are shown by the nearest picture of the sheet, with its tail and its flank fitted to the side from which the car is seen, each by a straight line.
const closeCell = (n: number): vec4 => {
  const c = carOf(12 + floor(n / 5))
  const part = mod(n, 5)
  const key = keyOf(c)
  const side = sideOf(abs(key))
  const shape = sizeOf(c.z)
  const k = floor(abs(key) + 0.5)
  const other = sideOf(k)
  const f = frameOf(shape, other)
  // From the window to metres at the distance of the car.
  const metre = c.y / lens()
  const wide = (key < 0 ? -1 : 1) * cos(side.x)
  const span = wide * ratio() * metre
  const from = wide * (game.at(vec2(2, 0)).z - c.x - bend() * c.y * c.y - gate().x * ratio() * metre)
  const ground = -gate().y * metre - liftOf(c, side)
  // The corner between the tail and the flank, the other end of each, and the top of the rear window.
  const corner = fitOf(-shape.y, shape.x, side, other, f)
  const right = fitOf(shape.y, shape.x, side, other, f)
  const left = fitOf(-shape.y, -shape.x, side, other, f)
  const lean = cabinOf(c.z)
  const roof = shape.w - shape.z
  const top = fitOf(0, shape.x - lean.x - lean.y * roof, side, other, f)
  const tail = vec2((right.yz - corner.yz) / (right.x - corner.x))
  const flank = vec2((corner.yz - left.yz) / (corner.x - left.x))
  const way = flank.x < tail.x ? -1 : 1
  if (part < 0.5) {
    return vec4(way * tail.x * span, way * (corner.y + tail.x * (from - corner.x)), way * (top.y - corner.y - tail.x * (top.x - corner.x)) / roof, way)
  }
  if (part < 1.5) {
    const near = 1 - shape.x / side.y
    return vec4(way * flank.x * span, way * (corner.y + flank.x * (from - corner.x)), metre * near, ground * near + EYE - shape.z)
  }
  if (part < 2.5) {
    return vec4(metre, ground, (EYE - f.z) / (f.w - f.z), mod(k, 6))
  }
  if (part < 3.5) {
    return vec4(corner.z + tail.y * (from - corner.x), tail.y * span, flank.y - tail.y, c.z * 2 + floor(k / 6))
  }
  return vec4(span, from - corner.x, 0, 0)
}

const closeAt = (uv: vec2, n: number, blur: number): vec4 => {
  const a = game.at(vec2(n, 0))
  const b = game.at(vec2(n + 1, 0))
  const c = game.at(vec2(n + 2, 0))
  const d = game.at(vec2(n + 3, 0))
  const e = game.at(vec2(n + 4, 0))
  const rise = max(uv.y * b.z + b.w, 0)
  const u = a.w * min(uv.x * a.x + a.y + a.z * rise, uv.x * b.x + b.y)
  const v = (uv.y * c.x + c.y) * (d.x + d.y * uv.x + d.z * min(uv.x * e.x + e.y, 0)) + c.z
  return fleet.sample(vec2((clamp(c.w, 0, 5) + clamp(u, 0.01, 0.99)) * (1 / 6), (clamp(d.w, 0, 7) + clamp(v, 0.01, 0.99)) * 0.125), clamp(blur, 0, 4))
}

// A car no nearer than 30 metres: two of its small pictures, and how much of the second.
const cars = shapes({ count: 8, instances: 14, cover: 0.565, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const c = carOf(i)
  const key = keyOf(c)
  const side = sideOf(abs(key))
  const shape = sizeOf(c.z)
  const f = frameOf(shape, side)
  const lift = liftOf(c, side)
  const low = seat(c, key, -1, f.z + lift)
  const high = seat(c, key, 1, f.w + lift)
  // The outline of a box of its size, cut at the edges of the window: from the front end of the flank it grows up to the corner of the tail.
  const o = cos(side.x)
  const n = sin(side.x)
  const near = side.y / (side.y - shape.y * n - shape.x * o)
  const away = side.y / (side.y - shape.y * n + shape.x * o)
  const corner = ((shape.x * n - shape.y * o) * near - f.x) / f.y * 0.5 + 0.5
  const foot = max((EYE - EYE * away - 0.05 - f.z) / (f.w - f.z), 0.001)
  const head = shape.w > EYE ? (EYE + (shape.w - EYE) * away + 0.07 - f.z) / (f.w - f.z) : 0.999
  const bottom = clamp(-low.y / (high.y - low.y), 0, 1)
  const top = clamp((1 - low.y) / (high.y - low.y), 0, 1)
  const one = corner * clamp((top - head) / (1 - head), 0, 1)
  const two = corner * clamp((foot - bottom) / foot, 0, 1)
  const column = floor(v / 2)
  const from = key < 0 ? high.x : low.x
  const to = key < 0 ? low.x : high.x
  const x = clamp(mix(from, to, column < 0.5 ? 0 : column < 1.5 ? min(one, two) : column < 2.5 ? max(one, two) : 1), 0, 1)
  const across = (x - from) / (to - from)
  const y = mod(v, 2) > 0.5 ? min(top, head + (1 - head) * across / corner) : max(bottom, foot * (1 - across / corner))
  // Far away several points of the picture fall on one of the window. Very close it is the other way round: then the car goes soft, as anything that rushes past a camera.
  const grain = log((i < 11.5 ? 26 : 170 / f.y) * c.y / (res.y * lens())) * 1.4427
  const blur = i < 11.5 ? max(grain, 0) : grain > 0 ? min(grain, 4) : clamp(-grain * 1.4 - 0.7, 0, 1.4)
  const nook = nookOf(c.z)
  const turned = min(side.x / 0.07, 2.999)
  const place = floor(turned) + 0.5 + (across - 0.5) * 0.95
  return {
    at: vec2(x, mix(low.y, high.y, y)) * 2 - 1,
    a: vec4(nook.x + place * nook.z, nook.y + y * nook.w, nook.x + (place + 1) * nook.z, fract(turned)),
    b: vec4(i, blur, 0, 0),
    hide: game.at(vec2(14 + i * 4, 0)).w < 0.02 || c.x > 40,
  }
}, s => {
  const i = floor(s.b.x + 0.5)
  const shade = game.at(vec2(11 + i * 4, 0))
  const paint = game.at(vec2(12 + i * 4, 0))
  const rest = game.at(vec2(13 + i * 4, 0))
  const air = game.at(vec2(14 + i * 4, 0))
  let t = vec4(0, 0, 0, 0)
  if (i < 11.5) {
    t = vec4(mix(small.sample(s.a.xy, s.b.y), small.sample(s.a.zy, s.b.y), s.a.w))
  } else {
    t = i < 12.5 ? closeAt(s.uv, 67, s.b.y) : closeAt(s.uv, 72, s.b.y)
  }
  const q = vec3(t.rgb * (1 / max(t.a, 0.01)))
  const body = vec3(shade.rgb + paint.rgb * (q.x * q.x) + rest.rgb * (q.y * q.y))
  const seen = air.w * t.a
  // Close by, its bright and its dark parts come nearer to each other: they pass too quickly to be seen one by one.
  return vec4(body * (seen / (1 + dot(body, vec3(0.2, 0.7, 0.1)) * shade.w)) + (vec3(1, 0.035, 0.015) * (paint.w * q.z * q.z) + air.rgb) * seen, seen)
})

// The cars that come towards you, in two lanes: place, distance.
const comer = (n: number): vec2 => {
  const which = floor(n / 2)
  const z = 330 - mod(mod(n, 2) * 160 + which * 62 + game.at(vec2(5, 0)).y, 320)
  return vec2(-10.9 - which * 3.4, z)
}

// 1 when you swerve wildly: then the headlights of the others melt into one soft streak, as on film.
const blurred = (): number => {
  return smoothstep(1, 5, game.at(vec2(0, 0)).z)
}

// How far aside of the camera your car stands, from which side we see it (above 0 from the left), how much it leans over.
const stance = (): vec3 => {
  const me = game.at(vec2(2, 0))
  const soft = game.at(vec2(7, 0)).w
  const off = me.x - me.z + bend() * AWAY * AWAY
  return vec3(off, clamp(off / AWAY - soft * 0.011 - 2 * bend() * AWAY, -0.24, 0.24), clamp(soft * -0.005, -0.04, 0.04))
}

// 0-9 the iron of the lamp posts, 10-19 their arms. 20-23 those who come towards you. What the cars leave on the wet road: 24-27 those, 28-41 the others, 42 yours; 43-57 the lamps. 58-89 drops that hit the road.
const traces = shapes({ count: 4, instances: 90, cover: 0.5525, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2)
  if (i < 19.5) {
    const p = postOf(mod(i, 10))
    const thin = 0.5 * p.z / size.y
    const pole = step(i, 9.5)
    // Close by, the speed draws the iron out: wider and see-through.
    const dash = abs(p.x - game.at(vec2(2, 0)).z) * game.at(vec2(4, 0)).x / 90 / p.z
    const y = min(pole > 0.5 ? 0.8 + cy * 7.6 : 8.24 - thin * 2.1 + cy * (0.9 + thin * 4.2), (1 - gate().y) / lens() * p.z + EYE)
    const x = pole > 0.5 ? cx * (0.1 - (y - 0.8) * 0.004 + thin + dash) : mix(-3.2 * p.w, 3.2, cx * 0.5 + 0.5)
    return { at: vec2(project(p.x + x * p.y, y, p.z) * 2 - 1), a: vec4(pole > 0.5 ? cx * 1.4 : x, y, 9 - pole, 0.5 / (thin * 2 + 0.01)), b: vec4(lampLight(p.z) * (1 - 0.5 * fast()) * (pole > 0.5 ? 0.1 / (0.1 + dash) : 0.2 / (0.2 + dash)), 0, 0, 0), hide: lampLight(p.z) < 0.01 }
  }
  if (i < 23.5) {
    const c = comer(i - 20)
    const seen = (1 - 0.8 * fast()) * smoothstep(325, 200, c.y) * smoothstep(16 + 16 * fast(), 30 + 30 * fast(), c.y)
    const wide = 1.5 + c.y * 0.012
    const mid = project(c.x, 0.7, c.y)
    return { at: vec2((mid.x + cx * wide * lens() / c.y / ratio()) * 2 - 1, (mid.y + (cy * 2 - 1) * wide * 0.8 * lens() / c.y) * 2 - 1), a: vec4(cx * wide, (cy * 2 - 1) * wide * 0.8, 7, 1 / wide), b: vec4(seen, 1 / (0.09 + c.y * 0.0016), 0.62 * (1 - blurred()), 1 / (1 + 4 * blurred())), hide: seen < 0.01 }
  }
  if (i > 57.5) {
    const beat = time * 4.5 + noise(i, 31)
    const id = mod(floor(beat), 977) + i * 3
    const age = fract(beat)
    const z = 5 + 15 * sq(noise(id, 32)) - age * 0.8
    const x = game.at(vec2(2, 0)).z + (noise(id, 33) - 0.5) * (4 + z * 0.9)
    const wide = 0.03 + 0.1 * age
    return { at: vec2(project(x + cx * wide, 0.01, z + (cy * 2 - 1) * wide) * 2 - 1), a: vec4(cx, cy * 2 - 1, 5, sq(1 - age)), b: vec4(mix(cold(), lamp(), 0.4), 0) }
  }
  if (i > 42.5) {
    // A lamp and its long image in the rough water, at the same place of the window, below the horizon.
    const n = i - 43
    const p = postOf(n < 4.5 ? n : 5 + mod(n, 5))
    const m = 10.96 / p.z
    const down = mix(m * 0.2, min(m + min(0.12 + 0.84 * m, 0.2), gate().y / lens()), cy)
    const foot = project(p.x + (n < 4.5 || n > 9.5 ? -2.45 : 2.45), 8.96, p.z)
    const wide = 0.02 + 0.09 * down
    const seen = lampLight(p.z) * smoothstep(24, 70, p.z) * (1 - fast()) * (0.5 - 0.42 * sweep())
    return { at: vec2((foot.x + cx * 0.68 * wide * lens() / ratio()) * 2 - 1, (gate().y - down * lens()) * 2 - 1), a: vec4(cx * 0.68, down, 3, m), b: vec4(seen, 1 / (0.05 + m * 0.35), 1 / (0.3 * m), 0), hide: seen < 0.005 }
  }
  const mine = step(41.5, i)
  const them = step(i, 27.5)
  const me = game.at(vec2(2, 0))
  const c = mine > 0.5 ? vec4(me.x, AWAY, 0, 0) : them > 0.5 ? vec4(comer(i - 24), 0, 0) : carOf(i - 28)
  const s = mine > 0.5 ? RACER : sizeOf(c.z)
  const z = max(c.y - s.x * (1 - them), 1.5)
  const wide = 1.4 + 0.5 * them
  // Your own tail swings to the side when you steer.
  const p = stance()
  const tail = mix(c.x, me.z - bend() * z * z + (p.x + 3.06 * sin(p.y)) * z / AWAY, mine)
  const foot = project(tail, 0, z)
  const metre = lens() / z
  // A tall window shows the whole image on the road: there it is shorter.
  const long = clamp(ratio() - 0.3, 0.4, 1)
  const at = vec2(clamp(vec2(foot.x + cx * wide * metre / ratio(), foot.y - mix(-0.5, 4, cy) * long * metre), 0, 1))
  const seen = smoothstep(210, 170, c.y) * smoothstep(4.5, 6.5, c.y) * (1 - them * smoothstep(40 + 30 * fast(), 20 + 16 * fast(), c.y)) * (1 - 0.8 * them * blurred())
  return { at: vec2(at * 2 - 1), a: vec4((at.x - foot.x) * ratio() / metre, (foot.y - at.y) / metre / long, mine + them * 2, 0.74 * s.y), b: vec4(seen, seen * (1 - 0.5 * fast()) * (1 - 0.5 * sweep()), seen * mine * game.at(vec2(1, 0)).z, 2.6 - mine), hide: seen < 0.01 || c.x > 40 }
}, s => {
  const kind = s.a.z
  const x = abs(s.a.x)
  if (kind > 7.5) {
    // A thin pole; an arm that bends over the road, with a flat lamp.
    const arm = 8.3 + 0.7 * sqrt(clamp(x * 0.4167, 0, 1))
    const iron = kind < 8.5 ? smoothstep(1.4, 0.7, x) : clamp(0.5 - min(max(abs(s.a.y - arm) - 0.045, x - 2.4), max(abs(x - 2.45) - 0.55, abs(s.a.y - 9.07) - 0.05)) * s.a.w, 0, 1)
    return vec4(deep() * (0.6 * s.b.x * iron), s.b.x * iron)
  }
  if (kind > 6) {
    // Two headlights that become one star far away.
    const r = length(vec2((x - s.b.z) * s.b.w, s.a.y))
    const edge = smoothstep(1, 0.4, length(s.a.xy) * s.a.w)
    return vec4(vec3(1, 0.93, 0.8) * ((exp(-sq(r * s.b.y)) * 5 + exp(-r * 3) * 0.32 * edge) * s.b.x * s.b.w), 0)
  }
  if (kind > 4.5) {
    const r = length(s.a.xy)
    return vec4(s.b.rgb * (exp(-sq(r * 6.667 - 4.8)) * 0.13 * s.a.w * step(r, 1)), 0)
  }
  // The grain of the road below.
  const view = game.at(vec2(81, 0))
  const z = EYE / max(-s.uv.y * view.z - view.w, 0.003)
  const aim = s.uv.x * view.x + view.y
  const rough = smoke.sample(vec2((game.at(vec2(2, 0)).z + (aim - bend() * z) * z) * 0.1667, (game.at(vec2(5, 0)).x + z) * 0.0020833), clamp(z * 0.03 + game.at(vec2(80, 0)).w, 0, 5)).z
  const grain = rough * rough
  // The light of a lamp or of a car, drawn out in the rough water: brightest a little below, then it fades.
  const drop = kind > 2.5
  const h = max(s.a.y, 0)
  const fade = clamp(drop ? h * s.b.z - 0.6667 : 2.333 - h * 0.5556, 0, 1)
  const fall = exp(drop ? -sq((h - s.a.w) * s.b.y) : 1 - h * 1.5) * fade * fade * (3 - 2 * fade)
  const round = exp(-x * x * (drop ? 9 : 1.5625))
  if (drop) {
    return vec4(lamp() * (fall * round * (0.6 + 0.56 * round * round * round) * (1 - x * x) * (0.1 + 1.3 * grain) * s.b.x), 0)
  }
  const two = kind > 1.5 ? round * 0.6 : kind > 0.5 ? smoothstep(1.15, 0.5, x) * 0.3 : exp(-sq((x - s.a.w) / (0.12 + 0.07 * h)))
  const ink = kind > 1.5 ? vec3(1.6, 1.44, 1.184) : vec3(1, 0.045, 0.02)
  const light = vec3(ink * (h * 1.5 * fall * (two * (0.15 + 1.3 * grain) + 0.06 * round) * mix(0.13, 0.42, smoothstep(12, 60, z)) * s.b.y))
  // The nitro lights up the road behind you.
  const dark = exp(-h * s.b.w)
  const heat = vec3(cold() * (round * dark * smoothstep(-0.4, 0.4, s.a.y) * (0.02 + 0.1 * grain) * s.b.z))
  // The shadow below the car.
  const shade = kind > 1.5 ? 0 : 0.85 * dark * smoothstep(1.35, 0.8, x) * smoothstep(-0.5, -0.3, s.a.y) * s.b.x
  return vec4(light + heat, shade)
})

// ---------------------------------------------------------------- your car

// One of the 24 pictures: 0 to 11 which way it faces, 12 to 23 what it is made of.
const sheet = (spot: vec2, k: number): vec2 => {
  return vec2((mod(k, 4) + clamp(spot.x, 0.005, 0.995)) * 0.25, (floor(k * 0.25) + clamp(spot.y, 0.005, 0.995)) * (1 / 6))
}

// What the car mirrors when it looks along r: the town ahead, the lamps above, the glow behind, the wet road.
const around = (r: vec3): vec3 => {
  const up = max(r.y, 0.03)
  const ahead = max(r.z, 0.05)
  const at = unlook(vec2(r.x / ahead, up / ahead))
  // Softly, at any size of the window: in round lacquer the single lights of the town would sparkle.
  const soft = clamp(log(res.y * 0.0105) * 1.4427, 2, 5)
  const seen = fold.sample(vec2(clamp(at.x, 0.01, 0.99), clamp(at.y, 0.56, 0.98)), soft).rgb
  const front = smoothstep(0.1, 0.5, r.z) * smoothstep(-0.02, 0.1, r.y)
  // The lamps pass above one after the other: where does the look meet their height?
  const lx = game.at(vec2(2, 0)).x + r.x / up * 7.6
  const lz = game.at(vec2(5, 0)).x + AWAY + r.z / up * 7.6
  const posts = lz * (1 / POST)
  const one = exp(-sq((lx - 5.85) * 0.625)) * mix(exp(-sq((fract(posts + 0.5) - 0.5) * (POST / 5))), 0.05, fast())
  const two = exp(-sq((lx + 4.15) * 0.625)) * mix(exp(-sq((fract(posts) - 0.5) * (POST / 5))), 0.05, fast())
  // Behind: a glow over the horizon. Below: the wet road in the light of the lamps.
  const back = smoothstep(0.1, -0.3, r.z)
  const glow = exp(-abs(r.y - 0.1) * 5) * (0.5 + 0.5 * smoothstep(-0.6, 0.9, r.x))
  const air = vec3(deep() * (0.8 + 1.4 * max(r.y, 0)) + dome() * glow * (0.12 + 0.3 * back))
  const above = smoothstep(-0.12, 0.06, r.y)
  const road = 0.12 * (1 - above) * smoothstep(-0.1, 0.7, r.z)
  return vec3(air * (0.12 + 0.88 * above) + seen * seen * 2.6 * front + lamp() * ((one + two) * 4 * smoothstep(0.05, 0.25, r.y) + road))
}

// The same spot of the car in a picture taken from the angle a: place in the picture, 0 to 1.
const heroSpot = (q: vec3, a: number): vec2 => {
  const zoom = AWAY / (AWAY + q.x * sin(a) + q.z * cos(a))
  return vec2(((q.x * cos(a) - q.z * sin(a)) * zoom - 1.2 * a) * (1 / 2.9) + 0.5, (EYE + (q.y - EYE) * zoom + 0.62) * (1 / 1.88))
}

const car = shapes({ count: 4, instances: 1, cover: 0.0665, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const p = stance()
  // As large as its picture, and leaning with it.
  const x = (mod(v, 2) - 0.5) * 2.9 + 1.2 * p.y
  const h = floor(v / 2) * 1.88 - 0.97
  return { at: vec2(unlook(vec2((p.x + x * cos(p.z) - h * sin(p.z)) / AWAY, (h * cos(p.z) + x * sin(p.z) + 0.35 - EYE) / AWAY)) * 2 - 1) }
}, s => {
  const p = stance()
  const d = look(s.uv)
  const flip = p.y < 0 ? -1 : 1
  const mx = d.x * AWAY - p.x
  const my = d.y * AWAY + EYE - 0.35
  const x = (mx * cos(p.z) + my * sin(p.z)) * flip
  const h = my * cos(p.z) - mx * sin(p.z) + 0.35
  const angle = min(abs(p.y), TURN * 10.98)
  const k = floor(angle / TURN)
  const between = angle / TURN - k
  // Which spot of the car is it? The tail and the long roof; beside them the hips, the doors and the mirrors; or the flank that shows behind the hip.
  const sine = sin(angle)
  const cosine = cos(angle)
  const rear = mix(min(0.1 + sqrt(max(1.19 - h, 0) * 5), 2.2), clamp(6 - h * 7, -0.65, 2.2), smoothstep(0.55, 0.75, abs(x - 1.1 * angle)))
  const back = h < 0.92 && aside(x, AWAY, cosine, sine, rear) < -0.97 ? clamp(behind(x, AWAY, cosine, sine, 0.97), -1.6, 2.2) : rear
  const across = aside(x, AWAY, cosine, sine, back)
  const q = vec3(across, EYE + (h - EYE) * (AWAY + across * sine - back * cosine) / AWAY, -back)
  const at0 = heroSpot(q, k * TURN)
  const at1 = heroSpot(q, (k + 1) * TURN)
  const t = vec4(mix(hero.sample(sheet(at0, k)), hero.sample(sheet(at1, k + 1)), between))
  const m = vec4(mix(hero.sample(sheet(at0, k + 12)), hero.sample(sheet(at1, k + 13)), between))
  const c = vec4(t.rgb / max(t.a, 0.01), t.a)
  const g = vec3(m.rgb / max(m.a, 0.01))
  // On the big smooth sheets the blurred picture knows the slope better than single points do.
  const e = hero.sample(sheet(at0, k), 2.5)
  const even = vec2(e.xy / max(e.a, 0.01))
  const fine = length(c.xy - even)
  const way = vec2(mix(even, c.xy, smoothstep(0.015, 0.05, fine) * (1 - smoothstep(0.1, 0.4, g.z))) * 2 - 1)
  const nx = way.x * flip
  const ny = way.y
  const n = normalize(vec3(nx, ny, -sqrt(max(1 - nx * nx - ny * ny, 0.02))))
  const view = normalize(vec3(d.x, d.y, 1))
  const facing = clamp(-dot(view, n), 0, 1)
  const r = vec3(view - n * (2 * dot(view, n)))
  const glass = smoothstep(0.3, 0, g.x)
  const paint = smoothstep(0.55, 0.95, g.x)
  const fresnel = 0.06 + 0.94 * sq(sq(1 - facing)) * (1 - facing)
  // Edges and small parts mirror less: single points there would sparkle.
  const light = vec3(around(r) * (1 - 0.95 * smoothstep(0.02, 0.1, fine)) / (1 + sq(game.at(vec2(0, 0)).z / 2.5)))
  const open = 0.35 + 0.65 * smoothstep(-0.6, 0.9, n.y)
  // The lamps of the car shine on its own tail.
  const own = vec3(vec3(1, 0.04, 0.02) * hero.sample(sheet(at0, k + 12), 5).y * (0.35 + 0.65 * smoothstep(-0.2, 0.7, n.y)))
  // Dark lacquer, smoked glass with the road seen through it, rubber, bright steel.
  const body = vec3(deep() * 0.7 * open + lamp() * 0.012 * max(n.y, 0) + light * fresnel + own * 0.2)
  const chair = vec2(max(abs(abs(mx) - 0.36) - 0.07, 0), max(abs(h - 0.9) - 0.09, 0))
  const seats = smoothstep(0.07, 0.03, length(chair))
  const through = fold.sample(s.uv, 1).rgb
  const pane = vec3(through * through * (0.5 - 0.42 * seats) + light * (fresnel + 0.02))
  const rubber = vec3(deep() * 0.3 * open + light * 0.02)
  const steel = vec3(light / (1.8 + light * 5) + deep() + own * 0.4)
  let color = vec3(mix(vec3(mix(rubber, body, paint)), pane, glass) * c.z)
  color = vec3(mix(color, steel, smoothstep(0.1, 0.4, g.z)) + vec3(1, 0.05, 0.022) * g.y * 3.8 + vec3(1, 0.5, 0.35) * g.y * g.y * 2.4)
  // Your points on the number plate.
  const px = q.x * flip
  const py = q.y
  const plate = smoothstep(0.264, 0.258, abs(px)) * smoothstep(0.06, 0.054, abs(py - 0.55))
  const ink = smoothstep(0.1, 0.05, digit((px + 0.18) / 0.09, (py - 0.515) / 0.07, game.at(vec2(0, 0)).x, 4))
  color = vec3(mix(color, vec3(lamp() * 0.03 + 0.03) * (0.55 + 8 * (py - 0.49)) * (1 - 0.85 * ink), plate))
  // Below it five small lamps: each near miss lights one of them, and the nitro burns them up.
  const led = (px + 0.24) / 0.096
  const full = game.at(vec2(3, 0)).w * 5
  const still = 1 / (1 + sq(game.at(vec2(0, 0)).z / 1.8))
  const one = smoothstep(0.004, -0.004, max(abs(fract(led) - 0.5) * 0.096 - 0.036, abs(py - 0.448) - 0.012)) * step(abs(px), 0.24)
  const halo = exp(-length(vec2(max(abs(px + 0.24 - full * 0.048) - full * 0.048, 0), max(abs(py - 0.448) - 0.012, 0))) * 45) * min(full, 1)
  color = vec3(color + (cold() + 0.25) * (one * (0.02 + 0.9 * still * clamp(full - floor(led), 0, 1)) + halo * 0.07 * still))
  return vec4(color * c.a, c.a)
})

// ---------------------------------------------------------------- rain and spray

// 0-219 rain. 220-233 mist behind the other cars, 234-241 behind yours.
const lights = shapes({ count: 4, instances: 242, cover: 0.357, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const cx = mod(v, 2) * 2 - 1
  const cy = floor(v / 2)
  const run = game.at(vec2(4, 0))
  const me = game.at(vec2(2, 0))
  if (i < 219.5) {
    const z = 2 + mod(noise(i, 5) * 30 - time * 11, 30)
    const y = mod(noise(i, 7) * 9 - time * 9.5, 9)
    const x = me.z + (noise(i, 9) - 0.5) * (4 + z * 1.6) + 0.4
    const from = project(x, y, z)
    const to = project(x + 0.04, y + 0.3, z + 0.25 + run.x * 0.008)
    const way = vec2((to.x - from.x) * ratio(), to.y - from.y)
    const unit = vec2(way / max(length(way), 0.00001))
    const wide = (0.8 + 9 / (z * z)) / size.y
    const at = vec2(mix(from, to, cy))
    const seen = smoothstep(32, 16, z) * smoothstep(2, 6, z)
    return { at: vec2((at.x - unit.y * cx * wide / ratio()) * 2 - 1, (at.y + unit.x * cx * wide) * 2 - 1), a: vec4(cx, cy, 0, seen * (0.05 + 0.1 * noise(i, 3))), b: vec4(mix(cold(), lamp(), smoothstep(-2, 6, x - me.z)), 0), hide: seen < 0.01 }
  }
  const mine = step(233.5, i)
  const n = i - 234
  const age = fract(time * 1.1 + n / 8)
  const c = mine > 0.5 ? vec4(me.x, AWAY, 0, 0) : carOf(i - 220)
  const s = mine > 0.5 ? RACER : sizeOf(c.z)
  const x = c.x + (mine > 0.5 ? (mod(n, 2) * 2 - 1) * (0.85 + age * 0.3) : s.x * (c.x - me.z) / c.y)
  const z = max(c.y - s.x - mine * age * 1.9, 1)
  const wide = mine > 0.5 ? 0.3 + age * 0.5 : s.y * 1.3
  const high = mine > 0.5 ? 0.16 + age * 0.2 : 0.55
  const seen = mine > 0.5 ? 0.34 * smoothstep(0, 0.25, age) * (1 - age) : 0.3 * smoothstep(200, 120, c.y) * smoothstep(5.6, 9, c.y)
  const at = vec2(clamp(project(x + cx * wide * 0.87, 0.02 + high + (cy * 2 - 1) * high * 0.87, z), 0, 1))
  const spot = spotAt(at, z)
  return { at: vec2(at * 2 - 1), a: vec4((spot.x - x) / wide, (spot.y - 0.02) / high - 1, 2, seen), b: vec4(n * 0.137 + c.w * 0.31, mine, 0, 0), hide: seen < 0.02 || c.x > 40 }
}, s => {
  if (s.a.z < 0.5) {
    return vec4(s.b.rgb * ((1 - s.a.x * s.a.x) * s.a.y * (1 - s.a.y) * 4 * s.a.w), 0)
  }
  // Mist, drawn out by the wind: soft clouds with fine threads of water in them.
  const wisp = smoke.sample(vec2(s.a.x * 0.09 + s.b.x, s.a.y * 0.12 + s.b.x * 1.7 - time * 0.25), 1).y
  const threads = smoke.sample(vec2(s.a.x * 0.2 + s.a.y * 0.05 + s.b.x, s.a.y * 0.3 + s.b.x * 1.3 + time * 0.7), 1).z
  const body = smoothstep(1, 0.1, length(s.a.xy)) * mix(smoothstep(0.15, 0.85, wisp) * (0.4 + 0.9 * threads), 0.3 + 0.5 * wisp, s.b.y) * s.a.w
  const light = vec3(game.at(vec2(82, 0)).rgb + lamp() * (threads * 0.03) + vec3(1, 0.05, 0.025) * (mix(0.02, 0.03, s.b.y) * exp(-sq(s.a.y) * 2)))
  return vec4(light * body, body)
})

// ---------------------------------------------------------------- nitro, sparks, numbers

// 0-1 the flames of the nitro. 2-15 sparks. 16 the score to the right of the message box: points, combo, best and level.
const hud = shapes({ count: 4, instances: 17, cover: 0.044, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  if (i < 1.5) {
    const p = stance()
    const side = i * 2 - 1
    const near = AWAY + side * 0.6 * sin(p.y) - 2.2 * cos(p.y)
    const x = (mod(v, 2) * 2 - 1) * 0.22
    const y = 0.2 - floor(v / 2) * 0.46
    // The flame, the glow, the disc.
    const light = game.at(vec2(1, 0)).z
    const calmer = 1 / (1 + sq(game.at(vec2(0, 0)).z / 1.2))
    return {
      at: vec2(unlook(vec2((side * 0.6 * cos(p.y) + 2.2 * sin(p.y) + x * 0.7273) / near + p.x / AWAY, (0.3165 + y * 0.7174 - EYE) / near)) * 2 - 1),
      a: vec4(x, y, 1, 0),
      b: vec4(light * 0.9 * calmer, light * (0.06 + 0.14 * calmer), light * (2 - 1.9 * wild()), 0),
      hide: light < 0.02,
    }
  }
  if (i < 15.5) {
    const last = game.at(vec2(3, 0))
    const n = i - 2
    const life = 0.2 + 0.25 * noise(n, 21)
    const age = last.y
    const alive = step(1.5, last.x) * step(age, life) * step(n + 0.5, (last.x > 2.5 ? 14 : 6) * (1 - 0.6 * fast()))
    const vx = last.z * (noise(n, 22) - 0.75) * 5
    const vy = 1 + noise(n, 23) * 3.4
    const vz = -5 - noise(n, 24) * 13
    const back = max(age - 0.045, 0)
    const x = game.at(vec2(2, 0)).x + last.z * 1.05
    const from = project(x + vx * back, 0.55 + vy * back - 4.9 * back * back, max(AWAY + vz * back, 1))
    const to = project(x + vx * age, 0.55 + vy * age - 4.9 * age * age, max(AWAY + vz * age, 1))
    const way = vec2((to.x - from.x) * ratio(), to.y - from.y)
    const unit = vec2(way / max(length(way), 0.00001))
    const cx = mod(v, 2) * 2 - 1
    const cy = floor(v / 2)
    const at = vec2(mix(from, to, cy))
    const wide = 0.0011
    return { at: vec2((at.x - unit.y * cx * wide / ratio()) * 2 - 1, (at.y + unit.x * cx * wide) * 2 - 1), a: vec4(cx, cy, 2, alive * (1 - age / life) * (1 - 0.5 * fast()) * smoothstep(2, 5, AWAY + vz * age)), b: vec4(0, 0, 0, 0), hide: alive < 0.5 }
  }
  const from = composer.z > 0.1 ? composer.z : 0.8
  const tall = min(0.05 * narrow(), (1 - from) * ratio() * 0.24)
  const hx = (mod(v, 2) * 2 - 1) * 2.5
  const hy = floor(v / 2) * 3.2 - 1.2
  return { at: vec2(((from + 1) * 0.5 + hx * tall / ratio()) * 2 - 1, (max((composer.y + composer.w) * 0.5, 0.075) + hy * tall) * 2 - 1), a: vec4(hx, hy, 0, 0.9 / (tall * size.y)) }
}, s => {
  if (s.a.z > 1.5) {
    return vec4((vec3(1, 0.62, 0.25) + s.a.y * 0.3) * ((1 - s.a.x * s.a.x) * s.a.y * s.a.w * 2.6), 0)
  }
  if (s.a.z > 0.5) {
    // A flame seen from behind: a white disc in the pipe, a short plume, a soft glow.
    const r = length(s.a.xy)
    const y = max(-s.a.y, 0) * 3.846
    const plume = exp(-sq(s.a.x / (0.05 + 0.05 * y)) - y * 3) * smoothstep(-0.03, 0.03, -s.a.y) * smoothstep(1, 0.6, y)
    const glow = exp(-r * 15) * smoothstep(0.18, 0.1, r)
    return vec4(cold() * (plume * s.b.x + glow * s.b.y) + vec3(1, 0.95, 0.9) * (smoothstep(0.065, 0.035, r) * s.b.z), 0)
  }
  const now = game.at(vec2(0, 0))
  const x = s.a.x
  const y = s.a.y
  const soft = s.a.w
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

// The picture in one corner of a table of 512 by 320: only then every coarser level keeps all the light of thin lines.
const fit = (): vec2 => {
  return vec2(min(ratio() / 1.6, 1), min(1.6 / ratio(), 1))
}

// All shapes together at a quarter of their size: enough for the glow, the guard and the wet road.
const quarter = buffer({ scale: 0.25, float: 16 }, p => {
  const o = vec2(0.25 / res)
  return vec4(vec3((stage.sample(vec2(p.uv - o)).rgb + stage.sample(vec2(p.uv + o)).rgb + stage.sample(vec2(p.uv.x + o.x, p.uv.y - o.y)).rgb + stage.sample(vec2(p.uv.x - o.x, p.uv.y + o.y)).rgb) * 0.25), 1)
})

// Only what is bright enough to glow.
const spark = buffer({ size: [512, 320], float: 16, filter: 'mipmap' }, p => {
  const at = vec2(p.uv / fit())
  if (max(at.x, at.y) > 1) {
    return vec4(0, 0, 0, 1)
  }
  const all = quarter.sample(at).rgb
  return vec4(vec3(all * smoothstep(0.55, 1.7, max(all.x, max(all.y, all.z)))), 1)
})

// Light spreads: ever wider and fainter; a hit makes the edge red. w: how much light is left, less near the edges and in the sidebar.
const bloom = buffer({ scale: 0.25, float: 16 }, p => {
  const at = vec2(p.uv * fit())
  let sum = vec3(0, 0, 0)
  for (let k = 0; k < 6; k++) {
    const o = vec2(vec2(1, 1.6) * (pow(2, k) / 1024))
    sum = vec3(sum + (spark.sample(vec2(at + o), k).rgb + spark.sample(vec2(at - o), k).rgb + spark.sample(vec2(at.x + o.x, at.y - o.y), k).rgb + spark.sample(vec2(at.x - o.x, at.y + o.y), k).rgb) / (1.35 + k * k * 0.3))
  }
  const on = game.at(vec2(84, 0))
  const out = vec2((p.uv - 0.5) * vec2(1, 0.8))
  const rim = dot(out, out)
  return vec4(sum * 0.07 + vec3(1, 0.03, 0.03) * (on.z * smoothstep(0.06, 0.47, rim)), (1.12 - rim * 0.9) * (1 - smoothstep(430, 170, p.uv.x * size.x) * on.x))
})

// The finished picture, as light. It is darker where words have no box of their own: below the message box with its round corners.
const film = (light: vec3, uv: vec2): vec3 => {
  const box = game.at(vec2(83, 0))
  const out = vec2(max(abs(uv * size - box.xy) - box.zw, vec2(0, 0)))
  const more = bloom.sample(uv)
  const color = vec3((light + more.rgb) * (more.a * (1 - clamp(5 - dot(out, out) * 0.0139, 0, 1) * game.at(vec2(84, 0)).y)))
  return vec3(clamp(color * (color * 2.51 + 0.03) / (color * (color * 2.43 + 0.59) + 0.14), 0.000001, 1))
}

// ---------------------------------------------------------------- the guard against flashing

// How often each point swings between light and dark: x its last extreme, y direction and the swings of the last
// three half seconds (one digit each, and a thousand in the odd ones), z whether that is too often. Where a large
// patch does, w says how firmly the picture is held.
const guard: Buffer = buffer({ scale: 0.125, float: 16, filter: 'mipmap' }, p => {
  const old = guard.at(p.cell)
  const v = dot(film(quarter.sample(p.uv).rgb, p.uv), vec3(0.32, 0.55, 0.22))
  const way = old.y < 0 ? -1 : 1
  const swings = abs(old.x - v) > 0.075 && (old.x - v) * way > 0
  const beat = fract(time * 2)
  const odd = mod(floor(time * 2), 2)
  const kept = floor(max(abs(old.y) - 0.5, 0))
  const all = abs(step(999.5, kept) - odd) > 0.5 ? mod(kept, 100) * 10 : mod(kept, 1000)
  const next = swings && mod(all, 10) < 8.5 ? all + 1 : all
  const count = mod(next, 10) + mod(floor(next / 10), 10) + floor(next / 100) * (1 - beat)
  // It wakes up only when a hand drives at full speed, and sooner when the mouse is shaken.
  const want = smoothstep(mix(0.16, 0.05, wild()), mix(0.24, 0.1, wild()), guard.sample(p.uv, 4).z) * smoothstep(0, 0.4, guard.sample(p.uv, 1).z) * max(fast() * mouse().y, wild())
  // The score always stays clear.
  const from = composer.z > 0.1 ? composer.z : 0.8
  const tall = max(min(0.05, (1 - from) * size.x / size.y * 0.24), 0.01)
  const score = max(abs(p.uv.x - (from + 1) * 0.5) * size.x / size.y / 1.6, abs(p.uv.y - max((composer.y + composer.w) * 0.5, 0.075) - tall * 0.3) / 1.3) / tall
  return vec4(swings ? v : way > 0 ? max(old.x, v) : min(old.x, v), (swings ? -way : way) * (1 + next + odd * 1000), smoothstep(4.5, 5.75, count), mix(old.w, want, 1 - exp(-dt * (want > old.w ? 60 : 3.5))) * smoothstep(1, 1.35, score))
})

// The usual light of every point, as in a long exposure.
const calm: Buffer = buffer({ scale: 0.25, float: 16 }, p => vec4(mix(calm.sample(p.uv).rgb, film(quarter.sample(p.uv).rgb, p.uv), 1 - exp(-dt * 2)), 1))

export default shader({
  fps: 60,
  passes: [game, town, smoke, hero, fleet, small, whale, stage, sky, street, fold, smear, ground, traces, cars, car, lights, hud, quarter, spark, bloom, guard, calm, picture(p => {
    const light = film(stage.sample(p.uv).rgb, p.uv)
    // Where a large patch flashes too often, every point keeps near its usual light for a moment. What stands still does not change.
    const usual = calm.sample(p.uv).rgb
    const far = vec3(abs(light - usual) * vec3(25, 50, 18.2) * guard.sample(p.uv).w)
    const c = vec3(pow(vec3(mix(usual, light, 1 / max(1, max(far.x, max(far.y, far.z))))), vec3(0.4545, 0.4545, 0.4545)))
    // A little grain, against bands.
    return vec4(c + (fract(52.9829 * fract(p.pixel.x * 0.06711 + p.pixel.y * 0.00584)) - 0.5) * 0.008, 1)
  })],
})

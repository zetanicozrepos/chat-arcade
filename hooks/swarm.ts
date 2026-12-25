import { type Buffer, abs, atan, buffer, clamp, composer, cos, dot, dt, dx, dy, exp, floor, fract, fwidth, length, log, max, min, mix, mod, normalize, picture, pointers, pow, res, shader, shapes, sin, size, smoothstep, sqrt, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Swarm: you against them all, over a sheet of light that hangs in space. Five places, one for every 50 points.
// 61 foes: 0-17 darts, 18-27 wheels, 28-36 jellies, 37-41 cubes, 42-56 their pieces, 57-60 elites.
const TAU = 6.2831853
// The sheet leans back: S and C are the sine and the cosine of that, FAR is the way to its middle.
const S = 0.669
const C = 0.743
const FAR = 1.25
const GRID = 0.052
const WAVE = 1.35

const sq = (x: number): number => x * x

// Between 0 and 1 a gentle step, as smoothstep does it.
const soft = (x: number): number => {
  const t = clamp(x, 0, 1)
  return t * t * (3 - 2 * t)
}

// Four corners of a box, as far from each other as can be: enough to tell which way a surface looks.
const corner4 = (i: number): vec3 => vec3(step(1.5, abs(i - 1.5)) * 2 - 1, step(1.5, i) * 2 - 1, mod(i, 2) * 2 - 1)

// The first row of the game: see there what each cell tells.
const told = (x: number): vec4 => game.at(vec2(x, 0))

// The same in a known range, which makes sums with it cheaper.
const sure = (x: number): vec4 => vec4(clamp(told(x), -64, 64))

const ratio = (): number => clamp(size.x / size.y, 0.1, 10)

const noise = (a: number, b: number): number => fract(sin(a * 127.1 + b * 311.7) * 43758.5453)

const middle = (): vec2 => vec2(composer.z > 0.1 ? (composer.x + composer.z) * 0.5 : 0.56, 0.5)

// From the world to the screen; z is how far away it is. The shockwave pushes the view back a little (eye.z).
const project = (x: number, y: number, h: number, eye: vec4): vec3 => {
  const c = middle(), ay = y - eye.y
  const d = max(FAR + eye.z + ay * S - h * C, 0.1)
  return vec3(c.x + (x - eye.x) * FAR / d / ratio(), c.y + (ay * C + h * S) * FAR / d, d)
}

// From the screen to the world, at a height.
const land = (uv: vec2, h: number, eye: vec4): vec2 => {
  const c = middle(), sy = uv.y - c.y, far = FAR + eye.z - h * C
  const ay = (sy * far - FAR * h * S) / (FAR * C - sy * S)
  return vec2((uv.x - c.x) * ratio() * (far + ay * S) / FAR + eye.x, ay + eye.y)
}

// How large the world is seen. A tall window shows more of it, or the foes would crowd there.
const zoom = (): number => sqrt(min(ratio() / (ratio() < 1 ? 1.65 : 1.28), 1))

// The small buffers of the sheet cover this much of the world.
const spread = (): number => max(ratio(), 1.2) / 0.6

const cellOf = (x: number, y: number): vec2 => {
  const net = told(18)
  return vec2(vec2(x, y) * net.xy + vec2(net.z, 0.33333))
}

// The part of the window without the sidebar: x its middle, y its width.
const field = (): vec2 => {
  const left = clamp(middle().x * 2 - 1, 0, 0.4)
  return vec2(0.5 + left * 0.5, 1 - left)
}

// How much light each event may give: less when there are many in a second.
const share = (): number => 1 / (1 + 0.3 * told(7).y)

// How near the ring is that opens the next place: 1 where it passes, 0 far from it.
const ringAt = (uv: vec2): number => {
  const sun = told(14)
  return step(0.001, sun.z) * smoothstep(0.7, 0.4, abs(sun.z - length(vec2((uv.x - sun.x) * ratio(), uv.y - sun.y))))
}

// How much of its light a thing keeps at a point of the screen: little where the guard counts many flashes, and where the ring passes.
const keep = (uv: vec2): number => (1 - smoothstep(0.02, 0.2, guard.sample(uv, 3).z)) * (1 - ringAt(uv))

// How hard it has become: 0 at the start, towards 1 as the score grows.
const hard = (): number => {
  const points = told(0).x
  return points / (points + 260)
}

// ---------------------------------------------------------------- the game

// Row 0: 0 points, combo, combo time, best. 1 light, hurt, safe time, joy. 2 you, place xy and speed zw. 3 where your gun points to, bank,
// wait for the next shot, shots fired. 4 the target xy, how near it is. 5 the shockwave, middle xy, age, charge. 6 the view, place xy, how
// far it is pushed back, how large it shows the world. 7 which foe is the target, deaths a second, points before, where your ship points
// to. 8-12 colours: sheet, foes, more foes, you, sun. 13 the place that is seen, 14 its sun, 15 the next place, 16 its sun. 17-26: see
// planOf.
// Row 1: 24 shots, place and speed. Row 2: where each last hit something, how long ago, its angle. Row 3: foes, place, age (below 0 while
// they arrive, -9 for none), seed. Row 4: speed, angle, strength. Row 5: where each died, how long ago, how (1 shot, 2 rammed you, 3
// shockwave). Row 6: where the last hit came from, how long ago, clock. Row 7: your way over the last half second: place, where your ship
// pointed to, how long ago.

// 0 dart, 1 wheel, 2 jelly, 3 cube, 4 piece of a cube, 5 elite.
const kindOf = (i: number): number => i < 17.5 ? 0 : i < 27.5 ? 1 : i < 36.5 ? 2 : i < 41.5 ? 3 : i < 56.5 ? 4 : 5

const bulk = (kind: number): number => {
  const list = [0.053, 0.058, 0.066, 0.038, 0.025, 0.106]
  return list[floor(kind)]!
}

const reachOf = (kind: number): number => {
  const list = [0.036, 0.044, 0.044, 0.05, 0.032, 0.074]
  return list[floor(kind)]!
}

// Which of the foes may be there at this score.
const allowed = (i: number): boolean => {
  const h = hard(), kind = kindOf(i)
  if (kind < 0.5) return i < 5 + h * 9
  if (kind < 1.5) return i - 18 < 2 + h * 5
  if (kind < 2.5) return i - 28 < 3 + h * 3
  if (kind < 3.5) return i - 37 < 2 + h * 1.5
  return kind > 4.5 && i - 57 < h * 2.6 + step(25, told(0).x) * 0.5 - 0.3
}

const turnTo = (from: number, to: number): number => mod(to - from + TAU / 2, TAU) - TAU / 2

// The mouse on the screen; z is 1 while there is one, w while it clicks.
const mouse = (): vec4 => {
  let spot = vec4(0, 0, 0, 0)
  for (const q of pointers) {
    if (q.gone <= 0) spot = vec4(q.where.xy, 1, q.down > 0.5 && q.age <= 0 ? 1 : spot.w)
  }
  return spot
}

// With no mouse it flies by itself: a slow round, away from what comes near.
const wander = (me: vec4, eye: vec4): vec2 => {
  const f = field()
  let goal = vec2(land(vec2(f.x + f.y * 0.3 * sin(time * 0.41 + 0.6), 0.47 + 0.27 * sin(time * 0.67 + 0.4)), 0, eye))
  for (let i = 0; i < 61; i++) {
    const e = game.at(vec2(i, 3)), away = vec2(me.xy - e.xy), far = length(away)
    if (e.z > -0.4 && far < 0.3) goal = vec2(goal + away / max(far, 0.01) * (0.3 - far) * 1.5)
  }
  return goal
}

const shipOf = (): vec4 => {
  const me = told(2), eye = told(6), m = mouse(), f = field()
  let goal = vec2(0, 0)
  if (m.z > 0.5) {
    goal = land(vec2(m.xy), 0, eye)
  } else {
    goal = wander(me, eye)
  }
  // It stays inside the window, clear of the sidebar.
  const seen = project(goal.x, goal.y, 0, eye)
  const at = land(vec2(clamp(seen.x, f.x - f.y * 0.5 + 0.02, f.x + f.y * 0.5 - 0.02), clamp(seen.y, 0.05, 0.94)), 0, eye)
  const go = vec2((at - me.xy) * (1 - exp(-dt * (m.z > 0.5 ? 11 : 3.2))))
  const far = length(go)
  const next = vec2(me.xy + go * min(1, (m.z > 0.5 ? 2.6 : 0.9) * dt / max(far, 0.00001)))
  return vec4(next, vec2(mix(me.zw, (next - me.xy) / max(dt, 0.004), 1 - exp(-dt * 12))))
}

// The foe it shoots at: a near one, better if it is ahead; it does not change its mind for little.
const preyOf = (): number => {
  const me = told(2), look = told(3).x, old = told(7).x
  let near = 9
  let who = old
  for (let i = 0; i < 61; i++) {
    const e = game.at(vec2(i, 3)), off = vec2(e.xy - me.xy)
    const far = (length(off) * 1.4 - 0.4 * (off.x * cos(look) + off.y * sin(look))) * (abs(i - old) < 0.5 ? 0.6 : 1)
    if (e.z > 0 && far < near) {
      near = far
      who = i
    }
  }
  return who
}

// Where that foe will be when a shot gets there, and how far away it is now.
const aimOf = (): vec4 => {
  const who = told(7).x, e = game.at(vec2(who, 3)), far = length(vec2(e.xy - told(2).xy))
  return vec4(vec2(e.xy + game.at(vec2(who, 4)).xy * (far / 1.5)), e.z > 0 ? far : 9, 0)
}

const gunOf = (): vec4 => {
  const me = told(2), old = told(3), aim = told(4)
  const want = aim.z < 1.4 ? atan(aim.y - me.y, aim.x - me.x) : atan(me.w, me.z + 0.0001)
  const by = turnTo(old.x, want)
  const look = mod(old.x + clamp(by * (1 - exp(-dt * 9)), -dt * 4.5, dt * 4.5) + TAU / 2, TAU) - TAU / 2
  const nose = told(7).w
  const lean = clamp((me.z * sin(nose) - me.w * cos(nose)) * 0.9, -0.75, 0.75)
  const bank = mix(old.y, lean, 1 - exp(-dt * 7))
  const fire = old.z - dt <= 0 && aim.z < 1.3 && abs(by) < 0.7
  return vec4(look, bank, fire ? 0.32 : max(old.z - dt, 0), fire ? mod(old.w + 1 + min(floor(told(0).x / 60), 3), 24) : old.w)
}

const boomOf = (): vec4 => {
  const me = told(2), old = told(5)
  let near = 0
  for (let i = 0; i < 61; i++) {
    const e = game.at(vec2(i, 3))
    if (e.z > 0) near += smoothstep(0.5, 0.2, length(vec2(e.xy - me.xy)))
  }
  const m = mouse(), free = m.z > 0.5 ? m.w : step(1.6, near)
  if (old.w >= 1 && free > 0.5) return vec4(me.xy, 0, 0)
  return vec4(old.xy, min(old.z + max(dt, 0.001), 9), min(old.w + dt * 0.2, 1))
}

const shotOf = (k: number, row: number): vec4 => {
  const me = game.at(vec2(k, 1)), last = game.at(vec2(k, 2)), ship = told(2), gun = told(3), aim = told(4)
  const eye = told(6), many = 1 + min(floor(told(0).x / 60), 3), n = mod(k - gun.w + 48, 24)
  const fire = gun.z - dt <= 0 && aim.z < 1.3 && n < many - 0.5 && abs(turnTo(gun.x, atan(aim.y - ship.y, aim.x - ship.x))) < 0.7
  let struck = 0
  if (abs(me.z) + abs(me.w) > 0.1) {
    for (let i = 0; i < 61; i++) {
      const e = game.at(vec2(i, 3))
      if (e.z > -0.05 && length(vec2(e.xy - me.xy)) < reachOf(kindOf(i))) struck = 1
    }
  }
  if (row > 1.5) return struck > 0.5 ? vec4(me.xy, 0, atan(me.w, me.z)) : vec4(last.xy, min(last.z + max(dt, 0.001), 9), last.w)
  if (fire) {
    // The left and the right gun fire in turns.
    const a = atan(aim.y - ship.y, aim.x - ship.x) + (n - (many - 1) * 0.5) * 0.15
    const turn1 = (mod(floor(time / 0.32), 2) - 0.5) * 0.036
    return vec4(ship.x + cos(a) * 0.08 - sin(a) * turn1, ship.y + sin(a) * 0.08 + cos(a) * turn1, cos(a) * 1.5, sin(a) * 1.5)
  }
  const seen = project(me.x, me.y, 0, eye)
  if (struck > 0.5 || abs(seen.x - 0.5) > 0.56 || abs(seen.y - 0.5) > 0.56) return vec4(me.xy, 0, 0)
  return vec4(vec2(me.xy + me.zw * dt), me.zw)
}

// The view goes a little with you, and the shockwave pushes it back for a moment.
const viewOf = (): vec4 => {
  const eye = told(6), me = told(2), t = told(5).z * 7
  return vec4(vec2(mix(eye.xy, vec2(me.x * 0.05, (me.y - 0.15) * 0.04), 1 - exp(-dt * 1.4))), 0.13 * t * exp(-t) + FAR / zoom() - FAR, zoom())
}

// Where a new foe opens its star: near the rim of the field, not close to you.
const doorOf = (i: number, seed: number): vec2 => {
  const f = field(), eye = viewOf(), a = noise(i + 3, seed) * TAU, wide = 0.74 + 0.2 * noise(i + 7, seed)
  const at = vec2(cos(a) * wide * f.y * 0.5, sin(a) * wide * 0.47)
  const one = land(vec2(f.x + at.x, 0.5 + at.y), 0, eye)
  if (length(vec2(one - told(2).xy)) > 0.5) return one
  return land(vec2(f.x - at.x, 0.5 - at.y), 0, eye)
}

const foeOf = (i: number, row: number): vec4 => {
  const me = game.at(vec2(i, 3)), go = game.at(vec2(i, 4)), last = game.at(vec2(i, 5))
  const blow = game.at(vec2(i, 6)), ship = told(2), boom = told(5), kind = kindOf(i)
  const here = me.z > -0.05 && me.w > 0.5
  // What hits it.
  let power = go.w
  let how = 0
  let from = vec2(blow.xy)
  if (here) {
    for (let k = 0; k < 24; k++) {
      const b = game.at(vec2(k, 1))
      if (abs(b.z) + abs(b.w) > 0.1 && length(vec2(b.xy - me.xy)) < reachOf(kind)) {
        power -= 1
        how = 1
        from = normalize(vec2(b.zw))
      }
    }
    if (boom.z < 0.45 && length(vec2(me.xy - boom.xy)) < boom.z * WAVE) {
      power = 0
      how = 3
      from = normalize(vec2(me.xy - boom.xy + 0.0001))
    }
    if (length(vec2(me.xy - ship.xy)) < reachOf(kind) * 0.7 + 0.02) {
      power = 0
      how = 2
      from = normalize(vec2(me.xy - ship.xy + 0.0001))
    }
  }
  const dead = how > 0.5 && power < 0.5
  if (row > 5.5) return vec4(from, how > 0.5 ? 0 : min(blow.z + dt, 9), here ? mod(blow.w + dt, 3.4) : noise(i, 5) * 1.4)
  if (row > 4.5) return dead ? vec4(me.xy, 0, how) : vec4(last.xy, min(last.z + max(dt, 0.001), 9), last.w)
  // A new one.
  const seed = mod(me.w, 900) + 1
  const mother = game.at(vec2(37 + floor((i - 42) / 3), 5))
  const split = kind > 3.5 && kind < 4.5 && mother.z <= 0 && mother.w > 0.5 && mother.w < 1.5 && me.z < -1
  const begin = me.w < 0.5
  const born = begin ? allowed(i) : me.z < -1 && allowed(i) && last.z > 0.5 + noise(i, seed) * 1.6
  const a = split ? (i + 0.3 + noise(i, seed) * 0.5) * TAU / 3 : 0
  if (row < 3.5) {
    if (split) return vec4(mother.x + cos(a) * 0.02, mother.y + sin(a) * 0.02, -0.08, seed)
    if (born) {
      // The great crescents take their time.
      return vec4(doorOf(i, seed), begin ? -0.55 * noise(i, 4) : kind > 4.5 ? -0.95 : -0.55, seed)
    }
    if (dead || begin) return vec4(me.xy, -9, max(me.w, 1))
    if (me.z < -1) return me
    return vec4(vec2(me.xy + go.xy * dt), min(me.z + dt, 900), me.w)
  }
  if (split) return vec4(cos(a) * 0.42, sin(a) * 0.42, a, 1)
  if (born) {
    const door = doorOf(i, seed)
    return vec4(0, 0, kind < 0.5 || kind > 4.5 ? atan(ship.y - door.y, ship.x - door.x) : noise(i, seed) * TAU, kind > 4.5 ? 5 : kind > 2.5 && kind < 3.5 ? 2 : 1)
  }
  if (me.z < 0) return dead ? vec4(go.xyz, 0) : go
  // How it moves.
  const h = hard(), to = vec2(ship.xy - me.xy), far = max(length(to), 0.001)
  const weave = atan(to.y, to.x) + 0.7 * sin(time * 0.9 + i * 2.4)
  let want = vec2(cos(weave), sin(weave))
  let turned = go.z
  let quick = 3
  if (kind < 0.5) {
    turned = go.z + clamp(turnTo(go.z, weave), -1, 1) * dt * 2.6
    want = vec2(vec2(cos(turned), sin(turned)) * (0.17 + 0.05 * noise(i, 9) + 0.15 * h))
    quick = 9
  } else if (kind < 1.5) {
    turned = go.z + dt * 2.6
    const run = normalize(vec2(go.xy + 0.0001))
    want = vec2(normalize(vec2(run + to / far * 0.35)) * (0.13 + 0.12 * h))
    quick = 1.6
  } else if (kind < 2.5) {
    turned = go.z + dt * 0.62
    want = vec2(want * (0.035 + 0.16 * sq(max(sin(turned * TAU), 0)) + 0.06 * h))
    quick = 4
  } else if (kind < 3.5) {
    turned = go.z + dt * 0.7
    want = vec2(want * (0.07 + 0.07 * h))
    quick = 2
  } else if (kind < 4.5) {
    turned = go.z + dt * 2.2
    want = vec2(want * (0.13 + 0.12 * h))
    quick = 2.4
  } else {
    // Comes near, takes aim, charges.
    const clock = blow.w, aimed = turnTo(go.z, atan(to.y, to.x))
    turned = go.z + aimed * (1 - exp(-dt * (clock < 1.7 ? 3 : clock < 2.35 ? 1.2 : 0)))
    want = vec2(vec2(cos(turned), sin(turned)) * (clock < 1.7 ? 0.11 : clock < 2.35 ? -0.05 : 1.15))
    quick = clock > 2.35 ? 5 : 3
  }
  // They keep apart.
  let push = vec2(0, 0)
  for (let k = 0; k < 61; k++) {
    const e = game.at(vec2(k, 3)), off = vec2(me.xy - e.xy), gap = length(off)
    const room = (reachOf(kind) + reachOf(kindOf(k))) * 1.4
    if (e.z > 0 && gap > 0.0005 && gap < room) push = vec2(push + off / gap * (room - gap) * 6)
  }
  const speed = vec2(mix(go.xy, want + push, 1 - exp(-dt * quick)))
  return vec4(how > 0.5 ? vec2(speed + from * 0.25) : speed, turned, power)
}

// Every 50 points another place (k), with colours of its own (n): sheet, foes, more foes, you, sun.
const tint = (n: number, k: number): vec3 => {
  const sheets = [vec3(0.05, 0.19, 0.9), vec3(0.02, 0.58, 0.32), vec3(0.03, 0.46, 0.55), vec3(0.42, 0.15, 0.9), vec3(0.42, 0.46, 0.6)]
  const ones = [vec3(1, 0.13, 0.05), vec3(1, 0.2, 0.02), vec3(1, 0.08, 0.05), vec3(1, 0.4, 0.04), vec3(0.04, 0.46, 1)]
  const twos = [vec3(1, 0.06, 0.17), vec3(0.62, 0.16, 1), vec3(1, 0.06, 0.34), vec3(0.04, 0.62, 0.7), vec3(0.08, 0.75, 0.62)]
  const yours = [vec3(1, 0.7, 0.3), vec3(0.86, 0.94, 1), vec3(1, 0.8, 0.5), vec3(0.5, 0.82, 1), vec3(0.86, 0.94, 1)]
  const suns = [vec3(1, 0.9, 0.76), vec3(1, 0.72, 0.4), vec3(1, 0.8, 0.5), vec3(1, 0.86, 0.8), vec3(1, 0.4, 0.2)]
  return vec3(n < 8.5 ? sheets[k]! : n < 9.5 ? ones[k]! : n < 10.5 ? twos[k]! : n < 11.5 ? yours[k]! : suns[k]!)
}

const colour = (n: number): vec3 => {
  const at = mod(told(1).x, 5), k = floor(at)
  return vec3(mix(tint(n, k), tint(n, mod(k + 1, 5)), smoothstep(0.2, 0.8, at - k)))
}

// The great things are smaller in tall windows.
const tall = (): number => mix(0.45, 1, clamp((ratio() - 0.8) / 0.9, 0, 1))

// The place that is seen: where its great thing stands (xy), which part of the gas is seen (z), its number. The next cell is its sun (xy),
// how far the light of the next place has come, and how far below the sun its path on the sheet begins, clear of the great thing. Then the
// same for the next place.
const placeOf = (x: number): vec4 => {
  const stands = [vec4(0.79, 0.665, 0.3, 0.47), vec4(0.82, 0.7, 0.27, 0.5), vec4(0.8, 0.66, 0.3, 0.74), vec4(0.765, 0.69, 0.6, 0.42), vec4(0.785, 0.6, 0.4, 0.6)]
  const at = mod(told(1).x, 5), k = mod(floor(at) + step(14.5, x), 5), s = stands[k]!
  const wide = clamp((ratio() - 0.8) / 0.9, 0, 1), big = s.z * tall()
  // The great thing and the gas drift slowly against each other.
  const spot = vec2(max(mix(0.7, s.x, wide), k < 0.5 ? 1.022 - 1.273 * big / ratio() : 0) + sin(time * 0.06) * 0.006, mix(0.79, s.y, wide) + sin(time * 0.047) * 0.006)
  return mod(x, 2) > 0.5 ? vec4(spot, mix(s.w, 0.5, wide) + sin(time * 0.06) * 0.007, k) : vec4(spot + (k < 0.5 ? vec2(0.734, 0.685) : vec2(0, 0)) * big / vec2(ratio(), 1), (fract(at) - 0.04) * (ratio() + 1.2), (k < 0.5 ? 0.34 : k == 2 ? 0 : 0.18) * tall())
}

const bookOf = (k: number): number => k > 3.5 ? 2 : mod(k, 2)

// How much of a painted picture of the gas the window shows.
const partOf = (): vec2 => {
  const r = ratio() / 1.7778
  return vec2(min(r, 1) * 0.96, min(1 / r, 1) * 0.96)
}

// What the stage needs, worked out once for each picture. 17: how wide and how deep the sheet is seen, its mist, the lower number of the
// two places. 18: from the sheet to its small buffers (xy), the middle, the shape of the window. 19: from the window to the gas. 20: the
// middle of the shockwave (xy), how much the edge of the next place burns, how much the glitter holds back. 21, 22: the gas of the place
// that is seen and of the next one, x its shift, yz its corner, w the picture of its great thing: 0 giants, 1 relics, 2 wrecks. Places
// that follow each other never share one. 23-25: from the window to these three. 26: light and size of the shockwave.
const planOf = (x: number, own: vec4, low: number): vec4 => {
  const eye = viewOf(), look = vec2(clamp(eye.xy, -0.1, 0.1)), far = FAR + eye.z, part = partOf()
  if (x < 17.5) return vec4(ratio() * far * C, far * 1.38827, far * eye.w * 1.03194, low)
  if (x < 18.5) return vec4(1 / spread(), eye.w / 1.86, middle().x, ratio())
  if (x < 19.5) return vec4(part, vec2(look * 0.08 - part * 0.5))
  if (x < 20.5) return vec4(vec2(told(5).xy - eye.xy), smoothstep(0, 0.4, told(14).z) * sq(1 - hard()), 1 - 0.8 * hard())
  if (x > 25.5) {
    const age = told(5).z + max(dt, 0.001)
    return vec4(vec3((told(11).rgb * 0.42 + 0.04) * clamp((0.75 - age) * 1.67, 0, 1)), age * WAVE)
  }
  // Of each great thing one over its width, its share of the picture over its height, and its middle.
  const pages = [vec4(0.87719, 0.53981, 0.6447, 0.23646), vec4(1.37174, 0.94228, 0.574, 0.28495), vec4(0.98039, 0.60096, 0.5, 0.71154), vec4(0.72464, 0.49868, 0.5, 0.78495), vec4(0.79365, 0.96154, 0.635, 0.481)]
  const k = own.w
  if (x < 22.5) return vec4(own.z, mod(k, 2) * 0.5, floor(k / 2) * 0.33333, bookOf(k))
  const page = pages[k]!
  const scale = vec2(page.xy * vec2(ratio(), 1) / tall())
  return vec4(scale, vec2((look * 0.16 - own.xy) * scale + page.zw))
}

const scoreOf = (x: number): vec4 => {
  const now = told(0), mood = told(1)
  let points = now.x
  let combo = now.y
  let left = max(now.z - dt, 0)
  let hurt = 0
  let joy = 0
  if (left <= 0) combo = 0
  for (let i = 0; i < 61; i++) {
    const e = game.at(vec2(i, 5))
    if (e.z <= 0 && e.w > 0.5) {
      if (e.w > 1.5 && e.w < 2.5) {
        hurt = 1
      } else {
        points += (1 + floor(combo / 4)) * (i > 56.5 ? 5 : 1)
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
  if (x < 0.5) return vec4(min(points, 9999), combo, left, max(now.w, min(points, 9999)))
  const struck = hurt * step(mood.z, 0)
  // The place follows the level: a change takes a second and a half, and each place stays for eight seconds at least.
  const goal = floor(points / 50) + 0.04
  const light = abs(points - told(7).z) > 45 ? goal : mood.x + clamp(goal - mood.x, -dt * 0.66, dt * (fract(mood.x) < 0.04 ? 0.005 : 0.66))
  return vec4(light, mix(mood.y, step(1.35, mood.z), 1 - exp(-dt * (mood.z > 1.35 ? 14 : 2))), max(struck * 1.6, mood.z - dt), max(joy, mood.w * exp(-dt * 4)))
}

// The target, deaths a second (y), the points to compare with (z), and where the ship points to (w): it follows its gun, only more calmly.
const heedOf = (): vec4 => {
  const old = told(7)
  let dying = 0
  for (let i = 0; i < 61; i++) {
    const e = game.at(vec2(i, 5))
    dying += e.z <= 0 && e.w > 0.5 ? 1 : 0
  }
  const by = turnTo(old.w, told(3).x)
  const nose = mod(old.w + clamp(by * (1 - exp(-dt * 6)), -dt * 2.4, dt * 2.4) + TAU / 2, TAU) - TAU / 2
  return vec4(preyOf(), mix(old.y, dying / max(dt, 0.004), 1 - exp(-dt * 0.9)), told(0).x, nose)
}

// Where you were: a new point every sixtieth of a second, also on fast screens.
const pathOf = (k: number): vec4 => {
  const me = game.at(vec2(k, 7)), last = game.at(vec2(0, 7))
  if (last.w + dt < 0.0155) return vec4(me.xyz, me.w + dt)
  if (k < 0.5) return vec4(told(2).xy, told(7).w, 0)
  const next = game.at(vec2(k - 1, 7))
  return vec4(next.xyz, next.w + dt)
}

const game: Buffer = buffer({ size: [64, 8], float: 32, filter: 'nearest' }, p => {
  const x = p.cell.x
  if (p.cell.y > 6.5) return pathOf(x)
  if (p.cell.y > 2.5) return foeOf(x, p.cell.y)
  if (p.cell.y > 0.5) return shotOf(x, p.cell.y)
  if (x < 1.5) return scoreOf(x)
  if (x < 2.5) return shipOf()
  if (x < 3.5) return gunOf()
  if (x < 4.5) return aimOf()
  if (x < 5.5) return boomOf()
  if (x < 6.5) return viewOf()
  if (x < 7.5) return heedOf()
  if (x < 12.5) return vec4(colour(x), 1)
  const k = floor(mod(game.at(vec2(1, 0)).x, 5))
  const place = placeOf(x < 16.5 ? x : x < 21.5 || (x > 22.5 && abs(bookOf(k) + 23 - x) < 0.5) ? 13 : 15)
  return x < 16.5 ? place : planOf(x, place, k > 3.5 ? 0 : k)
})

// The colour of a kind of foe.
const inkOf = (kind: number): vec3 => {
  const one = sure(9).rgb, two = sure(10).rgb, list = [0, 0.35, 1, 0.12, 0.12, 0]
  return vec3(mix(one, two, list[floor(kind)]!))
}

// ---------------------------------------------------------------- the five places, painted once

// How far p is from a line, from one point (xy) to another (zw).
const stroke = (p: vec2, ends: vec4): number => {
  const run = vec2(ends.zw - ends.xy), off = vec2(p - ends.xy)
  return length(vec2(off - run * clamp(dot(off, run) / dot(run, run), 0, 1)))
}

// Part of a ring, from one angle to another, in turns.
const arc = (x: number, y: number, r: number, from: number, to: number): number => {
  const p = vec2(x, y)
  if (mod(atan(y, x) / TAU - from, 1) <= to - from) return abs(length(p) - r)
  return min(length(vec2(p - vec2(cos(from * TAU), sin(from * TAU)) * r)), length(vec2(p - vec2(cos(to * TAU), sin(to * TAU)) * r)))
}

const glyph = (n: number, x: number, y: number): number => {
  const p = vec2(x, y)
  if (n < 0.5) return abs(length(vec2(x, max(abs(y) - 0.2, 0))) - 0.28)
  if (n < 1.5) return min(stroke(p, vec4(0.06, -0.48, 0.06, 0.48)), stroke(p, vec4(0.06, 0.48, -0.16, 0.32)))
  if (n < 2.5) {
    return min(arc(x, y - 0.21, 0.27, -0.11, 0.46), min(stroke(p, vec4(0.21, 0.04, -0.27, -0.48)), stroke(p, vec4(-0.27, -0.48, 0.28, -0.48))))
  }
  if (n < 3.5) return min(arc(x, y - 0.24, 0.24, -0.25, 0.42), arc(x, y + 0.22, 0.26, -0.42, 0.25))
  if (n < 4.5) {
    return min(stroke(p, vec4(0.1, 0.48, -0.3, -0.2)), min(stroke(p, vec4(-0.3, -0.2, 0.32, -0.2)), stroke(p, vec4(0.14, 0.1, 0.14, -0.48))))
  }
  if (n < 5.5) return min(arc(x, y + 0.19, 0.29, -0.4, 0.34), min(stroke(p, vec4(-0.17, 0.48, 0.24, 0.48)), stroke(p, vec4(-0.17, 0.48, -0.2, 0.04))))
  if (n < 6.5) return min(abs(length(vec2(x, y + 0.2)) - 0.28), stroke(p, vec4(-0.25, -0.08, 0.1, 0.48)))
  if (n < 7.5) return min(stroke(p, vec4(-0.28, 0.48, 0.28, 0.48)), stroke(p, vec4(0.28, 0.48, -0.1, -0.48)))
  if (n < 8.5) return min(abs(length(vec2(x, y - 0.26)) - 0.22), abs(length(vec2(x, y + 0.22)) - 0.26))
  return min(abs(length(vec2(x, y - 0.2)) - 0.28), stroke(p, vec4(0.25, 0.08, -0.1, -0.48)))
}

// Chance for a pair of whole numbers. Whole numbers all the way, so that neighbours always agree.
const dice = (i: number, j: number): number => {
  const a = mod(i, 289)
  const b = mod((a * 34 + 1) * a, 289) + mod(j, 289)
  return mod((b * 34 + 1) * b, 289) / 289
}

const slope = (i: number, j: number, x: number, y: number, w: number): number => {
  const a = dice(mod(i, w), mod(j, w) + w) * TAU
  return cos(a) * (x - i) + sin(a) * (y - j)
}

// Hills and valleys that repeat every w steps, from -0.7 to 0.7.
const swell = (x: number, y: number, w: number): number => {
  const i = floor(x), j = floor(y), u = x - i, v = y - j, a = u * u * u * (u * (u * 6 - 15) + 10)
  const b = v * v * v * (v * (v * 6 - 15) + 10)
  return mix(mix(slope(i, j, x, y, w), slope(i + 1, j, x, y, w), a), mix(slope(i, j + 1, x, y, w), slope(i + 1, j + 1, x, y, w), a), b)
}

// Hills of six sizes, and the sharp ridges between them.
const landAt = (x: number, y: number): vec2 => {
  let hill = 0
  let ridge = 0
  let a = 0.5
  let w = 4
  for (let i = 0; i < 6; i++) {
    const h = swell(x * w, y * w, w)
    hill += a * h
    ridge += a * (1 - min(abs(h) * 2.6, 1))
    a = a * 0.52
    w = w * 2
  }
  return vec2(clamp(0.5 + hill * 1.3, 0, 1), ridge)
}

// A small tile of hills and ridges, twice: yw is xz a little further on, so one read gives two layers of a deep noise.
const grain = buffer({ size: [256, 256], once: true, filter: 'mipmap', wrap: 'repeat' }, p => {
  const one = landAt(p.uv.x, p.uv.y)
  const two = landAt(p.uv.x + 0.14453125, p.uv.y + 0.41796875)
  return vec4(one.x, two.x, one.y, two.y)
})

// Noise in space: x hills, y ridges.
const cloud = (x: number, y: number, z: number): vec2 => {
  const k = floor(z), f = z - k
  const t = grain.sample(vec2(x + k * 0.14453125, y + k * 0.41796875), 0)
  return vec2(mix(t.xz, t.yw, f * f * (3 - 2 * f)))
}

// Light is kept as its root: dark tones need more steps. A little chance hides those that are left.
const kept = (c: vec4, most: number, x: number, y: number): vec4 => {
  return vec4(sqrt(clamp(vec3(c.rgb / most), 0, 1)) + (fract(52.9829 * fract(x * 0.06711 + y * 0.00584)) - 0.5) / 255, c.w)
}

// A great thing in its frame: its glow ends softly before the border.
const framed = (c: vec4, u: number, v: number, at: vec2): vec4 => {
  const rim = min(min(u, 1 - u), min(v, 1 - v)), end = smoothstep(0, 0.02, rim)
  return kept(vec4(c.rgb * (mix(smoothstep(0, 0.12, rim), 1, c.w) * end), c.w * end), 4, at.x, at.y)
}

// How far (x, y) is from a finger of dust, beside its axis: x the way squared, y how thick it is there.
const finger = (p: vec2, ends: vec4, foot: number, head: number): vec2 => {
  const run = vec2(ends.zw - ends.xy), off = vec2(p - ends.xy)
  const t = clamp(dot(off, run) / dot(run, run), 0, 1)
  const aside = vec2(off - run * t)
  return vec2(dot(aside, aside), mix(foot, head, t) + 0.025 * smoothstep(0.75, 0.95, t))
}

// The dust of a place is up to three bodies, columns or banks. Seen from (x, y): how far aside body n is, and how thick a column is.
// Neither changes on the way in, so the march asks only once.
const bodyOf = (k: number, n: number, x: number, y: number): vec2 => {
  if (k < 0.5) {
    return n < 0.5 ? finger(vec2(x, y), vec4(-0.52, -0.65, -0.26, 0.31), 0.25, 0.05) : n < 1.5 ? finger(vec2(x, y), vec4(-0.12, -0.65, 0.07, 0.1), 0.2, 0.04) : finger(vec2(x, y), vec4(0.2, -0.7, 0.33, -0.17), 0.2, 0.03)
  }
  if (k < 1.5) return vec2(n < 0.5 ? y + 0.02 + 0.3 * x + 0.13 * sin(x * 4.6 + 1.1) : n < 1.5 ? y + 0.36 - 0.13 * sin(x * 3.3 + 2.4) : 9, 0)
  if (k < 2.5) {
    const r = length(vec2((x - 0.53) * 0.8, y - 0.16))
    return vec2(n < 0.5 ? 0.47 - r : n < 1.5 ? 0.86 - r + 0.1 * y : 9, 0)
  }
  if (n > 1.5) return vec2(k < 3.5 ? y + 0.36 - 0.07 * sin(x * 3.7 + 0.4) + 0.05 * x : y + 0.33 - 0.06 * sin(x * 3.3 + 2) - 0.05 * x, 0)
  if (k < 3.5) {
    return n < 0.5 ? finger(vec2(x, y), vec4(-0.36, -0.6, -0.27, 0), 0.15, 0.06) : finger(vec2(x, y), vec4(-0.25, 0, -0.38, 0.03), 0.05, 0.03)
  }
  const high = clamp(y + 0.62, 0, 1)
  return n < 0.5 ? vec2(sq(x + 0.62 - 0.12 * high), mix(0.27, 0.13, high) - max(y - 0.2, 0)) : vec2(y + 0.13 - 0.03 * sin(x * 4.6 + 1.1) + 0.05 * x, 0)
}

// Where the noise of a place is read for (x, y): coarse in xy, fine in zw.
const readOf = (k: number, x: number, y: number): vec4 => {
  const at = vec2(k < 0.5 ? vec2(0.95 * x - 0.23 * y + 0.34, 0.5 * y + 0.1) : k < 1.5 ? vec2(0.6 * x + 0.15 * y + 0.14, 0.5 * y + 0.33) : k < 2.5 ? vec2(0.6 * x + 0.3 * y + 0.39, 0.7 * y - 0.25 * x + 0.76) : k < 3.5 ? vec2(0.8 * x + 0.74, 0.7 * y + 0.23) : vec2(0.6 * x + 0.34, 0.95 * y + 0.43))
  return vec4(at, at * vec2(3.47, 3.2) + vec2(-1.18, 0.38))
}

// How far a point is from the dust, below 0 inside it. tube: which bodies are columns. front: how near each comes.
const dustAt = (z: number, aside: vec3, wide: vec3, read: vec4, tube: vec3, front: vec3, lean: number, much: vec4, layer: number): number => {
  const in1 = vec3(z - front)
  const body = vec3(mix(max(aside + lean * z, in1), sqrt(abs(aside) + in1 * in1) - wide, tube))
  const big = cloud(read.x, read.y, z * 2.4 + layer)
  const small = cloud(read.z + big.x * 0.2, read.w, z * 6 + layer * 1.7)
  return min(body.x, min(body.y, body.z)) - dot(vec4(big - 0.5, small - 0.5), much)
}

// What lies behind the dust: thin veils of gas, brighter near the sun of the place.
const backOf = (k: number, x: number, y: number, air: vec3): vec3 => {
  const suns = [vec2(0.82, 0.42), vec2(0.56, 0.24), vec2(0.53, 0.16), vec2(0.5, 0.2), vec2(0.5, -0.04)]
  const n = floor(k), sun = suns[n]!
  const near = 1 / (0.3 + (sq(x - sun.x) + sq(y - sun.y)) * 2.4)
  if (n == 3) {
    // A curtain of light, in long folds.
    const veil = cloud(x * 0.5 + 0.23, y * 0.24 + 0.81, 42.5)
    const fold = x + (veil.x - 0.5) * 0.5
    const veil2 = cloud(fold * 1.7 + 0.12 * y, y * 0.3 + 0.4, 45.5)
    const veil3 = cloud(fold * 5.1 + 0.3 * y, y * 0.7 + veil.y * 0.2, 48.5)
    const up = exp(-max(y + 0.3 + (veil2.x - 0.5) * 0.5, 0) * 2.4) * smoothstep(0.75, -0.35, x)
    const curtain = up * (0.25 + 1.1 * smoothstep(0.35, 0.75, veil2.x * 0.7 + veil3.x * 0.35)) * (0.55 + 0.9 * sq(veil3.y))
    const line = sq(sq(veil2.y * 0.75 + veil3.y * 0.3))
    const lump = smoothstep(0.4, 0.85, veil.x)
    return vec3(vec3(0.3, 0.05, 0.16) * (curtain * 0.5) + vec3(0.12, 0.05, 0.28) * (up * 0.35 + line * 0.35 * lump) + vec3(0.05, 0.02, 0.1) * (lump * 0.35) + vec3(0.004, 0.003, 0.01))
  }
  const flow = n == 4 ? 2 : 1, deep = n * 10 + 2.5
  const veil = cloud(x * 0.36 + 0.13, y * 0.2 * (1 + flow) + 0.31, deep)
  const veil2 = cloud(x * 1 + veil.x * 0.5 + y * (n == 0 ? -0.3 : 0.4), y * flow + veil.y * 0.3, deep + 3)
  const veil3 = cloud(x * 2.9 + veil2.x * 0.5 + y * (n == 0 ? -0.6 : 0.6), y * 2.1 * flow + veil.y * 0.3, deep + 6)
  const lump = smoothstep(0.35, 0.85, veil.x * 0.6 + veil2.x * 0.45 + veil3.x * 0.14 - 0.1)
  const line = sq(sq(veil2.y * 0.75 + veil3.y * 0.35))
  const one = vec3(n == 4 ? vec3(0.05, 0.053, 0.062) : vec3(air * 0.24))
  const heat = n == 0 ? sq(1 - veil.x) * veil2.y * 0.3 : n == 4 ? exp(-sq(y + 0.08) * 9) * (0.12 + 0.35 * near) * (0.3 + 0.7 * lump) : near * near * 0.03 * (0.4 + lump)
  return vec3(one * (lump * (0.2 + 0.5 * near)) + one * (line * (0.13 + 0.4 * near) * (0.25 + lump)) + vec3(0.2, 0.05, 0.02) * heat + vec3(0.001, 0.006, 0.01) * (n == 4 ? 0.5 : 1))
}

// Gas and dust of the five places, lit by the sun of each: rgb light, a how much of the stars gets through.
const gasOf = (k: number, x: number, y: number, chance: number): vec4 => {
  const suns = [vec3(0.82 - x * 0.4, 0.42 - y * 0.4, -0.36), vec3(0.7 - x * 0.5, 0.6 - y * 0.4, -0.3), vec3(0.53 - x, 0.16 - y, -0.2), vec3(0.5 - x * 0.6, 0.5 - y * 0.5, -0.5), vec3(0.5 - x, 0.06 - y * 0.8, -0.3)]
  const tubes = [vec3(1, 1, 1), vec3(0, 0, 0), vec3(0, 0, 0), vec3(1, 1, 0), vec3(1, 0, 0)]
  const fronts = [vec3(0, 0.08, -0.05), vec3(0.02, 0.2, 9), vec3(0.05, 0.34, 9), vec3(0, 0, 0.22), vec3(0, -0.12, 0.2)]
  const muches = [0.24, 0.36, 0.36, 0.2, 0.27], layers = [7, 21, 31, 41, 61]
  const highs = [vec3(1.2, 0.6, 0.2), vec3(0.6, 0.85, 0.3), vec3(0.9, 0.56, 0.22), vec3(1, 0.5, 0.62), vec3(1, 0.3, 0.12)]
  const airs = [vec3(0.03, 0.3, 0.42), vec3(0.02, 0.36, 0.2), vec3(0.03, 0.3, 0.34), vec3(0.34, 0.09, 0.3), vec3(0.42, 0.06, 0.03)]
  const n = floor(k), to = normalize(suns[n]!), tube = tubes[n]!, front = fronts[n]!
  const much = vec4(vec3(muches[n]!, 0.08, 0.09), 0.06)
  const layer = layers[n]!, high = highs[n]!, air = airs[n]!
  const shade = vec3(n == 4 ? vec3(0.075, 0.08, 0.092) : vec3(air * 0.11 + 0.004))
  const lean = n == 2 ? 0.24 : 0, last = n == 4 ? 1 : 0
  const near = n == 2 ? 1 / (0.35 + sq(x - 0.53) * 1.8 + sq(y - 0.16) * 1.8) : n == 4 ? 1 / (0.4 + sq(x - 0.5) * 1.8 + sq(y - 0.06)) : 1
  // Two points on the way to the sun tell how much of it comes through. In the last place the first lies towards a second, pale light
  // above, for the side in the shade.
  const p1 = vec3(last > 0.5 ? vec3(-0.01, 0.017, 0.011) : vec3(to * 0.018))
  const p2 = vec3(to * 0.08)
  // The three bodies, seen from here and from those two points.
  let aside = vec3(0, 0, 0)
  let aside1 = vec3(0, 0, 0)
  let aside2 = vec3(0, 0, 0)
  let wide = vec3(0, 0, 0)
  for (let j = 0; j < 9; j++) {
    const m = mod(j, 3)
    const at = vec2(vec2(x, y) + (j < 2.5 ? vec2(0, 0) : j < 5.5 ? vec2(p1.xy) : vec2(p2.xy)))
    const body = bodyOf(n, m, at.x, at.y)
    const one = vec3(m < 0.5 ? 1 : 0, m == 1 ? 1 : 0, m > 1.5 ? 1 : 0)
    if (j < 2.5) {
      aside = vec3(aside + one * body.x)
      wide = vec3(wide + one * body.y)
    } else if (j < 5.5) {
      aside1 = vec3(aside1 + one * body.x)
    } else {
      aside2 = vec3(aside2 + one * body.x)
    }
  }
  const read = readOf(n, x, y), read1 = readOf(n, x + p1.x, y + p1.y), read2 = readOf(n, x + p2.x, y + p2.y)
  let left = 1
  let sum = vec3(0, 0, 0)
  let z = 0.44 - chance * 0.02
  // Quickly to the first dust, then slowly through it.
  for (let i = 0; i < 10; i++) {
    const d = dustAt(z, aside, wide, read, tube, front, lean, much, layer)
    if (d < 0.03 || z < -0.42) break
    const go = min(d * 0.7, 0.12)
    sum = vec3(sum + air * (exp(-d * 15) * go * 0.6))
    z -= go
  }
  for (let i = 0; i < 22; i++) {
    const d = dustAt(z, aside, wide, read, tube, front, lean, much, layer)
    const go = clamp(d * 0.6, 0.014, 0.08), solid = smoothstep(0.008, -0.03, d)
    const thin = exp(-max(d, 0) * 15) * go
    const d1 = dustAt(z + p1.z, aside1, wide, read1, tube, front, lean, much, layer)
    const d2 = dustAt(z + p2.z, aside2, wide, read2, tube, front, lean, much, layer)
    const sun = exp(-(smoothstep(0.02, -0.03, d1) * 2.6 * (1 - last) + smoothstep(0.02, -0.03, d2) * 5))
    const relief = clamp(0.5 + (d1 - d) * 15, 0, 1)
    const warm = vec3(high * mix(high * 0.3, vec3(1, 1, 1), smoothstep(0, 0.85, sun)))
    sum = vec3(sum + (warm * (solid * sun * (0.025 + 0.14 * sun) * (0.35 + 0.85 * clamp((d2 - d) * 12, 0, 1)) * near) + air * (thin * mix(0.6, 0.06 + 0.8 * sun, smoothstep(0.03, -0.01, d))) + shade * (solid * relief * relief * (0.31 - 0.25 * sun))) * left)
    left = left * (1 - solid * 0.45 - thin * 0.5)
    z -= go
    if (z < -0.42 || left < 0.02) break
  }
  return vec4(vec3(sum + backOf(n, x, y, air) * left), left)
}

// What broke off the moon drifts away in a long arc, ever smaller: stones of three sizes, and dust that glows near the moon. rgb light, a
// how much it covers.
const rubbleOf = (x: number, y: number): vec4 => {
  const turn = atan(x + 0.487, y + 0.706), far = max(0.8 - turn, 0), scale = exp(-far * 1.1)
  const at = vec2(vec2(1, length(vec2(x + 0.487, y + 0.706)) - 1.106) / scale)
  const sun = vec2(sin(turn) * 0.58 - cos(turn) * 0.8, sin(turn) * 0.8 + cos(turn) * 0.58)
  const ember = exp(-far * 3)
  const mist = smoothstep(0.3, 0.8, cloud(at.x * 0.7, at.y * 0.9 + 0.4, 95).x) * exp(-sq(at.y / 0.06))
  let sum = vec4(mix(vec3(0.1, 0.3, 0.2), vec3(1, 0.3, 0.06), ember) * (mist * (0.05 + 0.3 * ember)), 0)
  let f = 13
  for (let j = 0; j < 3; j++) {
    const n = vec2(floor(at * f))
    const q = vec2(at * f - n - 0.38 - vec2(dice(n.x + 17, n.y), dice(n.x, n.y + 23)) * 0.24)
    const a = dice(n.x + 3, n.y + j * 31), big = 0.12 + 0.2 * a
    // Broken stone: flat sides, lit by the sun and by the glowing moon.
    const u = q.x * cos(a * 40) + q.y * sin(a * 40)
    const v = q.y * cos(a * 40) - q.x * sin(a * 40)
    const r = max(max(abs(u), abs(v + u * 0.5) * 1.3), abs(u - v * 0.8) * 0.9)
    const solid = smoothstep(big, big - 0.003 * f / scale, r) * step(dice(n.x + 41, n.y + 11), exp(-sq((n.y + 0.5) / f / 0.075)) * 0.95)
    const color = vec3(vec3(0.52, 0.52, 0.44) * sq(smoothstep(-0.15, 0.9, dot(q, sun) / big)) + vec3(1, 0.28, 0.05) * (max(-q.x / big - 0.2, 0) * ember) + vec3(0.006, 0.018, 0.012))
    sum = mix(sum, vec4(color, 1), solid)
    f = f * 2.3
  }
  return sum
}

// The starry sky, for a point of a picture of 832 by 468: in most squares of a net lies one star, mostly a faint one.
const starsOf = (x: number, y: number): vec3 => {
  let sum = vec3(0, 0, 0)
  for (let j = 0; j < 4; j++) {
    const i1 = floor(x / 16 - 0.5) + mod(j, 2), j1 = floor(y / 16 - 0.5) + floor(j / 2)
    const u = x - (i1 + dice(i1 + 5, j1 + 7)) * 16
    const v = y - (j1 + dice(i1 + 25, j1 + 37)) * 16
    const power = pow(dice(i1 + 60, j1 + 90), 16)
    const light = (0.04 + 0.3 * sq(dice(i1 + 80, j1 + 11)) + 1.6 * power) * step(0.35, dice(i1 + 110, j1 + 71))
    sum = vec3(sum + mix(vec3(0.6, 0.76, 1), vec3(1, 0.78, 0.56), smoothstep(0.55, 1, dice(i1 + 140, j1 + 23))) * (light * (exp((u * u + v * v) * (1.8 * power - 3.2)) * 1.4 + exp(-min(abs(u), abs(v)) * 3 - (abs(u) + abs(v)) * 0.6) * power * 0.4)))
  }
  return sum
}

// Two by three pictures: five of gas, and the last one of stars.
const gasses = buffer({ size: [1664, 1404], once: true }, p => {
  const at = vec2(p.uv.x * 2, p.uv.y * 3), k = floor(at.x) + 2 * floor(at.y)
  if (k > 4.5) return kept(vec4(starsOf(fract(at.x) * 832, fract(at.y) * 468), 1), 1, p.pixel.y, p.pixel.x)
  const x = (fract(at.x) - 0.5) * 1.7778, y = fract(at.y) - 0.5
  const gas = gasOf(k, x, y, fract(52.9829 * fract(p.pixel.x * 0.06711 + p.pixel.y * 0.00584)))
  const stones = k == 1 ? rubbleOf(x, y) : vec4(0, 0, 0, 0)
  return kept(vec4(gas.rgb * (1 - stones.w * gas.w) + stones.rgb * gas.w, gas.w * (1 - stones.w)), 1, p.pixel.y, p.pixel.x)
})

// The ringed giant, in its own radii. The sun stands behind it, up on the right. rgb light, a how much it covers.
const giantOf = (x: number, y: number): vec4 => {
  const sun = vec3(0.62, 0.578, -0.53), up = vec3(-0.3676, 0.8782, 0.3063), r = length(vec2(x, y))
  // The rings: bands, gaps, fine threads, and the shadow of the globe on them.
  const z = -(x * up.x + y * up.y) / up.z, at = vec3(x, y, z), rho = length(at), t = (rho - 1.24) / 1.12
  let ring = 0
  let ringLight = vec3(0, 0, 0)
  if (t > 0 && t < 1) {
    const around = atan(y, x) / TAU, wide = cloud(t * 0.9 + 0.2, 0.37, 1).x
    const mid1 = cloud(t * 3.1, 0.11 + 0.01 * around, 2).x
    const fine = cloud(t * 9.7, 0.71 + 0.015 * around, 3)
    const thread = clamp(0.5 + (mid1 - 0.5) * 1.6 + (fine.x - 0.5) * 1.5, 0, 1)
    const inner = smoothstep(0, 0.05, t) * smoothstep(0.3, 0.2, t) * 0.24
    const main = smoothstep(0.2, 0.31, t) * smoothstep(0.655, 0.64, t)
    const outer = smoothstep(0.705, 0.715, t) * smoothstep(0.93, 0.925, t) * (1 - 0.92 * smoothstep(0.007, 0.004, abs(t - 0.868)))
    ring = clamp(inner * (0.3 + thread) + main * (0.4 + 0.65 * thread) + outer * (0.25 + 0.55 * thread), 0, 1)
    const along = dot(at, sun)
    const shade = along < 0 ? smoothstep(0.95, 1.1, length(vec3(at - sun * along))) : 1
    const facing = 0.5 + 0.5 * (at.x * 0.731 + at.y * 0.682) / max(rho, 0.1)
    const ice = vec3(mix(vec3(0.5, 0.66, 1), vec3(1, 0.8, 0.56), clamp((wide - 0.3) * 2 * main + 0.3 * inner + 0.15, 0, 1)))
    ringLight = vec3(ice * (ring * (0.25 + 1.1 * thread) * (0.6 + 0.9 * wide) * (0.02 + shade * (0.13 + 1.1 * facing * facing * facing))))
  }
  let face = vec3(0, 0, 0)
  let disc = 0
  if (r < 1) {
    disc = 1
    const n = vec3(x, y, sqrt(1 - r * r)), day = dot(n, sun), lat = dot(n, up)
    const lon = atan(dot(n, vec3(0.9225, 0.386, 0)), dot(n, vec3(0.1182, -0.2826, 0.952))) / TAU
    // Belts, stirred by slow and by quick eddies.
    const w1 = cloud(lon * 2.2 + 0.3, lat * 1.1 + 0.2, 4)
    const w2 = cloud(lon * 5 + w1.x * 0.5, lat * 3.7 + w1.y * 0.12, 6)
    const lat1 = lat + (w1.x - 0.5) * 0.05 + (w2.x - 0.5) * 0.03
    const belt = cloud(0.23, lat1 * 0.95 + 0.4, 9).x
    const belt2 = cloud(0.61 + lon * 0.35, lat1 * 2.9 + 0.13, 12).x
    const wisps = cloud(lon * 6 + (w2.x - 0.5) * 0.7, lat1 * 8 + 0.2, 15).x
    const tone = clamp(0.5 + (belt - 0.5) * 1.9 + (belt2 - 0.5) * 1.3 + (wisps - 0.5) * 0.5, 0, 1)
    const warm = clamp(0.5 + (belt2 - 0.5) * 2 + (w1.x - 0.5) * 1.1, 0, 1)
    const paint = vec3(mix(mix(vec3(0.2, 0.13, 0.12), vec3(0.52, 0.24, 0.11), warm), mix(vec3(0.62, 0.7, 0.86), vec3(1, 0.85, 0.63), warm), tone))
    // The shadow of the rings.
    const k = -lat / dot(sun, up)
    const q = (length(vec3(n + sun * k)) - 1.24) / 1.12
    const cut = k > 0 && q > 0 && q < 1 ? 1 - 0.85 * smoothstep(0.1, 0.3, q) * (1 - 0.8 * smoothstep(0.02, 0.008, abs(q - 0.68))) * smoothstep(0.96, 0.92, q) * (0.55 + 0.75 * cloud(q * 0.9 + 0.2, 0.37, 1).x) : 1
    const dusk = vec3(mix(vec3(1, 0.36, 0.13), vec3(1, 0.97, 0.92), smoothstep(0, 0.3, day)))
    const rim = sq(1 - n.z) * (1 - n.z)
    face = vec3(paint * dusk * (smoothstep(-0.03, 0.62, day) * 1.05 * cut) + vec3(0.12, 0.42, 1) * (smoothstep(-0.25, 0.15, day) * rim * 0.55) + paint * vec3(0.05, 0.16, 0.34) * (0.055 + 0.16 * rim + 0.14 * smoothstep(0.25, -0.5, lat) * smoothstep(-0.95, -0.4, lat)))
    // A small moon before it.
    const mx = (x - 0.59) / 0.05, my = (y - 0.75) / 0.05, far = length(vec2(mx, my))
    const lit = max(mx * 0.62 + my * 0.578 - 0.2 * sqrt(max(1 - far * far, 0)) + 0.3, 0)
    face = vec3(mix(face, vec3(0.9, 0.7, 0.46) * (lit * 0.9 * (0.6 + 0.8 * cloud(x * 3.1, y * 3.1, 18).x) + 0.012), smoothstep(1.04, 0.96, far)))
  }
  // Air around it.
  const lift = max(r - 1, 0)
  const lit = smoothstep(-0.15, 1, clamp((x * 0.731 + y * 0.682) / max(r, 0.01), -1, 1))
  const air = vec3((vec3(0.1, 0.36, 1) * (exp(-lift * 14) * 0.4 * lit * lit + 0.05 * exp(-lift * 40)) + vec3(0.72, 0.87, 1) * (lit * lit * 0.8 * exp(-lift * 70))) * (1 - disc))
  const front = z < 0 && r < 1 ? 0 : 1
  return vec4(vec3((face + air) * (1 - ring * front * 0.9) + ringLight * front), max(disc, ring * front * 0.9))
}

// The sun looks over the edge of the giant, with fine rays.
const flareOf = (x: number, y: number): number => {
  const ox = x - 0.734, oy = y - 0.685, near = length(vec2(ox, oy))
  const rays = (exp(-abs(ox * 0.94 + oy * 0.34) * 240) + exp(-abs(oy * 0.94 - ox * 0.34) * 240)) * exp(-near * 7)
  return exp(-near * near * 1900) * 5 + 0.045 / (near * near * 90 + 0.12) + exp(-near * 4) * 0.12 + exp(-near * 1.5) * 0.035 + rays * 0.9
}

// Soft spots strewn by chance, some large and most of them tiny.
const strewn = (u: number, v: number): number => {
  let sum = 0
  for (let j = 0; j < 4; j++) {
    const i1 = floor(u - 0.5) + mod(j, 2), j1 = floor(v - 0.5) + floor(j / 2)
    const big = sq(sq(dice(i1 + 9, j1 + 31)))
    const d = length(vec2(u - i1 - dice(i1, j1 + 7), v - j1 - dice(i1 + 40, j1)))
    sum += exp(-sq(d / (0.07 + 0.22 * big))) * (0.25 + 0.75 * big)
  }
  return sum
}

// A small galaxy: a warm heart in a disc with two faint arms. small is how much smaller it is, warm the colour of its disc.
const companion = (x: number, y: number, small: number, turn: number, flat: number, warm: number): vec3 => {
  const u = (x * cos(turn) + y * sin(turn)) * small
  const v = (y * cos(turn) - x * sin(turn)) * small / flat
  const r = length(vec2(u, v)) + 0.0001
  const disc = exp(-r * 2.6) * (0.65 + 0.35 * cos(atan(v, u) * 2 + log(r) * 4)) * smoothstep(1.5, 0.4, r)
  return vec3(vec3(1, 0.75, 0.5) * (exp(-r * 6.5) + exp(-r * r * 90) * 1.2) + mix(vec3(0.42, 0.34, 1), vec3(1, 0.66, 0.44), warm) * (disc * 0.4))
}

// A great spiral, seen at a slant. In turns and in the logarithm of the radius its arms are straight lines.
const spiralOf = (x: number, y: number): vec4 => {
  const u = x * 0.92 + y * 0.392, v = (y * 0.92 - x * 0.392) / 0.52, r = length(vec2(u, v)) + 0.0001
  const long = log(r), round = atan(v, u) / TAU, s = round + long * 0.3, w1 = cloud(s, long * 0.23 + 0.1, 3)
  // Feathers of dust lean outwards from the arms.
  const w3 = cloud((round + long * 0.75) * 4, long * 1.1 + 0.2, 9)
  const w4 = cloud(u * 1.7 + 0.3 + w1.x * 0.2, v * 1.7, 12)
  const w5 = cloud(u * 5.3 + 0.3 + w4.x * 0.3, v * 5.3 + w4.y * 0.2, 15)
  const phase = (s + (w1.x - 0.5) * 0.24 + (w4.x - 0.5) * 0.09 + (w3.x - 0.5) * 0.04) * TAU * 2
  const arm = 0.5 + 0.5 * cos(phase), main1 = sq(arm) * arm
  const spur = sq(0.5 + 0.5 * cos(phase * 2 + 2.6 + (w3.x - 0.5) * 6))
  const edge = smoothstep(1.2, 0.5, r)
  const rough = clamp(0.5 + (w3.x - 0.5) * 1.3 + (w4.x - 0.5) * 1.2 + (w5.x - 0.5) * 1.1, 0, 1.4)
  const old = vec3(vec3(1, 0.5, 0.38) * (exp(-r * 5) * 0.75) + vec3(0.5, 0.2, 0.5) * (exp(-r * 2) * 0.09 * edge * (0.4 + arm)))
  const young = (main1 * 1.15 + spur * 0.2) * exp(-r * 1.1) * edge * smoothstep(0.05, 0.28, r) * rough * rough
  const knots = strewn(u * 17, v * 17) * smoothstep(0.35, 0.95, arm) * edge * smoothstep(0.1, 0.26, r) * smoothstep(0.4, 0.62, w4.x * 0.6 + w3.x * 0.4)
  // Dust: a sharp lane on the inner side of each arm, feathers, and a net of fine threads.
  const lane = sq(sq(0.5 + 0.5 * cos(phase + 1.05))) * 1.6
  const net = smoothstep(0.42, 0.9, w3.y * 0.5 + w4.y * 0.38 + w5.y * 0.2)
  const dust = (lane * (0.4 + 1.2 * net) + net * (0.25 + 0.75 * arm)) * edge * smoothstep(0.02, 0.16, r) * (0.55 + 0.9 * exp(-r * 1.4))
  const core = length(vec2(u, v * 0.7))
  const heart = vec3(vec3(1, 0.72, 0.42) * (exp(-core * 13) * 1.9 + exp(-core * 5.5) * 0.3) + vec3(1, 0.93, 0.8) * (exp(-core * core * 1100) * 2.2))
  const veil1 = vec3(exp(vec3(-0.85, -1.4, -1.5) * (dust * 1.75)))
  const light = vec3((old + vec3(0.42, 0.34, 1) * (young * 1.05) + heart * 0.75) * veil1 + heart * 0.25 + vec3(1, 0.15, 0.36) * (knots * 0.55) + vec3(1, 0.6, 0.75) * (knots * knots * 0.5))
  // Two companions: a warm one where the lower arm ends, and a violet one across from it.
  const few = vec3(companion(x - 0.478, y + 0.36, 7, 0.9, 0.62, 0.8) + companion(x + 0.664, y - 0.27, 11, -0.5, 0.45, 0))
  return vec4(vec3(light + few * veil1 + vec3(0.3, 0.1, 0.42) * (exp(-r * 2.4) * 0.09 * edge)), 0)
}

// The giant, and the gate over it.
const giants = buffer({ size: [960, 1560], once: true }, p => {
  const y = p.uv.y * 1664
  if (y > 704) {
    const v = (y - 704) / 960
    return framed(gateOf((p.uv.x - 0.5) * 3.4, (v - 0.5) * 3.2), p.uv.x, v, p.pixel)
  }
  const v = y / 704
  let sum = vec4(0, 0, 0, 0)
  for (let i = 0; i < 4; i++) {
    sum = vec4(sum + giantOf((p.uv.x + (mod(i, 2) - 0.5) / 2048) * 3.8 - 2.45, (v + (floor(i / 2) - 0.5) / 1408) * 2.6125 - 1.46) * 0.25)
  }
  return framed(vec4(vec3(sum.rgb + vec3(1, 0.9, 0.76) * flareOf(p.uv.x * 3.8 - 2.45, v * 2.6125 - 1.46)), sum.w), p.uv.x, v, p.pixel)
})

// A moon that broke open. rock: middle, cosine and sine of the turn of the piece nearest to this pixel; piece: how large and how near it
// is.
const crustAt = (x: number, y: number, z: number, rock: vec4, piece: vec2): number => {
  const n = cloud(x * 0.62 + 0.2, y * 0.62 + 0.4, z * 1.6 + 40)
  // The bite: jagged, deeper in the middle.
  const jag = (n.x - 0.5) * 0.9 + (n.y - 0.5) * 0.35
  const shell = max(length(vec3(x, y, z)) - 1, z * 0.43 - x * 0.8 - y * 0.42 - 0.22 - jag)
  const px = x - rock.x, py = y - rock.y, pz = z - piece.y, u = px * rock.z + py * rock.w
  const v = py * rock.z - px * rock.w
  const part = max(max(abs(u * 0.9 + pz * 0.4) - piece.x, abs(v + pz * 0.5 - u * 0.2) - piece.x * 0.6), abs(pz * 0.8 - u * 0.5 + v * 0.3) - piece.x * 0.75)
  // The hollow around the heart is cut out of the shell alone.
  return min(max(shell, 0.64 + jag * 0.3 - length(vec3(x + 0.42, y + 0.22, z - 0.36))), part) - (n.x - 0.5) * 0.05
}

const heartAt = (x: number, y: number, z: number): number => length(vec3(x + 0.12, y + 0.08, z - 0.05)) - 0.6

// The height of old ground: craters of three sizes, and rubble.
const ground = (u: number, v: number): number => {
  const t = cloud(u * 0.9 + 0.3, v * 0.9 + 0.1, 52)
  let high = (t.x - 0.5) * 0.1 + (cloud(u * 3.7, v * 3.7, 55).x - 0.5) * 0.035
  let f = 1.7
  for (let k = 0; k < 3; k++) {
    for (let j = 0; j < 4; j++) {
      const i1 = floor(u * f - 0.5) + mod(j, 2), j1 = floor(v * f - 0.5) + floor(j / 2)
      const wide = 0.12 + 0.3 * sq(dice(i1 + k * 17, j1 + 5))
      const d = length(vec2(u * f - i1 - 0.2 - 0.6 * dice(i1, j1 + k * 13), v * f - j1 - 0.2 - 0.6 * dice(i1 + 40, j1 + k * 13))) / wide
      high += wide / f * (0.3 * exp(-sq((d - 1) * 3.4)) - 0.42 * smoothstep(1.05, 0.3, d))
    }
    f = f * 2.3
  }
  return high
}

// Cracks: how near the border between two of many cells is.
const crackAt = (u: number, v: number): number => {
  const i0 = floor(u), j0 = floor(v)
  let one = 9
  let two = 9
  for (let j = -1; j < 2; j++) {
    for (let i = -1; i < 2; i++) {
      const d = length(vec2(i0 + i + dice(i0 + i, j0 + j) - u, j0 + j + dice(i0 + i + 57, j0 + j) - v))
      two = min(two, max(one, d))
      one = min(one, d)
    }
  }
  return two - one
}

const moonOf = (x: number, y: number): vec4 => {
  const sun = vec3(0.8, 0.58, 0.14)
  // The loose piece before this pixel: the march needs to look at this one only.
  let rock = vec4(9, 9, 1, 0)
  let piece = vec2(0.01, 0)
  let gap1 = 9
  for (let i = 0; i < 9; i++) {
    const a = dice(i, 3) * 1.8 + 2.7, far = 0.98 + 0.55 * dice(i, 11), big = 0.07 + 0.17 * sq(dice(i, 19))
    const cx = cos(a) * far, cy = sin(a) * far * 0.85 + 0.1, d = length(vec2(x - cx, y - cy)) - big
    if (d < gap1) {
      gap1 = d
      rock = vec4(cx, cy, cos(dice(i, 23) * TAU), sin(dice(i, 23) * TAU))
      piece = vec2(big, 0.45 - 0.6 * dice(i, 7))
    }
  }
  let z = 1.35
  let near = 9
  let best = 0
  let own = 9
  for (let i = 0; i < 48; i++) {
    const crust = crustAt(x, y, z, rock, piece), d = min(crust, heartAt(x, y, z))
    if (d < near) {
      near = d
      best = z
      own = crust
    }
    if (d < 0.002 || z < -1.1) break
    z -= max(d * 0.7, 0.005)
  }
  // The glow of the heart, seen through thin dust.
  const gap = length(vec2(x + 0.35, y + 0.18))
  const haze = vec3(vec3(1, 0.24, 0.04) * (0.016 / (0.08 + gap * gap) * smoothstep(1.2, 0.2, gap)))
  const cover = smoothstep(0.009, 0.001, near)
  if (cover <= 0) return vec4(haze, 0)
  if (heartAt(x, y, best) < own) {
    // Lava: a net of white-hot cracks between dark plates that swim on it.
    const n = normalize(vec3(x + 0.12, y + 0.08, best - 0.05))
    const c1 = cloud(x * 0.85 + 0.1, y * 0.85 + 0.6, 90)
    const c2 = cloud(x * 2.3 + c1.x * 0.35, y * 2.3 + c1.y * 0.1, 93)
    const vein = smoothstep(0.45, 1, c1.y * 0.68 + c2.y * 0.42)
    const deep = length(vec2(x + 0.3, y + 0.14))
    const heat = clamp(vein * 1.05 + 0.25 * c2.x - 0.06, 0, 1) * (0.3 + 0.7 * n.z) * (1.15 - deep)
    const lava = vec3(vec3(1, 0.13, 0.015) * (heat * 1.1) + vec3(1, 0.5, 0.12) * (heat * heat * 1.2) + vec3(1, 0.8, 0.5) * (sq(heat * heat) * 1.1))
    return vec4(vec3((lava + vec3(0.05, 0.006, 0.001)) * cover + haze), cover)
  }
  let n = vec3(0, 0, 0)
  for (let i = 0; i < 4; i++) {
    const e = corner4(i)
    n = vec3(n + e * crustAt(x + e.x * 0.008, y + e.y * 0.008, best + e.z * 0.008, rock, piece))
  }
  n = normalize(n)
  const p = vec3(x, y, best), r = length(p)
  const old = smoothstep(0.93, 0.985, r) * smoothstep(1.12, 1.04, r)
  // Laid flat, so that craters near the rim are seen from the side.
  const lay = 1.3 / (1 + max(best, -0.3)), u = x * lay, v = y * lay, h0 = ground(u, v)
  const rough = cloud(x * 2.3, y * 2.3, best * 3 + 30)
  const rx = cloud(x * 2.3 + 0.012, y * 2.3, best * 3 + 30).x - rough.x
  const ry = cloud(x * 2.3, y * 2.3 + 0.012, best * 3 + 30).x - rough.x
  n = normalize(vec3(n - vec3(ground(u + 0.006, v) - h0, ground(u, v + 0.006) - h0, 0) * (92 * old) - vec3(rx, ry, 0) * (6 * (1 - old))))
  // Shade: towards the sun, and in hollows.
  let open = 1
  for (let i = 1; i < 6; i++) {
    const t = i * i * 0.016
    open = min(open, 0.5 + 0.5 * crustAt(x + sun.x * t, y + sun.y * t, best + sun.z * t, rock, piece) / (t * 0.3))
  }
  const key = max(dot(n, sun), 0) * smoothstep(0.1, 1, clamp(open, 0, 1))
  const room = 0.35 + 0.65 * clamp(open, 0, 1)
  const tone = cloud(u * 0.7 + 0.35, v * 0.7 + 0.15, 60)
  const stone = vec3(mix(vec3(0.075, 0.08, 0.075), vec3(0.26, 0.26, 0.225), smoothstep(0.3, 0.75, tone.x * 0.75 + rough.x * 0.25)))
  // The light of the heart on the broken sides.
  const to = vec3(vec3(-0.15, -0.1, 0.12) - p), way = length(to)
  const ember = max(dot(n, vec3(to / way)) + 0.2, 0) * 0.1 / (0.08 + way * way) * (1 - 0.8 * old)
  // Cracks that glow, more of them near the bite.
  const s = best * 0.43 - x * 0.8 - y * 0.42, bx = u + (rough.x - 0.5) * 0.3, by = v + (tone.x - 0.5) * 0.4
  const c1 = crackAt(bx * 2.6 + 4, by * 2.6 + 9)
  const some = smoothstep(0.42, 0.62, tone.x * 0.6 + rough.x * 0.4)
  const crack = (exp(-c1 * 32) + exp(-c1 * 7) * 0.12) * smoothstep(-0.7, 0.15, s) * (0.25 + 0.75 * some)
  const fire = vec3(vec3(1, 0.2, 0.025) * (crack * 1.2) + vec3(1, 0.6, 0.2) * (crack * crack * 0.8))
  const color = vec3(stone * (vec3(1, 0.98, 0.88) * (key * 1.35) + vec3(0.02, 0.09, 0.06) * (room * (0.8 + 0.5 * n.x - 0.2 * n.y))) + vec3(1, 0.27, 0.05) * (ember * 1.5 * room * (0.3 + rough.x)) + fire * (0.3 + 0.7 * room))
  return vec4(vec3(color * cover + haze), cover)
}

const box2 = (x: number, y: number, a: number, b: number): number => {
  const u = abs(x) - a, v = abs(y) - b
  return length(vec2(max(u, 0), max(v, 0))) + min(max(u, v), 0)
}

// A gate as large as a moon, in its own frame: round is the angle in turns, r the radius, w along its axis.
const gateAt = (x: number, y: number, w: number): number => {
  const r = length(vec2(x, y)), round = atan(y, x) / TAU, s = round * 60
  const f = (fract(s) - 0.5) / 60 * TAU * r, k = floor(s)
  // The hull: two rims and a deep channel between them, cut into plates.
  let near = box2(r - 1, w, 0.085, 0.1) + 0.006 * smoothstep(0.012, 0.004, 0.0525 * r - abs(f))
  near = max(near, -box2(r - 1.02, w - 0.1, 0.034, 0.03))
  near = min(near, box2(r - 0.925, w, 0.03, 0.135))
  near = min(near, box2(r - 1.075, w, 0.022, 0.12))
  // Blocks of machines on it.
  const tall = 0.02 + 0.03 * dice(k, 3)
  near = min(near, max(box2(r - 1, w, 0.05, 0.1 + tall), abs(f) - 0.02 - 0.02 * dice(k, 5)))
  // Twelve arms hold a thin outer ring.
  const g = (fract(round * 12) - 0.5) / 12 * TAU * r
  const big = step(mod(floor(round * 12), 3), 0.5)
  near = min(near, max(box2(r - 1.17, w, 0.12 + 0.12 * big, 0.022), abs(g) - 0.018 - 0.014 * big))
  near = min(near, box2(r - 1.27, w, 0.012, 0.02))
  return min(near, max(box2(r - 1.42, w, 0.06, 0.05), abs(g) - 0.05 + 2 * (1 - big)))
}

const gateOf = (x: number, y: number): vec4 => {
  // Its axis leans to the left and up. o and go: the screen, and the way into it, seen from the gate.
  const o = vec3(vec3(0.86, 0.102, -0.5) * x + vec3(0, 0.98, 0.2) * y)
  const go = vec3(-0.51, 0.172, -0.843)
  // The star, far behind the middle.
  const star = vec3(go * 1.1), far = length(vec2(x, y))
  let t = -1.1
  let near = 9
  let best = 0
  for (let i = 0; i < 48; i++) {
    const q = vec3(o + go * t), d = gateAt(q.x, q.y, q.z)
    if (d < near) {
      near = d
      best = t
    }
    if (d < 0.0015 || t > 1.1) break
    t += max(d * 0.8, 0.004)
  }
  // Its light, cut into rays by the ring.
  const a = atan(y, x) / TAU
  const beam = cloud(a * 1.0, 0.3, 7).x * 0.6 + cloud(a * 3.0, 0.6, 9).x * 0.4
  const rays = smoothstep(0.35, 0.72, beam), past = smoothstep(0.8, 1.05, far)
  const glow = exp(-far * far * 700) * 6 + 0.012 / (far * far + 0.006) + exp(-far * 3.4) * 0.24 + exp(-far * 1.5) * 0.09 * mix(1, rays * 1.3, past) + exp(-far * 5) * 0.4 * rays
  const light = vec3(vec3(1, 0.62, 0.26) * glow * smoothstep(1.85, 0.9, far) + vec3(1, 0.9, 0.7) * (exp(-far * far * 700) * 3 + exp(-abs(y) * 160 - abs(x) * 4.5) * 0.5 + exp(-abs(x) * 160 - abs(y) * 6) * 0.35))
  const cover = smoothstep(0.006, 0.0005, near)
  if (cover <= 0) return vec4(light, 0)
  const q = vec3(o + go * best)
  let n = vec3(0, 0, 0)
  for (let i = 0; i < 4; i++) {
    const e = corner4(i), p = vec3(q + e * 0.003)
    n = vec3(n + e * gateAt(p.x, p.y, p.z))
  }
  n = normalize(n)
  let hole = 0
  for (let i = 1; i < 5; i++) {
    hole += max(i * 0.018 - gateAt(q.x + n.x * i * 0.018, q.y + n.y * i * 0.018, q.z + n.z * i * 0.018), 0) / i
  }
  const room = clamp(1 - hole * 16, 0, 1), to = vec3(star - q), way = length(to)
  const key = max(dot(n, vec3(to / way)), 0) / (0.35 + way * way)
  // A pale light from the upper right, and teal from the gas in front.
  const sky = max(dot(n, vec3(0.8, 0.58, 0.17)), 0)
  const r = length(q.xy), round = atan(q.y, q.x) / TAU, side = step(0.7, abs(n.z))
  const plate = 0.5 + 0.9 * dice(floor(round * 180) + 200, floor(r * 40) + floor(q.z * 25) * 7 + 60)
  // Rows of windows, whole decks of them dark.
  const s = round * 420, row = (side > 0.5 ? r : q.z + 2) * 70
  const deck = dice(floor(row) + 100, floor(s / 14) + 400)
  const lamp = step(0.62, deck) * step(0.3, dice(floor(s) + 400, floor(row) + 100)) * smoothstep(0.34, 0.2, abs(fract(s) - 0.5)) * smoothstep(0.2, 0.08, abs(fract(row) - 0.5)) * step(0.5, max(side, step(0.7, dot(n.xy, q.xy) / r)))
  const seam = 1 - 0.6 * max(smoothstep(0.06, 0.02, abs(fract(round * 180) - 0.5)), smoothstep(0.1, 0.04, abs(fract(row * 0.5) - 0.5)))
  const metal = vec3(vec3(0.055, 0.055, 0.06) * (plate * seam))
  const color = vec3(metal * (vec3(1, 0.6, 0.26) * (key * 26) + vec3(0.16, 0.5, 0.56) * (sky * 1.5 + 0.2)) * room + vec3(1, 0.78, 0.45) * (lamp * (0.2 + 6 * sq(max(deck - 0.62, 0)))))
  // Air before it: the glow of the star lies over the near parts too.
  return vec4(vec3(color * cover + light * (1 - cover * 0.8)), cover)
}

// The broken moon, and the spiral over it.
const relics = buffer({ size: [960, 1395], once: true }, p => {
  const y = p.uv.y * 1488
  if (y > 848) {
    const v = (y - 848) / 640
    return framed(spiralOf((p.uv.x - 0.5) * 2.3, (v - 0.5) * 1.4375), p.uv.x, v, p.pixel)
  }
  const v = y / 848
  return framed(moonOf(p.uv.x * 2.7 - 1.55, v * 2.24 - 1.12), p.uv.x, v, p.pixel)
})

const box3 = (x: number, y: number, z: number, a: number, b: number, c: number): number => {
  const u = abs(x) - a, v = abs(y) - b, w = abs(z) - c
  return length(vec3(max(u, 0), max(v, 0), max(w, 0))) + min(max(u, max(v, w)), 0)
}

// What is left of a battleship: x along it, bow to the left, y up, z across. Its back is broken at x = -0.3.
const wreckAt = (x: number, y0: number, z: number): number => {
  const y = y0 + min(x + 0.3, 0) * 0.22 + 0.035 * step(x, -0.3)
  // The hull: how far up and across it goes at x.
  const along = clamp(x / 1.75, -1, 1)
  const full = sqrt(max(1 - along * along * (x < 0 ? 1 : 0.4), 0.0001))
  const b = 0.19 * full, a = 0.15 * full, h = y + 0.02
  const skin = (length(vec2(h / b, z / a)) - 1) * a * 0.8
  // Ribs, many of them broken off.
  const f = (fract(x / 0.08) - 0.5) * 0.08
  let near = max(max(abs(skin) - 0.014, abs(f) - 0.008), h - b * (1.5 * dice(floor(x / 0.08) + 100, 7) - 0.2))
  // Beams along the hull, and its keel.
  near = min(near, max(min(length(vec2(abs(h) - b * 0.52, abs(z) - a * 0.85)), length(vec2(h + b * 0.02, abs(z) - a))) - 0.007, 0.15 - dice(floor(x / 0.37) + 50, 3)))
  near = min(near, box2(h + b * 0.96, z, 0.02, 0.03))
  // Plates still hang on: all of the bow and the stern, fewer in the middle and higher up.
  const torn = 0.5 * h / b - 0.55 * smoothstep(0.5, 1.4, abs(x + 0.1)) - (cloud(x * 0.7 + 0.2, y * 1.1 + 0.3, z * 3 + 60).x - 0.5) * 2.6 + 0.18
  near = max(min(near, max(abs(skin + 0.004) - 0.005, torn * 0.08)), abs(x) - 1.72)
  // The tower, a mast, a turret with two guns, the engines.
  const deck = y - b * 0.8
  near = min(near, box3(x - 0.42, deck - 0.03, z, 0.26, 0.05, 0.08))
  near = min(near, box3(x - 0.45, deck - 0.12, z, 0.15, 0.06, 0.06))
  near = min(near, box3(x - 0.5, deck - 0.22, z, 0.07, 0.07, 0.045))
  near = min(near, box3(x - 0.53, deck - 0.38, z, 0.005, 0.13, 0.005))
  const t = x - (x < -0.5 ? -0.8 : x < 0.5 ? -0.04 : 1.02)
  const up = y - (abs(x) < 0.5 ? 0.185 : 0.165)
  near = min(near, box3(t, up, z, 0.075, 0.032, 0.06))
  near = min(near, max(length(vec2(up - 0.006 + (x < -0.5 ? 0.4 : 0.1) * (t + 0.05), abs(z) - 0.025)) - 0.008, abs(t + 0.17) - 0.15))
  const pipe = length(vec2(abs(y + 0.03) - 0.075, abs(z) - 0.07))
  return min(near, max(max(pipe - 0.06, abs(x - 1.76) - 0.08), 0.045 - pipe + 0.2 * step(x, 1.78)))
}

const wreckOf = (x: number, y: number): vec4 => {
  // The sun behind it.
  const r = length(vec2(x, y)), disc = smoothstep(1.002, 0.996, r), z = sqrt(max(1 - r * r, 0))
  const w = 1.25 / (0.7 + z)
  const n1 = cloud(x * w * 0.7 + 0.4, y * w * 0.7 + 0.2, 70)
  const n2 = cloud(x * w * 2.3 + n1.x * 0.5, y * w * 2.3 + n1.y * 0.3, 73)
  const n3 = cloud(x * w * 6.7, y * w * 6.7 + n2.x * 0.4, 76)
  const spots = smoothstep(0.3, 0.16, n1.x * 0.8 + n2.x * 0.2)
  const heat = clamp(0.36 + (n2.x - 0.5) * 0.75 + (n3.x - 0.5) * 0.6 * z + sq(smoothstep(0.4, 0.85, n2.y * 0.6 + n1.y * 0.45)) * 0.75 - spots * 0.6, 0, 1.4) * (0.25 + 0.75 * z)
  const face = vec3(vec3(0.95, 0.085, 0.02) * (0.08 + heat * 0.56) + vec3(1, 0.34, 0.08) * (heat * heat * 0.36))
  // Arches of fire on its rim, and its breath.
  const lift = max(r - 1, 0)
  const sway = (cloud(x * 0.9, y * 0.9, 79).x - 0.5) * 0.16 + (n3.x - 0.5) * 0.012
  let arch = 0
  for (let i = 0; i < 8; i++) {
    const c = (dice(i, 81) * 0.66 - 0.02) * TAU, big = 0.07 + 0.2 * sq(dice(i, 83))
    const out1 = x * cos(c) + y * sin(c) - 1 + big * 0.1
    const side = (y * cos(c) - x * sin(c)) * (0.9 + 0.9 * dice(i, 87))
    const d = abs(length(vec2(out1 * 0.75, side)) - big + sway * big * 4)
    arch += (exp(-d * 150) + exp(-d * 36) * 0.3) * smoothstep(-0.02, 0.01, r - 1) * (0.45 + 0.8 * n3.x) * (0.5 + 0.5 * dice(i, 89))
  }
  const flames = exp(-lift * (16 + 26 * cloud(atan(y, x) / TAU * 5, 0.3, 82).x)) * 0.32 + exp(-lift * 5) * 0.09 + exp(-lift * 1.9) * 0.03
  const low = smoothstep(-0.95, -0.35, y + 0.35 * (cloud(x * 0.42 + 0.6, y * 0.9, 85).x - 0.5) + 0.2 * (cloud(x * 1.6, y * 3.1, 88).x - 0.5))
  const light = vec3((face * disc + (vec3(1, 0.17, 0.045) * (flames + arch * 0.75) + vec3(1, 0.5, 0.18) * (arch * arch * 0.35)) * (1 - disc)) * low)
  // right, up and in1: the screen, and the way into it, seen from the ship.
  const right = vec3(0.86, 0.09, 0.5), up = vec3(-0.2, 0.965, 0.17), in1 = vec3(0.468, 0.246, -0.849)
  const px = (x + 0.47) / 0.8, py = (y + 0.3 - 0.2 * (x + 0.47)) / 0.8, o = vec3(right * px + up * py)
  let t = -1.5
  let near = 9
  let best = 0
  for (let i = 0; i < 48; i++) {
    const d = wreckAt(o.x + in1.x * t, o.y + in1.y * t, o.z + in1.z * t)
    if (d < near) {
      near = d
      best = t
    }
    if (d < 0.0012 || t > 1.5) break
    t += max(d * 0.9, 0.005)
  }
  const cover = smoothstep(0.0055, 0.0005, near)
  if (cover <= 0) return vec4(light, disc * low)
  const q = vec3(o + in1 * best)
  let m = vec3(0, 0, 0)
  for (let i = 0; i < 4; i++) {
    const e = corner4(i), p = vec3(q + e * 0.003)
    m = vec3(m + e * wreckAt(p.x, p.y, p.z))
  }
  m = normalize(m)
  const n = vec3(dot(m, right), dot(m, up), -dot(m, in1))
  const rim = pow(1 - clamp(n.z, 0, 1), 3), silver = max(dot(n, vec3(-0.6, 0.7, 0.4)), 0)
  // A few decks still have light.
  const row = floor(q.y * 50) + 100
  const lamp = step(0.76, dice(row, floor(q.x * 5) + 40)) * step(0.45, dice(floor(q.x * 70) + 300, row)) * smoothstep(0.36, 0.12, length(vec2(fract(q.x * 70) - 0.5, fract(q.y * 50) - 0.5)))
  const color = vec3(vec3(0.026, 0.028, 0.032) * (0.12 + silver * 1.5) + vec3(1, 0.2, 0.06) * (rim * 0.3 * smoothstep(1.5, 0.6, r)) + vec3(1, 0.8, 0.55) * (lamp * 0.9))
  return vec4(vec3(mix(light, color, cover)), max(cover, disc * low))
}

const wrecks = buffer({ size: [1024, 845], once: true }, p => framed(wreckOf(p.uv.x * 3.15 - 2, p.uv.y * 2.6 - 1.25), p.uv.x, p.uv.y, p.pixel))

// How far q is from an egg, about; one is one over its size.
const egg = (q: vec3, one: vec3): number => {
  const a = vec3(q * one), far = length(a)
  return far * (far - 1) / max(length(vec3(a * one)), 0.0001)
}

// Models: x to the right, y ahead, z up, about as big as 1.
const dartAt = (q: vec3): number => {
  // Two slopes of a roof on each side, and a spine.
  const p = vec3(abs(q.x), q.y, abs(q.z))
  const wing = max(dot(p, vec3(0.48265, 0.13045, 0.866025)) - 0.13045, dot(p, vec3(-0.504494, -0.360344, 0.784602)) - 0.054064)
  return min(wing, (p.x / 0.1 + abs(q.y - 0.12) / 0.7 + p.z / 0.25 - 1) * 0.092)
}

const wheelAt = (q: vec3): number => {
  const z = abs(q.z), r = length(q.xy)
  const s = mod(atan(q.y, q.x) + r * 1.15, TAU / 3) - TAU / 6
  const p = vec3(r * cos(s), r * sin(s), z)
  const blade = max(max(dot(p, vec3(0.135, 0.4815, 0.866025)) - 0.165, dot(p, vec3(0.063, -0.4455, 0.893029)) - 0.09), r - 1)
  const hoop = max(max(abs(r - 0.55) - 0.05, z - 0.035), abs(r - 0.55) * 0.6 + z * 0.8 - 0.045)
  const hub = max(egg(q, vec3(3.703704, 3.703704, 4.166667)), z - 0.17)
  return min(min(blade, hoop), hub)
}

// It breathes: beat goes from 0 to 1.
const jellyAt = (q: vec3, beat: number): number => {
  const open = 0.5 + 0.5 * cos(beat * TAU), wide = 0.52 + 0.13 * open
  const size1 = vec3(wide, wide, 0.62 - 0.14 * open), a = atan(q.y, q.x), r = length(q.xy)
  const bell = max(max(egg(q, vec3(1 / size1)), -egg(vec3(q + vec3(0, 0, 0.05)), vec3(1 / (size1 - vec3(0.05, 0.05, 0.07))))), -0.13 + 0.04 * cos(a * 8) - q.z)
  // Eight arms, folded into one.
  const n = floor(a / TAU * 8 + 8.5), one = a - (n - 8) * TAU / 8, long = 0.75 + 0.3 * fract(n * 0.618)
  const down = clamp(-q.z, 0, long)
  const sway = sin(down * 6 - beat * TAU + mod(n, 8) * 1.9) * 0.08 * down
  const arm = length(vec3(r * cos(one) - (wide - 0.09) * (1 - 0.35 * down) - sway, r * sin(one) - sway, max(-q.z - long, 0) + max(q.z - 0.05, 0))) - mix(0.032, 0.009, down / long)
  const heart = length(vec3(q.x - sway, q.y, max(-q.z - 0.6, 0) + max(q.z - 0.05, 0))) - mix(0.1, 0.012, clamp(-q.z / 0.6, 0, 1))
  return min(bell, min(arm, heart))
}

// A blade like a moon with two horns.
const hornsAt = (x: number, y: number, z: number): number => {
  return max((length(vec2(x, y + 0.04)) - 0.96) * 0.55 + abs(z) * 0.835, (0.79 - length(vec2(x, y - 0.35))) * 0.5 + abs(z) * 0.866)
}

// Horns armed with plates like scales, a smaller blade on their back, and a spear across them.
const eliteAt = (q: vec3): number => {
  const x = abs(q.x), lift = abs(q.z - 0.09), r = length(vec2(x, q.y - 0.12))
  const slit = abs(fract((atan(q.y - 0.12, x) + r * 0.9) * 2.4) - 0.5) / 2.4 * r - 0.019
  const small = max((length(vec2(x, q.y - 0.02)) - 0.58) * 0.5 + lift * 0.866, (0.44 - length(vec2(x, q.y - 0.25))) * 0.5 + lift * 0.866)
  const spear = (x / 0.14 + abs(q.y + 0.02) / 0.94 + abs(q.z - 0.03) / 0.21 - 1) * 0.115
  return min(min(max(hornsAt(x, q.y, q.z), -slit), small), spear)
}

// The part of a model that burns: the tail of a dart, the hub of a wheel, the eye of an elite and what glows between its plates.
const emberAt = (q: vec3, kind: number): number => {
  if (kind < 0.5) return egg(vec3(q + vec3(0, 0.33, 0)), vec3(13.333333, 3.703704, 10))
  if (kind < 1.5) return length(q) - 0.215
  return kind < 2.5 ? 9 : min(egg(vec3(q - vec3(0, 0.3, 0.14)), vec3(20, 3.703704, 14.285714)), hornsAt(q.x, q.y, q.z) + 0.02)
}

const modelAt = (q: vec3, kind: number, beat: number): number => {
  if (kind < 0.5) return dartAt(q)
  if (kind < 1.5) return wheelAt(q)
  if (kind < 2.5) return jellyAt(q, beat)
  return eliteAt(q)
}

const solidAt = (q: vec3, kind: number, beat: number): number => min(modelAt(q, kind, beat), emberAt(q, kind))

// From the world into a model that turned by an angle and leans back.
const into = (p: vec3, turned: number, lean: number): vec3 => {
  const c = cos(turned), s = sin(turned), y = p.x * c + p.y * s
  return vec3(p.x * s - p.y * c, y * cos(lean) - p.z * sin(lean), y * sin(lean) + p.z * cos(lean))
}

// An album of small pictures, eight by eight: two rows each of darts, wheels, jellies and elites, from 16 sides or at 16 moments. xy where
// the surface looks to, z above a half for sharp edges, 1 where it burns, below a half for hollows, w above a half how much is covered,
// below it a haze around the foe. xyz are weighed with w: 0.5 is nothing.
const album = buffer({ size: [1408, 1136], once: true, filter: 'mipmap' }, p => {
  const row = floor(p.uv.y * 4)
  const n = floor(p.uv.x * 8) + 8 * mod(floor(p.uv.y * 8), 2)
  const kind = row > 2.5 ? 5 : row, jelly = row > 1.5 && row < 2.5 ? 1 : 0
  const turned = row < 0.5 || row > 2.5 ? (n / 15 - 0.5) * TAU / 2 : row < 1.5 ? n / 16 * TAU / 3 : TAU / 4
  const right = into(vec3(1, 0, 0), turned, jelly * 0.45)
  const up = into(vec3(0, C, S), turned, jelly * 0.45)
  const w = into(vec3(0, S, -C), turned, jelly * 0.45)
  const o = vec3(right * ((fract(p.uv.x * 8) * 2 - 1) * 1.06) + up * ((fract(p.uv.y * 8) - 0.5) * 1.71045 - jelly * 0.2169) - w * 2.4)
  const beat = n / 16
  let t = 1.1
  let near = 9
  let best = 1.1
  for (let i = 0; i < 36; i++) {
    const gap = solidAt(vec3(o + w * t), kind, beat)
    if (gap < near) {
      near = gap
      best = t
    }
    if (gap < 0.001 || t > 3.7) break
    t += gap * 0.85
  }
  const q = vec3(o + w * best)
  let m = vec3(0, 0, 0)
  let bent = near * -4
  for (let i = 0; i < 8; i++) {
    const o1 = corner4(mod(i, 4))
    const d = solidAt(vec3(q + o1 * (i < 3.5 ? 0.004 : 0.015)), kind, beat)
    m = vec3(m + o1 * (i < 3.5 ? d : 0))
    bent += i < 3.5 ? 0 : d
  }
  m = normalize(m)
  let shade = 0
  let deep = 0
  for (let i = 1; i < 6; i++) {
    deep = solidAt(vec3(q + (i < 4.5 ? vec3(m * (i * 0.05)) : vec3(w * 0.12))), kind, beat)
    shade += i < 4.5 ? max(i * 0.05 + near - deep, 0) / i : 0
  }
  // Edges burn along the outline, where the foe is thin behind them, and only smoulder inside it.
  let edge = 0.8 * smoothstep(0.35, 1.05, bent * 67) * mix(0.25, 1, smoothstep(-0.03, 0.01, deep))
  if (jelly > 0.5) {
    // Fine ribs on the bell, lamps along its hem, arms that glow less and less.
    const round = atan(q.y, q.x), wide = length(q.xy), rib = abs(cos(round * 8)) * wide
    const lamp = length(vec2((fract(round / TAU * 24) - 0.5) * wide * 0.26, q.z + 0.06))
    edge = q.z > -0.11 ? max(0.22 * smoothstep(0.14, 0.02, rib) * smoothstep(0.1, 0.4, wide), smoothstep(0.034, 0.012, lamp)) : 0.7 * smoothstep(-1.05, -0.1, q.z)
    shade = 0
  }
  edge = max(edge, smoothstep(0.012, 0, emberAt(q, kind)))
  const on = smoothstep(0.015, 0, near)
  return vec4(0.5 + 0.5 * on * dot(m, right), 0.5 + 0.5 * on * dot(m, up), 0.5 + 0.5 * on * (edge - clamp(shade * 4, 0, 1)), 0.5 * on + 0.5 * smoothstep(0.15, 0, near))
})

// ---------------------------------------------------------------- the flock

// 320 splinters of light that fly like starlings. They hurt nobody. Row 0: place and speed. Row 1: how hot each one is after a blow.

// What throws a splinter about: shots, deaths, the shockwave. xy the push, z the heat.
const blowOf = (at: vec2): vec3 => {
  const boom = told(5)
  let push = vec3(0, 0, 0)
  for (let k = 0; k < 24; k++) {
    const b = game.at(vec2(k, 1)), off = vec2(at - b.xy), far = length(off)
    if (abs(b.z) + abs(b.w) > 0.1 && far < 0.034) push = vec3(b.zw * 0.22 + off / max(far, 0.001) * 0.3, 0.75)
  }
  for (let k = 0; k < 61; k++) {
    const e = game.at(vec2(k, 5)), off = vec2(at - e.xy), far = length(off)
    if (e.w > 0.5 && e.z <= 0 && far < 0.17) push = vec3(off / max(far, 0.01) * (1.1 - far * 4), 1.1 - far * 2)
  }
  const off = vec2(at - boom.xy), far = length(off)
  if (boom.z < 0.6 && far < boom.z * WAVE && far > boom.z * WAVE - 0.09) push = vec3(off / max(far, 0.01) * (1.75 - 1.6 * boom.z), 1.35)
  return push
}

const flock: Buffer = buffer({ size: [320, 2], float: 32, filter: 'nearest' }, p => {
  const i = p.cell.x, me = flock.at(vec2(i, 0)), heat = flock.at(vec2(i, 1)).x, eye = told(6), f = field()
  // Two streams, each along a way that wanders about the window: some fly ahead, others far behind.
  const team = mod(i, 2), when = time - noise(i, 20) * 2.4
  const goal = land(vec2(f.x + f.y * 0.42 * sin(when * 0.47 + team * 2.1 + 0.9), 0.54 + 0.34 * sin(when * 0.63 + team * 1.7)), 0, eye)
  if (abs(me.z) + abs(me.w) < 0.00001) {
    return p.cell.y > 0.5 ? vec4(0, 0, 0, 0) : vec4(vec2(goal + vec2(noise(i, 21) - 0.5, noise(i, 22) - 0.5) * 0.4), 0.3, 0.1)
  }
  const blow = blowOf(vec2(me.xy))
  if (p.cell.y > 0.5) return vec4(max(blow.z, heat - dt * (0.5 + 0.35 * noise(i, 23))), 0, 0, 0)
  // Keep apart, fly as the others do, stay together. Each looks at a quarter of the flock, then at the next.
  let many = 0.0001
  let to = vec2(0, 0)
  let run = vec2(0, 0)
  let push = vec2(0, 0)
  const odd = mod(floor(time * 60), 4)
  for (let b = 0; b < 5; b++) {
    for (let j = 0; j < 16; j++) {
      const q = flock.at(vec2(b * 64 + j * 4 + odd, 0))
      const off = vec2(q.xy - me.xy), far = length(off)
      if (far > 0.0001 && far < 0.13) {
        const w = 1 - far / 0.13
        many += w
        to = vec2(to + off * w)
        run = vec2(run + q.zw * w)
        push = vec2(push - off / far * max(0.026 - far, 0) * 320)
      }
    }
  }
  const pull = vec2(goal - me.xy)
  let want = vec2(to / many * 5 + (run / many - me.zw) * 7 + push + pull / max(length(pull), 0.12) * 1.6)
  // Round the great foes they stream as water does round a stone.
  for (let k = 28; k < 61; k++) {
    const e = game.at(vec2(k, 3)), kind = kindOf(k), off = vec2(me.xy - e.xy), far = length(off)
    const room = bulk(kind) + 0.07
    if (e.z > -0.2 && far < room && abs(kind - 4) > 0.5) {
      const past = off.x * me.w - off.y * me.z > 0 ? 1 : -1
      want = vec2(want + (off * 5 + vec2(-off.y, off.x) * past * 4) / max(far, 0.01) * (1 - far / room))
    }
  }
  // They are curious about you, but make way.
  const away = vec2(me.xy - told(2).xy), gap = length(away)
  const past = away.x * me.w - away.y * me.z > 0 ? 1 : -1
  want = vec2(want - away / max(gap, 0.01) * 0.8 * smoothstep(0.7, 0.4, gap) * smoothstep(0.13, 0.2, gap) + (away * 9 + vec2(-away.y, away.x) * past * 5) / max(gap, 0.01) * smoothstep(0.17, 0.07, gap))
  const free = smoothstep(0.15, 0.6, heat)
  let speed = vec2(me.zw + want * min(dt, 0.03) * (1 - free) + blow.xy)
  const quick = length(speed), cruise = clamp(quick, 0.26, 0.5)
  speed = vec2(speed / max(quick, 0.001) * mix(quick, cruise, (1 - exp(-min(dt, 0.03) * 4)) * (1 - free)) * exp(-dt * free * 1.5))
  return vec4(vec2(me.xy + speed * min(dt, 0.03)), speed)
})

// ---------------------------------------------------------------- the sheet of light

// What falls on the sheet: rgb light (below 0 darkness), w pushes. 0-60 foes, 61-121 deaths, 122-145 shots, 146-169 hits, 170 you,
// 171 the shockwave, 172-331 the flock, one for two.
const splat = buffer({ size: [160, 100], float: 16 })

const splats = shapes({ count: 4, instances: 332, cover: 7.15, draw: 'strip', into: splat, blend: 'add', clear: true }, (v, i) => {
  const side = vec2(mod(v, 2) * 2 - 1, floor(v / 2) * 2 - 1)
  let at = vec2(9, 9)
  let wide = 0.1
  let ink = vec3(0, 0, 0)
  let push = 0
  let round = 0
  if (i < 60.5) {
    const e = game.at(vec2(i, 3)), kind = kindOf(i)
    at = vec2(e.xy)
    wide = bulk(kind) * 2.4
    ink = vec3(inkOf(kind) * (0.4 * smoothstep(-0.5, 0.2, e.z)))
    push = e.z > 0 ? -1.8 * bulk(kind) / 0.06 : 0
    if (kind > 4.5 && e.z < 0 && e.z > -1) {
      // A dark ripple, with a shadow inside it, closes in on the point where a great crescent will rise.
      wide = 0.06 - e.z * 0.34
      round = 1 - 0.05 / wide
      ink = vec3(vec3(-1, -1, -1) * (1.5 * smoothstep(-0.95, -0.6, e.z) * smoothstep(0, -0.12, e.z)))
      push = 5 * smoothstep(-0.95, -0.7, e.z)
    }
  } else if (i < 121.5) {
    const k = i - 61, e = game.at(vec2(k, 5)), kind = kindOf(k)
    at = vec2(e.xy)
    wide = 0.17 + bulk(kind) * 1.8
    ink = vec3(inkOf(kind) * (e.w > 0.5 ? 1.7 * share() * exp(-e.z * 2.6) * smoothstep(-0.02, 0.05, e.z) : 0))
    push = e.w > 0.5 && e.z < 0.1 ? -13 * share() * (0.6 + bulk(kind) * 7.5) : 0
  } else if (i < 145.5) {
    const b = game.at(vec2(i - 122, 1))
    at = vec2(b.xy)
    wide = 0.075
    const on = step(0.1, abs(b.z) + abs(b.w))
    ink = vec3(told(11).rgb * (on * 0.34))
    push = on * -2
  } else if (i < 169.5) {
    const b = game.at(vec2(i - 146, 2))
    at = vec2(b.xy)
    wide = 0.08
    ink = vec3(told(11).rgb * (b.z < 1 ? 0.45 * exp(-b.z * 5) : 0))
    push = b.z < 0.07 ? -7 : 0
  } else if (i < 170.5) {
    const me = told(2)
    at = vec2(me.xy)
    wide = 0.26
    ink = vec3((told(8).rgb * 0.5 + told(11).rgb * 0.1) * (1 - 0.5 * smoothstep(0.4, 1.5, length(me.zw))))
    push = -5.5
  } else if (i < 171.5) {
    const b = told(5)
    at = vec2(b.xy)
    wide = max(b.z * WAVE, 0.02) + 0.14
    round = 1 - 0.14 / wide
    const on = b.z < 0.62 ? smoothstep(0.62, 0.3, b.z) : 0
    ink = vec3((told(11).rgb + told(8).rgb) * (0.22 * on))
    push = on * 5
  } else {
    const q = flock.at(vec2((i - 172) * 2, 0))
    at = vec2(q.xy)
    wide = 0.055
    ink = vec3((told(8).rgb + told(11).rgb) * 0.04)
    push = -0.28
  }
  return { at: vec2(cellOf(at.x + side.x * wide, at.y + side.y * wide) * 2 - 1), a: vec4(side, push, round), b: vec4(ink * keep(vec2(project(at.x, at.y, 0, told(6)).xy)), wide), hide: abs(dot(ink, vec3(1, 1, 1))) + abs(push) < 0.001 }
}, s => {
  const r = length(s.a.xy)
  const off = s.a.w > 0 ? abs(r - s.a.w) / (1 - s.a.w) : r
  const soft1 = max(exp(-off * off * 4) * smoothstep(1, 0.6, off), s.b.r < 0 && r < s.a.w ? 0.6 : 0)
  const tight = exp(-off * off * 9) * smoothstep(1, 0.6, off)
  return vec4(s.b.rgb * soft1, tight * s.a.z)
})

// The sheet swings: height, speed, slopes.
const wave: Buffer = buffer({ size: [256, 160], float: 16, repeat: 4 }, p => {
  const me = wave.at(p.cell)
  const e = wave.at(vec2(p.cell.x + 1, p.cell.y)).x
  const w = wave.at(vec2(p.cell.x - 1, p.cell.y)).x
  const n = wave.at(vec2(p.cell.x, p.cell.y + 1)).x
  const s = wave.at(vec2(p.cell.x, p.cell.y - 1)).x
  const hx = spread() / 256, hy = 1.86 / zoom() / 160, h = min(dt, 0.02) * 0.25
  const pull = ((e + w - 2 * me.x) / (hx * hx) + (n + s - 2 * me.x) / (hy * hy)) * 0.27
  // Many small pushes at one place do not add up without end.
  const push = splat.sample(p.uv).w
  const speed = (me.y + (pull - me.x * 15 + push / (1 + abs(push) * 0.07)) * h) * exp(-h * 2.4)
  const edge = smoothstep(0, 0.04, min(min(p.uv.x, 1 - p.uv.x), min(p.uv.y, 1 - p.uv.y)))
  return vec4((me.x + speed * h) * (0.9 + 0.1 * edge), speed, (e - w) / (2 * hx), (n - s) / (2 * hy))
})

const heightAt = (x: number, y: number): number => wave.sample(cellOf(x, y)).x

// ---------------------------------------------------------------- the picture, from far to near

// How bright the strands of light are that a ring draws behind it, for each direction.
const strandAt = (a: number): number => 0.5 + 0.5 * sin(a * 31 + 3 * sin(a * 7))

// Four pictures, one above the other. First the colours that fell on the sheet: they spread as fast as the waves do and fade away. Then a
// small soft picture of the last second, without what moves: for mirrors and for the guard. The last two are for the stage: the colour
// that shines there, of the sheet or of what caused the crest, and the light that falls on it (below 0 in a dark ripple). Their alpha is
// how much the sheet leans to the side and to the back.
const memory: Buffer = buffer({ size: [256, 544], float: 16 }, p => {
  const row = p.cell.y
  if (row > 223.5) {
    const uv = vec2(p.uv.x, (mod(row - 224, 160) + 0.5) / 160)
    const lean = wave.sample(uv), raw = splat.sample(uv).rgb, lit = vec3(max(raw, 0))
    const past = memory.sample(vec2(uv.x, clamp(uv.y, 0.005, 0.99) * 0.20588)).rgb
    const all = max(past.r, max(past.g, past.b))
    const tone = vec3(mix(told(8).rgb, past * (0.9 / max(all, 0.01)), smoothstep(0.02, 0.3, all) * 0.8))
    return row < 383.5 ? vec4(tone, lean.z) : vec4(vec3(lit / (1 + lit * 1.1) + min(raw, 0)), lean.w)
  }
  const old = memory.at(p.cell)
  if (row > 111.5) {
    const uv = vec2(p.uv.x, (row - 111.5) / 112), c = spark.sample(uv, 0).rgb, top = max(c.r, max(c.g, c.b))
    const now = vec3(c * (top < 0.018 ? 33.3 : (top + 0.6) / 1.03 / top) + bloom.sample(uv).rgb)
    // What hides the place leaves no trace here, what shines over it leaves little. The old place is forgotten where the ring passes that
    // opens the next one.
    const pace = top < 0.00002 ? 0 : (now.g > old.g ? 0.5 : 3) + 30 * ringAt(uv)
    return vec4(vec3(mix(old.rgb, now, old.g > 0 ? 1 - exp(-dt * pace) : 1)), 1)
  }
  const me = old.rgb
  const e = memory.at(vec2(min(p.cell.x + 1, 255), p.cell.y)).rgb
  const w = memory.at(vec2(max(p.cell.x - 1, 0), p.cell.y)).rgb
  const n = memory.at(vec2(p.cell.x, min(p.cell.y + 1, 111))).rgb
  const s = memory.at(vec2(p.cell.x, max(p.cell.y - 1, 0))).rgb
  const next = vec3(max(me, vec3(mix(max(max(e, w), max(n, s)), (e + w + n + s) * 0.25, 0.4))))
  return vec4(max(vec3(next * exp(-min(dt, 0.03) * 2.4) - 0.0002), vec3(splat.sample(vec2(p.uv.x, (row + 0.5) / 112)).rgb)), 1)
})

// The place, and the sheet of light that hangs before it. All the rest is drawn over them, opaque things with alpha 1,
// glowing ones with alpha 0: those add up.
const stage: Buffer = buffer({ float: 16 }, p => {
  const eye = vec4(clamp(told(6), -9, 9)), lay = vec4(clamp(told(17), -9, 9))
  const net = vec4(clamp(told(18), 0, vec4(0.5, 0.55, 1, 9)))
  // Where this point looks at the sheet. The waves lift it, so look twice.
  const one = 1 / (1.26325 - p.uv.y * S), across = (p.uv.x - net.z) * one
  const from0 = vec2(vec2(across, one - 1.07672) * lay.xy)
  const here = vec2(from0 + eye.xy), base = vec2(net.z, 0.33333)
  const high = clamp(wave.sample(vec2(here * net.xy + base)).x, -1, 1)
  const at = vec2(here - clamp(vec2(across * net.w, one * 1.86773 - 1.11061) * high, vec2(-0.15, -0.25), vec2(0.15, 0.25)))
  const cell = vec2(at * net.xy + base)
  const row = clamp(cell.y, 0.00313, 0.99687) * 0.29412
  const own = vec4(clamp(memory.sample(vec2(cell.x, row + 0.41176)), vec4(0, 0, 0, -9), vec4(1, 1, 1, 9)))
  const falls = vec4(clamp(memory.sample(vec2(cell.x, row + 0.70588)), vec4(0, -1, 0, -9), vec4(1, 1, 1, 9)))
  const tone = vec3(own.rgb), lamp = vec3(max(falls.rgb, 0)), lean = vec2(own.w, falls.w)
  const mist = soft(2.27778 - one * lay.z), bend = min(dot(lean, lean) * 2.56, 1.44)
  // Lines of a net, always as thin as on paper: hardly there at rest, burning where the sheet is bent. A finer mesh shows only near
  // lights.
  const thin = max(res.y * 0.000463, 0.5) + 0.65, u = vec2(at / GRID)
  const pace = vec2(1 / max(fwidth(u), 0.0001)), near = vec2(floor(u + 0.5))
  const line = vec2(clamp(thin - abs(u - near) * pace, 0, 1))
  const main = vec2(step(fract(near * 0.25), 0.1))
  const power = vec2(line * (0.012 * mist + 0.17 * bend + main * (0.014 * mist + 0.2 * bend)))
  const fine = vec2(clamp(thin - abs(fract(u * 4 + 0.5) - 0.5) * (pace * 0.25), 0, 1))
  const lit = vec2(line * mix(0.6, 1, main))
  const mesh = max(fine.x, fine.y) * smoothstep(0.05, 0.5, max(lamp.r, max(lamp.g, lamp.b))) * mist * 0.2
  // The next place opens as a ring around the sun, torn as clouds are. Its edge burns and bends what is behind it.
  const part = vec4(clamp(told(19), -1, 1)), extra = vec4(clamp(told(20), -9, 9))
  const billow = grain.sample(vec2((p.uv * part.xy + part.zw) * vec2(7.1, 4)), 0)
  const last = vec4(clamp(told(14), -9, 9))
  const way = vec2((p.uv.x - last.x) * net.w, p.uv.y - last.y)
  const gap = last.z - length(way) + (sin(way.x * 9 + 2 * sin(way.y * 7)) * 0.09 + billow.x * 0.5 + billow.y * 0.2 - 0.4) * min(last.z, 1)
  const off = abs(gap), glow = exp(off * -22), seam = glow * extra.z
  const from = vec4(clamp(game.at(vec2(gap > 0 ? 16 : 14, 0)), -9, 9))
  const down = max(from.y - p.uv.y, 0)
  // The path of the sun: slow ripples, and each that leans the right way mirrors the sun. The waves lean too, so their crests light up.
  // The ripples stay when the view goes with you, or they would flicker.
  const ripple = grain.sample(vec2(from0 * vec2(2.4, 14) + vec2(time * 0.007, time * -0.019)), 2)
  const leans = vec2(ripple.xy * 1.2 + billow.yx * 0.7 - 0.95 + lean * 0.3)
  const aside = sq((p.uv.x - from.x) / (0.03 + 0.095 * down) * max(net.w, 1))
  const glint = (exp(-dot(leans, leans) * (22 + 60 * aside) - aside * 0.5) * (0.12 + 0.55 * sq(ripple.z)) + exp(-aside * 1.6) * 0.03) * soft((down - from.w) * 8.3333) * soft(1.5 - 2 * down) * soft(off * 3.3333) * extra.w
  // The front of the shockwave: a thin crest that draws strands of light behind it.
  const front = vec4(clamp(told(26), 0, 9)), out1 = vec2(from0 - extra.xy), lag = length(out1) - front.w
  const strand = strandAt(atan(out1.y, out1.x))
  const crest = exp(sq(lag * res.y) * -0.3) * (0.4 + 0.5 * strand) + exp(min(lag, 0) * 26) * step(lag, 0) * 0.1 * sq(strand)
  // The lines are held to a light that may sweep over a place without flashing.
  const keeps = 1 - step(0.001, last.z) * soft((0.7 - off) * 3.3333)
  const bright = max(power.x, power.y) * keeps
  const shine = (0.3 * max(lit.x, lit.y) + mesh) * keeps
  const dim = 1 / (1 + bright * dot(tone, vec3(1.5, 3, 0.5)) + shine * dot(lamp, vec3(1.5, 3, 0.5)))
  const veil = 0.3 + 0.7 * mist, sun = vec3(clamp(told(12).rgb, 0, 1))
  const film = vec3(tone * (bend * 0.055 * veil + bright * dim) + lamp * (0.05 * veil + shine * dim) + sun * (glint * veil))
  // The edge is hotter here and there, and the old place chars before it burns.
  const heat = soft((billow.x - 0.35) * 3.3333)
  const blaze = vec3(sun * (exp(gap * gap * -32400) * (0.25 + 1.1 * heat)) + vec3(1, 0.3, 0.05) * (0.05 + 0.4 * heat * glow))
  // The waves bend what is seen through them, as water does. Dark ripples dim the place.
  const bent = vec2(lean * 0.0065 - way * (seam * 0.015))
  const seen = vec2(p.uv + clamp(bent, -0.02, 0.02))
  const great = vec2(p.uv + clamp(bent, -0.01, 0.01))
  // The gas of both places. The noise makes billows on its dust and along its edges. Near things follow the view more than far ones.
  const gas0 = vec4(clamp(told(21), 0, 2)), gas1 = vec4(clamp(told(22), 0, 2))
  const spot = vec2(seen * part.xy + part.zw + clamp((billow.xy - 0.5) * vec2(0.014, 0.025), -0.006, 0.006))
  const rise = clamp(spot.y + 0.5, 0.002, 0.998) * 0.33333
  const g0 = gasses.sample(vec2(clamp(spot.x + gas0.x, 0.002, 0.998) * 0.5 + gas0.y, rise + gas0.z))
  const g1 = gasses.sample(vec2(clamp(spot.x + gas1.x, 0.002, 0.998) * 0.5 + gas1.y, rise + gas1.z))
  const g = vec4(gap > 0 ? g1 : g0)
  // The great thing: rgb light, a how much it covers.
  const lies0 = vec4(clamp(told(23), vec4(0, 0, -9, -9), vec4(3.5, 1.4, 9, 9)))
  const lies1 = vec4(clamp(told(24), vec4(0, 0, -9, -9), vec4(4.9, 2.1, 9, 9)))
  const lies2 = vec4(clamp(told(25), vec4(0, 0, -9, -9), vec4(2.8, 2.2, 9, 9)))
  const book = gap > 0 ? gas1.w : gas0.w, c0 = vec2(great * lies0.xy + lies0.zw)
  const c1 = vec2(great * lies1.xy + lies1.zw)
  const h0 = giants.sample(vec2(c0.x, lay.w < 0.5 ? min(c0.y, 0.42223) : max(c0.y, 0.42423)))
  const h1 = relics.sample(vec2(c1.x, lay.w < 1.5 ? min(c1.y, 0.56875) : max(c1.y, 0.57075)))
  const h2 = wrecks.sample(vec2(great * lies2.xy + lies2.zw))
  const h = vec4(book > 1.5 ? h2 : book > 0.5 ? h1 : h0)
  const open = 1 - h.w
  // Its fire glows and fades slowly, each spot at its own time.
  const back = vec3(g.rgb * g.rgb * (open * (1 + (1 - g.w) * (billow.x - 0.5) * 1.8)) + h.rgb * h.rgb * (4 + 5 * max(h.r - h.b - 0.25, 0) * sin(time * 0.7 + billow.y * 14)))
  const stars = gasses.sample(vec2((p.uv - 0.5 - clamp(eye.xy, -0.1, 0.1) * 0.05) * partOf() * vec2(0.5, 0.33333) + vec2(0.75, 0.83333))).rgb
  return vec4(stars * stars * sq(max(1.5 * g.w * open - 0.5, 0)) + back * ((1 + 0.75 * min(falls.g, 0)) * (gap > 0 ? 1 : 1 - 0.8 * seam)) + blaze * seam + film + front.rgb * crest, 0)
})

// The starlings, six for each point of the flock, each on its way to another point, so that they fly as one body. Their wings catch the
// light as they turn; a blow makes embers of them. One triangle each, its tip is the tail.
const birds = shapes({ count: 3, instances: 1920, cover: 0.353, draw: 'triangles', into: stage, blend: 'over' }, (v, i) => {
  const j = mod(i, 320)
  const other = mod(j + 2 * floor(1 + 158 * noise(i, 24)), 320)
  const q0 = flock.at(vec2(j, 0)), q1 = flock.at(vec2(other, 0))
  const part = 0.75 * noise(i, 25) * smoothstep(0.34, 0.12, length(vec2(q1.xy - q0.xy)))
  const q = vec4(mix(q0, q1, part))
  const heat = mix(flock.at(vec2(j, 1)).x, flock.at(vec2(other, 1)).x, part)
  const quick = max(length(q.zw), 0.001), way = vec2(q.zw / quick)
  const a = noise(i, 26) * TAU + time * (noise(i, 27) - 0.5)
  const at = vec2(q.xy + vec2(cos(a), sin(a)) * 0.022 * noise(i, 28))
  const high = heightAt(at.x, at.y) + 0.02 + 0.09 * noise(i, 29)
  const eye = told(6), c = project(at.x, at.y, high, eye)
  const head = project(at.x + way.x * 0.02, at.y + way.y * 0.02, high, eye)
  const unit = vec2(normalize(vec2((head.xy - c.xy) * size + 0.0001)))
  const thick = max(0.0026 * FAR / c.z * res.y, 2.4), long = thick * (1.4 + 2.4 * min(quick, 1))
  const end = step(0.5, v), side = end * (v * 2 - 3), turned = sq(way.x * 0.6 + way.y * 0.8)
  const ink = vec3(mix(mix(told(8).rgb, told(11).rgb, 0.3 + 0.7 * turned), mix(vec3(0.6, 0.05, 0.015), mix(inkOf(0), vec3(1, 0.9, 0.75), smoothstep(0.8, 1.25, heat)), smoothstep(0.1, 0.75, heat)), smoothstep(0.05, 0.3, heat)))
  // No brighter than a point may flicker, as thousands pass. Near your ship they fade, or it would fly through a blizzard.
  const power = (0.07 + 0.14 * turned * sq(noise(i, 30)) + 0.3 * smoothstep(0.1, 1, heat) * share() * (1 - 0.25 * hard())) * smoothstep(0.1, 0.3, length(vec2(at - told(2).xy))) * keep(vec2(c.xy))
  return { at: vec2((c.xy + (unit * (long * (end * 2 - 1)) + vec2(-unit.y, unit.x) * (side * thick)) / res) * 2 - 1), a: vec4(side, end, power, 0), b: vec4(ink, 0), hide: power < 0.012 }
}, s => {
  const a = vec4(clamp(s.a, -9, 9)), b = vec4(clamp(s.b, -9, 9)), across = a.x / max(a.y, 0.05)
  return vec4((b.rgb + sq(a.z)) * (exp(across * across * -3) * smoothstep(0.1, 0.65, a.y) * smoothstep(1, 0.7, a.y) * a.z), 0)
})

// ---------------------------------------------------------------- things that fly

// Black polished metal, for a surface that looks to n on the screen. The sun stands up on the right, the sheet shines from below;
// lamp is its light there. gloss is how sharply it mirrors the sun.
const metal = (n: vec3, shade: number, lamp: vec3, gloss: number): vec3 => {
  const up = vec3(0.66, 0.6, 0.45), key = max(dot(n, up), 0)
  const s = sq(sq(max(dot(n, up) * n.z * 2 - 0.45, 0)))
  const low = max(0.42 - n.y * 0.67 - n.z * 0.25, 0)
  const rim = sq(1 - n.z) * (1 - n.z)
  return vec3((vec3(0.0045, 0.005, 0.0065) + sure(12).rgb * (key * key * 0.013 + s * 0.045 + sq(sq(sq(s))) * 0.35 * gloss) + sure(8).rgb * (low * low * 0.045 + rim * 0.07) + lamp * (0.01 + low * 0.16)) * shade)
}

// Darts, wheels, jellies and elites, from the album. 28-45 are the jellies, two pictures each: they breathe from one to the next.
const foes = shapes({ count: 4, instances: 50, cover: 0.327, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const k = i < 27.5 ? i : i < 45.5 ? 28 + floor((i - 28) / 2) : i + 11
  const kind = kindOf(k), me = game.at(vec2(k, 3)), go = game.at(vec2(k, 4)), blow = game.at(vec2(k, 6))
  const sided = kind < 0.5 || kind > 4.5, jelly = kind > 1.5 && kind < 2.5
  const c = project(me.x, me.y, heightAt(me.x, me.y) + 0.03, told(6))
  const big = bulk(kind) * 1.06 * FAR / c.z * smoothstep(-0.1, 0.25, me.z)
  // A picture for this side, turned a little to fit; left sides are right sides in a mirror.
  const side = atan(sin(go.z), abs(cos(go.z)))
  const near = floor((side / TAU * 2 + 0.5) * 15 + 0.5)
  const seen = (near / 15 - 0.5) * TAU / 2
  // Its frame is no larger than its picture: that of a dart goes from nose to wing tips, that of a jelly breathes with it.
  const cs = cos(seen), sn = sin(seen)
  let lo = vec2(-0.97, -0.74)
  let hi = vec2(0.97, 0.75)
  if (kind < 0.5) {
    lo = vec2(max(-0.9 * cs - 0.55 * abs(sn), -0.99), min(0.74 * sn, -0.64 * sn - 0.38 * cs) - 0.04)
    hi = vec2(max(cs, 0.51 * abs(sn) - 0.86 * cs) + 0.03, max(0.74 * sn, 0.38 * cs - 0.64 * sn) + 0.05)
  } else if (jelly) {
    const open = cos(go.z * TAU)
    lo = vec2(-0.57 - 0.06 * open, -0.67)
    hi = vec2(-lo.x, 0.895 - 0.045 * open)
  }
  const x = mix(lo.x, min(hi.x, 0.99), mod(v, 2))
  const y = mix(lo.y, hi.y, floor(v / 2))
  const lean = atan(sin(side) * C, cos(side)) - atan(sin(seen) * C, cos(seen))
  const flip = sided && cos(go.z) < 0 ? -1 : 1
  // A wheel turns a little on its plane, from the nearest of its 16 pictures.
  const beat = fract(jelly ? go.z : go.z / TAU * 3) * 16
  const second = jelly ? mod(i, 2) : 0
  const n = sided ? near : jelly ? mod(floor(beat) + second, 16) : mod(floor(beat + 0.5), 16)
  const spin = sided ? lean : jelly ? 0 : (beat - floor(beat + 0.5)) * TAU / 48
  const flat1 = sided || jelly ? 1 : C
  const turned = vec2((x * cos(spin) - y / flat1 * sin(spin)) * flip, x * flat1 * sin(spin) + y * cos(spin) - (jelly ? 0.34 : 0))
  // An elite glows as it takes aim. In its charge it is blurred, so its light is spread. The more there are, the less each foe glows.
  const aimed = kind > 4.5 ? smoothstep(1.5, 2.3, blow.w) * smoothstep(2.6, 2.4, blow.w) - 0.6 * smoothstep(0.4, 1, length(go.xy)) : 0
  return { at: vec2((c.x + turned.x * big / ratio()) * 2 - 1, (c.y + turned.y * big) * 2 - 1), a: vec4((mod(n, 8) + 0.5 + x * 0.5) / 8, (min(kind, 3) * 2 + floor(n / 8) + 0.5 + (jelly ? y - 0.135 : y) * 0.61972) / 8, flip, aimed + (kind > 4.5 ? 0.4 * exp(-blow.z * 4) : exp(-blow.z * 9)) + 0.4 * keep(vec2(c.xy)) - 0.4 - 0.25 * hard()), b: vec4(splat.sample(cellOf(me.x, me.y)).rgb, second > 0.5 ? fract(beat) : 1), hide: me.z < -0.1 }
}, s => {
  const a = vec4(clamp(s.a, -9, 9)), row = floor(a.y * 4), jelly = row > 1.5 && row < 2.5
  const at = vec2(fract(a.x * 8) * 2 - 1, (fract(a.y * 8) - 0.5) * 1.61364 + (jelly ? 0.135 : 0))
  const ink = inkOf(row > 2.5 ? 5 : row)
  // Read strip by strip: a small part of a large table is cheap to read, wherever it lies.
  let t = vec4(0, 0, 0, 0)
  for (let y = 0; y < 13; y++) {
    if (y == floor(a.y * 13)) t = album.sample(vec2(a.x, clamp(a.y, y / 13, (y + 1) / 13)))
  }
  const on = clamp(t.w * 2 - 1, 0, 1)
  const bare = vec3(clamp((t.xyz * 2 - 1) / max(on, 0.04), -1, 1))
  const deep = bare.z
  const m = vec2(bare.xy / max(length(bare.xy), 1))
  const z = sqrt(max(1 - dot(m, m), 0)), own = max(deep, 0)
  // The plates are a little round, so that light runs over them. The place mirrors itself in them, and is seen through a jelly.
  const n = normalize(vec3((m.x + at.x * 0.35) * a.z, m.y + at.y * 0.35, z))
  const place = memory.sample(vec2(jelly ? vec2(s.uv.x + m.x * 0.03, 0.20588 + 0.20588 * clamp(s.uv.y + m.y * 0.05, 0.01, 0.99)) : vec2(0.5 + n.x * 0.45, 0.30882 + n.y * 0.0947))).rgb
  if (jelly) {
    // A jelly is a bell of thin glass: the place behind it is seen through it, soft and bent. Its rim glows, a clover inside it, and small
    // lamps along its hem.
    const rim = 1 - z, bell = smoothstep(-0.06, 0.06, at.y), p = vec2(at.x, (at.y - 0.4) * 1.5)
    const clover = length(p) - 0.15 - 0.05 * cos(atan(p.y, p.x) * 4)
    const sun = max(m.x * 0.5 + m.y * 0.6 + z * 0.62, 0)
    // Only thin lines are much brighter than the rest of it, or it would flicker as it passes.
    const glass = vec3(place * 1.1 + ink * (0.03 + rim * 0.12 + rim * rim * 0.4 + smoothstep(0.75, 0.98, rim) * 0.5 + own * 0.6 + exp(-clover * clover * 900) * 0.24) + (ink * 0.5 + 0.5) * (sq(max(own * 2 - 1, 0)) * 0.6) + told(12).rgb * (pow(sun, 60) * 0.3))
    const arms = vec3(ink * (own * (0.35 + 0.5 * rim)))
    return vec4(vec4(mix(arms, glass, bell), mix(own * 0.7, 0.96, bell)) * (on * clamp(s.b.w, 0, 1)))
  }
  const hot = smoothstep(0.84, 1, own), edge = min(own * 1.25, 1) * (1 - hot)
  // What burns is white in the middle and deep at its rim.
  const core = max(1 - sq(t.x * 2 - 1) - sq(t.y * 2 - 1), 0)
  const ember = vec3(ink * (0.2 + core * 0.9) + (ink * 0.6 + 0.4) * (sq(sq(core)) * 0.75))
  // A ridge thinner than a point of the screen would glitter: it mirrors the sun less sharply.
  const shade = min(deep + 1, 1)
  const color = vec3((metal(n, shade, s.b.rgb, 1 / (1 + 5 * (fwidth(m.x) + fwidth(m.y)))) + place * (shade * (0.05 + 0.35 * sq(1 - z)))) * (1 - hot) + ink * (edge * (0.38 + a.w * 0.6) + 0.02 + max(0.42 - n.y * 0.67 - n.z * 0.25, 0) * 0.14 + max(a.w, 0) * 0.05) + ember * (hot * (0.75 + a.w * 0.8)))
  // A dark haze hangs between the blades of wheels and elites, or a bright sky would flicker through them.
  return vec4(color * on, max(on, row > 0.5 ? min(t.w * 1.4, 0.7) * (row > 2.5 ? 0.6 : 1) * smoothstep(0.98, 0.88, max(abs(at.x), abs(at.y) * 1.31)) : 0))
})

// How far a cube with cut corners reaches in a direction, and a little more.
const outOf = (d: vec3): number => {
  const q = vec3(abs(d))
  return q.x + q.y + q.z - 0.62 * min(q.x, min(q.y, q.z)) + 0.02
}

// Cubes and their pieces: they tumble, and their corners are cut off and burn.
const cubes = shapes({ count: 4, instances: 20, cover: 0.078, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const k = i + 37, me = game.at(vec2(k, 3)), go = game.at(vec2(k, 4)), big = bulk(kindOf(k))
  const c = project(me.x, me.y, heightAt(me.x, me.y) + 0.035, told(6))
  const wide = big * FAR / c.z * smoothstep(-0.12, i > 4.5 ? 0.05 : 0.25, me.z)
  const a = go.z * 0.9 + k + 0.5, b = go.z * 0.6 + k * 2 + 0.6, ca = cos(a), sa = sin(a), cb = cos(b)
  const sb = sin(b)
  // The directions of the screen, seen from the box.
  const right = vec3(ca, -sa * cb, sa * sb)
  const up = vec3(sa * C, ca * C * cb + S * sb, S * cb - ca * C * sb)
  const w = vec3(sa * S, ca * S * cb - C * sb, -C * cb - ca * S * sb)
  const x = (mod(v, 2) * 2 - 1) * outOf(right), y = (floor(v / 2) * 2 - 1) * outOf(up)
  // A cube that was hit once burns hotter.
  const heat = (i > 4.5 ? 0.4 : go.w < 1.5 ? 0.9 : 0.35) + 0.8 * exp(-game.at(vec2(k, 6)).z * 9) + 0.4 * keep(vec2(c.xy))
  return { at: vec2((c.x + x * wide / ratio()) * 2 - 1, (c.y + y * wide) * 2 - 1), a: vec4(vec3(right * x + up * y - w * 3), heat), b: vec4(w, 0), hide: me.z < -0.1 }
}, s => {
  const o = vec3(s.a.xyz), w = vec3(s.b.xyz), across = vec3(dx(o)), upwards = vec3(dy(o))
  // Where the line of sight goes in and out: six sides and eight cut corners.
  const one = vec3((vec3(-1, -1, -1) - o) / w), two = vec3((vec3(1, 1, 1) - o) / w)
  const oc = vec4(o.x + o.y + o.z, o.x + o.y - o.z, o.x - o.y + o.z, o.y + o.z - o.x)
  const wc = vec4(w.x + w.y + w.z, w.x + w.y - w.z, w.x - w.y + w.z, w.y + w.z - w.x)
  const three = vec4((-2.38 - oc) / wc), four = vec4((2.38 - oc) / wc), lo = vec3(min(one, two))
  const hi = vec3(max(one, two)), cut = vec4(min(three, four)), out1 = vec4(max(three, four))
  const side = max(lo.x, max(lo.y, lo.z))
  const corner = max(max(cut.x, cut.y), max(cut.z, cut.w))
  const near = max(side, corner)
  const thick = min(min(hi.x, min(hi.y, hi.z)), min(min(out1.x, out1.y), min(out1.z, out1.w))) - near
  const cover = clamp(thick / clamp(fwidth(thick), 0.0001, 1.5) + 0.5, 0, 1)
  if (cover <= 0) return vec4(0, 0, 0, 0)
  const right = normalize(across), up = normalize(upwards), at = vec3(o + w * near), q = vec3(abs(at))
  const ink = inkOf(3), heat = s.a.w, top = max(q.x, max(q.y, q.z)), all = q.x + q.y + q.z
  if (corner > side) {
    // A cut corner burns, whitest in the middle.
    const deep = smoothstep(0.015, 0.2, 1 - top)
    const color = vec3(ink * (0.26 + (0.1 + 0.52 * deep) * heat) + deep * deep * 0.12 * heat)
    return vec4(color * cover, cover)
  }
  const face = lo.x >= side ? vec3(1, 0, 0) : lo.y >= side ? vec3(0, 1, 0) : vec3(0, 0, 1)
  const m = vec3(face * (dot(face, w) > 0 ? -1 : 1))
  // Faces swell along one diagonal, so that a bar of light runs across them.
  const in1 = vec3(1 - face)
  const swell1 = vec3(at * 0.07 + in1 * (dot(at, in1) * 0.24))
  const n = normalize(vec3(dot(m, right) + dot(swell1, right), dot(m, up) + dot(swell1, up), -dot(m, w)))
  const lamp = vec3(told(8).rgb * sq(max(0.3 - 0.5 * dot(at, up), 0)))
  const under = 1 - 0.6 * smoothstep(0.2, -0.6, dot(m, up))
  const rim = min(2 - all + top, min(1 - (all - top - min(q.x, min(q.y, q.z))), (3.38 - all - 1) * 0.707))
  const close = (2.38 - all) * 0.707
  // How wide a point of the screen is on this face. Faces seen from the side mirror nothing.
  const open = abs(dot(face, w))
  const px = length(across) / max(open, 0.05) * 0.7
  // The place mirrors itself in the polished faces.
  const mirror = vec3(memory.sample(vec2(0.5 + dot(m, right) * 0.32 + dot(at, right) * 0.05, clamp(0.30882 + dot(m, up) * 0.06176 + dot(at, up) * 0.01853, 0.21, 0.41))).rgb)
  const line = smoothstep(0.075 + px, 0.03 - px, rim)
  const color = vec3((mirror * (1.1 * open * smoothstep(0.012, 0.055, max(mirror.r, max(mirror.g, mirror.b)))) + metal(n, under * smoothstep(0.02, 0.25, open), lamp, 1)) * (1 - line) + ink * (max(line * 0.3, smoothstep(0.2, 0.05, open) * 0.13) + exp(-close * 7) * 0.1 * heat))
  return vec4(color * cover, cover)
})

// Where the tip of a wing was: k 0 is now, then the points of the way behind it. z is its height, w how long ago. A ribbon leaves the wing
// where it is now, also when the ship banks, and soon lies flat.
const tipOf = (k: number, side: number): vec4 => {
  const q = k < 0.5 ? vec4(told(2).xy, told(7).w, 0) : game.at(vec2(k - 1, 7))
  const bank = told(3).y * max(1 - k * 0.1, 0)
  const out = 0.064 * side * cos(bank) - 0.009 * sin(bank)
  return vec4(q.x + out * sin(q.z) - 0.069 * cos(q.z), q.y - out * cos(q.z) - 0.069 * sin(q.z), 0.036 - 0.064 * side * sin(bank), q.w)
}

// Less than 1 while your ship turns quickly: what is bright on it is blurred then, and does not flash.
const steadiness = (): number => 1 - 0.5 * smoothstep(0.02, 0.14, abs(turnTo(game.at(vec2(3, 7)).z, told(7).w)))

// 0-487 shards, eight for each death. 488-548 a star for each foe that comes or dies, 549-1036 its ring on the sheet, in eight arcs,
// 1037-1044 the circle of the charge. Then lines: 1045-1898 embers, fourteen for each death, 1899-2042 sparks, six for each hit,
// 2043-2066 shots, 2067-2130 ribbons behind your wings, 2131-2133 the two jets and their glow.
const lights = shapes({ count: 4, instances: 2134, cover: 0.444, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const side = mod(v, 2) * 2 - 1, end = floor(v / 2), eye = told(6), me = told(2), nose = told(7).w
  const yours = told(11).rgb, high = heightAt(me.x, me.y) * 0.5 + 0.045
  // The more there is going on, the less light each piece gives. Fast things are blurred, so theirs is spread.
  const less = share() * (1 - 0.25 * hard())
  const rest = 1 - 0.85 * smoothstep(0.3, 1.2, length(me.zw))
  // The death or the hit that this piece belongs to, and its number there.
  const k = i < 487.5 ? floor(i / 8) : i < 548.5 ? i - 488 : i < 1044.5 ? floor((i - 549) / 8) : i < 1898.5 ? floor((i - 1045) / 14) : floor((i - 1899) / 6)
  const n = i < 1044.5 ? mod(i - (i < 487.5 ? 0 : 549), 8) : i < 1898.5 ? mod(i - 1045, 14) : mod(i - 1899, 6)
  const hit = i > 1898.5, e = game.at(vec2(k, hit ? 2 : 5)), kind = kindOf(k)
  const own = hit ? yours : inkOf(kind), seed = e.x * 71 + n * 7.3
  if (i < 487.5) {
    // A shard: a small plate that tumbles. Two large ones, six small ones.
    const blow = game.at(vec2(k, 6)), life = 0.9 + 0.5 * noise(seed, 2)
    const start = (n + 0.7 * noise(seed, 3)) * TAU / 8, gone = (1 - exp(-e.z * 3.2)) / 3.2
    const far = bulk(kind) * 0.45 + (0.16 + 0.5 * noise(seed, 4)) * gone
    const along = (0.3 + 0.9 * noise(seed, 5)) * gone
    const x = e.x + cos(start) * far + blow.x * along
    const y = e.y + sin(start) * far + blow.y * along
    const h = heightAt(x, y) + 0.03 + max((0.1 + 0.26 * noise(seed, 6)) * e.z - 0.3 * e.z * e.z, 0)
    const corner = (v < 1.5 ? v : 5 - v) * TAU / 4
    const wide = bulk(kind) * (n < 1.5 ? 0.85 : 0.45) * (0.1 + 0.55 * sq(noise(seed + v, 8))) * smoothstep(life, life * 0.5, e.z)
    const spin = noise(seed, 9) * TAU + e.z * (noise(seed, 10) - 0.5) * 9
    const roll = noise(seed, 11) * TAU + e.z * (4 + 7 * noise(seed, 12)) * exp(-e.z * 0.5)
    const ox = cos(corner) * wide, oy = sin(corner) * wide * cos(roll)
    const c = project(x + ox * cos(spin) - oy * sin(spin), y + ox * sin(spin) + oy * cos(spin), h + sin(corner) * wide * sin(roll), eye)
    const m = vec3(sin(roll) * sin(spin), -sin(roll) * cos(spin), cos(roll))
    const facing = m.z * C - m.y * S < 0 ? -1 : 1
    return { at: vec2(c.xy * 2 - 1), a: vec4(cos(corner), sin(corner), exp(-e.z * 4), kind * 0.1), b: vec4(metal(vec3(vec3(m.x, m.y * C + m.z * S, m.z * C - m.y * S) * facing), 1, vec3(0, 0, 0), 1), 1), hide: e.w < 0.5 || e.z > life }
  }
  if (i < 1044.5) {
    const foe = game.at(vec2(k, 3))
    const comes = foe.z > -0.6 && foe.z < 0.2 && abs(kind - 4) > 0.5
    const open = smoothstep(-0.55, -0.12, foe.z) * smoothstep(0.16, -0.08, foe.z)
    let at = vec2(comes ? foe.xy : e.xy)
    let h = heightAt(at.x, at.y) + 0.03
    let power = comes ? open * 0.25 : e.w > 0.5 ? max(exp(-e.z * 7) - 0.03, 0) * less * keep(vec2(project(e.x, e.y, 0, eye).xy)) : 0
    if (i < 548.5) {
      const c = project(at.x, at.y, h, eye)
      // Its frame ends where it is too dark to be seen.
      const part = min(0.3 * log(110 * max(power, 0.01)), 0.84)
      const wide = (comes ? 0.022 + bulk(kind) * 0.72 : (0.022 + bulk(kind) * 1.22) * (0.8 + 1.4 * e.z)) * part * FAR / c.z
      const up = end * 2 - 1, turn = comes ? 0 : e.x * 40
      return { at: vec2((c.x + side * wide / ratio()) * 2 - 1, (c.y + up * wide) * 2 - 1), a: vec4(vec2(side * cos(turn) - up * sin(turn), side * sin(turn) + up * cos(turn)) * part, 0, 4), b: vec4(own * power, 0), hide: power < 0.01 }
    }
    const yes = i > 1036.5
    if (yes) {
      at = vec2(me.xy)
      h = high
      power = rest
    }
    const r = yes ? 0.106 : comes ? (1 - open) * bulk(kind) * 1.6 : bulk(kind) * 0.6 + (0.06 + bulk(kind) * 1.5) * (1 - exp(-e.z * 5))
    const a = (n + end) * TAU / 8
    const far = max(r + (side > 0 ? 0.008 : yes ? -0.02 : -0.036), 0) * 1.083
    const c = project(at.x + cos(a) * far, at.y + sin(a) * far, h, eye)
    return { at: vec2(c.xy * 2 - 1), a: vec4(at, r, yes ? 6 : 5), b: vec4(yes ? yours * rest : (own * 0.8 + 0.12) * (power * 0.5), h), hide: power < 0.04 || (!yes && !comes && e.w > 2.5) }
  }
  // All the others are lines of light, from one place to another. lift is how much the sheet carries them.
  let from = vec3(0, 0, 0.03)
  let to = vec3(0, 0, 0.03)
  let ink = vec3(own)
  let wide = 0.0012
  let power = 0
  let lift = 1
  let code = 1
  // How much of its power is left at this end.
  let fade = 1
  if (i < 2042.5) {
    // Quick sparks, and slow embers that cool: white, the colour of the foe, dark red.
    const blow = game.at(vec2(k, 6)), slow = !hit && n > 3.5 ? 1 : 0
    const a = hit ? e.w + (noise(seed, 1) - 0.5) * 2.2 + (n > 3.5 ? TAU / 2 : 0) : noise(seed, 1) * TAU
    const quick = mix(0.6 + noise(seed, 2), 0.1 + 0.5 * noise(seed, 2), slow)
    const drag = mix(4.5, 2, slow)
    const way = vec2(vec2(cos(a), sin(a)) * quick + blow.xy * (hit ? 0 : 0.5))
    const gone = (1 - exp(-e.z * drag)) / drag
    const cold = e.z / mix(hit ? 0.45 : 0.7, 1.3 + 1.1 * noise(seed, 3), slow)
    const z = 0.01 + slow * (0.06 + 0.18 * noise(seed, 4)) * gone
    from = vec3(e.xy + way * ((1 - exp(-max(e.z - 0.07, 0) * drag)) / drag), z)
    to = vec3(e.xy + way * gone, z)
    ink = vec3(mix(mix(vec3(1, 0.9, 0.75), hit ? vec3(1, 0.42, 0.12) : own, smoothstep(0, 0.3, cold)), vec3(0.42, 0.03, 0.008), smoothstep(0.4, 1, cold)))
    power = e.w > 0.5 || hit ? smoothstep(1, 0.5, cold) * (hit ? 0.5 : 0.85) * less : 0
    wide = 0.0011 + 0.0006 * slow
  } else if (i < 2066.5) {
    const b = game.at(vec2(i - 2043, 1)), way = normalize(vec2(b.z + 0.00001, b.w))
    // It is seen from the nose of your ship on; its tail does not reach back over the ship.
    const out = length(vec2(b.xy - me.xy))
    from = vec3(b.xy - way * clamp(out - 0.09, 0, 0.085), 0.035)
    to = vec3(b.xy + way * 0.02, 0.035)
    ink = vec3(yours * 0.7 + 0.3)
    power = step(0.1, abs(b.z) + abs(b.w)) * smoothstep(0.06, 0.09, out) * 2 * less
    wide = 0.0023
  } else if (i < 2130.5) {
    // Two ribbons of light. Neighbours share their ends.
    const j = mod(i - 2067, 32), wing = i < 2098.5 ? -1 : 1, one = tipOf(j + 1, wing), two = tipOf(j, wing)
    const far = length(vec2(two.xy - one.xy)) + 0.00001
    from = vec3(one.xyz)
    to = vec3(two.xyz)
    ink = yours
    power = one.w > 0.55 ? 0 : smoothstep(0.002, 0.012, far) * min(0.014 / far, 1) * 0.35
    fade = sq(1 - mix(one.w, two.w, end) / 0.55) * smoothstep(0, 2, j + 1 - end)
    wide = 0.0017
    lift = 0.5
    code = 2
  } else {
    // The engines are where the ship has them, also when it banks.
    const glow = i > 2132.5 ? 1 : 0, off = glow > 0.5 ? 0 : (i - 2131.5) * 0.23, bank = told(3).y
    const back = vec2(-cos(nose), -sin(nose))
    const spot = vec2(me.xy + vec2(-back.y, back.x) * ((off * cos(bank) + 0.025 * sin(bank)) * 0.092) + back * 0.055)
    from = vec3(spot, high + (0.025 * cos(bank) - off * sin(bank)) * 0.092)
    to = vec3(spot + back * ((0.085 + 0.07 * min(length(me.zw), 1.4) + 0.004 * sin(time * 9 + i)) * (1 + glow * 0.5)), from.z)
    ink = vec3(0.12, 0.42, 1)
    power = (glow > 0.5 ? 0.4 : 4) * (1 - 0.6 * smoothstep(0.9, 1.8, length(me.zw))) * (0.35 + 0.65 * rest) * steadiness()
    wide = glow > 0.5 ? 0.026 : 0.0085
    lift = 0
    code = glow > 0.5 ? 3 : 3.3
  }
  const one = project(from.x, from.y, from.z + heightAt(from.x, from.y) * lift, eye)
  const two = project(to.x, to.y, to.z + heightAt(to.x, to.y) * lift, eye)
  const run = vec2((two.x - one.x) * ratio(), two.y - one.y)
  const unit = vec2(run / max(length(run), 0.00001))
  const thick = max(wide * FAR / one.z, 1.1 / res.y)
  const spot = vec2(mix(one.xy, two.xy, end) + unit / vec2(ratio(), 1) * (thick * (code < 1.5 ? end * 3 - 1.5 : 0)) + vec2(-unit.y / ratio(), unit.x) * (side * thick * 2))
  power = power * keep(vec2(one.xy))
  return { at: vec2(spot * 2 - 1), a: vec4(side, end, power * fade, code), b: vec4(ink, 0), hide: power < 0.01 }
}, s => {
  const a = vec4(clamp(s.a, -9, 9)), b = vec4(clamp(s.b, -9, 9)), kind = a.w, ink = vec3(b.rgb), x = a.x * a.x
  if (kind < 0.9) {
    // A shard is black metal that burns along the side where it broke off.
    const rim = 1 - abs(a.x) - abs(a.y)
    const broken = exp(-rim * 5) * smoothstep(-0.25, 0.15, a.x)
    const glow = a.z * (broken * 1.6 + 0.05)
    const cover = clamp(rim / max(fwidth(rim), 0.001), 0, 1)
    return vec4(vec3(ink * 0.35 + inkOf(floor(kind * 10 + 0.5)) * (glow + broken * 0.1) + sq(glow) * 0.35) * cover, cover)
  }
  if (kind < 1.5) {
    // Thin at its tail, bright at its head.
    const e = x * 4 / sq(0.45 + 0.55 * a.y)
    return vec4((ink * exp(-e * 1.6) * 0.85 + ink.g * exp(-e * 7) * 0.8) * (a.y * (0.3 + 0.7 * a.y) * smoothstep(1, 0.88, a.y) * a.z * 1.25), 0)
  }
  if (kind < 2.5) return vec4((ink * exp(-x * 3) + exp(-x * 16) * 0.35) * (smoothstep(1, 0.5, x) * a.z), 0)
  if (kind < 3.5) {
    // A flame: it narrows to its end. That of your ship has knots, as fast jets do.
    const fall = exp(-a.y * 3) * (1 - a.y) * smoothstep(0, 0.12, a.y) * (kind > 3.2 ? 1 + 0.5 * cos(a.y * 32 - 3) : 1)
    const thin = x / sq(1 - 0.6 * a.y)
    return vec4((ink * exp(-thin * 6) * 1.1 + exp(-thin * 28 - a.y * 5) * 1.7) * (fall * smoothstep(1, 0.5, x) * a.z), min(fall * exp(-thin * 6), 0.3))
  }
  if (kind < 4.5) {
    // A hot heart and four rays, turned by chance.
    const r = length(a.xy), rays = exp(-abs(a.x * a.y) * 98) * exp(-r * 2.9)
    return vec4((ink * (exp(-r * 3.6) * 0.75 + rays * 0.9 + exp(-r * 10.8) * 1.2) + max(ink.r, max(ink.g, ink.b)) * exp(-r * 10.8) * 1.2) * smoothstep(0.84, 0.4, r), 0)
  }
  const p = vec2(land(s.uv, b.w, vec4(clamp(told(6), -9, 9))) - a.xy)
  const off = length(p) - a.z, round = atan(p.y, p.x), fine = 0.3 * res.y * res.y
  if (kind > 5.5) {
    // The circle fills as the shockwave charges. A second line inside it says that it is ready.
    const full = told(5).w
    return vec4(ink * (exp(-off * off * fine) * (0.03 + step(fract(0.25 - round / TAU), full) * 0.1) + exp(-sq(off + 0.0077) * fine) * step(1, full) * 0.1), 0)
  }
  // A thin crest that draws strands of light behind it.
  const strand = sq(strandAt(round))
  return vec4(ink * (exp(-off * off * fine) * (0.5 + 0.6 * strand) + (off < 0 ? exp(off * 70) * 0.2 * strand * smoothstep(0, 0.08, a.z) : 0)), 0)
})

// ---------------------------------------------------------------- your ship

// Distance to the ship. x is to the right, y ahead, z up.
const craftAt = (q: vec3): number => {
  const x = abs(q.x)
  const body = egg(vec3(q - vec3(0, 0.1, 0.02)), vec3(9.090909, 1.041667, 10))
  const z = abs(q.z + x * x * 0.2), lead = x * 0.9021 + q.y * 0.4315 - 0.313
  const trail = -x * 0.4698 - q.y * 0.8827 - 0.3502
  const wing = max(max(max(lead * 0.2 + z * 0.98, lead), max(trail * 0.4 + z * 0.9165, trail)), x - 0.7)
  const fin = max(max(abs(x - 0.27 - (q.z - 0.02) * 0.4) - 0.011, abs(q.y + 0.5 + q.z * 0.8) - 0.17 + q.z * 0.3), abs(q.z - 0.13) - 0.14)
  const pod = max(length(vec2(x - 0.115, q.z - 0.025)) - 0.078, abs(q.y + 0.34) - 0.32)
  const hole = max(length(vec2(x - 0.115, q.z - 0.025)) - 0.058, q.y + 0.56)
  const k = 0.05, h = max(k - abs(body - wing), 0) / k
  return min(min(min(body, wing) - h * h * k * 0.25, fin), max(pod, -hole))
}

// What a line of sight from o along w meets of the ship, in its light. fine is how wide a point of the screen is there.
const craftOf = (o: vec3, w: vec3, right: vec3, up: vec3, fine: number): vec4 => {
  let t = 1.1
  let near = 9
  let best = 1.1
  for (let i = 0; i < 12; i++) {
    const gap = craftAt(vec3(o + w * t))
    if (gap < near) {
      near = gap
      best = t
    }
    if (gap < 0.0015 || t > 3.4) break
    t += max(gap * 0.95, 0.005)
  }
  const cover = smoothstep(fine, 0.001, near)
  if (cover <= 0) return vec4(0, 0, 0, 0)
  const q = vec3(o + w * best)
  let m = vec3(0, 0, 0)
  for (let i = 0; i < 4; i++) {
    const e = corner4(i)
    m = vec3(m + e * craftAt(vec3(q + e * 0.004)))
  }
  m = normalize(m)
  const x = abs(q.x), lead = x * 0.9021 + q.y * 0.4315 - 0.313, onWing = step(abs(q.z + x * x * 0.2), 0.06)
  // The wings swell, so that light runs across them.
  const m1 = normalize(vec3(m + vec3(q.x * 0.9, q.y * 0.55 + 0.15, 0) * onWing))
  const n = normalize(vec3(dot(m1, right), dot(m1, up), -dot(m1, w)))
  const gold = told(11).rgb, sun = told(12).rgb, ink = told(8).rgb
  // Black metal with fine seams, gold along the edges, a canopy of glass.
  const seams = smoothstep(0, fine, abs(x - 0.34)) * smoothstep(0, fine, abs(q.y + 0.2 + x * 0.3)) * smoothstep(0, fine, abs(lead + 0.1))
  const trim = max(smoothstep(-0.004 - fine / max(abs(dot(m, w)), 0.3), -0.004, lead) * smoothstep(0.05, 0.12, x) * onWing, smoothstep(0.25, 0.25 + fine, q.z) * step(0.2, x) * 0.6)
  const dome = egg(vec3(q - vec3(0, 0.4, 0.08)), vec3(16.129032, 4, 13.333333))
  const glass = smoothstep(fine * 0.3, 0, dome) * step(0.05, q.z)
  const key = max(dot(n, vec3(0.66, 0.6, 0.45)), 0)
  const s1 = max(dot(n, vec3(0.66, 0.6, 0.45)) * n.z * 2 - 0.45, 0)
  const s4 = sq(sq(s1))
  const low = max(0.42 - n.y * 0.67 - n.z * 0.25, 0)
  const rim = pow(1 - clamp(n.z, 0.12, 1), 3) * step(near, 0.002)
  // What it mirrors: the sun, a soft strip of light over the horizon, the sheet below.
  const strip = exp(-sq(((n.y * 0.86 + n.x * 0.5) * n.z * 2 - 0.42) * 4.2))
  const steady = steadiness(), speed = length(told(2).zw)
  const mirror = vec3(sun * ((s4 * 0.35 + pow(s1, 60) * 5 / (1 + 4 * speed)) * steady) + vec3(0.6, 0.74, 1) * (strip * 0.42 + 0.03) + ink * (low * 0.6 + 0.04))
  const paint = vec3(vec3(0.017, 0.018, 0.022) * (0.35 + 0.65 * seams))
  let color = vec3(paint * (sun * key * 2.4 + 0.15) + mirror * ((0.1 + rim * 0.55) * (0.55 + 0.45 * seams) * (1 + glass * 1.6)))
  // The gold edges are lit as the wing is, as they are too thin for a side of their own.
  const top = max(right.z * 0.66 + up.z * 0.6 - w.z * 0.45, 0)
  // In the shade gold is deeper, not only darker.
  const sheen = (1 + 0.9 * exp(-told(5).z * 3.5)) * (0.45 + 0.5 * top + s4 * 0.3) * (0.55 + 0.75 * x) * steady
  const deep = vec3(gold * mix(gold, vec3(1, 1, 1), clamp(sheen, 0, 1)))
  color = vec3(color * (1 - trim) + deep * (sheen * trim / (1 + 2 * speed)) + gold * (smoothstep(fine * 0.8, 0, abs(dome - 0.006)) * step(0.04, q.z) * 0.16))
  // Burning engines, and their light on the tail.
  const hollow = length(vec2(x - 0.115, q.z - 0.025))
  const burn = smoothstep(0.066, 0.05, hollow) * step(q.y, -0.55)
  color = vec3(mix(color, mix(vec3(0.8, 0.93, 1.05), vec3(0.06, 0.25, 0.9), smoothstep(0.01, 0.055, hollow)), burn) + vec3(0.1, 0.3, 0.7) * (smoothstep(-0.35, -0.75, q.y) * exp(-abs(x - 0.115) * 9) * 0.09))
  color = vec3(color + vec3(1, 0.06, 0.03) * told(1).y * (0.03 + rim * 0.4))
  // What races is blurred: only soft tones are left of it, and the place shines through, so that it does not flash where it passes.
  const rest = 1 - 0.3 * smoothstep(0.3, 1.2, speed)
  const race = smoothstep(0.9, 2, speed)
  const blurred = vec3(vec3(0.035, 0.038, 0.045) * (0.3 + 2.4 * key) + gold * (trim * 0.1))
  return vec4(vec3(mix(color * rest, blurred, race * 0.8) * cover), cover * (0.8 + 0.2 * rest) * (1 - 0.45 * race))
}

const craft = shapes({ count: 4, instances: 1, cover: 0.025, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const me = sure(2), nose = sure(7).w, bank = sure(3).y
  const c = project(me.x, me.y, heightAt(me.x, me.y) * 0.5 + 0.045, sure(6))
  const wide = 0.092 * FAR / c.z
  // The directions of the screen, seen from the ship: turned to where it looks, then banked.
  const cb = cos(bank), sb = sin(bank), right0 = into(vec3(1, 0, 0), nose, 0)
  const up0 = into(vec3(0, C, S), nose, 0), w0 = into(vec3(0, S, -C), nose, 0)
  const right = vec3(right0.x * cb - right0.z * sb, right0.y, right0.x * sb + right0.z * cb)
  const up = vec3(up0.x * cb - up0.z * sb, up0.y, up0.x * sb + up0.z * cb)
  const w = vec3(w0.x * cb - w0.z * sb, w0.y, w0.x * sb + w0.z * cb)
  // Near the rim of the window it is seen a little from the side.
  const off = vec2((c.x - middle().x) * ratio() / FAR, (c.y - 0.5) / FAR)
  const sight = vec3(w + right * off.x + up * off.y), across = vec3(right - w * off.x)
  const upwards = vec3(up - w * off.y)
  // A frame along the ship. Its sides lean in as much as nose, tail, wing tips and fins let them.
  const px = [0, 0, 0.7, -0.7, 0.37, -0.37]
  const py = [1.06, -0.86, -0.75, -0.75, -0.8, -0.8]
  const pz = [0.02, 0.02, -0.1, -0.1, 0.27, 0.27], flat0 = vec2(across.y, upwards.y)
  const axis = normalize(flat0), side = mod(v, 2) * 2 - 1
  let room = 9
  let lean = 0
  let tail = 0
  for (let k = 0; k < 8; k++) {
    let far = 0
    for (let i = 0; i < 6; i++) {
      const p = vec3(px[i]!, py[i]!, pz[i]!)
      const at = vec2(dot(across, p), dot(upwards, p))
      tail = min(tail, dot(at, axis))
      far = max(far, (at.y * axis.x - at.x * axis.y) * side + k * 0.08 * dot(at, axis))
    }
    if (far < room) {
      room = far
      lean = k * 0.08
    }
  }
  const along = v < 1.5 ? tail - 0.055 : 1.06 * length(flat0) + 0.055
  const aside = side * max(room + 0.055 - lean * along, 0.02)
  const x = axis.x * along - axis.y * aside, y = axis.y * along + axis.x * aside
  return { at: vec2((c.x + x * wide / ratio()) * 2 - 1, (c.y + y * wide) * 2 - 1), a: vec4(vec3(right * x + up * y - sight * 2.2), 0), b: vec4(sight, 1.4 / (wide * res.y)) }
}, s => {
  const o = vec3(clamp(s.a.xyz, -9, 9)), w = normalize(vec3(s.b.xyz)), across = vec3(dx(o)), upwards = vec3(dy(o))
  const right = normalize(across), up = normalize(upwards)
  // Two lines of sight for each point, for smooth edges.
  let sum = vec4(0, 0, 0, 0)
  for (let i = 0; i < 2; i++) {
    sum = vec4(sum + craftOf(vec3(o + (across + upwards * 3) * (i * 0.25 - 0.125)), w, right, up, s.b.w) * 0.5)
  }
  return sum
})

// ---------------------------------------------------------------- numbers

const digit = (x: number, y: number, value: number, count: number): number => {
  const col = floor(x)
  if (col < 0 || col >= count || y < -0.2 || y > 1.2) return 1
  const n = mod(floor(value / pow(10, count - 1 - col) + 0.0005), 10)
  return glyph(n, (fract(x) - 0.5) * 1.05, y - 0.5)
}

// Where they stand (xy), and how tall they are: to the right of the message box, or above its right end where there is no room.
const board = (): vec3 => {
  const from = composer.z > 0.1 ? composer.z : 0.8, beside = (1 - from) * ratio()
  if (beside > 0.1) return vec3((from + 1) * 0.5, max((composer.y + composer.w) * 0.5, 0.075), min(0.05, beside * 0.24))
  return vec3(from - 0.035 / ratio(), composer.w + 0.038, 0.022)
}

// Points, combo, best and level.
const hud = shapes({ count: 4, instances: 1, cover: 0.044, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const b = board(), hx = (mod(v, 2) * 2 - 1) * 2.5, hy = floor(v / 2) * 3.2 - 1.2
  return { at: vec2((b.x + hx * b.z / ratio()) * 2 - 1, (b.y + hy * b.z) * 2 - 1), a: vec4(hx, hy, 0.9 / (b.z * size.y), 0) }
}, s => {
  const now = told(0), x = s.a.x, y = s.a.y, soft = s.a.z, cool = told(11).rgb
  // Three numbers: the points, and below them the best and the level.
  const low = y < -0.2, left = x < 0.5
  const near = digit(low ? (x + (left ? 1.42 : -0.86)) / 0.33 : x / 0.74 + 2, low ? (y + 0.78) / 0.46 : y, low ? (left ? now.w : min(1 + floor(now.x / 50), 99)) : now.x, low && !left ? 2 : 4)
  const big = low ? 1 : near, small = low && left ? near * 0.46 : 1, level = low && !left ? near * 0.46 : 1
  const mark = max(abs(y + 0.46 + abs(x - 0.64) * 1.33) * 0.6, abs(x - 0.64) - 0.09)
  const lit = smoothstep(0.062 + soft, 0.062 - soft, big)
  const thin = smoothstep(0.034 + soft, 0.034 - soft, small)
  const high = smoothstep(0.034 + soft, 0.034 - soft, min(level, mark))
  const bar = smoothstep(soft, -soft, max(abs(y - 1.36) - 0.028, abs(x) - 1.42)) * (0.16 + 0.84 * step(x, now.y * 0.284 - 1.42))
  const halo = exp(-max(big - 0.05, 0) * 15) * 0.3 * (1 + told(1).w) * smoothstep(-0.2, 0.05, y) * smoothstep(1.2, 0.95, y) * smoothstep(1.48, 1.3, abs(x))
  const plate = smoothstep(1.2, 0.1, length(vec2(x / 2.1, (y - 0.3) / 1.4)))
  const ink = vec3(vec3(mix(vec3(1, 1, 1), cool, 0.12)) * lit * 0.95 + cool * halo + vec3(0.5, 0.56, 0.66) * thin * 0.75 + cool * (high * 0.9 + bar * 0.8))
  const solid = clamp(lit + thin + high + bar, 0, 1)
  return vec4(ink * (0.55 + 0.45 * solid), max(plate * 0.45, solid))
})

// ---------------------------------------------------------------- the picture

// Darker where words have no box of their own: the sidebar and the message box.
const quiet = (uv: vec2): number => {
  const side = smoothstep(430, 170, uv.x * size.x) * step(900, size.x) * 0.66
  const q = vec2(abs(uv - (composer.xy + composer.zw) * 0.5) * size - (composer.zw - composer.xy) * 0.5 * size + 18)
  const boxed = step(0.1, composer.z) * smoothstep(1, -1, length(max(q, vec2(0, 0))) + min(max(q.x, q.y), 0) - 18) * 0.6
  return 1 - max(side, boxed)
}

// Light as the film takes it.
const tone = (light: vec3, glass: number): vec3 => {
  const color = vec3(light * glass)
  return vec3(clamp(color * (color * 2.51 + 0.03) / (color * (color * 2.43 + 0.59) + 0.14), 0, 1))
}

// What is bright enough to shine beyond its borders, and very little of the rest: the soft picture of the last second is made of that. It
// is missing where something solid hides the place. Its alpha is how light the finished picture is there, for the guard.
const spark: Buffer = buffer({ scale: 0.25, float: 16, filter: 'mipmap' }, p => {
  const o = vec2(0.25 / res), one = stage.sample(vec2(p.uv - o)), two = stage.sample(vec2(p.uv + o))
  const three = stage.sample(vec2(p.uv.x + o.x, p.uv.y - o.y))
  const four = stage.sample(vec2(p.uv.x - o.x, p.uv.y + o.y))
  const all = vec4((one + two + three + four) * 0.25)
  const glow = bloom.sample(p.uv)
  const seen = vec3(tone(vec3((one.rgb + two.rgb) * 0.5 + glow.rgb), glow.w) + tone(vec3((three.rgb + four.rgb) * 0.5 + glow.rgb), glow.w))
  const top = max(all.x, max(all.y, all.z))
  return vec4(vec3(all.rgb * (0.03 * smoothstep(0.15, 0, all.w) + max(top - 0.6, 0) / max(top, 0.01))), dot(seen, vec3(0.15, 0.3, 0.06)))
})

// Light spreads: ever wider and fainter. The rim is red when you were hit. Its alpha is how much light the lens lets through.
const bloom: Buffer = buffer({ scale: 0.25, float: 16 }, p => {
  let sum = vec3(0, 0, 0)
  for (let k = 0; k < 6; k++) {
    const w = pow(2, k) / size.y * 3.4, o = vec2(w / ratio(), w)
    sum = vec3(sum + (spark.sample(vec2(p.uv + o), k).rgb + spark.sample(vec2(p.uv - o), k).rgb + spark.sample(vec2(p.uv.x + o.x, p.uv.y - o.y), k).rgb + spark.sample(vec2(p.uv.x - o.x, p.uv.y + o.y), k).rgb) / (1.35 + k * 0.35))
  }
  const rim = length(vec2((p.uv - 0.5) * vec2(1, 0.8)))
  return vec4(sum * 0.07 + vec3(1, 0.03, 0.03) * (told(1).y * 0.09 * smoothstep(0.42, 0.71, rim)), quiet(p.uv) * (1.12 - rim * rim * 0.9))
})

// ---------------------------------------------------------------- the guard against flashing

// How large the window is: things that flash cover more of a large one, so the guard is stricter there.
const large = (): number => clamp((size.y - 800) / 400, 0, 1.5)

// How often each point swings between light and dark: x its last extreme, y direction and the swings of the last
// three half seconds (one digit each), z whether that is too often, w whether this half second is an odd one.
const guard: Buffer = buffer({ scale: 0.125, float: 16, filter: 'mipmap' }, p => {
  const old = guard.at(p.cell)
  // The mean of four by four points, as thin lines that move are no flashes.
  const v = spark.sample(vec2(p.uv + 2 / size), 0).w
  const way = old.y < 0 ? -1 : 1
  const swings = abs(old.x - v) > 0.07 && (old.x - v) * way > 0
  const beat = fract(time * 2), odd = mod(floor(time * 2), 2), kept = floor(max(abs(old.y) - 0.5, 0))
  const all = abs(old.w - odd) > 0.5 ? mod(kept, 100) * 10 : kept
  const next = swings && mod(all, 10) < 8.5 ? all + 1 : all
  const count = mod(next, 10) + mod(floor(next / 10), 10) + floor(next / 100) * (1 - beat)
  return vec4(swings ? v : way > 0 ? max(old.x, v) : min(old.x, v), (swings ? -way : way) * (1 + next), smoothstep(4.75 - 0.25 * large(), 6.25 - 0.35 * large(), count), odd)
})

// Only where a large patch flashes too often, its light is held back for a moment. z is 1 at your ship, which is spared, but not while it
// races; w is how far it has come to rest again since then.
const calm: Buffer = buffer({ scale: 0.0625, float: 16 }, p => {
  const old = calm.sample(p.uv).y, o = vec2(48 / size)
  const here = (guard.sample(vec2(p.uv.x - o.x, p.uv.y - o.y), 3).z + guard.sample(vec2(p.uv.x + o.x, p.uv.y - o.y), 3).z + guard.sample(vec2(p.uv.x - o.x, p.uv.y + o.y), 3).z + guard.sample(vec2(p.uv.x + o.x, p.uv.y + o.y), 3).z) * 0.25
  const want = smoothstep(0.16 - 0.04 * large(), 0.42 - 0.08 * large(), guard.sample(p.uv, 2.5).z) * smoothstep(0, 0.22 - 0.03 * large(), here)
  const held = mix(old, want, 1 - exp(-dt * (want > old ? 40 : 3.2)))
  // The numbers stay clear.
  const my = told(2), me = project(my.x, my.y, 0.04, told(6)), b = board()
  const ship = length(vec2((p.uv.x - me.x) * ratio(), p.uv.y - me.y))
  const rested = min(smoothstep(1.6, 0.9, length(my.zw)) * (1 - ringAt(vec2(me.xy))), calm.at(p.cell).w + dt)
  const words = max(abs(p.uv.x - b.x) * ratio() / 1.7, abs(p.uv.y - b.y) / 1.3) / b.z
  return vec4(held * smoothstep(0.9, 1.3, words), held, exp(-sq(ship * ship * 70)) * rested * (0.95 - 0.2 * large()), rested)
})

export default shader({
  fps: 60,
  passes: [grain, wrecks, relics, gasses, giants, album, game, flock, splat, splats, wave, memory, stage, birds, foes, cubes, lights, craft, hud, spark, bloom, guard, calm, picture(p => {
    // Where the guard steps in, what differs from the picture of the last second is held back. Small differences may stay: they do not
    // flash, and the place would look dull without them.
    const glow = vec4(clamp(bloom.sample(p.uv), -99, 99))
    const still = tone(vec3(clamp(memory.sample(vec2(p.uv.x, 0.20588 + 0.20588 * clamp(p.uv.y, 0.01, 0.99))).rgb, -99, 99)), glow.w)
    const now = vec4(clamp(stage.sample(p.uv), -99, 999))
    const off = vec3(tone(vec3(now.rgb + glow.rgb), glow.w) - still)
    // Your ship stays solid all the same, as long as it does not race and no new place sweeps over it.
    const held = vec4(clamp(calm.sample(p.uv), 0, 9))
    const tight = held.x * (1 - held.z * smoothstep(0.6, 0.9, now.a))
    const more = abs(dot(off, vec3(0.3, 0.5, 0.2)))
    const c = vec3(pow(vec3(still + off / (1 + tight * 20 * more * smoothstep(0, 0.08, more))), vec3(0.4545, 0.4545, 0.4545)))
    // A little grain, against bands.
    return vec4(vec3(clamp(c + (fract(52.9829 * fract(p.pixel.x * 0.06711 + p.pixel.y * 0.00584)) - 0.5) * 0.008, 0, 1)), 1)
  })],
})

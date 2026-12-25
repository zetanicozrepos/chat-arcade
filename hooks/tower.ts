import { type Buffer, abs, atan, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, log, max, min, mix, mod, normalize, picture, pointers, pow, res, shader, shapes, sign, sin, size, smoothstep, sqrt, step, time, vec2, vec3, vec4 } from 'claude-code/shader'

// Tower: stack the slabs, from a sunset above the clouds to the edge of the world.
// Lengths are in units: a full slab is 1.7 wide, a floor 0.6 high.
const TAU = 6.2831853
const FLOOR = 0.6
const FULL = 1.7
const LEDGE = 0.045
const HOVER = 0.26

// Where the sunlight comes from: x to the lower right, y up, z to the lower left.
const SUN = vec3(0.6183, 0.4588, -0.6382)

// How bright red, green and blue look.
const EYE = vec3(0.32, 0.55, 0.22)

const sq = (x: number): number => {
  return x * x
}

const ratio = (): number => {
  return size.x / size.y
}

// A random number for a pair of numbers, the same on every machine and in every pass.
const noise = (a: number, b: number): number => {
  const x = fract(a * 0.1031)
  const y = fract(b * 0.1137)
  const z = fract(a * 0.0973 + 0.3)
  const w = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33)
  return fract((x + y + 2 * w) * (z + w))
}

// The colours of the five hours, from n to n + 1: sunset, pink dusk, night with northern lights, stars, the edge of the world.
const hourOf = (k: number, n: number): vec4 => {
  let a = vec3(0, 0, 0)
  let b = vec3(0, 0, 0)
  const i = floor(n)
  if (k < 0.5) {
    // The sun, or the moon.
    const list = [vec3(1.05, 0.5, 0.235), vec3(0.72, 0.32, 0.28), vec3(0.33, 0.47, 0.62), vec3(0.38, 0.46, 0.8), vec3(0.8, 0.68, 0.58), vec3(1.05, 0.5, 0.235)]
    a = list[i]!
    b = list[i + 1]!
  } else if (k < 1.5) {
    // Light from the sky above.
    const list = [vec3(0.065, 0.085, 0.22), vec3(0.13, 0.095, 0.26), vec3(0.045, 0.1, 0.17), vec3(0.05, 0.065, 0.18), vec3(0.07, 0.1, 0.2), vec3(0.065, 0.085, 0.22)]
    a = list[i]!
    b = list[i + 1]!
  } else if (k < 2.5) {
    // Light from the clouds below.
    const list = [vec3(0.16, 0.07, 0.1), vec3(0.25, 0.1, 0.17), vec3(0.03, 0.1, 0.11), vec3(0.045, 0.055, 0.16), vec3(0.06, 0.14, 0.3), vec3(0.16, 0.07, 0.1)]
    a = list[i]!
    b = list[i + 1]!
  } else if (k < 3.5) {
    // Lamps and windows.
    const list = [vec3(0.95, 0.5, 0.2), vec3(1, 0.52, 0.22), vec3(1.1, 0.58, 0.25), vec3(1.1, 0.58, 0.25), vec3(1.05, 0.56, 0.25), vec3(0.95, 0.5, 0.2)]
    a = list[i]!
    b = list[i + 1]!
  } else if (k < 4.5) {
    // Haze far away.
    const list = [vec3(0.27, 0.115, 0.13), vec3(0.22, 0.09, 0.19), vec3(0.012, 0.045, 0.055), vec3(0.016, 0.02, 0.065), vec3(0.01, 0.03, 0.07), vec3(0.27, 0.115, 0.13)]
    a = list[i]!
    b = list[i + 1]!
  } else if (k < 5.5) {
    // The sky: at the top, in the middle, at the horizon.
    const list = [vec3(0.016, 0.024, 0.085), vec3(0.02, 0.022, 0.1), vec3(0.003, 0.008, 0.02), vec3(0.002, 0.003, 0.014), vec3(0.001, 0.0015, 0.005), vec3(0.016, 0.024, 0.085)]
    a = list[i]!
    b = list[i + 1]!
  } else if (k < 6.5) {
    const list = [vec3(0.075, 0.045, 0.13), vec3(0.12, 0.05, 0.17), vec3(0.006, 0.022, 0.035), vec3(0.006, 0.007, 0.03), vec3(0.002, 0.004, 0.012), vec3(0.075, 0.045, 0.13)]
    a = list[i]!
    b = list[i + 1]!
  } else if (k < 7.5) {
    const list = [vec3(0.34, 0.125, 0.1), vec3(0.42, 0.13, 0.2), vec3(0.015, 0.055, 0.06), vec3(0.022, 0.026, 0.085), vec3(0.01, 0.04, 0.1), vec3(0.34, 0.125, 0.1)]
    a = list[i]!
    b = list[i + 1]!
  } else if (k < 8.5) {
    // Clouds in the light and in the shade.
    const list = [vec3(1.1, 0.46, 0.25), vec3(0.85, 0.33, 0.36), vec3(0.1, 0.22, 0.25), vec3(0.16, 0.2, 0.36), vec3(0.16, 0.3, 0.6), vec3(1.1, 0.46, 0.25)]
    a = list[i]!
    b = list[i + 1]!
  } else if (k < 9.5) {
    const list = [vec3(0.085, 0.052, 0.15), vec3(0.06, 0.045, 0.14), vec3(0.008, 0.02, 0.035), vec3(0.008, 0.01, 0.034), vec3(0.008, 0.016, 0.04), vec3(0.085, 0.052, 0.15)]
    a = list[i]!
    b = list[i + 1]!
  } else if (k < 10.5) {
    // The numbers.
    const list = [vec3(1, 0.72, 0.5), vec3(1, 0.66, 0.74), vec3(0.45, 1, 0.8), vec3(0.62, 0.75, 1), vec3(0.6, 0.85, 1), vec3(1, 0.72, 0.5)]
    a = list[i]!
    b = list[i + 1]!
  } else if (k < 11.5) {
    // How much there is of: stars, northern lights, the edge of the world.
    const list = [vec3(0, 0, 0), vec3(0.3, 0, 0), vec3(0.6, 1, 0), vec3(1, 0.1, 0), vec3(0.9, 0, 1), vec3(0, 0, 0)]
    a = list[i]!
    b = list[i + 1]!
  } else if (k < 12.5) {
    // The height of the sun, its brightness, the moon.
    const list = [vec3(0.44, 1, 0), vec3(0.37, 0.8, 0), vec3(0.3, 0, 0), vec3(0.8, 0, 1), vec3(0.4, 0, 1), vec3(0.44, 1, 0)]
    a = list[i]!
    b = list[i + 1]!
  }
  return vec4(vec3(mix(a, b, smoothstep(0, 1, fract(n)))), 1)
}

const hour = (k: number): vec3 => {
  return game.at(vec2(k, 2)).rgb
}

// ---------------------------------------------------------------- the game

// Row 0: 0 points, combo, combo time, best. 1 light, hurt, how far the view rose, joy. 2 the slab that slides: its floor, its swing,
//        what happened last (1 cut, 2 perfect, 3 lost, 4 a new tower), how long ago. 3 the top floor: place x z, widths x z.
//        4 what fell: place x z, widths x z. 5 the view: height, speed, floor of what fell, which way it slid.
//        6 a slow look around with the mouse. 7 where the middle of the top floor was before it was cut.
// Row 1: the last 16 floors: place x z, widths x z. Row 2: the colours of the hour.

// How hard it has become: 0 at the start, towards 1 as the score grows.
const hard = (): number => {
  const points = game.at(vec2(0, 0)).x
  return points / (points + 260)
}

const swing = (phase: number): number => {
  return sin(phase) * 2.1
}

// Where the mouse is, from the middle of the window; z is 1 while there is one, w on the frame of a click.
const mouse = (): vec4 => {
  let spot = vec4(0, 0, 0, 0)
  for (const q of pointers) {
    if (q.gone <= 0) {
      spot = vec4(q.where.x - 0.5, q.where.y - 0.5, 1, max(spot.w, q.down > 0.5 && q.age <= 0 ? 1 : 0))
    }
  }
  return spot
}

// Without a mouse it plays by itself: mostly close, often perfect, and careful when the tower gets thin.
const aims = (now: vec4, top: vec4): number => {
  const axis = mod(now.x, 2)
  const off = swing(now.y) - mix(top.x, top.y, axis)
  const wide = min(top.z, top.w)
  const miss = noise(now.x, 5) < 0.45 || wide < 0.8 ? 0.05 : 0.12 + 0.1 * noise(now.x, 7)
  const late = now.x > 64 ? 5 : 0
  const pause = 1 + (now.x > 3.5 && noise(now.x, 10) < 0.3 ? 1.6 / (1 + 1.6 * hard()) : 0)
  return now.w > pause && (abs(off) < miss + late && (late > 0 || miss < 0.06 || abs(off) > 0.1)) ? 1 : 0
}

const game: Buffer = buffer({ size: [16, 3], float: 32, filter: 'nearest' }, p => {
  const now = game.at(vec2(2, 0))
  const top = game.at(vec2(3, 0))
  if (p.cell.y > 1.5) {
    return hourOf(p.cell.x, mod(game.at(vec2(1, 0)).x, 5))
  }
  const start = now.x < 0.5 || now.z > 2.5 && now.z < 3.5 && now.w > 1.5
  const axis = mod(now.x, 2)
  const at = swing(now.y)
  const rest = mix(top.x, top.y, axis)
  const wide = mix(top.z, top.w, axis)
  const off = at - rest
  const hand = mouse()
  const free = (now.z > 2.5 ? step(4, now.z) * step(1.2, now.w) : step(0.28, now.w)) * step(0.5, now.x)
  const press = free > 0.5 && (hand.z > 0.5 ? hand.w : aims(now, top)) > 0.5
  const good = press && abs(off) < 0.1
  const lost = press && wide - abs(off) < 0.06
  if (p.cell.y > 0.5) {
    // The floors: one is written when a slab lands.
    const old = game.at(p.cell)
    if (start) {
      return vec4(0, 0, FULL, FULL)
    }
    if (press && !lost && abs(mod(now.x, 16) - p.cell.x) < 0.5) {
      const width = good ? min(wide + 0.05, FULL) : wide - abs(off)
      const spot = good ? rest : rest + off * 0.5
      return vec4(mix(spot, top.x, axis), mix(top.y, spot, axis), mix(width, top.z, axis), mix(top.w, width, axis))
    }
    return old
  }
  if (p.cell.x < 0.5) {
    const old = game.at(vec2(0, 0))
    const combo = good ? min(old.y + 1, 10) : press ? 0 : old.y
    const points = lost ? 0 : press ? min(old.x + 1 + (good ? combo : 0), 9999) : old.x
    return vec4(points, combo, 0, max(old.w, points))
  }
  if (p.cell.x < 1.5) {
    // The hour changes every 50 points; after a loss the evening comes back while the view glides down.
    const old = game.at(vec2(1, 0))
    const goal = floor(game.at(vec2(0, 0)).x / 50)
    const from = goal < old.x - 1.4 && old.x > 5 ? mod(old.x, 5) : old.x
    const light = goal > from + 1.6 ? goal : from + clamp(goal - from, -1.6 * dt, 1.6 * dt) * smoothstep(0, 0.35, abs(goal - from) + 0.02)
    return vec4(light, max(lost ? 0.4 : 0, old.y * exp(-dt * 1.8)), old.z + max(game.at(vec2(5, 0)).y, -2.5) * dt * 0.02, max(good ? 1 : 0, old.w * exp(-dt * 2.4)))
  }
  if (p.cell.x < 2.5) {
    if (start) {
      return vec4(1, 1.5708, now.x < 0.5 ? 0 : 4, now.x < 0.5 ? 1 : 0)
    }
    if (press) {
      return lost ? vec4(now.x, now.y, 3, 0) : vec4(now.x + 1, mod(now.x, 4) < 1.5 ? 1.5708 : 4.7124, good ? 2 : 1, 0)
    }
    const go = now.z > 2.5 && now.z < 3.5 ? 0 : smoothstep(0.2, 0.8, now.w)
    return vec4(now.x, mod(now.y + dt * go * (1 + 1.6 * hard()), TAU), now.z, min(now.w + max(dt, 0.001), 99))
  }
  if (p.cell.x < 3.5) {
    if (start) {
      return vec4(0, 0, FULL, FULL)
    }
    if (press && !lost) {
      const width = good ? min(wide + 0.05, FULL) : wide - abs(off)
      const spot = good ? rest : rest + off * 0.5
      return vec4(mix(spot, top.x, axis), mix(top.y, spot, axis), mix(width, top.z, axis), mix(top.w, width, axis))
    }
    return top
  }
  if (p.cell.x < 4.5) {
    if (press) {
      const far = lost ? at : good ? at : rest + sign(off) * (wide + abs(off)) * 0.5
      const bit = lost ? wide : good ? 0 : abs(off)
      return vec4(mix(far, top.x, axis), mix(top.y, far, axis), mix(bit, top.z, axis), mix(top.w, bit, axis))
    }
    return game.at(vec2(4, 0))
  }
  if (p.cell.x < 5.5) {
    const old = game.at(vec2(5, 0))
    if (start) {
      return vec4(now.x < 0.5 ? 1 : 4.2, now.x < 0.5 ? 0 : -6, 0, 0)
    }
    const fall = press ? vec2(now.x, axis) : old.zw
    if (now.z > 2.5 && now.z < 3.5) {
      const speed = -4.5 * smoothstep(0.35, 1.5, now.w)
      return vec4(old.x + speed * dt, speed, fall)
    }
    // The view follows slowly, like a weight on a soft spring.
    const speed = old.y + (1.7 * (now.x - old.x) - 2.6 * old.y) * min(dt, 0.05)
    return vec4(old.x + speed * dt, speed, fall)
  }
  if (p.cell.x > 6.5) {
    const old = game.at(vec2(7, 0))
    return start ? vec4(0, 0, 0, 0) : press && !lost ? vec4(mix(good ? rest : at, top.x, axis), mix(top.y, good ? rest : at, axis), 0, 0) : old
  }
  const old = game.at(vec2(6, 0))
  return vec4(mix(old.xy, vec2(hand.xy * hand.z), 1 - exp(-dt * 0.7)), 0, 0)
})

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

// ---------------------------------------------------------------- small shapes, as distances

const box2 = (x: number, y: number, hx: number, hy: number): number => {
  const a = abs(x) - hx
  const b = abs(y) - hy
  return length(vec2(max(a, 0), max(b, 0))) + min(max(a, b), 0)
}

const box3 = (x: number, y: number, z: number, hx: number, hy: number, hz: number): number => {
  const a = abs(x) - hx
  const b = abs(y) - hy
  const c = abs(z) - hz
  return length(vec3(max(a, 0), max(b, 0), max(c, 0))) + min(max(a, max(b, c)), 0)
}

// An opening with straight sides and a round top.
const gate = (x: number, y: number, r: number, top: number): number => {
  return length(vec2(x, max(y - top, 0))) - r
}

// ---------------------------------------------------------------- the floors, made once

// Eight kinds of floor. Half the width of one bay of each.
const bayOf = (kind: number): number => {
  const list = [0.17, 0.17, 0.2125, 0.17, 0.2125, 0.10625, 0.2125, 0.17]
  return list[floor(kind)]!
}

// Leaves: a surface with many small bumps.
const leaves = (x: number, y: number, z: number): number => {
  return (sin(x * 63 + sin(y * 47) * 1.4) * sin(y * 58 + 1) * sin(z * 61 + 2) + sin(x * 139 + 4) * sin(y * 127) * 0.35) * 0.012
}

// One bay of a floor: x along the wall, y up, z out of it. The front is z = 0, stone is where this is below 0.
const bay = (q: vec3, kind: number, part: number): number => {
  const h = bayOf(kind)
  const x = mod(q.x + h, h * 2) - h
  const y = q.y
  const z = q.z
  const c = h - abs(x)
  // The ground, the band under the ledge, and the ledge.
  let d = min(y, min(max(0.47 - y, z), max(0.5 - y, z - 0.045)))
  if (kind < 0.5) {
    // A loggia: slim columns carry round arches, and a lamp hangs in each.
    const wall = max(max(0.3 - y, 0.13 - length(vec2(x, y - 0.3))), abs(z + 0.04) - 0.04)
    const column = max(length(vec2(c, z + 0.04)) - 0.022, y - 0.3)
    const caps = min(box3(c, y - 0.29, z + 0.04, 0.036, 0.012, 0.036), box3(c, y - 0.115, z + 0.04, 0.032, 0.015, 0.032))
    const rail = box2(y - 0.05, z + 0.04, 0.05, 0.026)
    const back = max(z + 0.32, min(-gate(x, y, 0.06, 0.2), z + 0.36))
    const lamp = length(vec3(x, y - 0.35, z + 0.17)) - 0.02
    d = min(d, min(min(min(wall, column), min(caps, rail)), min(back, lamp)))
  } else if (kind < 1.5) {
    // Tall windows between flat pilasters.
    const hole = max(gate(x, y, 0.078, 0.33), 0.11 - y)
    const wall = max(z + 0.014, min(-hole, z + 0.085))
    const frame = max(abs(hole - 0.016) - 0.011, abs(z + 0.02) - 0.02)
    const sill = box3(x, y - 0.1, z + 0.03, 0.115, 0.013, 0.03)
    const bars = max(min(abs(x), abs(y - 0.3)) - 0.005, max(hole, abs(z + 0.075) - 0.012))
    d = min(d, min(min(wall, frame), min(min(sill, bars), max(c - 0.026, z + 0.002))))
  } else if (kind < 2.5) {
    // Deep balconies: a glass door with light behind it, a box of flowers, vines over the front.
    const hole = length(vec2(x, max(y - 0.3, 0) * 1.5)) - 0.165
    const wall = max(z, -max(hole, 0.045 - y))
    const back = max(z + 0.21, min(-box2(x, y - 0.18, 0.08, 0.15), z + 0.23))
    const pot = box3(x, y - 0.08, z + 0.045, 0.158, 0.034, 0.038)
    const n = floor(x / 0.079 + 0.5)
    const bush = length(vec3(x - n * 0.079, (y - 0.135 - 0.012 * sin(n * 5)) * 1.1, z + 0.045)) - 0.036 - 0.008 * sin(n * 9 + 1) + leaves(x, y, z)
    const reach = 0.075 - 0.045 * sin(x * 41 + 1) * sin(x * 19 + part)
    const vine = max(max(abs(z + 0.009) - 0.007, y - 0.13), reach - 0.03 - y) + leaves(x, y, z) * 0.7
    d = min(d, min(min(wall, back), min(pot, min(max(bush, abs(x) - 0.158), max(vine, abs(x) - 0.155)))))
  } else if (kind < 3.5) {
    // A broad band of mosaic between two mouldings; a round window now and then.
    const port = length(vec2(x, y - 0.265)) - 0.074 + 9 * abs(part - 2)
    const wall = max(z + 0.016 - 0.01 * step(0.125, abs(y - 0.265)), min(-port, z + 0.075))
    const lines = length(vec2(abs(y - 0.265) - 0.135, z + 0.011)) - 0.012
    const ring = length(vec2(port - 0.008, z + 0.01)) - 0.014
    const foot = max(y - 0.045, z)
    d = min(d, min(min(wall, foot), min(lines, ring)))
  } else if (kind < 4.5) {
    // Open stairs along the wall, slim columns on the landings, a narrow window behind.
    const run = x + h
    const n = min(floor(run / 0.05), 7)
    const next = length(vec2(max((n + 1) * 0.05 - run, 0), max(y - 0.07 - n * 0.036, 0))) + 9 * step(6.5, n)
    const stair = max(min(y - 0.034 - n * 0.036, next), z + 0.012)
    const slit = max(gate(x + 0.105, y, 0.04, 0.36), 0.2 - y)
    const back = max(z + 0.17, min(-slit, z + 0.21))
    const column = max(length(vec2(x - h + 0.026, z + 0.05)) - 0.016, 0.28 - y)
    const cap = min(box3(x - h + 0.026, y - 0.455, z + 0.05, 0.028, 0.015, 0.028), box3(x - h + 0.026, y - 0.298, z + 0.05, 0.026, 0.012, 0.026))
    d = min(d, min(min(back, stair), min(column, cap)))
  } else if (kind < 5.5) {
    // Slim columns around a core of light.
    const column = length(vec2(c, z + 0.03)) - 0.019 - 0.005 * smoothstep(0.1, 0, min(y - 0.04, 0.43 - y))
    const caps = min(box3(c, y - 0.45, z + 0.03, 0.03, 0.02, 0.03), box3(c, y - 0.02, z + 0.03, 0.03, 0.02, 0.03))
    const core = max(z + 0.27, min(-box2(x, y - 0.25, 0.07, 0.17), z + 0.3))
    d = min(d, min(min(column, caps), core))
  } else if (kind < 6.5) {
    // Plain blocks of stone, one small window.
    const row = floor(y / 0.0834)
    const bx = mod(x + mod(row, 2) * 0.10625 + 0.053, 0.2125) - 0.10625
    const joint = min(abs(mod(y + 0.0417, 0.0834) - 0.0417), 0.10625 - abs(bx))
    const hole = max(gate(x, y, 0.055, 0.31), 0.17 - y)
    const wall = max(z + 0.004 + 0.003 * smoothstep(0.008, 0.002, joint), min(-hole, z + 0.07))
    const sill = box3(x, y - 0.16, z + 0.02, 0.082, 0.012, 0.02)
    const hood = max(abs(hole - 0.015) - 0.01, max(abs(z + 0.02) - 0.02, 0.17 - y))
    d = min(d, min(wall, min(sill, hood)))
  } else {
    // A hanging garden: a trough under the ledge, leaves that fall over niches.
    const hole = max(gate(x, y, 0.095, 0.2), 0.04 - y)
    const wall = max(z + 0.07, min(-hole, z + 0.16))
    const trough = box2(y - 0.375, z + 0.045, 0.032, 0.042)
    const n = floor(x / 0.068 + 0.5)
    const bush = length(vec3(x - n * 0.068, y - 0.425 - 0.012 * sin(n * 7 + part), z + 0.042)) - 0.036 + leaves(x, y, z)
    const reach = 0.2 + 0.12 * sin(x * 23 + part * 2.4) * sin(x * 9 + 1) + 0.045 * sin(x * 61 + part)
    const fall = max(max(abs(z + 0.018) - 0.013, y - 0.42), reach - y) + leaves(x, y, z)
    d = min(d, min(min(wall, trough), min(bush, fall)))
  }
  // The end of a wall is a solid pier.
  return min(d, max(min(q.x + h + 9 * part, h - q.x + 27 - 9 * part) - 0.055, z))
}

// Every kind has four tiles: its left end, two middles, its right end.
// Where the look through each point of the front meets the stone: how far, in two bytes. Tiles of 136 x 204, two kinds in a row.
const form = buffer({ size: [1088, 816], once: true, filter: 'nearest' }, p => {
  const across = p.pixel.x / 136
  const up = p.pixel.y / 204
  const kind = floor(across / 4) + 2 * floor(up)
  const x = (fract(across) * 2 - 1) * bayOf(kind)
  const y = fract(up) * 0.5
  let t = 0
  for (let i = 0; i < 34; i++) {
    t += bay(vec3(x + t * 0.57735, y - t * 0.57735, 0.003 - t * 0.57735), kind, mod(floor(across), 4)) * 0.9
  }
  const far = clamp(t, 0, 0.8) / 0.8 * 255
  return vec4(floor(far) / 255, fract(far), 0, 1)
})

// The pictures of the walls have tiles of 68 x 102, four kinds in a row, for each kind the left side of the tower below
// and the sunny one above. This is the place on the stone behind a quarter of a pixel; w is the part.
const stoneAt = (cell: vec2, i: number): vec4 => {
  const tile = vec2(floor(cell.x / 68), floor(cell.y / 102))
  const kind = floor(tile.x / 4) + 4 * floor(tile.y / 2)
  const part = mod(tile.x, 4)
  const spot = vec2(mod(cell.x, 68) * 2 + mod(i, 2), mod(cell.y, 102) * 2 + floor(i / 2))
  const f = form.at(vec2((mod(kind, 2) * 4 + part) * 136 + spot.x, floor(kind / 2) * 204 + spot.y))
  const start = vec3(((spot.x + 0.5) / 68 - 1) * bayOf(kind), (spot.y + 0.5) / 408, 0.003)
  return vec4(vec3(start + vec3(1, -1, -1) * ((f.x * 255 + f.y) / 255 * 0.46188)), part)
}

const lampOf = (kind: number): vec3 => {
  const list = [vec3(0, 0.35, -0.17), vec3(0, 0.2, -0.02), vec3(0, 0.25, -0.16), vec3(0, 0.26, -0.03), vec3(-0.105, 0.33, -0.12), vec3(0, 0.25, -0.2), vec3(0, 0.24, -0.02), vec3(0, 0.23, -0.11)]
  return vec3(list[floor(kind)]!)
}

// How much a spot on the wall shines by itself: panes and lamps.
const shines = (q: vec3, kind: number): number => {
  const h = bayOf(kind)
  const x = mod(q.x + h, h * 2) - h
  const y = q.y
  const z = q.z
  if (kind < 0.5) {
    return length(vec3(x, y - 0.35, z + 0.17)) < 0.024 ? 1 : z < -0.35 ? 0.75 : 0
  }
  if (kind < 1.5) {
    return z < -0.08 ? 0.62 + 0.38 * smoothstep(0.45, 0.12, y) - 0.45 * smoothstep(0.03, 0.075, abs(x)) * (0.75 + 0.25 * sin(x * 400)) : 0
  }
  if (kind < 2.5) {
    return z < -0.224 && min(abs(x), abs(mod(y - 0.03, 0.1) - 0.05)) > 0.005 ? 0.95 - y * 0.9 : 0
  }
  if (kind < 3.5) {
    return z < -0.07 ? 0.9 - 0.4 * smoothstep(0.02, 0.07, abs(x)) : 0
  }
  if (kind < 4.5) {
    return z < -0.205 ? 0.95 : 0
  }
  if (kind < 5.5) {
    return z < -0.285 ? 0.55 + 0.45 * smoothstep(0.3, 0, abs(y - 0.25)) : 0
  }
  if (kind < 6.5) {
    return z < -0.066 ? 0.85 : 0
  }
  return z < -0.155 && y > 0.05 ? 0.5 + y : 0
}

// The light on the walls: sun, sky from above, glow of the clouds from below, lamps.
const lit = buffer({ size: [1088, 408], once: true, filter: 'mipmap' }, p => {
  const kind = floor(p.cell.x / 272) + 4 * floor(p.cell.y / 204)
  const face = mod(floor(p.cell.y / 102), 2)
  const sun = vec3(face > 0.5 ? vec3(-SUN.z, SUN.y, SUN.x) : vec3(-SUN.x, SUN.y, SUN.z))
  // Sharp things first: the sun with its soft shadow and what shines by itself, at four places of the pixel.
  let bright = 0
  let own = 0
  let mid = vec3(0, 0, 0)
  let look = vec3(0, 0, 0)
  for (let j = 0; j < 4; j++) {
    const q = vec4(stoneAt(p.cell, j))
    let n = vec3(0, 0, 0)
    let shade = 1
    let t = 0.004
    // Four steps find out which way the stone looks, ten more go towards the sun.
    for (let i = 0; i < 14; i++) {
      const e = vec3(i < 0.5 || i > 2.5 ? 1 : -1, i > 1.5 ? 1 : -1, mod(i, 2) * 2 - 1)
      const gap = bay(vec3(q.xyz + (i < 3.5 ? vec3(e * 0.0025) : vec3(n * 0.004 + sun * t))), kind, q.w)
      if (i < 3.5) {
        n = vec3(n + e * gap)
        n = i > 2.5 ? normalize(n) : n
      } else {
        shade = min(shade, 0.5 + 0.5 * gap / (0.05 * t))
        t += clamp(gap, 0.008, 0.065)
      }
    }
    shade = max(shade, 0)
    const pane = shines(q.xyz, kind)
    bright += max(dot(n, sun), 0) * shade * shade * (3 - 2 * shade) * (pane > 0 ? 0.12 : 1) * 0.25
    own += pane * 0.25
    mid = j < 0.5 ? q.xyz : mid
    look = j < 0.5 ? n : look
  }
  // Soft things once: what it sees of the sky and of the clouds below, and the glow of the lamps.
  const part = mod(floor(p.cell.x / 68), 4)
  const from = vec3(mid + look * 0.004)
  const h = bayOf(kind)
  const lamp = vec3(lampOf(kind) - vec3(mod(mid.x + h, h * 2) - h, mid.y, mid.z))
  const reach = max(length(lamp), 0.001)
  let up = 0
  let low = 0
  let total = 0
  let clear = 1
  let open = 1
  let far = 0.012
  // Ten looks around of four steps each, then six steps towards the lamp.
  for (let i = 0; i < 46; i++) {
    const turn = floor(i / 4)
    const wy = 1 - (turn + 0.5) / 5
    const r = sqrt(max(1 - wy * wy, 0))
    const w = vec3(cos(turn * 2.39996) * r, wy, sin(turn * 2.39996) * r)
    const gap = max(bay(vec3(from + (i < 39.5 ? vec3(w * far) : vec3(lamp * ((i - 39) / 8)))), kind, part), 0)
    if (i > 39.5) {
      clear = min(clear, 0.35 + gap * 30)
    } else {
      open = min(open, gap / (far * 0.55))
      far = far * 2.3
      if (mod(i, 4) > 2.5) {
        const lean = max(dot(look, w), 0)
        up += lean * open * smoothstep(-0.35, 0.35, wy)
        low += lean * open * smoothstep(0.35, -0.35, wy)
        total += lean
        open = 1
        far = 0.012
      }
    }
  }
  const near = min(0.0046 / (reach * reach + 0.004) * max(dot(look, vec3(lamp / reach)) * 0.8 + 0.2, 0) * clear, 0.8)
  const wall = 1 - 0.88 * min(own * 2, 1)
  return vec4(bright, up / max(total, 0.01) * wall, low / max(total, 0.01) * wall, max(own, near * wall))
})

// Stars and crosses of glazed tile: u and v in tiles, dark and light glaze.
const mosaic = (u: number, v: number): vec3 => {
  const fu = abs(fract(u) - 0.5)
  const fv = abs(fract(v) - 0.5)
  const star = min(max(fu, fv) - 0.353, (fu + fv) * 0.7071 - 0.353)
  const heart = min(max(fu, fv) - 0.15, (fu + fv) * 0.7071 - 0.15)
  const deep = vec3(mix(vec3(0.14, 0.36, 0.4), vec3(0.2, 0.27, 0.5), mod(floor(u) + floor(v), 2)))
  const glaze = vec3(heart < 0 ? vec3(0.8, 0.45, 0.18) : star < 0 ? deep : vec3(0.6, 0.5, 0.38))
  return vec3(glaze * (0.62 + 0.38 * smoothstep(0.012, 0.035, min(abs(star), abs(heart)))))
}

// The colour of a place on the wall. w is how much the stone of the floor tints it.
const paintAt = (q: vec3, kind: number, part: number, face: number): vec4 => {
  const h = bayOf(kind)
  const x = mod(q.x + h, h * 2) - h
  const y = q.y
  const z = q.z
  const c = h - abs(x)
  // Blocks of stone: each a little different, with a faint line between them.
  const row = floor(y / 0.0834)
  const block = (q.x + part * 0.34 + mod(row, 2) * 0.085) / 0.17
  const line = min(abs(mod(y + 0.0417, 0.0834) - 0.0417), abs(fract(block + 0.5) - 0.5) * 0.17)
  const tone = 0.93 + 0.1 * noise(floor(block) + kind * 7, row + face * 9) - 0.1 * smoothstep(0.005, 0.001, line)
  const stone = vec4(tone, tone, tone, 1)
  const ivory = vec4(0.74, 0.62, 0.49, 0.1)
  const plaster = vec4(0.86, 0.79, 0.72, 0.5)
  // Leaves in two greens, and flowers.
  const petal = vec2(fract(q.x * 27) - 0.5, fract((y + z) * 27) - 0.5)
  const luck = noise(floor(q.x * 27) + 5, floor((y + z) * 27))
  const green = vec3(mix(vec3(0.17, 0.27, 0.1), vec3(0.3, 0.4, 0.14), 0.5 + 0.5 * sin(x * 63 + sin(y * 47) * 1.4) * sin(y * 58 + 1)))
  const plant = vec4(vec3(luck > 0.62 && length(petal) < 0.36 ? vec3(luck > 0.88 ? vec3(0.95, 0.78, 0.55) : vec3(0.88, 0.25, 0.27)) : green), 0)
  if (shines(q, kind) > 0) {
    return vec4(1, 0.9, 0.75, 0)
  }
  if (y > 0.468 || y < 0.001 && z > -0.003 || z > -0.0015 && (part < 0.5 && q.x < 0.057 - h || part > 2.5 && q.x > h - 0.057)) {
    return stone
  }
  if (kind < 0.5) {
    if (z < -0.31) {
      return plaster
    }
    if (y < 0.003) {
      return vec4(vec3(ivory.rgb * (0.7 + 0.3 * mod(floor(q.x / 0.0425) + floor(z / 0.0425), 2))), 0.2)
    }
    return y < 0.32 && z > -0.085 ? (y < 0.099 && y > 0.012 ? stone : ivory) : stone
  }
  if (kind < 1.5) {
    const hole = max(gate(x, y, 0.078, 0.33), 0.11 - y)
    if (z < -0.055 && hole < 0) {
      return vec4(0.5, 0.33, 0.2, 0)
    }
    return z > -0.013 && (abs(hole - 0.016) < 0.0125 || c < 0.027 || abs(y - 0.1) < 0.014 && abs(x) < 0.116) ? ivory : stone
  }
  if (kind < 2.5) {
    const pot = box3(x, y - 0.08, z + 0.045, 0.158, 0.034, 0.038)
    if (z < -0.195) {
      return box2(x, y - 0.18, 0.082, 0.152) < 0 ? vec4(0.24, 0.15, 0.1, 0) : plaster
    }
    if (y < 0.048 && z < -0.002) {
      return ivory
    }
    return abs(x) > 0.16 || y > 0.2 ? stone : pot < 0.0015 ? vec4(0.62, 0.28, 0.18, 0) : z < -0.09 ? plaster : plant
  }
  if (kind < 3.5) {
    const port = part > 1.5 && part < 2.5 ? length(vec2(x, y - 0.265)) : 1
    if (abs(y - 0.265) < 0.124 && z > -0.02 && port > 0.098) {
      return vec4(mosaic(q.x / 0.17 + 0.5, (y - 0.265) / 0.17 + 0.5), 0)
    }
    return abs(abs(y - 0.265) - 0.135) < 0.015 || port < 0.1 ? ivory : stone
  }
  if (kind < 4.5) {
    return z < -0.165 ? plaster : z > -0.013 ? stone : ivory
  }
  if (kind < 5.5) {
    return z < -0.262 ? vec4(0.25, 0.15, 0.1, 0) : y < 0.003 || y > 0.468 ? plaster : ivory
  }
  if (kind < 6.5) {
    const hole = max(gate(x, y, 0.055, 0.31), 0.17 - y)
    return z > -0.0035 && (abs(hole - 0.015) < 0.012 && y > 0.165 || abs(y - 0.16) < 0.013 && abs(x) < 0.083) ? ivory : stone
  }
  if (abs(y - 0.375) < 0.0315 && z > -0.004) {
    return vec4(0.62, 0.3, 0.19, 0.2)
  }
  return z > -0.066 && y > 0.004 ? plant : z < -0.1 ? plaster : stone
}

const paint = buffer({ size: [1088, 408], once: true, filter: 'mipmap' }, p => {
  const kind = floor(p.cell.x / 272) + 4 * floor(p.cell.y / 204)
  let sum = vec4(0, 0, 0, 0)
  for (let j = 0; j < 4; j++) {
    const q = vec4(stoneAt(p.cell, j))
    sum = vec4(sum + paintAt(q.xyz, kind, q.w, mod(floor(p.cell.y / 102), 2)) * 0.25)
  }
  return sum
})

// ---------------------------------------------------------------- the clouds, made once

// Random numbers for smooth noise in space: y is what x is one step deeper.
const dice = buffer({ size: [256, 256], once: true, wrap: 'repeat' }, p => {
  return vec4(noise(p.cell.x, p.cell.y), noise(mod(p.cell.x + 37, 256), mod(p.cell.y + 17, 256)), 0, 1)
})

const cloudy = (x: number, y: number, z: number): number => {
  const i = vec3(floor(x), floor(y), floor(z))
  const f = vec3(x - i.x, y - i.y, z - i.z)
  const g = vec3(f * f * (3 - 2 * f))
  const two = dice.sample(vec2((i.x + 37 * i.z + g.x + 0.5) / 256, (i.y + 17 * i.z + g.y + 0.5) / 256)).xy
  return mix(two.x, two.y, g.z)
}

// The height of a bank of cloud: x along it, z towards us. A bank says which one it is (x) and how far it is pressed down (y).
const heapTop = (x: number, z: number, bank: vec2): number => {
  const hump = cloudy(x * 0.95 + bank.x, z * 1.1 + 3, bank.x)
  const top = sqrt(max(1 - sq(z / 0.95), 0)) * (1.75 * hump * hump + 0.35 * cloudy(x * 2.9 + bank.x, z * 2.9 + 9, bank.x + 4) + 0.1) - 0.35
  return top - 0.75 * max(top - 0.85, 0) - bank.y
}

// How deep inside the cloud a place is (below 0 outside): large round bulges with smaller ones on them.
const inside = (x: number, y: number, z: number, bank: vec2): number => {
  let d = (heapTop(x, z, bank) - y) * 0.8 - 0.5 * smoothstep(0.62, 1, abs(z))
  // Two gaps in the large bank that looked like cracks are filled.
  d += 0.16 * exp(-160 * min(sq(x - 2.2) + sq(y - 0.28), sq(x - 6.605) + sq(y * 0.5 - 0.295))) * step(9, bank.x)
  let a = 0.31
  let f = 2.9
  let u = x
  let v = y
  for (let k = 0; k < 4; k++) {
    d += a * (abs(cloudy(u * f + bank.x, v * f + k * 7, z * f + 2) * 2 - 1) - 0.46) * smoothstep(-0.3, 0, d + a)
    const turned = u * 0.8 - v * 0.6
    v = u * 0.6 + v * 0.8
    u = turned
    a = a * 0.52
    f = f * 2.1
  }
  return d
}

// The same without the small bulges, as a density for shadows.
const denser = (x: number, y: number, z: number, bank: vec2): number => {
  const d = (heapTop(x, z, bank) - y) * 0.8 - 0.5 * smoothstep(0.62, 1, abs(z)) + 0.31 * (abs(cloudy(x * 2.9 + bank.x, y * 2.9, z * 2.9 + 2) * 2 - 1) - 0.46)
  return clamp(d * 9, 0, 1) * smoothstep(-0.5, -0.2, y)
}

// Two banks of cloud, seen from the side: a long one for the distance below, a large one for the front above.
// Both run down to nothing at their ends, so that they can follow each other. The sun stands on the right, a little behind.
// x sunlight, y light of the sky, z thin edges that glow, w how much it covers. u and v are places on the picture, from 0 to 1.
const heapAt = (u: number, v: number): vec4 => {
  const large = v > 1 / 3
  const x = u * (large ? 8 : 16)
  const y = (large ? v * 1.5 - 0.5 : v * 3) * 1.5 - 0.25
  const ends = min(u, 1 - u) * (large ? 8 : 16)
  const bank = vec2(large ? 21.3 : 4.7, 0.9 * smoothstep(1.7, 0.1, ends))
  let clear = 1
  let deep = 0
  let total = 0
  let z = 0
  for (let i = 0; i < 28; i++) {
    const at = 0.95 - i * 0.0535
    const some = 1 - exp(-clamp(inside(x, y, at, bank) * 9, 0, 1) * smoothstep(-0.5, -0.2, y) * 1.34)
    // The surface is where half of the light is lost.
    z += step(0.5, clear) * step(clear * (1 - some), 0.5) * (at + 0.0535 - 0.0535 * (clear - 0.5) / max(clear * some, 0.001))
    deep += clear * some * at
    total += clear * some
    clear = clear * (1 - some)
  }
  z = total > 0.5 ? z : deep / max(total, 0.001)
  // Which way the surface looks.
  let n = vec3(0, 0, 0)
  for (let i = 0; i < 4; i++) {
    const e = vec3(i < 0.5 || i > 2.5 ? 1 : -1, i > 1.5 ? 1 : -1, mod(i, 2) * 2 - 1)
    n = vec3(n - e * inside(x + e.x * 0.045, y + e.y * 0.045, z + e.z * 0.045, bank))
  }
  n = vec3(n / max(length(n), 0.0001))
  let thick = 0
  let far = 0.05
  for (let i = 0; i < 8; i++) {
    thick += denser(x + 0.8 * far, y + 0.45 * far, z - 0.12 * far, bank) * far * 0.45
    far = far * 1.42
  }
  let over = 0
  far = 0.05
  for (let i = 0; i < 5; i++) {
    over += denser(x - 0.2 * far, y + 0.9 * far, z + 0.3 * far, bank) * far * 0.6
    far = far * 1.7
  }
  const faces = smoothstep(-0.45, 0.95, n.x * 0.8 + n.y * 0.45 + n.z * 0.1)
  const sun = (0.75 * exp(-thick * 9) + 0.25 * exp(-thick * 2)) * (0.12 + 0.88 * faces)
  const above = (0.6 * exp(-over * 5) + 0.4 * exp(-over)) * (0.66 + 0.34 * n.y)
  return vec4(vec3(sun, above, clear * total * 2) * smoothstep(0, 0.02, total), 1 - clear)
}

const heaps = buffer({ size: [1024, 288], once: true, wrap: 'repeat' }, p => {
  let sum = vec4(0, 0, 0, 0)
  for (let q = 0; q < 4; q++) {
    sum = vec4(sum + heapAt((p.cell.x + 0.25 + 0.5 * mod(q, 2)) / 1024, (p.cell.y + 0.25 + 0.5 * floor(q / 2)) / 288) * 0.25)
  }
  return sum
})

// ---------------------------------------------------------------- the night sky, made once

const fbm = (x: number, y: number, z: number): number => {
  // How fine, moved by how much, how strong.
  const list = [vec4(1, 0, 0, 0.5), vec4(2.03, 7, 0, 0.26), vec4(4.1, 0, 5, 0.14), vec4(8.3, 3, 0, 0.1)]
  let sum = 0
  for (let i = 0; i < 4; i++) {
    const k = vec4(list[i]!)
    sum += cloudy(x * k.x + k.y, y * k.x + k.z, z + i * 3) * k.w
  }
  return sum
}

// The stars around a place: one in every square of the grid, few of them bright. The second number is their warmth.
const starsAt = (x: number, y: number, wide: number, seed: number): vec2 => {
  const cx = floor(x / wide)
  const cy = floor(y / wide)
  const luck = noise(cx + seed, cy)
  const dx = x - (cx + 0.2 + 0.6 * noise(cx, cy + seed)) * wide
  const dy = y - (cy + 0.2 + 0.6 * noise(cy, cx + seed * 2)) * wide
  const power = step(0.3, luck) * (0.015 + 1.4 * sq(luck * luck * luck * luck))
  return vec2(power * exp(-(dx * dx + dy * dy) * (2.1 - 1.2 * luck * luck)), noise(cx + 5, cy + seed * 3))
}

// Height of the moon's ground: rims and bowls of craters of one size.
const craters = (x: number, y: number, wide: number, seed: number): number => {
  let h = 0
  for (let i = 0; i < 9; i++) {
    const cx = floor(x / wide) + mod(i, 3) - 1
    const cy = floor(y / wide) + floor(i / 3) - 1
    const r = wide * (0.18 + 0.3 * noise(cx + seed, cy))
    const d = length(vec2(x - (cx + 0.15 + 0.7 * noise(cx, cy + seed)) * wide, y - (cy + 0.15 + 0.7 * noise(cy + seed, cx)) * wide)) / r
    h += (0.16 * exp(-sq((d - 1) * 3.6)) - 0.3 * smoothstep(1.05, 0.25, d)) * r * smoothstep(0.35, 0.9, noise(cx + 9, cy + seed))
  }
  return h
}

const ground = (x: number, y: number): number => {
  let h = fbm(x * 6, y * 6, 1) * 0.02
  for (let i = 0; i < 3; i++) {
    h += craters(x, y, i < 0.5 ? 0.7 : i < 1.5 ? 0.31 : 0.13, i < 0.5 ? 4 : i < 1.5 ? 11 : 23)
  }
  return h
}

// The full moon, from -1 to 1. w is its disc.
const moon = (u: number, v: number): vec4 => {
  const r = length(vec2(u, v))
  const z = sqrt(max(1 - r * r, 0.0001))
  const lon = u * (1.25 - 0.25 * z)
  const lat = v * (1.25 - 0.25 * z)
  // Its ground here, a little to the right and a little higher.
  let h = vec3(0, 0, 0)
  for (let i = 0; i < 3; i++) {
    h = vec3(h + vec3(step(i, 0.5), 1 - abs(i - 1), step(1.5, i)) * ground(lon + 0.012 * (1 - abs(i - 1)), lat + 0.012 * step(1.5, i)))
  }
  const n = normalize(vec3(u - (h.y - h.x) * 55 * z, v - (h.z - h.x) * 55 * z, z))
  const sea = smoothstep(0.44, 0.58, fbm(lon * 1.7 + 3, lat * 1.7 + 1, 5))
  const lean = max(dot(n, vec3(0.62, 0.42, 0.66)), 0)
  return vec4(vec3(mix(vec3(0.9, 0.86, 0.8), vec3(0.34, 0.36, 0.42), sea) * (lean * (0.7 + 0.6 * fbm(lon * 7, lat * 7, 2)) + 0.01)), smoothstep(1.004, 0.985, r))
}

// Below ten digits, as distances to their lines. Above the moon, in square roots of light.
const font = buffer({ size: [640, 352], once: true }, p => {
  if (p.pixel.y > 96) {
    const ink = moon((p.pixel.x - 128) / 120, (p.pixel.y - 224) / 120)
    return vec4(sqrt(ink.r), sqrt(ink.g), sqrt(ink.b), ink.w)
  }
  const n = floor(p.uv.x * 10)
  return vec4(glyph(n, (fract(p.uv.x * 10) - 0.5) * 1.05, (p.pixel.y / 96 - 0.5) * 1.4), 0, 0, 1)
})

// Stars and a milky way that runs from the lower left to the upper right.
const galaxy = (x: number, y: number): vec3 => {
  const off = (y - 560 - (x - 1000) * 0.42) / 260 + (fbm(x * 0.006, y * 0.006, 1) - 0.5) * 1.1
  const mass = fbm(x * 0.011 + 3, y * 0.011, 12)
  const dust = smoothstep(0.42, 0.68, fbm(x * 0.0075, y * 0.0075 + 9, 20)) * exp(-off * off * 3)
  const band = exp(-off * off * 1.6) * (0.35 + 1.1 * mass * mass) * (1 - 0.8 * dust)
  let ink = vec3(vec3(0.05, 0.062, 0.12) * band + vec3(0.1, 0.055, 0.06) * band * band * 0.8)
  for (let i = 0; i < 4; i++) {
    const some = starsAt(x, y, i < 0.5 ? 9 : i < 1.5 ? 17 : i < 2.5 ? 37 : 90, i * 17 + 3)
    const tint = vec3(mix(vec3(0.62, 0.78, 1), vec3(1, 0.8, 0.6), some.y * some.y))
    ink = vec3(ink + tint * (some.x * (i < 0.5 ? 0.5 * band : i < 1.5 ? 0.35 + 0.4 * band : 1)))
  }
  return ink
}

// The edge of a planet, seen from far above: the picture is as wide as the window. Air glows over it, the sun stands on the right.
const planet = (px: number, py: number): vec4 => {
  const back = galaxy((px - 64) * 0.9, py * 0.9 + 8)
  const x = (px - 1080) / 1080
  const y = py / 1080 + 1.77
  const r = length(vec2(x, y))
  const d = r - 2.1
  const day = smoothstep(-0.95, 0.75, x)
  const dawn = exp(-sq((x - 0.62) * 2.4))
  const air = vec3(vec3(0.03, 0.11, 0.34) * (0.12 + 0.88 * day) + vec3(0.5, 0.2, 0.07) * dawn)
  const glow = vec3(air * (exp(-max(d, 0) * 24) * smoothstep(512, 340, py)) + vec3(vec3(0.18, 0.42, 0.66) * (0.1 + 0.9 * day) + vec3(0.8, 0.5, 0.3) * dawn) * exp(-max(d, 0) * 130))
  const body = clamp(0.5 - d * 1080, 0, 1)
  if (body < 0.001) {
    return vec4(vec3(glow + back), 0)
  }
  const n = vec3(x / 2.1, y / 2.1, sqrt(max(1 - r * r / 4.41, 0)))
  const land = smoothstep(0.54, 0.58, fbm(n.x * 13 + 2, n.y * 13, n.z * 9))
  const bend = fbm(n.x * 9, n.y * 9 + 4, n.z * 7 + 2) * 3.2
  const cloud = smoothstep(0.47, 0.8, fbm(n.x * 24 + bend, n.y * 24 - bend, n.z * 18 + 5) * 0.8 + fbm(n.x * 130 + bend * 4, n.y * 130, n.z * 90) * 0.24)
  const light = clamp((n.x * 0.86 + n.y * 0.32 + n.z * 0.2 - 0.24) * 3, 0, 1)
  // Cities: points of light, dense in the middle and strung along the roads between them.
  const city = smoothstep(0.5, 0.72, fbm(n.x * 34, n.y * 34, n.z * 26 + 9))
  const road = smoothstep(0.035, 0, abs(fbm(n.x * 26 + 5, n.y * 26, n.z * 20 + 4) - 0.5))
  const town = (0.1 + 0.9 * land) * (1 - cloud) * ((starsAt(px, py, 3.4, 31).x + starsAt(px, py, 5.3, 47).x) * (2.2 * city + 0.5 * road) + 0.05 * city * city)
  const skin = vec3(mix(vec3(mix(vec3(0.01, 0.04, 0.1), mix(vec3(0.05, 0.075, 0.035), vec3(0.15, 0.105, 0.06), smoothstep(0.35, 0.65, fbm(n.x * 30, n.y * 30, n.z * 22))), land)), vec3(0.5, 0.52, 0.57), cloud))
  const ink = vec3(skin * vec3(light * vec3(1.05, 0.92, 0.8) + vec3(0.02, 0.028, 0.05)) + vec3(0.9, 0.5, 0.18) * (town * (1 - smoothstep(0, 0.25, light)) * 1.6) + air * exp(-n.z * 7) * 1.1)
  return vec4(vec3(mix(vec3(glow + back), ink, body)), body)
}

// Below, the edge of the planet, w is its body. Above, stars and a milky way. The numbers are square roots of light.
const heaven = buffer({ size: [2048, 1072], once: true }, p => {
  const ink = p.pixel.y < 512 ? planet(p.pixel.x, p.pixel.y) : vec4(galaxy(p.pixel.x, p.pixel.y - 48), 1)
  return vec4(sqrt(ink.r), sqrt(ink.g), sqrt(ink.b), ink.w)
})

// How far inside a star with n points this is: r and turn from its middle, long and short radius.
const starry = (r: number, turn: number, n: number, outer: number, inner: number): number => {
  const slice = TAU / n
  const a = abs(mod(turn + slice * 0.5, slice) - slice * 0.5)
  const vx = inner * cos(slice * 0.5) - outer
  const vy = inner * sin(slice * 0.5)
  return (r * sin(a) * vx - (r * cos(a) - outer) * vy) / length(vec2(vx, vy))
}

// The paving of a roof: a wind rose laid in stone, rings, slabs. w is how much the stone of the floor tints it.
const paving = (x: number, z: number, kind: number): vec4 => {
  const r = length(vec2(x, z))
  const ivory = vec3(0.68, 0.57, 0.44)
  const teal = vec3(0.1, 0.33, 0.4)
  const clay = vec3(0.66, 0.24, 0.16)
  // Large slabs with a small dark square where four of them meet.
  const u = x / 0.17
  const v = z / 0.17
  const fu = abs(fract(u + 0.5) - 0.5)
  const fv = abs(fract(v + 0.5) - 0.5)
  const tone = 0.8 + 0.16 * noise(floor(u) + kind * 7, floor(v) + 3) - 0.2 * smoothstep(0.035, 0.012, min(fu, fv))
  let ink = vec4(tone, tone, tone * 0.98, 1)
  ink = vec4(mix(ink, vec4(vec3(teal * 0.9), 0), smoothstep(0.215, 0.185, fu + fv)))
  if (kind > 0.5) {
    return ink
  }
  // Rings around the rose, then three stars, each arm half light and half dark.
  const turn = atan(z, x)
  const teeth = abs(fract(turn / TAU * 32) - 0.5) * 2
  ink = vec4(mix(ink, vec4(ivory, 0.1), smoothstep(0.522, 0.516, r)))
  ink = vec4(mix(ink, vec4(vec3(mix(clay, ivory, smoothstep(-0.1, 0.1, teeth - (r - 0.4) / 0.07))), 0), smoothstep(0.478, 0.472, r)))
  ink = vec4(mix(ink, vec4(ivory, 0.1), smoothstep(0.404, 0.398, r)))
  ink = vec4(mix(ink, vec4(teal, 0), smoothstep(0.388, 0.382, r)))
  const small = starry(r, turn + TAU / 16, 8, 0.29, 0.13)
  const second = starry(r, turn + TAU / 8, 4, 0.34, 0.12)
  const great = starry(r, turn, 4, 0.38, 0.11)
  const facet8 = step(0, sin((turn + TAU / 16) * 8))
  const facet4 = step(0, sin(turn * 4))
  ink = vec4(mix(ink, vec4(vec3(ivory * (0.62 + 0.3 * facet8)), 0.1), smoothstep(-0.003, 0.003, small)))
  ink = vec4(mix(ink, vec4(vec3(clay * (0.75 + 0.5 * facet4)), 0), smoothstep(-0.003, 0.003, second)))
  ink = vec4(mix(ink, vec4(vec3(ivory * (1.1 - 0.4 * facet4)), 0), smoothstep(-0.003, 0.003, great)))
  return vec4(mix(ink, vec4(0.85, 0.52, 0.2, 0), smoothstep(0.056, 0.05, r)))
}

// Where a lamp stands on each roof, in each of its four corners: x, y, z.
const lanternOf = (kind: number): vec3 => {
  const list = [vec3(0.385, 0.055, 0.385), vec3(0.275, 0.05, 0.275), vec3(0.135, 0.05, 0.135), vec3(0.65, 0.055, 0.65)]
  return vec3(list[floor(kind)]!)
}

// Four roofs in low relief: x to the lower right, y up from the paving, z to the lower left.
// 0 the rose in a round hollow, 1 a pool like a star, 2 a garden with a fountain, 3 steps that lead down to a small pool.
// lamp is where its lamps stand.
const court = (x: number, y: number, z: number, kind: number, lamp: vec3): number => {
  const a = abs(x)
  const b = abs(z)
  const r = length(vec2(x, z))
  const post = min(length(vec3(a - lamp.x, y - lamp.y, b - lamp.z)) - 0.015, box3(a - lamp.x, y - 0.018, b - lamp.z, 0.013, 0.02, 0.013))
  // Four trees in square pots stand in the corners.
  const pot = box3(a - 0.555, y - 0.02, b - 0.555, 0.058, 0.028, 0.058)
  const crown = length(vec3(a - 0.555, y - 0.12, b - 0.555)) - 0.072
  if (kind < 0.5) {
    return min(min(min(max(y, 0.5 - r), y + 0.022), post), min(pot, crown))
  }
  if (kind < 1.5) {
    const star = min(box2(x, z, 0.33, 0.33), box2((x + z) * 0.7071, (x - z) * 0.7071, 0.33, 0.33))
    const pool = min(max(y, -star), y + 0.045)
    const rim = max(abs(star - 0.02) - 0.02, abs(y) - 0.014)
    const bowl = min(max(r - 0.026, abs(y) - 0.05), max(abs(r - 0.05) - 0.022, abs(y - 0.012) - 0.016))
    return min(min(min(pool, rim), bowl), min(min(pot, crown), post))
  }
  if (kind < 2.5) {
    // Beds with a hedge around, a round tree in each.
    const bed = box2(a - 0.4, b - 0.4, 0.235, 0.235)
    const hedge = max(max(abs(bed + 0.03) - 0.02, y - 0.045), -y)
    const tree = min(length(vec3(a - 0.4, y - 0.125, b - 0.4)) - 0.085, max(length(vec2(a - 0.4, b - 0.4)) - 0.014, y - 0.1))
    const well = min(max(abs(r - 0.095) - 0.018, abs(y) - 0.034), max(r - 0.02, abs(y) - 0.06))
    return min(min(min(y, max(bed, y - 0.012)), min(hedge, tree)), min(well, post))
  }
  // Every step is 0.05 lower than the one around it.
  const m = max(a, b)
  const n = clamp(floor((0.6 - m) / 0.085) + 1, 0, 5)
  return min(min(y + n * 0.05, length(vec2(max(0.685 - n * 0.085 - m, 0), max(y + (n - 1) * 0.05, 0))) + 9 * step(n, 0.5)), post)
}

// Where the look through a place of the paving meets a roof.
const onRoof = (x: number, z: number, kind: number, lamp: vec3): vec3 => {
  let t = -0.2
  for (let i = 0; i < 16; i++) {
    t += court(x - t, -t, z - t, kind, lamp) * 0.57
  }
  return vec3(x - t, -t, z - t)
}

// Is this place under water?
const wetAt = (q: vec3, kind: number): boolean => {
  const r = length(vec2(q.x, q.z))
  return kind > 0.5 && (kind < 1.5 ? q.y < -0.03 : kind < 2.5 ? r > 0.021 && r < 0.08 && q.y < 0.003 : q.y < -0.24)
}

// Is it a leaf?
const greenAt = (q: vec3, kind: number): boolean => {
  return kind < 1.5 ? q.y > 0.0485 && max(abs(abs(q.x) - 0.555), abs(abs(q.z) - 0.555)) < 0.1 : kind < 2.5 && q.y > 0.014 && box2(abs(q.x) - 0.4, abs(q.z) - 0.4, 0.235, 0.235) < 0.004
}

const roofPaint = (q: vec3, kind: number): vec4 => {
  const x = q.x
  const y = q.y
  const z = q.z
  const a = abs(x)
  const b = abs(z)
  const r = length(vec2(x, z))
  const lamp = lanternOf(kind)
  const speck = 0.5 + 0.5 * sin(x * 88 + sin(y * 66) * 1.4) * sin(z * 85 + 2)
  const ivory = vec4(0.72, 0.6, 0.46, 0.1)
  const green = vec4(vec3(mix(vec3(0.05, 0.15, 0.05), vec3(0.17, 0.33, 0.09), speck)), 0)
  const blossom = vec4(vec3(mix(vec3(0.5, 0.14, 0.2), vec3(0.9, 0.47, 0.42), speck)), 0)
  if (length(vec3(a - lamp.x, y - lamp.y, b - lamp.z)) < 0.018) {
    return vec4(1, 0.9, 0.75, 0)
  }
  if (wetAt(q, kind)) {
    // Glazed tiles under water, a star of lighter ones in the middle.
    return vec4(vec3(mix(vec3(0.02, 0.25, 0.32), vec3(0.09, 0.42, 0.45), kind < 1.5 ? smoothstep(-0.003, 0.003, starry(r, atan(z, x) + TAU / 16, 8, 0.27, 0.17)) : step(0.5, fract(max(a, b) / 0.06)) * 0.4)), 0)
  }
  if (kind < 1.5 && max(abs(a - 0.555), abs(b - 0.555)) < 0.16 && y > 0.003) {
    return y > 0.0485 ? (kind < 0.5 ? green : blossom) : vec4(0.56, 0.24, 0.15, 0.3)
  }
  if (kind < 0.5) {
    return paving(x, z, 0)
  }
  if (kind < 1.5) {
    return y > 0.004 || y < -0.004 ? ivory : paving(x, z, 1)
  }
  if (kind < 2.5) {
    if (box2(a - 0.4, b - 0.4, 0.235, 0.235) < 0.004 && y > 0.003) {
      const luck = noise(floor(x * 34), floor(z * 34) + 5)
      const petal = length(vec2(fract(x * 34) - 0.5, fract(z * 34) - 0.5))
      return y > 0.05 ? (x * z > 0 ? green : blossom) : y > 0.02 ? green : luck > 0.7 && petal < 0.42 ? vec4(vec3(x * z > 0 ? vec3(0.9, 0.62, 0.36) : vec3(0.85, 0.75, 0.66)), 0) : vec4(vec3(mix(vec3(0.12, 0.27, 0.07), vec3(0.19, 0.36, 0.1), luck)), 0)
    }
    return r < 0.116 ? ivory : vec4(vec3(paving(x, z, 2).rgb * 0.6 + 0.3), 0.6)
  }
  const m = max(a, b)
  return y < -0.004 ? vec4(vec3(ivory.rgb * (0.9 + 0.1 * step(0.5, fract(m / 0.085 + 0.05)))), 0.55) : m < 0.64 ? ivory : paving(x, z, 3)
}

// Four roofs side by side, 1.7 units wide. Below their colours, above the light on them: sun, sky, mirroring water, lamps.
const roofs = buffer({ size: [1280, 640], once: true, filter: 'mipmap' }, p => {
  const kind = floor(p.pixel.x / 320)
  const x = (p.pixel.x - kind * 320) / 320 * 1.7 - 0.85
  const z = mod(p.pixel.y, 320) / 320 * 1.7 - 0.85
  const fine = 0.0013
  const spot = vec3(lanternOf(kind))
  let color = vec4(0, 0, 0, 0)
  let first = vec3(0, 0, 0)
  let mid = vec3(0, 0, 0)
  for (let j = 0; j < 4; j++) {
    const q = vec3(onRoof(x + (mod(j, 2) * 2 - 1) * fine, z + (floor(j / 2) * 2 - 1) * fine, kind, spot))
    color = vec4(color + roofPaint(q, kind) * 0.25)
    mid = abs(j - 1) < 0.5 ? q : mid
    first = abs(j - 2) < 0.5 ? q : first
  }
  if (p.pixel.y < 320) {
    return color
  }
  let sun = 0
  let wet = 0
  let look = vec3(0, 1, 0)
  // Two of the four places are enough for the light.
  for (let j = 0; j < 2; j++) {
    const q = vec3(j < 0.5 ? first : mid)
    let n = vec3(0, 0, 0)
    let shade = 1
    let t = 0.006
    for (let i = 0; i < 12; i++) {
      const e = vec3(i < 0.5 || i > 2.5 ? 1 : -1, i > 1.5 ? 1 : -1, mod(i, 2) * 2 - 1)
      const at = vec3(q + (i < 3.5 ? vec3(e * 0.003) : vec3(n * 0.005 + SUN * t)))
      const gap = court(at.x, at.y, at.z, kind, spot)
      if (i < 3.5) {
        n = vec3(n + e * gap)
        if (i > 2.5) {
          // Leaves look everywhere.
          const leaf = greenAt(q, kind) ? 0.55 : 0
          n = normalize(vec3(normalize(n) + leaf * vec3(sin(q.x * 330 + q.y * 90), sin(q.y * 350 + q.z * 110), sin(q.z * 340 + q.x * 100))))
        }
      } else {
        shade = min(shade, 0.5 + 0.5 * gap / (0.05 * t))
        t += clamp(gap, 0.012, 0.07)
      }
    }
    shade = max(shade, 0)
    sun += max(dot(n, SUN), 0) * shade * shade * (1.5 - shade)
    wet += wetAt(q, kind) ? 0.5 : 0
    look = n
  }
  let open = 0
  let total = 0
  for (let i = 0; i < 7; i++) {
    const wy = 1 - (i + 0.5) / 5
    const r = sqrt(max(1 - wy * wy, 0))
    const w = vec3(cos(i * 2.39996) * r, wy, sin(i * 2.39996) * r)
    const lean = max(dot(look, w), 0)
    let seen = 1
    let far = 0.012
    for (let k = 0; k < 3; k++) {
      seen = min(seen, max(court(mid.x + look.x * 0.004 + w.x * far, mid.y + look.y * 0.004 + w.y * far, mid.z + look.z * 0.004 + w.z * far, kind, spot), 0) / (far * 0.55))
      far = far * 2.7
    }
    open += lean * seen
    total += lean
  }
  // The lamps light what is near them.
  const lamp = vec3(spot - vec3(abs(mid.x), mid.y, abs(mid.z)))
  const reach = max(length(lamp), 0.001)
  const own = reach < 0.018 ? 1 : 0.0022 / (reach * reach + 0.004) * (0.25 + 0.75 * max(dot(vec3(look * vec3(sign(mid.x), 1, sign(mid.z))), vec3(lamp / reach)), 0))
  return vec4(sun, open / max(total, 0.01), wet, own)
})

// ---------------------------------------------------------------- things far away, made once

// Trees, one in some of the squares of a grid: tall cypresses and round ones in bloom.
const trees = (x: number, y: number, z: number, which: number): number => {
  const i = floor(x / 0.24)
  const j = floor(z / 0.24)
  const luck = noise(i + which * 13, j + 5)
  const r = length(vec2(x - (i + 0.42 + 0.16 * luck) * 0.24, z - (j + 0.58 - 0.16 * luck) * 0.24))
  const rim = length(vec2(i + 0.5, j + 0.5)) * 0.24
  const near = max(0.19 - max(abs(x / 0.24 - i - 0.5), abs(z / 0.24 - j - 0.5)) * 0.24, max(abs(y - 0.22) - 0.3, length(vec2(x, z)) - 0.95))
  const tall = 0.13 + 0.09 * fract(luck * 7)
  const ball = length(vec2(r, y - 0.17)) - 0.092
  const slim = (length(vec2(r / 0.05, (y - tall) / tall)) - 1) * 0.05
  const none = step(luck, 0.38) + step(0.84, rim) + step(rim, which < 0.5 ? 0.5 : 0.36)
  return min(min(luck > 0.8 ? ball : slim, max(r - 0.013, abs(y - 0.08) - 0.12)) + none * 9, near)
}

// A garden with a temple, a slim tower and steps.
const isleA = (x: number, y: number, z: number): number => {
  const a = x + 0.1
  const c = z + 0.1
  const doors = min(gate(a, y, 0.1, 0.24), gate(c, y, 0.1, 0.24))
  const hall = max(box3(a, y - 0.22, c, 0.32, 0.22, 0.32), -doors)
  const ledges = box3(a, abs(y - 0.26) - 0.2, c, 0.355, 0.02, 0.355)
  const drum = max(length(vec2(a, c)) - 0.245, abs(y - 0.5) - 0.06)
  const top = min(length(vec3(a, (y - 0.56) * 0.86, c)) - 0.232, max(length(vec2(a, c)) - 0.01, abs(y - 0.88) - 0.08))
  // The tower stands where its shadow misses the dome.
  const s = x - 0.06
  const t = z + 0.7
  const mast = min(min(box3(s, y - 0.42, t, 0.085, 0.42, 0.085), box3(s, abs(y - 0.64) - 0.18, t, 0.112, 0.018, 0.112)), length(vec3(s, max(y - 0.84, 0) * 0.55, t)) - 0.088 + (y < 0.84 ? 1 : 0))
  const stairs = min(box3(a, y - 0.02, z - 0.34, 0.15, 0.03, 0.14), box3(a, y - 0.05, z - 0.28, 0.13, 0.04, 0.09))
  return min(min(min(hall, ledges), min(drum, top)), min(mast, stairs))
}

// A great gate; water falls through it.
const isleB = (x: number, y: number, z: number): number => {
  const legs = max(box3(x, y - 0.42, z, 0.6, 0.42, 0.19), -gate(x, y, 0.33, 0.38))
  const caps = min(box3(x, y - 0.85, z, 0.65, 0.024, 0.24), max(box3(x, y - 0.38, z, 0.63, 0.016, 0.22), 0.33 - abs(x)))
  const a = x + 0.32
  const hut = min(box3(a, y - 0.96, z, 0.13, 0.1, 0.13), max(length(vec3(a, (y - 1.06) * 0.85, z)) - 0.125, 1.06 - y))
  const b = x - 0.3
  const hall = min(box3(b, y - 0.92, z, 0.17, 0.05, 0.12), max(length(vec2(b, z)) - 0.09, abs(y - 1) - 0.06))
  return min(min(legs, caps), min(hut, hall))
}

// Two round towers and the bridge between them.
const isleC = (x: number, y: number, z: number): number => {
  const s = x < 0 ? -1 : 1
  const a = x - s * 0.5
  const high = s > 0 ? 1 : 0.7
  const r = length(vec2(a, z))
  const body = max(r - 0.15 - 0.04 * smoothstep(0.12, 0, y), abs(y - high * 0.5) - high * 0.5)
  const rings = max(r - 0.185, min(abs(y - high), abs(y - high * 0.62)) - 0.018)
  const cap = max((r - 0.2 + (y - high) * 0.55) * 0.87, high - y)
  const holes = gate(mod(x + 0.11, 0.22) - 0.11, y, 0.08, 0.3)
  const walk = max(max(box2(y - 0.21, z, 0.22, 0.07), abs(x) - 0.4), -holes)
  return min(min(body, rings), min(cap, walk))
}

// The nine towers of the city, from the back to the front: how high, how wide, 1 for a dome, how pink.
const spire = (i: number, j: number): vec4 => {
  const list = [
    vec4(1.22, 0.15, 1, 0.1), vec4(0.92, 0.11, 0, 0.6), vec4(0.72, 0.13, 0, 0.2),
    vec4(1, 0.1, 0, 0.7), vec4(0.62, 0.14, 1, 0.3), vec4(0.42, 0.1, 0, 0.8),
    vec4(0.78, 0.13, 1, 0.4), vec4(0.3, 0.11, 0, 0.1), vec4(0.1, 0.12, 1, 0.6)
  ]
  return vec4(list[floor(i + 3 * j + 4.5)]!)
}

// Slim towers of different heights that rise from the clouds: the four around a place.
const isleD = (x: number, y: number, z: number): number => {
  let far = max(0.4, y - 1.6)
  for (let n = 0; n < 4; n++) {
    const i = clamp(floor(x / 0.42), -1, 0) + mod(n, 2)
    const j = clamp(floor(z / 0.42), -1, 0) + floor(n / 2)
    const what = spire(i, j)
    const a = x - i * 0.42
    const c = z - j * 0.42
    const b = y - what.x
    const wide = what.y
    const out = max(abs(a), abs(c)) - wide
    const body = min(max(out, b), min(max(out - 0.03, abs(b) - 0.02), max(out - 0.02, abs(b + 0.42) - 0.014)))
    const top = what.z > 0.5 ? length(vec3(a, b * 0.7, c)) - wide * 0.9 : (length(vec2(a, c)) - wide + b * 0.42) * 0.9
    far = min(far, min(body, max(top, -b)))
  }
  return far
}

// A balloon with its basket, and an airship.
const balloon = (x: number, y: number, z: number): number => {
  const r = length(vec2(x, z))
  const skin = y > -0.25 ? length(vec2(r, y)) - 0.8 : (r - 0.765 + (-0.25 - y) * 0.62) * 0.85
  const bag = max(skin, -1.05 - y)
  const ropes = max(length(vec2(abs(x) - 0.13, abs(z) - 0.13)) - 0.014, abs(y + 1.15) - 0.14)
  return min(bag, min(ropes, box3(x, y + 1.36, z, 0.15, 0.09, 0.15)))
}

const airship = (x: number, y: number, z: number): number => {
  const a = (x - z) * 0.7071 * 1.12
  const c = (x + z) * 0.7071
  const r = length(vec2(y, c))
  const body = (length(vec2(a / 1.25, r / 0.36)) - 1) * 0.36
  const tail = max(max(min(abs(y), abs(c)) - 0.014, r - 0.44 + (a + 1) * 0.35), abs(a + 0.98) - 0.22)
  const cabin = box3(a - 0.1, y + 0.4, c, 0.26, 0.055, 0.075)
  return min(min(body, tail), cabin)
}

// The bare rock of an island: it ends in a point, and its rim is rough.
const rock = (x: number, y: number, z: number, which: number): number => {
  const r = length(vec2(x, z * (which > 1.5 && which < 2.5 ? 1.6 : which > 0.5 && which < 1.5 ? 1.3 : 1)))
  const left = 1 + y / (which > 5.5 ? 1.05 : which > 0.5 && which < 1.5 ? 1 : 1.25)
  const deep = clamp(left, 0, 1)
  const rough = cloudy(x * 3 + 9, y * 1.5 + which * 5, z * 3)
  const fine = cloudy(x * 9, y * 3, z * 9 + 4)
  const wide = 0.98 * sqrt(deep) * (0.5 + 0.5 * deep) + min(left, 0) * 2
  const low = smoothstep(0, -0.2, y)
  return max((r - wide + (rough - 0.5) * (0.26 + 0.2 * low * deep) + (fine - 0.5) * (0.03 + 0.13 * low)) * 0.6, y - 0.02 * fine)
}

// A small rock with one great tree on it, or with an old gate.
const boulder = (x: number, y: number, z: number, which: number): number => {
  if (which < 6.5) {
    const crown = min(min(length(vec3(x - 0.05, (y - 0.95) * 1.15, z)) - 0.46, length(vec3(x + 0.38, y - 0.72, z - 0.1)) - 0.27), length(vec3(x - 0.42, y - 0.68, z + 0.12)) - 0.25)
    return min(max(length(vec2(x - 0.05 * sin(y * 5), z)) - 0.07, abs(y - 0.35) - 0.45), crown - 0.09 * (cloudy(x * 7, y * 7, z * 7) - 0.5) - 0.03 * (cloudy(x * 17, y * 17, z * 17) - 0.5))
  }
  const legs = max(box3(x, y - 0.5, z, 0.52, 0.5, 0.17), -gate(x, y, 0.27, 0.5))
  return min(min(legs, box3(x, y - 1.02, z, 0.6, 0.05, 0.23)), box3(x + 0.15, y - 1.12, z, 0.28, 0.06, 0.16))
}

// 0-3 islands and towers, 4 a balloon, 5 an airship, 6 and 7 small rocks.
const thing = (q: vec3, which: number): number => {
  if (which > 5.5) {
    return min(rock(q.x, q.y, q.z, which), boulder(q.x, q.y, q.z, which))
  }
  if (which > 4.5) {
    return airship(q.x, q.y, q.z)
  }
  if (which > 3.5) {
    return balloon(q.x, q.y, q.z)
  }
  if (which > 2.5) {
    return isleD(q.x, q.y, q.z)
  }
  const built = which < 0.5 ? isleA(q.x, q.y, q.z) : which < 1.5 ? isleB(q.x, q.y, q.z) : isleC(q.x, q.y, q.z)
  return min(min(rock(q.x, q.y, q.z, which), built), trees(q.x, q.y, q.z, which) - 0.02 * cloudy(q.x * 14, q.y * 9, q.z * 14 + 4))
}

// The pictures: four of 320 side by side, then four small ones of 160. xy the place on it from -0.5 to 0.5, z which.
const cellOf = (at: vec2): vec3 => {
  const small = at.x > 1280 ? 1 : 0
  const u = small > 0.5 ? (at.x - 1280) / 160 : at.x / 320
  const v = small > 0.5 ? at.y / 160 : at.y / 320
  return vec3(fract(u) - 0.5, fract(v) - 0.5, small > 0.5 ? 4 + floor(u) + 2 * floor(v) : floor(u))
}

// Where the look into space starts for a place on a picture.
const lookFrom = (cell: vec3): vec3 => {
  const x = cell.x * 3
  const y = cell.y * 3 - (cell.z > 5.5 ? -0.2 : cell.z > 3.5 ? 0.2 : cell.z > 2.5 ? -0.5 : 0.08)
  return vec3(vec3(x / 1.732, y, x / -1.732) + min(1.6, 1.5 - y))
}

// How far a look goes. One that misses stops where it came nearest, so a rim has the colour of the thing and a soft edge.
// One that is still on its way close to a thing has as good as hit it.
const mould = buffer({ size: [1600, 320], once: true, filter: 'nearest' }, p => {
  const cell = cellOf(p.pixel)
  const from = lookFrom(cell)
  let t = 0
  let near = 1
  let stop = 0
  let last = 0
  for (let i = 0; i < 31; i++) {
    last = thing(vec3(from - t * 0.57735), cell.z)
    if (last < near && t < 5.5) {
      near = last
      stop = t
    }
    t += min(last, 6 - t) * 0.94
  }
  const late = t < 5.5 && last < 0.055
  const far = clamp((late ? t : stop) / 5.6, 0, 1) * 255
  return vec4(floor(far) / 255, fract(far), late ? 1 : smoothstep(0.011, 0.001, near), 1)
})

// The windows of the temple and of its slim tower: 1 inside a pane.
const panes = (x: number, y: number, z: number): number => {
  const a = abs(x + 0.1)
  const c = abs(z + 0.1)
  const s = abs(x - 0.06)
  const t = abs(z + 0.7)
  const hall = max(abs(min(a, c) - 0.215) - 0.034, max(0.09 - y, length(vec2(min(a, c) - 0.215, max(y - 0.25, 0))) - 0.034))
  const mast = max(min(s, t) - 0.026, abs(abs(y - 0.45) - 0.18) - 0.06)
  return smoothstep(0.006, -0.006, max(a, c) < 0.36 ? hall : max(s, t) < 0.1 ? mast : 1)
}

// Windows and lamps of far things.
const farLamps = (q: vec3, which: number): number => {
  if (which > 5.5) {
    return 0
  }
  if (which > 4.5) {
    return abs(q.y + 0.4) < 0.03 && q.x - q.z > -0.4 && fract((q.x - q.z) * 6) > 0.4 ? 1 : 0
  }
  if (which > 3.5) {
    return 0.9 * exp(-(q.y + 1.1) * 2.2)
  }
  const high = fract(q.y / 0.21) - 0.5
  const wide = fract((q.x + q.z) / 0.105 + 0.5) - 0.5
  const pane = smoothstep(0.03, -0.03, max(abs(high) - 0.24, abs(wide) - 0.17)) * step(0.4, noise(floor(q.y / 0.21), floor((q.x + q.z) / 0.105 + 0.5) + which)) * step(0.1, q.y)
  if (which > 2.5) {
    return pane
  }
  if (which > 1.5) {
    return isleC(q.x, q.y, q.z) < 0.006 ? pane : 0
  }
  if (which > 0.5) {
    return isleB(q.x, q.y, q.z) < 0.006 ? pane : 0
  }
  // Light inside the temple.
  return max(smoothstep(0.3, 0.2, max(abs(q.x + 0.1), abs(q.z + 0.1))) * step(q.y, 0.4) * step(0.01, q.y) * 0.8, isleA(q.x, q.y, q.z) < 0.006 ? panes(q.x, q.y, q.z) : 0)
}

const farLight = buffer({ size: [1600, 320], once: true, filter: 'mipmap' }, p => {
  const cell = cellOf(p.pixel)
  const f = mould.at(p.cell)
  const q = vec3(lookFrom(cell) - (f.x * 255 + f.y) / 255 * 5.6 * 0.57735)
  let n = vec3(0, 0, 0)
  let shade = 1
  let t = 0.012
  let open = 0
  let total = 0
  let seen = 1
  let far = 0.04
  // Four steps find out which way it looks, ten go towards the sun, then six looks around of three steps each.
  for (let i = 0; i < 32; i++) {
    const e = vec3(i < 0.5 || i > 2.5 ? 1 : -1, i > 1.5 ? 1 : -1, mod(i, 2) * 2 - 1)
    const turn = floor((i - 14) / 3)
    const wy = 1 - (turn + 0.5) / 3.4
    const r = sqrt(max(1 - wy * wy, 0))
    const w = vec3(cos(turn * 2.39996) * r, wy, sin(turn * 2.39996) * r)
    const gap = thing(vec3(q + (i < 3.5 ? vec3(e * 0.005) : vec3(n * 0.012 + (i < 13.5 ? vec3(SUN * t) : vec3(w * far))))), cell.z)
    if (i < 3.5) {
      n = vec3(n + e * gap)
      n = i > 2.5 ? normalize(n) : n
    } else if (i < 13.5) {
      shade = min(shade, 0.5 + 0.5 * gap / (0.06 * t))
      t += clamp(gap, 0.03, 0.3)
    } else {
      seen = min(seen, max(gap, 0) / (far * 0.6))
      far = far * 2.6
      if (mod(i - 14, 3) > 1.5) {
        const lean = max(dot(n, w), 0) * (0.65 + 0.35 * wy)
        open += lean * seen
        total += lean
        seen = 1
        far = 0.04
      }
    }
  }
  return vec4(max(dot(n, SUN), 0) * max(shade, 0), open / max(total, 0.01), farLamps(q, cell.z) * (cell.z < 0.5 ? 1 : step(abs(n.y), 0.3)), f.z)
})

// Their colours. For balloons and airships w says where the cloth takes a colour of its own.
const farPaint = buffer({ size: [1600, 320], once: true, filter: 'mipmap' }, p => {
  const cell = cellOf(p.pixel)
  const which = cell.z
  const f = mould.at(p.cell)
  const q = vec3(lookFrom(cell) - (f.x * 255 + f.y) / 255 * 5.6 * 0.57735)
  const fine = cloudy(q.x * 14, q.y * 14, q.z * 14)
  const cream = vec3(0.8, 0.62, 0.47)
  const teal = vec3(0.09, 0.29, 0.32)
  const clay = vec3(0.62, 0.23, 0.15)
  if (which > 3.5 && which < 4.5) {
    // Stripes from top to bottom, and a band.
    const stripe = smoothstep(-0.1, 0.1, sin(atan(q.z, q.x) * 6))
    const band = smoothstep(0.02, 0, abs(q.y + 0.05) - 0.13)
    return q.y < -1.06 ? vec4(0.3, 0.17, 0.1, 0) : vec4(vec3(mix(vec3(mix(vec3(0.7, 0.7, 0.7), vec3(0.85, 0.68, 0.46), stripe)), vec3(teal * 0.8), band)), (1 - stripe) * (1 - band))
  }
  if (which > 4.5 && which < 5.5) {
    const a = (q.x - q.z) * 0.7071 * 1.12
    const seam = 0.92 + 0.08 * smoothstep(0.02, 0.04, abs(fract(a * 4) - 0.5))
    return a < -0.95 || abs(a - 0.62) < 0.05 ? vec4(0.7, 0.7, 0.7, 1) : q.y < -0.34 ? vec4(0.35, 0.2, 0.12, 0) : vec4(vec3(cream * seam), 0)
  }
  if (which > 2.5 && which < 3.5) {
    const what = spire(clamp(floor(q.x / 0.42 + 0.5), -1, 1), clamp(floor(q.z / 0.42 + 0.5), -1, 1))
    return q.y > 0.025 + what.x ? vec4(what.z > 0.5 ? teal : clay, 0) : vec4(vec3(mix(cream, vec3(0.72, 0.42, 0.33), what.w * 0.7)), 0)
  }
  // Meadows, darker towards the rim, with a few flowers.
  const broad = cloudy(q.x * 3.7 + 3, which, q.z * 3.7)
  const flower = step(0.86, noise(floor(q.x * 46), floor(q.z * 46) + which)) * step(0.5, broad)
  const grass = vec3(mix(vec3(mix(vec3(0.05, 0.17, 0.07), vec3(0.16, 0.36, 0.12), clamp(broad * 1.5 - 0.4 + (fine - 0.5) * 0.5, 0, 1))), vec3(0.8, 0.5, 0.45), flower * 0.7))
  const stone = vec3(mix(vec3(0.32, 0.2, 0.18), vec3(0.56, 0.38, 0.3), fine))
  if (which > 5.5) {
    const old = boulder(q.x, q.y, q.z, which)
    const pink = vec3(mix(vec3(0.6, 0.18, 0.24), vec3(0.9, 0.48, 0.44), fine))
    return old < 0.01 ? vec4(which < 6.5 ? (q.y > 0.42 ? pink : vec3(0.25, 0.15, 0.11)) : cream, 0) : vec4(q.y > -0.05 - 0.05 * fine ? grass : stone, 0)
  }
  const built = which < 0.5 ? isleA(q.x, q.y, q.z) : which < 1.5 ? isleB(q.x, q.y, q.z) : isleC(q.x, q.y, q.z)
  if (built < 0.006) {
    const r = length(vec2(q.x + 0.1, q.z + 0.1))
    const roof = which < 0.5 ? (q.y > 0.565 && r < 0.3 || q.y > 0.86) : which < 1.5 ? q.y > 1.065 : q.y > (q.x < 0 ? 0.72 : 1.02)
    const wall = vec3(cream * (which > 0.5 && which < 1.5 ? vec3(0.95, 0.72, 0.64) : vec3(1, 1, 1)))
    // The temple has windows and a band of blue tiles.
    const band = which < 0.5 && q.y > 0.355 && q.y < 0.415 ? 0.75 : 0
    return vec4(roof ? (which > 1.5 ? clay : teal) : vec3(mix(vec3(mix(wall, vec3(0.12, 0.3, 0.36), band)), vec3(0.05, 0.07, 0.11), which < 0.5 ? panes(q.x, q.y, q.z) : 0)), 0)
  }
  if (q.y > 0.03) {
    const luck = noise(floor(q.x / 0.24) + which * 13, floor(q.z / 0.24) + 5)
    return vec4(luck > 0.8 ? vec3(mix(vec3(0.62, 0.2, 0.24), vec3(0.88, 0.45, 0.42), fine)) : vec3(mix(vec3(0.05, 0.12, 0.07), vec3(0.15, 0.23, 0.1), fine)), 0)
  }
  // A stream runs over the grass to the place where the water falls.
  const stream = smoothstep(0.05, 0.03, abs(q.x - 0.2 - 0.05 * sin(q.z * 9))) * step(0.3, q.z)
  return vec4(q.y > -0.05 - 0.05 * fine ? vec3(mix(grass, vec3(0.42, 0.62, 0.72), stream)) : stone, 0)
})

// ---------------------------------------------------------------- the sky

// How much of the window's height things take: less in narrow windows.
const fit = (): number => {
  return clamp(ratio() * 0.72, 0.5, 1)
}

// Where the sun stands, or the moon: on the right, sinking with the hours.
const sunAt = (): vec2 => {
  return vec2(0.955 - 0.06 * hour(12).z, hour(12).x)
}

const sunFar = (uv: vec2): number => {
  const c = sunAt()
  return length(vec2((uv.x - c.x) * ratio(), uv.y - c.y))
}

// The air at a place this far from the sun: the colours at the foot of the sky, in the middle and round the sun.
const airOf = (uv: vec2, far: number, foot: vec3, rim: vec3, gold: vec3): vec3 => {
  const warm = exp(-far * 2)
  const base = vec3(mix(vec3(foot * (0.5 + 0.9 * exp(-far * 1.2))), rim, smoothstep(0.33, 0.62 + warm * 0.16, uv.y)))
  return vec3(mix(base, hour(5), smoothstep(0.46, 1.05, uv.y)) + gold * (warm * 0.2 + warm * warm * warm * 0.4))
}

const airAt = (uv: vec2): vec3 => {
  return airOf(uv, sunFar(uv), hour(7), hour(6), hour(8))
}

// ---------------------------------------------------------------- clouds

// Rows of clouds, from the horizon towards us: 0-4 stand behind the tower, 5 in front of it.
// The line they stand on, how tall a unit is, the haze, where in its bank a row begins.
const rowOf = (r: number): vec4 => {
  const list = [vec4(0.375, 0.055, 0.8, 0), vec4(0.345, 0.08, 0.62, 3.3), vec4(0.29, 0.125, 0.42, 6.6), vec4(0.2, 0.185, 0.22, 1.9), vec4(0.06, 0.275, 0.08, 5.2), vec4(-0.065, 0.363, 0, 3.3)]
  return vec4(list[floor(r + 0.5)]!)
}

// The mouse looks around a little: how far the last row moves aside, as a part of the window's height. The others move less.
const aside = (): number => {
  return clamp(game.at(vec2(6, 0)).x, -0.5, 0.5) * -0.08
}

// What a row shows at a place of the window: light of the sun, light of the sky, glowing edges, cover.
const bankAt = (uv: vec2, row: vec4, r: number, look: number): vec4 => {
  const high = (uv.y - row.x) / row.y
  if (high < -0.25 || high > 1.2) {
    return vec4(0, 0, 0, 0)
  }
  const along = (uv.x * ratio() - look * (r + 1) / 6) / row.y + time * 0.022 + row.w
  const l = heaps.sample(vec2(r > 2.5 ? vec2(along / 8, (high + 1) / 2.25) : vec2(along / 16, (high + 0.25) / 4.5)))
  return vec4(l.xyz, l.w * clamp(high * 2.8 + 0.7, 0, 1))
}

// Mist at the foot of the row behind.
const mistAt = (uv: vec2, row: vec4): number => {
  return clamp((row.x - uv.y) * 11 - 1.6, 0, 1)
}

const mistInk = (): vec3 => {
  return vec3(hour(9) * 1.1 + hour(8) * 0.03)
}

// Northern lights: three curtains that wind across the sky, softly lit from below, with fine folds. Each has gaps.
const curtains = (uv: vec2): number => {
  let sum = 0
  for (let i = 0; i < 3; i++) {
    const x = uv.x * ratio() * (1 - 0.18 * i) + i * 2.3
    const bend = dice.sample(vec2(x * 0.011 + time * 0.0005, 0.11 + i * 0.3)).x + dice.sample(vec2(x * 0.03 - time * 0.0008, 0.23 + i * 0.3)).x * 0.4
    const h = uv.y - 0.38 - 0.14 * i - bend * 0.26 - 0.08 * sin(x * 2.1 + i * 2)
    const fold = dice.sample(vec2(x * 0.13 + bend * 0.05, 0.4 + i * 0.27 + time * 0.0012)).x * 0.55 + dice.sample(vec2(x * 0.41 + bend * 0.09, 0.7 + i * 0.27 + time * 0.0016)).x * 0.45
    const gap = smoothstep(0.3, 0.75, dice.sample(vec2(x * 0.017 - time * 0.0006, 0.57 + i * 0.21)).x)
    sum += smoothstep(-0.06, 0.05, h) * (exp(-max(h, 0) * 11) * (0.25 + 0.5 * fold) + exp(-max(h, 0) * (3 + 3 * i)) * 1.1 * fold * fold * fold) * gap
  }
  return sum
}

// One light-valued picture, float 16. The sky and the clouds fill it, everything else is drawn into it.
const stage: Buffer = buffer({ float: 16 }, p => {
  const sun = hour(12)
  const foot = hour(7)
  const rim = hour(6)
  const gold = hour(8)
  const c = vec2(0.955 - 0.06 * sun.z, sun.x)
  const far = length(vec2((p.uv.x - c.x) * ratio(), p.uv.y - c.y))
  const near = exp(-far * 1.7)
  // Stars, or the edge of the planet below; northern lights; the moon.
  const some = hour(11)
  const below = p.uv.y < 0.47
  let star = vec4(0, 0, 0, 0)
  if (below) {
    star = heaven.sample(vec2((p.uv.x - 0.5) * min(ratio(), 1.78) * 0.52734 + 0.5, p.uv.y * 1.00746))
  } else {
    star = heaven.sample(vec2((p.uv.x - 0.5) * min(ratio(), 1.78) * 0.4746 + 0.4219, 0.05218 + p.uv.y * 0.9067))
  }
  const lights = bloom.sample(p.uv).w
  const shine = mix(some.z, some.x * smoothstep(0.42, 0.75, p.uv.y + some.z), smoothstep(0.36, 0.47, p.uv.y))
  // Green where they are bright, violet where they fade.
  let ink = vec3(star.rgb * star.rgb * shine + mix(vec3(0.4, 0.16, 0.9), vec3(0.06, 0.85, 0.5), smoothstep(0.12, 0.6, lights + 0.35 - 0.4 * p.uv.y)) * (lights * lights * 0.55))
  if (p.uv.x > 0.4 && p.uv.y > 0.65) {
    const at = vec2(clamp(vec2((p.uv.x - 1) * ratio() + 0.19, p.uv.y - 0.8) * 10, -1.05, 1.05))
    const m = font.sample(vec2(0.2 + at.x * 0.1875, 0.63636 + at.y * 0.34091))
    ink = vec3(ink * (1 - m.w * sun.z) + m.rgb * m.rgb * (0.85 * m.w * sun.z))
  }
  // The air, and the sun in it.
  const disc = smoothstep(0.075 + 1 / res.y, 0.075 - 1 / res.y, far) * sun.y
  // The sun: gold above, red below.
  const high = clamp((p.uv.y - c.y) / 0.15 + 0.5, 0, 1)
  ink = vec3(ink + mix(airOf(p.uv, far, foot, rim, gold), vec3(1.5, 0.2 + 0.36 * high * high, 0.05 + 0.08 * high), disc) * (1 - (below ? star.w * some.z : 0)))
  // The rows of clouds: how much of the light on clouds (x), of their shade (y) and of haze (z) one sees, w what is left of the sky.
  const there = 1 - some.z
  const look = aside()
  let sum = vec4(0, 0, 0, 1)
  // The highest of them end here.
  if (p.uv.y < 0.4415) {
    for (let r = 0; r < 5; r++) {
      const row = rowOf(r)
      const clear = 1 - row.z
      const l = bankAt(p.uv, row, r, look)
      sum = vec4(mix(sum, vec4(0.03 * clear, 1.1 * clear, row.z, 0), mistAt(p.uv, row) * there))
      sum = vec4(mix(sum, vec4((l.x * (0.07 + 0.95 * near) + l.z * 0.7 * near) * clear, (0.2 + 0.85 * l.y * l.y) * (0.75 + near) * clear, row.z, 0), l.w * there))
    }
  }
  const low = vec3(foot * (0.42 + 0.7 * near) + rim * 0.2 + gold * (near * near * 0.24))
  ink = vec3(ink * sum.w + gold * sum.x + hour(9) * sum.y + low * sum.z)
  return vec4(ink, 1)
})

// ---------------------------------------------------------------- far things

// Three behind each row: which picture, place on the screen, size.
const farOf = (n: number): vec4 => {
  const list = [
    vec4(3, 0.63, 0.42, 0.14), vec4(4, 0.655, 0.57, 0.04), vec4(7, 0.7, 0.7, 0.05),
    vec4(2, 0.925, 0.82, 0.2), vec4(4, 0.485, 0.6, 0.045), vec4(6, 0.86, 0.68, 0.05),
    vec4(3, 0.4, 0.38, 0.24), vec4(1, 0.27, 0.68, 0.17), vec4(5, 0.3, 0.955, 0.12),
    vec4(0, 0.525, 0.5, 0.29), vec4(4, 0.72, 0.88, 0.08), vec4(7, 0.435, 0.52, 0.075),
    vec4(4, 0.335, 0.54, 0.12), vec4(6, 0.6, 0.63, 0.085), vec4(6, 0.285, 0.33, 0.13)
  ]
  return vec4(list[floor(n + 0.5)]!)
}

// Where the outline of a picture goes, as a part of it from its lower left: from a foot to a middle as wide as it gets, to a top.
// row 0 to 3 from below, side 0 left, 1 right.
const outlineOf = (kind: number, row: number, side: number): vec2 => {
  const high = [vec4(0.07, 0.44, 0.67, 0.99), vec4(0.17, 0.46, 0.71, 1), vec4(0.08, 0.35, 0.58, 0.98), vec4(0, 0.48, 0.63, 0.97), vec4(0, 0.42, 0.74, 0.93), vec4(0.36, 0.48, 0.69, 0.77), vec4(0.04, 0.32, 0.5, 0.96), vec4(0.04, 0.32, 0.59, 0.96)]
  const ends = [vec4(0.44, 0.59, 0.64, 0.77), vec4(0.43, 0.73, 0.28, 0.45), vec4(0.45, 0.56, 0.11, 0.62), vec4(0.17, 0.83, 0.43, 0.57), vec4(0.41, 0.59, 0.34, 0.66), vec4(0.03, 0.71, 0.03, 0.51), vec4(0.34, 0.7, 0.3, 0.65), vec4(0.38, 0.68, 0.27, 0.57)]
  const wide = [vec2(0.07, 0.92), vec2(0.12, 0.86), vec2(0.11, 0.89), vec2(0.15, 0.85), vec2(0.14, 0.86), vec2(0, 1), vec2(0.05, 0.96), vec2(0.04, 0.94)]
  const h = vec4(high[kind]!)
  const e = vec4(ends[kind]!)
  const across = vec2(row < 0.5 ? e.xy : row > 2.5 ? e.zw : wide[kind]!)
  return vec2(mix(across.x, across.y, side), row < 0.5 ? h.x : row < 1.5 ? h.y : row < 2.5 ? h.z : h.w)
}

// 0-24 are the far things and the water that falls from them, 25-31 birds. Four pairs of corners each, from below.
// a is the middle of a shape and one over its size. b says which picture it is (8 is falling water, 9 a bird), the haze before it
// or how its wings stand, the colour of its cloth and its row.
const things = shapes({ count: 8, instances: 32, cover: 0.173, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const pair = floor(v / 2)
  const side = mod(v, 2)
  const corner = vec2(side - 0.5, pair / 3 - 0.5)
  if (i > 24.5) {
    // Birds on their way, in a V.
    const m = floor((i - 24) / 2)
    const wing = 0.029 - 0.002 * m
    const flock = vec2(mod(time * 0.007 + 0.47, 1.2) - 0.1, 0.58 + 0.02 * sin(time * 0.11))
    const bird = vec4(flock + vec2(-m * 0.03 / ratio(), (mod(i, 2) - 0.5) * m * 0.034 + 0.003 * sin(time * 0.9 + i * 2)), wing / ratio(), wing)
    const beat = 0.3 + 0.5 * sin(time * 6 + i * 1.7) * smoothstep(-0.3, 0.5, sin(time * 0.8 + i))
    return { at: vec2((bird.xy + corner * bird.zw) * 2 - 1), a: vec4(bird.xy, 1 / bird.zw), b: vec4(9, beat, 0, 0), hide: hour(12).z > 0.5 }
  }
  const r = floor(i / 5)
  const j = i - r * 5
  const n = r * 3 + (j > 2.5 ? j - 3 : j)
  const haze = rowOf(r).z
  const what = farOf(n)
  const tall = what.w * fit()
  const city = abs(what.x - 3) < 0.5
  const y = city ? what.z : mod(what.z + 0.2 - game.at(vec2(1, 0)).z * (0.5 + 0.18 * r), 1.4) - 0.2 + sin(time * (0.35 + 0.1 * noise(n, 2)) + n * 2) * 0.006
  const x = aside() * (r + 1) / 6 / ratio() + (abs(what.x - 5) < 0.5 ? mod(time * 0.006 + what.y + 0.2, 1.4) - 0.2 : what.y + (abs(what.x - 4) < 0.5 ? sin(time * 0.06 + n) * 0.01 : 0))
  if (j > 2.5) {
    // Water that falls from the first two islands of a row, from the end of the stream on it.
    const edge = what.x < 0.5 ? vec2(-0.184, -0.163) : what.x < 1.5 ? vec2(-0.148, -0.122) : vec2(-0.124, -0.09)
    const box = vec4(x + edge.x * tall / ratio(), y + (edge.y - 0.45) * tall, tall * 0.3 / ratio(), tall * 0.9)
    // Its mist spreads as it falls.
    const wide = pair < 1.5 ? 0.6 : pair < 2.5 ? 0.35 : 0.15
    return { at: vec2((box.xy + vec2(corner.x * wide, corner.y) * box.zw) * 2 - 1), a: vec4(box.xy, 1 / box.zw), b: vec4(8, haze * 0.8, noise(n, 6), r), hide: what.x > 2.5 }
  }
  const box = vec4(x, y, tall / ratio(), tall)
  return { at: vec2((box.xy + (outlineOf(what.x, pair, side) - 0.5) * box.zw) * 2 - 1), a: vec4(box.xy, 1 / box.zw), b: vec4(what.x, 0.14 + haze * 0.75, noise(n, 6), r) }
}, s => {
  const at = vec2((s.uv - s.a.xy) * s.a.zw + 0.5)
  if (s.b.x > 8.5) {
    const x = abs(at.x * 2 - 1)
    const bird = smoothstep(0.24, 0.12, abs(at.y * 2 - 0.85 - s.b.y * x * (1.5 - 0.8 * x)) + 0.17 * x)
    return vec4(vec3(hour(8) * 0.42 + hour(1)) * bird, bird)
  }
  const air = airAt(vec2(s.uv.x, max(s.uv.y, 0.42)))
  // The rows of clouds before it hide it. At the edge of the world the clouds are gone.
  const there = 1 - hour(11).z
  const look = aside()
  let seen = 1
  if (s.uv.y < 0.4415) {
    for (let r = 2; r < 5; r++) {
      if (r > s.b.w - 0.5) {
        const row = rowOf(r)
        seen = seen * (1 - mistAt(s.uv, row) * there) * (1 - bankAt(s.uv, row, r, look).w * there)
      }
    }
  }
  if (s.b.x > 7.5) {
    // A thin veil of water in strands. The deeper it falls, the more of it is mist.
    const deep = 1 - at.y
    const run = dice.sample(vec2(at.x * 0.09 + s.b.z, at.y * 0.07 + time * 0.03)).x * 0.6 + dice.sample(vec2(at.x * 0.21 + 0.6, at.y * 0.1 + time * 0.045)).x * 0.4
    const e = abs(at.x * 2 - 1) / (0.1 + 0.2 * deep)
    const fall = smoothstep(1, 0.4, e) * (0.45 + 0.8 * run) * smoothstep(0.95, 0.1, deep)
    const mist = exp(-sq((at.x * 2 - 1) / (0.12 + 0.55 * deep)) * 3) * smoothstep(0.15, 0.7, deep) * smoothstep(1, 0.75, deep) * (0.1 + 0.6 * run)
    const a = min(fall + mist * 0.7, 1) * smoothstep(0, 0.02, deep) * seen * 0.85
    return vec4(vec3(mix(vec3(hour(1) * 1.2 + hour(8) * 0.35), air, s.b.y)) * a, a)
  }
  const u = clamp(at.x, 0.006, 0.994) * 0.2
  const v = clamp(at.y, 0.006, 0.994)
  // A little smoother than needed, so that the outlines are not stepped.
  const lod = max(log(320 * s.a.w / res.y) * 1.4427 + 0.4, 0)
  let l = vec4(0, 0, 0, 0)
  let c = vec4(0, 0, 0, 0)
  let foot = 1
  if (s.b.x < 0.5) {
    l = farLight.sample(vec2(u, v), lod)
    c = farPaint.sample(vec2(u, v), lod)
  } else if (s.b.x < 1.5) {
    l = farLight.sample(vec2(0.2 + u, v), lod)
    c = farPaint.sample(vec2(0.2 + u, v), lod)
  } else if (s.b.x < 2.5) {
    l = farLight.sample(vec2(0.4 + u, v), lod)
    c = farPaint.sample(vec2(0.4 + u, v), lod)
  } else if (s.b.x < 3.5) {
    l = farLight.sample(vec2(0.6 + u, v), lod)
    c = farPaint.sample(vec2(0.6 + u, v), lod)
    // Towers that stand in the clouds end in wisps of mist.
    const wisp = dice.sample(vec2(at.x * 0.021 + time * 0.0004, at.y * 0.05 + 0.3)).x * 0.7 + dice.sample(vec2(at.x * 0.06 + time * 0.0008, at.y * 0.12)).x * 0.3
    foot = smoothstep(0.06, 0.36, at.y + 0.3 * (wisp - 0.5)) * there
  } else {
    const small = vec2(0.8 + clamp(mod(floor(s.b.x + 0.5), 2) * 0.1 + u * 0.5, 0, 0.2), clamp(step(5.5, s.b.x) * 0.5 + v * 0.5, 0, 1))
    l = farLight.sample(small, max(lod - 1, 0))
    c = farPaint.sample(small, max(lod - 1, 0))
  }
  const cloth = vec3(s.b.z < 0.3 ? vec3(1, 0.3, 0.2) : s.b.z < 0.6 ? vec3(0.2, 0.5, 0.56) : vec3(1, 0.62, 0.22))
  const ink = vec3(c.rgb * mix(vec3(1, 1, 1), cloth, c.a) * ((hour(0) * l.x + hour(1) * l.y + hour(2) * 0.25) * 2) + hour(3) * l.z)
  const a = l.w * seen * foot
  return vec4(vec3(mix(ink, air, s.b.y)) * a, a)
})

// ---------------------------------------------------------------- the tower

// How tall a unit is, as a part of the window's height. Narrow windows get a smaller tower.
const span = (): number => {
  return 0.1427 * clamp(ratio() * 0.9 - 0.2, 0.46, 1)
}

// The middle of the tower on the screen, at the height the view looks at.
const seat = (): vec2 => {
  return vec2(mix(0.66, 0.83, clamp((ratio() - 0.7) / 0.9, 0, 1)), 0.52)
}

// From a place in the world (x to the lower right, y up, z to the lower left) to the window.
// The tower sways a hair when a slab lands, more at the top.
const place = (x: number, y: number, z: number): vec2 => {
  const c = seat()
  const k = span()
  const now = game.at(vec2(2, 0))
  const view = game.at(vec2(5, 0)).x
  const sway = now.z > 0.5 && now.z < 2.5 ? 0.012 * exp(-now.w * 3.2) * sin(now.w * 13) * clamp((y / FLOOR - view + 7) * 0.15, 0, 1.2) : 0
  return vec2(c.x + (x - z + sway) * 0.866 * k / ratio(), c.y + (y - view * FLOOR - (x + z) * 0.5) * k)
}

const kindOf = (level: number): number => {
  const list = [0, 3, 1, 6, 5, 7, 1, 4, 0, 2, 6, 3, 5, 4, 1, 7]
  return list[mod(floor(level + 0.5), 16)]!
}

// The stone changes slowly from floor to floor: coral, apricot, ivory, sage, sea green, powder blue, lilac, rose.
const stoneOf = (level: number): vec3 => {
  const list = [vec3(0.84, 0.35, 0.25), vec3(0.88, 0.5, 0.29), vec3(0.88, 0.7, 0.5), vec3(0.56, 0.72, 0.45), vec3(0.36, 0.63, 0.58), vec3(0.35, 0.55, 0.85), vec3(0.62, 0.48, 0.8), vec3(0.85, 0.42, 0.48), vec3(0.84, 0.35, 0.25)]
  const n = mod(level * 0.55, 8)
  return vec3(mix(list[floor(n)]!, list[floor(n) + 1]!, fract(n)))
}

// The slab that slides, or that is about to fall: place x z, widths x z.
const slab = (): vec4 => {
  const now = game.at(vec2(2, 0))
  const top = game.at(vec2(3, 0))
  const axis = mod(now.x, 2)
  const at = swing(now.y)
  return vec4(mix(at, top.x, axis), mix(top.y, at, axis), top.z, top.w)
}

// A slab that slides is half asleep. It wakes up where it slows down to turn back.
const awake = (phase: number): number => {
  return 0.9 * smoothstep(0.8, 0.2, abs(cos(phase)) * 2.1 * (1 + 1.6 * hard()))
}

// How high above the tower a slab is, some time after a click: the one that was dropped, and the next one.
const dropAt = (t: number): number => {
  return HOVER * (1 - sq(min(t / 0.16, 1)))
}

const hoverAt = (t: number): number => {
  return HOVER + 0.5 * smoothstep(0.4, 0, t)
}

// Holds the light of a place near the plain light of its face: fine relief stays, what is very dark or very bright gives way,
// and it keeps some of its own colour. room 1 is as calm as what moves fast has to be, more lets it have more contrast.
const tame = (ink: vec3, plain: vec3, room: number): vec3 => {
  const own = vec3(ink + 0.002)
  const light = dot(own, EYE)
  const even = dot(plain, EYE)
  const most = room * (0.0305 + 0.25 * sq(even - 0.17))
  const far = (light - even) / sqrt(1 + sq((light - even) / most))
  const hue = vec3(own * ((even + far) / light) - plain - far)
  const wide = max(abs(hue.r), abs(hue.b) * 0.5) / (most * 4.2)
  return vec3(plain + far + hue / sqrt(1 + wide * wide))
}

// The way back: what a place of the window shows of the tower's world, as x - z and as the height less half of x + z.
const lookAt = (uv: vec2): vec2 => {
  const c = seat()
  const now = game.at(vec2(2, 0))
  const sway = now.z > 0.5 && now.z < 2.5 ? 0.0126 * exp(-now.w * 3.2) * sin(now.w * 13) : 0
  return vec2((uv.x - c.x) * ratio() / (0.866 * span()) - sway, (uv.y - c.y) / span() + game.at(vec2(5, 0)).x * FLOOR)
}

// How much of such a place a floor covers; y is the height of its foot, rim how far its ledge stands out.
const hides = (at: vec2, who: vec4, y: number, rim: number): number => {
  const a = at.x - who.x + who.y
  const b = at.y - y + (who.x + who.y) * 0.5
  const w = who.z * 0.5 + rim
  const d = who.w * 0.5 + rim
  const deep = min(w + d - abs(a), min(b + min(w - a * 0.5, d + a * 0.5), FLOOR + min(w + a * 0.5, d - a * 0.5) - b))
  return clamp(deep * span() * res.y + 0.5, 0, 1)
}

// The thread of gold that runs round the rim, from the far corner both ways to the near one: p is the way to a place.
const threadAt = (p: number, joy: number): number => {
  return p < joy ? smoothstep(0, 0.22, joy - p) * exp((p - joy) * 1.1) * smoothstep(5.6, 3.4, joy) * 1.15 : 0
}

// Which of the four roofs a floor has.
const roofOf = (level: number): number => {
  const list = [0, 1, 3, 2, 0, 3, 1, 2, 3, 0, 2, 1, 3, 2, 0, 1]
  return list[mod(floor(level + 0.5), 16)]!
}

// A roof: a court in low relief inside a parapet. Shadows of what stands or hovers above fall on it.
// joy is how far the thread of gold has run along the rim (below 0: none), fits how well the slab above stands.
const roofAt = (x: number, z: number, who: vec4, over: vec4, gap: number, tint: vec3, mid: vec2, lod: number, joy: number, fits: number, level: number, room: number, glow: number): vec3 => {
  const ax = who.z * 0.5 + LEDGE - abs(x)
  const az = who.w * 0.5 + LEDGE - abs(z)
  const edge = min(ax, az)
  const kind = roofOf(level)
  const u = clamp((x - mid.x) / 1.7 + 0.5, 0.008, 0.992) / 4
  const v = clamp((z - mid.y) / 1.7 + 0.5, 0.008, 0.992) / 2
  let l = vec4(0, 0, 0, 0)
  let c = vec4(0, 0, 0, 0)
  if (kind < 0.5) {
    l = roofs.sample(vec2(u, 0.5 + v), lod)
    c = roofs.sample(vec2(u, v), lod)
  } else if (kind < 1.5) {
    l = roofs.sample(vec2(0.25 + u, 0.5 + v), lod)
    c = roofs.sample(vec2(0.25 + u, v), lod)
  } else if (kind < 2.5) {
    l = roofs.sample(vec2(0.5 + u, 0.5 + v), lod)
    c = roofs.sample(vec2(0.5 + u, v), lod)
  } else {
    l = roofs.sample(vec2(0.75 + u, 0.5 + v), lod)
    c = roofs.sample(vec2(0.75 + u, v), lod)
  }
  const ivory = vec3(0.7, 0.585, 0.45)
  // The parapet: a coping, its inner side, the shadow it throws, and a band of mosaic at its foot.
  const bead = abs(fract((ax < az ? z : x) / 0.062) - 0.5) + abs(edge - 0.118) / 0.052
  const band = vec3(mix(ivory, vec3(0.16, 0.36, 0.44), clamp(bead * 10 - 4, 0, 1)))
  let ink = vec3(c.rgb * mix(vec3(1, 1, 1), tint, c.a))
  ink = vec3(mix(ink, band, clamp((0.147 - edge) * 200, 0, 1)))
  const wall = clamp((0.09 - edge) * 200, 0, 1)
  const coping = clamp((0.062 - edge) * 200, 0, 1)
  const inner = ax < az ? (x < 0 ? 1.5 : 0) : z < 0 ? 0.12 : 0.7
  ink = vec3(mix(ink, vec3(mix(tint, ivory, 0.4 + 0.5 * coping)), wall))
  const sunny = mix(l.x * clamp((min(who.z * 0.5 + LEDGE - x, who.w * 0.5 + LEDGE + z) - 0.1) * 40, 0, 1), SUN.y * mix(inner, 1, coping), wall)
  const sky = mix(l.y, 0.55 + 0.45 * coping, wall)
  // Shadows.
  const px = x + who.x - over.x
  const pz = z + who.y - over.y
  const under = box2(px, pz, over.z * 0.5, over.w * 0.5)
  // The outline of what is above, drawn out away from the sun.
  const near = gap * 1.37
  const reach = (gap + FLOOR) * 1.37
  const dark = max(max(max(px - over.z * 0.5 + near, -px - over.z * 0.5 - reach), max(-pz - over.w * 0.5 + near, pz - over.w * 0.5 - reach)), abs(px * 0.7182 + pz * 0.6958) - over.z * 0.3591 - over.w * 0.3479)
  const soft = 0.02 + gap * 0.3
  const shade = mix(min(gap * 1.15, 1), 1, smoothstep(-soft, soft, dark))
  const open = 1 - 0.62 * exp(-max(under, 0) / (0.05 + gap * 0.4)) * (1 - gap * 1.2)
  // Water shows the sky, warmer on the side of the sun. Rings run out from its middle.
  const wet = l.z * (1 - wall)
  const wave = 0.42 + 0.1 * sin(length(vec2(x - mid.x, z - mid.y)) * 95 - time * 4) * sin(x * 13 + time * 0.7 + 2 * sin(z * 11))
  const fromSun = hour(0)
  const fromSky = hour(1)
  const fromBelow = hour(2)
  ink = vec3(ink * (fromSun * (sunny * shade) + fromSky * (sky * open) + fromBelow * 0.12 + hour(3) * (l.w * (1 - wall) * glow)) + (hour(6) * 0.75 + hour(7) * (0.3 + 0.5 * clamp(0.5 + x - z, 0, 1)) + hour(8) * (0.12 * clamp(0.5 + x - z, 0, 1) * shade)) * (wet * wave * (0.4 + 0.6 * open)))
  // Water keeps its colour and its light, unless it is much darker than the stone.
  const plain = vec3(tint * (fromSun * (0.36 * shade) + fromSky * (0.75 * open) + fromBelow * 0.1))
  ink = tame(ink, vec3(mix(plain, ink * max(dot(plain, EYE) * 0.7 / (dot(ink, EYE) + 0.002), 1), wet)), kind < 0.5 ? room * 0.75 : room)
  const thread = threadAt(who.z * 0.5 + who.w * 0.5 + LEDGE * 2 + x + z, joy)
  const line = fits * exp(-abs(edge - LEDGE) * 300) + thread * (1.5 * exp(-abs(edge - 0.014) * 110) + 0.12 * exp(-edge * 7))
  return vec3(ink + vec3(1.7, 0.74, 0.14) * line)
}

// The plain light on a wall, which its relief is held near to: side 0 left, 1 right.
const plainOf = (tint: vec3, side: number, fromSun: vec3, fromSky: vec3, fromBelow: vec3): vec3 => {
  return vec3(tint * (fromSun * (0.36 * side) + fromSky * 0.6 + fromBelow * 0.35))
}

// The ledge: small blocks, a moulding and a flat band. x along it, v from 0 below to 1 above; side 0 left, 1 right.
const ledgeAt = (x: number, v: number, side: number, tint: vec3, fromSun: vec3, fromSky: vec3, fromBelow: vec3): vec3 => {
  const band = clamp(v * 16 - 9.3, 0, 1)
  const tooth = clamp(abs(fract(x / 0.05) - 0.5) * 16 - 3.9, 0, 1) * clamp(6.3 - v * 16, 0, 1)
  const roll = clamp(v * 16 - 5.5, 0, 1) * (1 - band)
  const lip = clamp(v * 12 - 10.8, 0, 1)
  const ink = vec3(mix(tint, vec3(0.78, 0.67, 0.54), 0.45) * (1 - 0.3 * tooth))
  const lean = 0.62 + 0.12 * roll * clamp((v - 0.36) * 4.5, 0, 1) - 0.1 * (1 - band - roll) * tooth
  return vec3(ink * (fromSun * (side * SUN.x * lean + lip * 0.06) + fromSky * (0.4 + 0.2 * band + 0.2 * lip - 0.05 * tooth) + fromBelow * (0.5 - 0.15 * band)))
}

// Where a wall finds itself in the baked pictures: x along it, y up, half its width; side 0 left, 1 right.
// Two kinds at a time share a quarter of a picture. z is the number of the bay.
const bayAt = (x: number, y: number, wide: number, side: number, level: number): vec3 => {
  const kind = kindOf(level)
  const many = max(floor(wide / bayOf(kind) + 0.5), 1)
  const s = clamp((x + wide) / (wide * 2), 0, 0.9999) * many
  const n = floor(s)
  const part = many < 1.5 ? (fract(s) < 0.5 ? 0 : 3) : n < 0.5 ? 0 : n > many - 1.5 ? 3 : 1 + mod(n + level + side, 2)
  return vec3(clamp(mod(kind, 2) * 4 + part + clamp(fract(s), 0.01, 0.99), 0, 8) / 16, (side + clamp(y * 2, 0.005, 0.995)) / 4, n)
}

// A wall. Its lamps come on one by one after it has landed: born is the time since then.
const wallAt = (x: number, y: number, wide: number, side: number, level: number, tint: vec3, lod: number, born: number, fromSun: vec3, fromSky: vec3, fromBelow: vec3): vec3 => {
  const kind = kindOf(level)
  const p = vec3(bayAt(x, y, wide, side, level))
  let l = vec4(0, 0, 0, 0)
  let c = vec4(0, 0, 0, 0)
  if (kind < 1.5) {
    l = lit.sample(p.xy, lod)
    c = paint.sample(p.xy, lod)
  } else if (kind < 3.5) {
    l = lit.sample(vec2(0.5 + p.x, p.y), lod)
    c = paint.sample(vec2(0.5 + p.x, p.y), lod)
  } else if (kind < 5.5) {
    l = lit.sample(vec2(p.x, 0.5 + p.y), lod)
    c = paint.sample(vec2(p.x, 0.5 + p.y), lod)
  } else {
    l = lit.sample(vec2(0.5 + p.x, 0.5 + p.y), lod)
    c = paint.sample(vec2(0.5 + p.x, 0.5 + p.y), lod)
  }
  const luck = noise(p.z + side * 9, level)
  const lamps = vec3(hour(3) * (luck > 0.3 ? smoothstep(0.7, 1, born - 0.8 * luck) : 0.15))
  const skin = vec3(c.rgb * mix(vec3(1, 1, 1), tint, c.a))
  return vec3(skin * (fromSun * (l.x * (1 - 0.24 * side)) + fromSky * l.y + fromBelow * l.z + lamps * l.w))
}

// Fourteen floors are drawn, from below: 12 is the top one, 13 the slab that slides. This is their place x z and their widths.
const floorAt = (i: number): vec4 => {
  if (i > 12.5) {
    return slab()
  }
  const now = game.at(vec2(2, 0))
  const who = vec4(game.at(vec2(mod(now.x - 13 + i, 16), 1)))
  // A perfect one slips into its place.
  const slip = i > 11.5 && now.z > 1.5 && now.z < 2.5 ? 1 - smoothstep(0, 0.14, now.w) : 0
  return vec4(mix(who.xy, game.at(vec2(4, 0)).xy, slip), who.zw)
}

// How high it is above the place where it stands.
const liftOf = (i: number): number => {
  const now = game.at(vec2(2, 0))
  return i > 12.5 ? hoverAt(now.w) : i > 11.5 && now.z > 0.5 && now.z < 2.5 ? dropAt(now.w) : 0
}

// Of the slab that slides: 2 to 3 as it fades in. 1 for all others.
const freshOf = (i: number): number => {
  return i > 12.5 ? 2 + smoothstep(0.02, 0.3, game.at(vec2(2, 0)).w) : 1
}

// The slab is gone when it has missed.
const goneOf = (i: number): boolean => {
  const now = game.at(vec2(2, 0))
  return i > 12.5 && now.z > 2.5 && now.z < 3.5
}

// The time since a floor has landed. Below 0 it slides: half asleep, or awake.
const bornAt = (level: number, slides: number): number => {
  const now = game.at(vec2(2, 0))
  return slides > 0.5 ? (now.z > 2.5 ? -0.001 : -awake(now.y) * smoothstep(0.35, 0.8, now.w)) : level > now.x - 1.5 && now.z > 0.5 && now.z < 2.5 ? now.w * 2.2 : 9
}

// Light and shade come nearer to each other the faster the view moves, and on the slab that slides and lands.
const roomOf = (born: number): number => {
  const climb = max(smoothstep(0.2, 0.8, abs(game.at(vec2(5, 0)).y)), smoothstep(1.4, 0, born))
  return 1 / max(mix(climb, 1 + born, step(born, 0)), 0.02)
}

// After a perfect one the thread of gold runs: how far it is.
const joyOf = (level: number, slides: number): number => {
  const now = game.at(vec2(2, 0))
  return level > now.x - 1.5 && slides < 0.5 && abs(now.z - 2) < 0.5 ? now.w * 5.2 : -1
}

// How much of the tower the clouds have swallowed after a loss. A new one comes out of them.
const lostAt = (uv: vec2): number => {
  const now = game.at(vec2(2, 0))
  const rise = 0.8 * (uv.y - 0.5)
  return now.z < 2.5 ? 0 : now.z < 3.5 ? smoothstep(0.75, 1.15, now.w - rise) : smoothstep(0.75, 0.15, now.w + rise)
}

// A part of a floor in its air: floors far below are lost in the haze, and all of them in the clouds after a loss.
const airing = (ink: vec3, uv: vec2, level: number): vec4 => {
  const now = game.at(vec2(2, 0))
  const c = vec3(mix(ink * 0.72, hour(4), 0.9 * smoothstep(3.4, 7.2, game.at(vec2(5, 0)).x - level)))
  if (now.z < 2.5) {
    return vec4(c, 1)
  }
  const rise = 0.8 * (uv.y - 0.5)
  return vec4(vec4(mix(c, airAt(uv), lostAt(uv)), 1) * (now.z < 3.5 ? smoothstep(1.35, 0.95, now.w - rise) : smoothstep(-0.05, 0.35, now.w + rise)))
}

// The roofs, all of them before the walls. Five pairs of corners each, from left to right. Of a floor with another one on top
// only the rim that shows below that one is drawn.
// a: the place on the floor, as x - z and as the height less half of x + z from the middle of its foot; its level, freshOf.
// b: the middle of its roof before it was cut, its widths.
const tops = shapes({ count: 10, instances: 14, cover: 0.168, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const now = game.at(vec2(2, 0))
  const level = now.x - 13 + i
  const who = vec4(floorAt(i))
  const w = who.z * 0.5 + LEDGE
  const d = who.w * 0.5 + LEDGE
  const next = vec4(floorAt(min(i + 1, 12)))
  const rise = liftOf(i + 1)
  const pixel = 1 / (span() * res.y)
  // Of the floor below a much smaller one the far side of the roof shows too.
  const whole = i > 11.5 || max(who.z - next.z, who.w - next.w) > 0.5
  // The near corner of the next floor, seen from the middle of this one.
  const x = next.x - who.x + next.z * 0.5
  const z = next.y - who.y + next.w * 0.5
  const col = floor(v / 2)
  const up = mod(v, 2)
  const a = col < 0.5 ? -w - d - pixel : col < 1.5 ? (whole ? -mix(d, w, up) : max(x - z - next.z, rise - z - w)) : col > 3.5 ? w + d + pixel : col > 2.5 ? (whole ? mix(w, d, up) : min(x - z + next.w, x + d - rise)) : up < 0.5 ? w - d : whole ? d - w : x - z
  const top = col < 1.5 ? w + a * 0.5 : col > 2.5 ? d - a * 0.5 : whole ? (w + d) * 0.5 : rise - (x + z) * 0.5
  const b = FLOOR + (up > 0.5 ? top + 1.5 * pixel : max(-a * 0.5 - d, a * 0.5 - w) - 3 * pixel)
  const spot = place(who.x, level * FLOOR + liftOf(i), who.y)
  // The top floor was cut: its roof is still where it was.
  const mid = vec2(i > 11.5 && i < 12.5 ? game.at(vec2(7, 0)).xy - who.xy : vec2(0, 0))
  return { at: vec2(vec2(spot + vec2(a * 0.866 / ratio(), b) * span()) * 2 - 1), a: vec4(a, b, level, freshOf(i)), b: vec4(mid, who.zw), hide: goneOf(i) }
}, s => {
  const now = game.at(vec2(2, 0))
  const level = floor(s.a.z + 0.5)
  const slides = step(1.5, s.a.w)
  const near = step(now.x - 1.5, level)
  // What is above this floor: the next one, or the slab that slides.
  const over = vec4(slides > 0.5 || near > 0.5 && now.z > 2.5 && now.z < 3.5 ? vec4(99, 99, 0, 0) : near > 0.5 ? slab() : game.at(vec2(mod(level + 1, 16), 1)))
  const who = vec4(game.at(vec2(mod(level, 16), 1)).xy, s.b.zw)
  const w = who.z * 0.5 + LEDGE
  const d = who.w * 0.5 + LEDGE
  const x = FLOOR - s.a.y + s.a.x * 0.5
  const z = FLOOR - s.a.y - s.a.x * 0.5
  const k = span() * res.y
  // Its near edges go on below the ledge, which is drawn over them.
  const solid = clamp(min(min(x + w, z + d), min(min(w - x, d - z) + 2 / k, w + d - abs(s.a.x))) * k * 0.866 + 0.5, 0, 1)
  // While a slab slides, a hair of light shows where it would fit.
  const off = mod(now.x, 2) < 0.5 ? over.x - who.x : over.y - who.y
  const fits = near > 0.5 && slides < 0.5 && now.z != 3 ? (0.1 + 0.8 * smoothstep(0.32, 0.03, abs(off))) * smoothstep(0.2, 0.6, now.w) : 0
  const born = bornAt(level, slides)
  const gap = near > 0.5 ? hoverAt(now.w) : level > now.x - 2.5 && abs(now.z - 1.5) < 1 ? dropAt(now.w) : 0
  const ink = roofAt(x, z, who, over, gap, stoneOf(level), s.b.xy, max(log(204 / k) * 1.4427 - 0.3, 0), joyOf(level, slides), fits, level, roomOf(born), clamp(born * 1.5 - 0.6, 0, 1))
  // Seen through, a floor does not show below the next one.
  const bare = now.z > 2.5 ? 1 - hides(lookAt(s.uv), over, (level + 1) * FLOOR + near * HOVER, 0) * smoothstep(0.3, 0.5, lostAt(s.uv)) : 1
  return vec4(airing(ink, s.uv, level) * (solid * bare * (slides > 0.5 ? s.a.w - 2 : 1)))
})

// The walls and the ledges over them: three pairs of corners each, from left to right.
// a: as for the roofs. b: the same place seen from the slab that slides, the widths of the floor.
const walls = shapes({ count: 6, instances: 14, cover: 0.272, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const now = game.at(vec2(2, 0))
  const level = now.x - 13 + i
  const who = vec4(floorAt(i))
  const lift = liftOf(i)
  const w = who.z * 0.5 + LEDGE
  const d = who.w * 0.5 + LEDGE
  const pixel = 1.5 / (span() * res.y)
  const col = floor(v / 2)
  const a = col < 0.5 ? -w - d - pixel : col < 1.5 ? w - d : w + d + pixel
  const b = max(-a * 0.5 - d, a * 0.5 - w) + (mod(v, 2) > 0.5 ? FLOOR + pixel : LEDGE - pixel)
  const over = vec4(slab())
  const from = vec2(i > 12.5 ? vec2(99, 0) : vec2(a + who.x - who.y - over.x + over.y, b + (i - 13) * FLOOR + lift - hoverAt(now.w) + (over.x + over.y - who.x - who.y) * 0.5))
  const spot = place(who.x, level * FLOOR + lift, who.y)
  return { at: vec2(vec2(spot + vec2(a * 0.866 / ratio(), b) * span()) * 2 - 1), a: vec4(a, b, level, freshOf(i)), b: vec4(from, who.zw), hide: goneOf(i) }
}, s => {
  const now = game.at(vec2(2, 0))
  const level = floor(s.a.z + 0.5)
  const slides = step(1.5, s.a.w)
  const w = s.b.z * 0.5
  const d = s.b.w * 0.5
  const a = s.a.x
  const k = span() * res.y
  const soft = k * 0.866
  const tint = stoneOf(level)
  const born = bornAt(level, slides)
  const room = roomOf(born)
  // The left side or the right one: x along it, and how high.
  const side = step(w - d, a)
  const along = side > 0.5 ? a - w : -a - d
  const up = side > 0.5 ? s.a.y + w - a * 0.5 : s.a.y + d + a * 0.5
  const high = up + LEDGE
  const brow = clamp((high - 0.5) * soft + 0.5, 0, 1) * clamp((w + d + LEDGE * 2 - abs(a)) * soft + 0.5, 0, 1) * clamp((FLOOR - high) * soft + 0.5, 0, 1)
  const wall = clamp(up * soft + 0.5, 0, 1) * clamp((w + d - abs(a)) * soft + 0.5, 0, 1) * step(up, 0.5)
  const fromSun = hour(0)
  const fromSky = hour(1)
  const fromBelow = hour(2)
  let ink = vec3(0, 0, 0)
  if (wall > 0 && brow < 1) {
    ink = wallAt(along, clamp(up, 0, 0.5), side > 0.5 ? d : w, side, level, tint, max(log(204 / k) * 1.4427 - 0.3, 0), born, fromSun, fromSky, fromBelow)
  }
  // How much of what one sees is the ledge.
  const solid = brow + wall * (1 - brow)
  const part = brow / max(solid, 0.001)
  const v = clamp((high - 0.5) * 10, 0, 1)
  if (brow > 0) {
    ink = vec3(mix(ink, ledgeAt(along, v, side, tint, fromSun, fromSky, fromBelow), part))
  }
  const gold = threadAt(side > 0.5 ? 2 * w + d + LEDGE * 3 - along : 2 * d + w + LEDGE * 3 - along, joyOf(level, slides)) * part
  ink = vec3(tame(ink, plainOf(tint, side, fromSun, fromSky, fromBelow), mix(slides > 0.5 ? room : side > 0.5 ? room * 2 : room * 6, room, part)) + vec3(1.7, 0.74, 0.14) * (gold * (1.3 * exp((v - 1) * 9) + 0.1)))
  // The roof of the slab that slides is there already: a wall behind it leaves it free, but for a pixel at its far edges,
  // so that nothing shines through between them.
  const wide = vec2(game.at(vec2(3, 0)).zw * 0.5 + LEDGE)
  const x = FLOOR - s.b.y + s.b.x * 0.5
  const z = FLOOR - s.b.y - s.b.x * 0.5
  const roof = clamp(min(min(min(x + wide.x, z + wide.y), wide.x + wide.y - abs(s.b.x)) - 1.2 / k, min(wide.x - x, wide.y - z) + 2 / k) * soft + 0.5, 0, 1)
  const free = now.z > 2.5 && now.z < 3.5 ? 1 : 1 - roof * smoothstep(0.02, 0.3, now.w)
  return vec4(airing(ink, s.uv, level) * (solid * free * (slides > 0.5 ? s.a.w - 2 : 1)))
})

// ---------------------------------------------------------------- what happens when a slab lands

// A piece of a floor that tumbles. a and b as for a floor, from its middle; how wide it is along its fall, up and across;
// its turn; axis 0 if it slid along x, 1 along z; way 1 if it falls towards us, 0 if it is a whole floor; mid the middle of the
// slab it was cut from; age since when it falls; k pixels a unit.
const tumble = (a: number, b: number, wide: vec3, turn: number, axis: number, way: number, level: number, mid: vec2, age: number, k: number): vec4 => {
  const s = sin(turn)
  const c = cos(turn)
  const from = (0.5 - axis) * a
  // The line of sight, turned into the piece.
  const o = vec3(from * c + b * s, b * c - from * s, -from)
  const d = vec3(c + s, c - s, 1)
  const e = vec3(1 / (abs(d.x) < 0.01 ? 0.01 : d.x), 1 / (abs(d.y) < 0.01 ? 0.01 : d.y), 1)
  const near = vec3(vec3(abs(e.x), abs(e.y), 1) * wide * 0.5 - o * e)
  const back = vec3(vec3(abs(e.x), abs(e.y), 1) * wide * -0.5 - o * e)
  const t = min(near.x, min(near.y, near.z))
  const solid = clamp((t - max(back.x, max(back.y, back.z))) * k, 0, 1)
  const at = vec3(o + d * t)
  const tint = stoneOf(level)
  // At first it has the light of the slab, then even light on all its sides, so that it does not flash as it turns.
  // On the left a thin piece falls through the shadow of the tower.
  const top = near.y <= t
  const side = clamp(near.x > t ? axis : 1 - axis, 0, 1)
  const n = top ? vec2(0, sign(d.y)) : near.x > t ? vec2(0, 0) : vec2(sign(d.x), 0)
  const sun = mix((top ? 0.33 : 0.25 + 0.08 * side) * (1 - 0.75 * axis * step(0.5, way) * smoothstep(0.9, 0.4, wide.x)) * (1 + 0.16 * (n.x * s + n.y * c)), top ? SUN.y : 0.38 * side, exp(-age * 5))
  const fromSun = hour(0)
  const fromSky = hour(1)
  const fromBelow = hour(2)
  let ink = vec3(tint * (fromSun * sun + fromSky * 0.65 + fromBelow * 0.35))
  const v = at.y + FLOOR * 0.5
  // The faster it falls, the less one sees of its relief.
  const gentle = 1 / (1 + age * 1.5)
  // How far it is to the nearest edge.
  const rim = vec3(wide * 0.5 - vec3(abs(at.x), abs(at.y), abs(at.z)))
  const edge = top ? min(rim.x, rim.z) : min(rim.y, near.x > t ? rim.x : rim.z)
  if (top) {
    if (d.y > 0) {
      // What the roof of the slab shows here.
      const spot = vec2((roofOf(level) + clamp((at.x - mid.x) / 1.7 + 0.5, 0.008, 0.992)) / 4, clamp((at.z - mid.y) / 1.7 + 0.5, 0.008, 0.992) / 2)
      const l = roofs.sample(vec2(spot.x, 0.5 + spot.y), 1)
      const c = roofs.sample(spot, 1)
      const all = vec3(c.rgb * mix(vec3(1, 1, 1), tint, c.a) * (fromSun * (sun * l.x / SUN.y) + fromSky * (0.65 * l.y) + fromBelow * 0.35) + (hour(6) + hour(7) * 0.7) * (0.3 * l.z))
      const coping = vec3(ink * mix(vec3(1, 1, 1), vec3(vec3(0.7, 0.585, 0.45) / tint), 0.9))
      ink = tame(mix(all, coping, clamp((0.05 - edge) * 200, 0, 1)), vec3(mix(vec3(ink * 0.75), all, l.z * 0.7)), gentle)
    }
  } else if (v < 0.5) {
    // The relief of its walls; where it was cut one sees the stone.
    const x = near.x > t ? -at.x : -at.z
    const w = (near.x > t ? wide.x : wide.z) * 0.5
    if (near.x > t || sign(d.x) * way > -0.5) {
      ink = tame(wallAt(x, clamp(v, 0, 0.5), w, side, level, tint, 1, -1, fromSun, fromSky, fromBelow), plainOf(tint, side, fromSun, fromSky, fromBelow), gentle)
    } else {
      // Courses of blocks.
      const row = floor(v / 0.084)
      const block = x / 0.21 + 0.5 * mod(row, 2)
      const joint = min(abs(fract(v / 0.084) - 0.5) * 0.084, abs(fract(block) - 0.5) * 0.21)
      ink = vec3(ink * mix(vec3(1.25, 1.2, 1.1), vec3(1, 0.9, 0.8), noise(floor(block), row + level)) * (0.6 + 0.4 * smoothstep(0.004, 0.012, joint)))
    }
  } else {
    ink = vec3(ink * mix(vec3(1, 1, 1), vec3(vec3(0.78, 0.67, 0.54) / tint), 0.45))
  }
  // As bright as the floors.
  ink = vec3(ink * (0.72 + 0.08 * smoothstep(0.022, 0.008, edge)))
  return vec4(vec3(ink * solid), solid)
}

// A small cloud of dust, from -1 to 1. seed says which one.
const puffAt = (at: vec2, seed: number): vec4 => {
  const some = dice.sample(vec2(at * 0.008 + seed)).x * 0.62 + dice.sample(vec2(at * 0.021 + seed * 1.7)).x * 0.38
  const a = smoothstep(0.95, 0.15, length(at) + (some - 0.5) * 1.1)
  const l = clamp(at.x * 0.5 + at.y * 0.6 + some * 1.6 - 0.7, 0, 1)
  return vec4(vec3(hour(9) * (0.9 + 0.7 * l) + hour(1) * 0.3 + hour(8) * (0.05 + 0.32 * l)), a)
}

// A leaf (below 0.6) or a flower with five petals.
const bloomAt = (at: vec2, seed: number): vec4 => {
  if (seed < 0.6) {
    const w = 0.42 * (1 - at.x * at.x)
    const a = smoothstep(0.08, -0.08, abs(at.y) - w)
    return vec4(vec3(at.y > 0 ? vec3(0.37, 0.5, 0.17) : vec3(0.24, 0.41, 0.13)), a)
  }
  const r = length(at)
  const petal = 0.62 + 0.36 * abs(cos(atan(at.y, at.x) * 2.5))
  const ink = vec3(seed < 0.75 ? vec3(0.95, 0.36, 0.3) : seed < 0.88 ? vec3(0.9, 0.8, 0.72) : vec3(0.95, 0.62, 0.2))
  return vec4(vec3(mix(vec3(0.9, 0.5, 0.1), ink * (0.6 + 0.4 * r), smoothstep(0.2, 0.3, r))), smoothstep(petal, petal - 0.16, r))
}

// The piece that falls. Of the eight corners of a box one sees six at its outline: all but the nearest and the farthest.
// a: its middle on the screen, its turn, its floor. b: 1 if it is a whole floor, after a miss; which way it falls.
const piece = shapes({ count: 6, cover: 0.054, draw: 'strip', into: stage, blend: 'over' }, v => {
  const now = game.at(vec2(2, 0))
  const lost = now.z > 2.5
  const t = now.w
  const who = vec4(game.at(vec2(4, 0)))
  const fall = game.at(vec2(5, 0)).zw
  const base = game.at(vec2(3, 0))
  const way = mix(who.x - base.x, who.y - base.y, fall.y) < 0 ? -1 : 1
  const away = way * (0.75 * t + 0.35 * t * t)
  const spot = place(who.x + (fall.y < 0.5 ? away : 0), (fall.x + 0.5) * FLOOR + (lost ? HOVER : 0) - 4.6 * t * t, who.y + (fall.y < 0.5 ? 0 : away))
  const turn = way * (-0.5 * t - 2.4 * t * t)
  const s = sin(turn)
  const c = cos(turn)
  const x = (v < 1.5 || abs(v - 3) < 0.5 ? 0.5 : -0.5) * (c + s < 0 ? -1 : 1) * mix(who.z, who.w, fall.y)
  const y = (0.5 - mod(v, 2)) * (c - s < 0 ? -1 : 1) * FLOOR
  const z = (v < 2.5 ? -0.5 : 0.5) * mix(who.w, who.z, fall.y)
  const along = x * c - y * s
  return { at: vec2(vec2(spot + vec2((along - z) * (1 - 2 * fall.y) * 0.866 / ratio(), x * s + y * c - (along + z) * 0.5) * span()) * 2 - 1), a: vec4(spot, turn, fall.x), b: vec4(lost ? 1 : 0, way, 0, 0), hide: now.z < 0.5 || abs(now.z - 2) < 0.5 || now.z > 3.5 || t > 1.7 }
}, s => {
  const a = (s.uv.x - s.a.x) * ratio() / (0.866 * span())
  const b = (s.uv.y - s.a.y) / span()
  const who = vec4(game.at(vec2(4, 0)))
  const axis = game.at(vec2(5, 0)).w
  const lost = s.b.x > 0.5
  const was = vec2(lost ? vec2(0, 0) : game.at(vec2(7, 0)).xy - who.xy)
  const middle = vec2(axis < 0.5 ? was : was.yx)
  const c = tumble(a, b, axis < 0.5 ? vec3(who.z, FLOOR, who.w) : vec3(who.w, FLOOR, who.z), s.a.z, axis, lost ? 0 : s.b.y, s.a.w, middle, game.at(vec2(2, 0)).w, span() * res.y)
  // The tower hides it when it falls behind.
  const look = lookAt(s.uv)
  let seen = 1
  for (let i = 0; i < 6; i++) {
    const level = s.a.w - s.b.x - i
    seen = seen * (1 - hides(look, vec4(game.at(vec2(mod(level, 16), 1))), level * FLOOR, LEDGE))
  }
  return vec4(c * (s.b.y < 0 ? seen : 1))
})

// 1-12 are dust along the foot of the slab that lands, 13-40 leaves and flowers along the rim after a perfect one,
// 41-43 puffs where the piece sinks into the clouds, 44-47 the four sides of a ring of light that leaves the rim after a perfect one.
// a: the middle on the screen, one over the size (of the ring: how far its glow reaches), the turn. b: what it is (1 dust,
// 2 a leaf or a flower in the sun, 2.4 one in the shade, 3 the ring), its seed, how much one sees of it, the floor.
const bits = shapes({ count: 4, instances: 47, cover: 0.224, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
  const n = i + 1
  const now = game.at(vec2(2, 0))
  const corner = vec2(mod(v, 2) * 2 - 1, floor(v / 2) * 2 - 1)
  const lost = now.z > 2.5
  const t = now.w
  const level = now.x - 1
  const luck = noise(n, level)
  if (n > 43.5) {
    // The sides follow each other round the rim; two corners lie inside of the band of light, two outside.
    const who = vec4(game.at(vec2(mod(level, 16), 1)))
    const spot = place(who.x, level * FLOOR + FLOOR, who.y)
    const far = 1.05 * (1 - exp(-t * 3))
    const glow = 0.33 - 0.27 * t
    const turn = mod(n + floor(v / 2), 4)
    const out = mod(v, 2) < 0.5 ? max(far - glow, 0) * 0.7071 : far + glow
    const x = (turn < 1.5 ? 1 : -1) * (who.z * 0.5 + LEDGE + out)
    const z = (abs(turn - 1.5) < 1 ? 1 : -1) * (who.w * 0.5 + LEDGE + out)
    return { at: vec2(vec2(spot + vec2((x - z) * 0.866 / ratio(), (x + z) * -0.5) * span()) * 2 - 1), a: vec4(spot, glow, 0), b: vec4(3, far, smoothstep(0.02, 0.1, t) * exp(-t * 3.4) * smoothstep(0.95, 0.6, t), level), hide: abs(now.z - 2) > 0.5 || t > 0.95 }
  }
  if (n > 40.5) {
    const who = vec4(game.at(vec2(4, 0)))
    const top = game.at(vec2(3, 0))
    const axis = game.at(vec2(5, 0)).w
    const away = mix(who.x - top.x, who.y - top.y, axis) < 0 ? -0.4 : 0.4
    const u = t - 0.6 - 0.07 * (n - 41)
    const spot = vec2(place(who.x + (axis < 0.5 ? away : 0), 0, who.y + (axis < 0.5 ? 0 : away)).x + (luck - 0.5) * 0.07, 0.2 + 0.07 * luck + 0.05 * u)
    const big = (0.05 + 0.03 * luck) * (1 + 1.6 * (1 - exp(-max(u, 0) * 2.5))) * min(1, sqrt(ratio() * 0.83))
    // The fainter it is, the less one sees of its rim.
    const seen = big * (1 - 0.3 * smoothstep(0.2, 1.1, u))
    return { at: vec2(vec2(spot + corner * vec2(seen / ratio(), seen)) * 2 - 1), a: vec4(spot, 1 / big, 0), b: vec4(1, luck, 0.7 * smoothstep(0, 0.12, u) * exp(-max(u, 0) * 2.6), -9), hide: u < 0 || u > 1.4 || abs(now.z - 1) > 0.5 && abs(now.z - 3) > 0.5 }
  }
  const who = vec4(game.at(vec2(mod(level, 16), 1)))
  const side = mod(n, 2)
  if (n < 12.5) {
    // Dust comes away at the foot.
    const q = (floor((n - 1) / 2) + 0.2 + 0.6 * luck) / 6
    const away = 0.04 + (0.2 + 0.25 * luck) * (1 - exp(-t * 5))
    const x = side > 0.5 ? who.z * 0.5 - q * who.z : who.z * 0.5 + away
    const z = side > 0.5 ? who.w * 0.5 + away : who.w * 0.5 - q * who.w
    const spot = place(who.x + x, level * FLOOR + 0.05 + 0.1 * t, who.y + z)
    const big = (0.08 + 0.05 * luck + 0.2 * (1 - exp(-t * 4))) * span()
    return { at: vec2(vec2(spot + corner * vec2(big / ratio(), big)) * 2 - 1), a: vec4(spot, 1 / big, 0), b: vec4(1, luck, 0.5 * smoothstep(0, 0.05, t) * exp(-t * 3.4) * smoothstep(0.8, 0.5, t), level), hide: lost || now.z < 0.5 || t > 0.8 }
  }
  // They open one after the other as the gold thread passes, then drop.
  const q = (floor((n - 13) / 2) + 0.15 + 0.7 * luck) / 14
  const w = who.z * 0.5 + LEDGE
  const d = who.w * 0.5 + LEDGE
  const gone = (side > 0.5 ? 2 * d + (1 - q) * 2 * w : 2 * w + (1 - q) * 2 * d) / (2 * w + 2 * d)
  const life = t - gone * 0.7
  const drop = max(life - 0.6 - 0.3 * luck, 0)
  const x = side > 0.5 ? w - q * 2 * w : w
  const z = side > 0.5 ? d : d - q * 2 * d
  const spot = vec2(place(who.x + x, level * FLOOR + FLOOR - 0.05 * noise(n, 3) - 0.9 * drop * drop / (0.4 + drop), who.y + z) + vec2(sin(n * 5 + drop * 5) * drop * 0.018, 0))
  const big = (0.062 + 0.05 * luck) * span() * smoothstep(0, 0.2, life) * (1 + 0.3 * smoothstep(0.35, 0.15, life))
  return { at: vec2(vec2(spot + corner * vec2(big / ratio(), big)) * 2 - 1), a: vec4(spot, 1 / max(big, 0.0001), n * 2.4 + drop * 3 + 0.5 * sin(drop * 7 + n)), b: vec4(2 + 0.4 * side, noise(n, 9), smoothstep(1.3, 0.8, drop), level), hide: lost || now.z < 1.5 || life < 0 || drop > 1.3 }
}, s => {
  // The slab that slides hides the small things on the tower.
  const at = vec2(vec2((s.uv.x - s.a.x) * ratio(), s.uv.y - s.a.y) * s.a.z)
  const now = game.at(vec2(2, 0))
  const seen = s.b.z * (s.b.w < 0 ? 1 : 1 - hides(lookAt(s.uv), slab(), now.x * FLOOR + HOVER, LEDGE) * smoothstep(0.02, 0.3, now.w))
  if (s.b.x > 2.7) {
    // Seen from above and aside it is a lozenge with round corners. Its glow ends where its sides do.
    const who = vec4(game.at(vec2(mod(s.b.w, 16), 1)))
    const a = (s.uv.x - s.a.x) * ratio() / (0.866 * span())
    const b = (s.uv.y - s.a.y) / span()
    const far = box2(a * 0.5 - b, -a * 0.5 - b, who.z * 0.5 + LEDGE, who.w * 0.5 + LEDGE)
    const line = exp(-sq((far - s.b.y) * (28 - 14 * s.b.y))) + 0.1 * max(exp(-abs(far - s.b.y) * 9) - exp(-s.a.z * 9), 0)
    return vec4(vec3(1.5, 0.72, 0.2) * (line * seen * step(-0.01, far)), 0)
  }
  if (s.b.x < 1.5) {
    const c = puffAt(at, s.b.y)
    return vec4(c.rgb * (c.a * seen), c.a * seen)
  }
  const turn = vec2(cos(s.a.w), sin(s.a.w))
  const c = bloomAt(vec2(at.x * turn.x + at.y * turn.y, at.y * turn.x - at.x * turn.y), s.b.y)
  return vec4(vec3(c.rgb * (hour(0) * (s.b.x > 2.2 ? 0.2 : 0.46) + hour(1) + hour(2) * 0.4)) * (c.a * seen), c.a * seen)
})

// The clouds the tower rises from. When the view sinks after a loss, they come up to meet it: a.x says how far.
const front = shapes({ count: 4, cover: 0.375, draw: 'strip', into: stage, blend: 'over' }, (v) => {
  const lift = 0.024 * clamp(-0.5 - game.at(vec2(5, 0)).y, 0, 5)
  return { at: vec2(mod(v, 2) * 2 - 1, floor(v / 2) * (0.48 + 2 * lift) - 1), a: vec4(lift, 0, 0, 0) }
}, s => {
  const near = exp(-sunFar(s.uv) * 1.7)
  const there = 1 - hour(11).z
  const foot = smoothstep(0.24, 0.05, s.uv.y - s.a.x) * 0.9 * there
  const l = bankAt(vec2(s.uv.x, s.uv.y - s.a.x), rowOf(5), 5, aside())
  const body = vec3(hour(8) * (l.x * (0.07 + 0.95 * near) + l.z * near * 0.7) + hour(9) * ((0.2 + 0.85 * l.y * l.y) * (0.75 + near)))
  const a = foot + (1 - foot) * l.w * there
  return vec4(vec3(mix(mistInk(), body, l.w)) * a, a)
})

// ---------------------------------------------------------------- numbers

const digit = (x: number, y: number, value: number, count: number): number => {
  const col = floor(x)
  if (col < 0 || col >= count || y < -0.2 || y > 1.2) {
    return 1
  }
  const n = mod(floor(value / pow(10, count - 1 - col) + 0.0005), 10)
  return font.sample(vec2((n + clamp(fract(x), 0.02, 0.98)) / 10, clamp((y - 0.5) / 1.4 + 0.5, 0.01, 0.99) * 0.27273)).x
}

// Score to the right of the message box: points, combo, best and level.
const hud = shapes({ count: 4, instances: 1, cover: 0.044, draw: 'strip', into: stage, blend: 'over' }, (v, i) => {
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
  const cool = game.at(vec2(10, 2)).rgb
  const big = digit(x / 0.74 + 2, y, now.x, 4)
  const small = digit((x + 1.42) / 0.33, (y + 0.78) / 0.46, now.w, 4) * 0.46
  const level = digit((x - 0.86) / 0.33, (y + 0.78) / 0.46, min(1 + floor(now.x / 50), 99), 2) * 0.46
  const mark = min(stroke(x, y, 0.52, -0.62, 0.64, -0.46), stroke(x, y, 0.64, -0.46, 0.76, -0.62))
  const bold = smoothstep(0.062 + soft, 0.062 - soft, big)
  const thin = smoothstep(0.034 + soft, 0.034 - soft, small)
  const high = smoothstep(0.034 + soft, 0.034 - soft, min(level, mark))
  const bar = smoothstep(soft, -soft, max(abs(y - 1.36) - 0.028, abs(x) - 1.42)) * (0.16 + 0.84 * step(x, now.y * 0.284 - 1.42))
  const halo = exp(-max(big - 0.05, 0) * 15) * 0.3 * (1 + game.at(vec2(1, 0)).w) * smoothstep(-0.2, 0.05, y) * smoothstep(1.2, 0.95, y) * smoothstep(1.48, 1.3, abs(x))
  const plate = smoothstep(1.2, 0.1, length(vec2(x / 2.1, (y - 0.3) / 1.4)))
  const ink = vec3(vec3(mix(vec3(1, 1, 1), cool, 0.12)) * bold * 0.95 + cool * halo + vec3(0.5, 0.56, 0.66) * thin * 0.75 + cool * (high * 0.9 + bar * 0.8))
  const solid = clamp(bold + thin + high + bar, 0, 1)
  return vec4(ink * (0.55 + 0.45 * solid), max(plate * 0.45, solid))
})

// ---------------------------------------------------------------- the picture

// What is brighter than white. w is how light a place of the finished picture is, for the guard below.
const spark: Buffer = buffer({ scale: 0.25, float: 16, filter: 'mipmap' }, p => {
  const o = vec2(0.25 / res)
  const all = vec3((stage.sample(vec2(p.uv - o)).rgb + stage.sample(vec2(p.uv + o)).rgb + stage.sample(vec2(p.uv.x + o.x, p.uv.y - o.y)).rgb + stage.sample(vec2(p.uv.x - o.x, p.uv.y + o.y)).rgb) * 0.25)
  return vec4(vec3(all * smoothstep(0.55, 1.7, max(all.x, max(all.y, all.z)))), dot(film(p.uv, all), EYE))
})

// Light spreads: ever wider and fainter. w is the northern lights: soft enough to be worked out here, small.
const bloom: Buffer = buffer({ scale: 0.25, float: 16 }, p => {
  let sum = vec3(0, 0, 0)
  for (let k = 0; k < 6; k++) {
    const w = pow(2, k) / size.y * 3.4
    const o = vec2(w / ratio(), w)
    sum = vec3(sum + (spark.sample(vec2(p.uv + o), k).rgb + spark.sample(vec2(p.uv - o), k).rgb + spark.sample(vec2(p.uv.x + o.x, p.uv.y - o.y), k).rgb + spark.sample(vec2(p.uv.x - o.x, p.uv.y + o.y), k).rgb) / (1.35 + k * 0.35))
  }
  const some = hour(11).y
  return vec4(sum * 0.07, some > 0 ? sqrt(curtains(p.uv) * 0.6 * some) : 0)
})

// Darker where words have no box of their own: the sidebar and the message box.
const quiet = (uv: vec2): number => {
  const side = smoothstep(430, 170, uv.x * size.x) * step(900, size.x) * 0.66
  const q = vec2(abs(uv - (composer.xy + composer.zw) * 0.5) * size - (composer.zw - composer.xy) * 0.5 * size + 18)
  const boxed = step(0.1, composer.z) * smoothstep(1, -1, length(max(q, vec2(0, 0))) + min(max(q.x, q.y), 0) - 18) * 0.6
  return 1 - max(side, boxed)
}

// The finished picture, as light: of what the stage holds at a place.
const film = (uv: vec2, held: vec3): vec3 => {
  const rim = length(vec2((uv - 0.5) * vec2(1, 0.8)))
  const hurt = game.at(vec2(1, 0)).y * 0.25 * smoothstep(0.3, 0.8, rim * 1.2)
  const color = vec3((held + bloom.sample(uv).rgb + vec3(hurt, hurt * 0.03, hurt * 0.03)) * (quiet(uv) * (1.12 - rim * rim * 0.9)))
  // Never quite black: on some cards a power of 0 is not a number.
  return vec3(clamp(color * (color * 2.51 + 0.03) / (color * (color * 2.43 + 0.59) + 0.14), 0.000001, 1))
}

// ---------------------------------------------------------------- the guard against flashing

// How often each point swings between light and dark: x its last extreme, y direction and the swings of the last
// three half seconds (one digit each), z whether that is too often. A point is the mean of 4 by 4 pixels: finer sparkle is no flash.
// w: only where a large patch flashes too often, its brightest light is held back for a moment. The picture stays sharp and the
// dark parts do not change.
const guard: Buffer = buffer({ scale: 0.125, float: 16, filter: 'mipmap' }, p => {
  const old = guard.at(p.cell)
  const v = spark.sample(vec2(p.uv - 0.5 / spark.size)).w
  const way = old.y < 0 ? -1 : 1
  const swings = abs(old.x - v) > 0.075 && (old.x - v) * way > 0
  const beat = fract(time * 2)
  const kept = floor(max(abs(old.y) - 0.5, 0))
  const all = beat < dt * 2 ? mod(kept, 100) * 10 : kept
  const next = swings && mod(all, 10) < 8.5 ? all + 1 : all
  const count = mod(next, 10) + mod(floor(next / 10), 10) + floor(next / 100) * (1 - beat)
  const o = vec2(48 / size)
  const here = (guard.sample(vec2(p.uv.x - o.x, p.uv.y - o.y), 3).z + guard.sample(vec2(p.uv.x + o.x, p.uv.y - o.y), 3).z + guard.sample(vec2(p.uv.x - o.x, p.uv.y + o.y), 3).z + guard.sample(vec2(p.uv.x + o.x, p.uv.y + o.y), 3).z) * 0.25
  const want = smoothstep(0.1, 0.2, guard.sample(p.uv, 4.5).z) * smoothstep(0, 0.22, here)
  return vec4(swings ? v : way > 0 ? max(old.x, v) : min(old.x, v), (swings ? -way : way) * (1 + next), smoothstep(6.5, 7.75, count), mix(old.w, want, 1 - exp(-dt * (want > old.w ? 18 : 1.1))))
})

export default shader({
  fps: 60,
  passes: [game, form, lit, paint, dice, heaps, heaven, roofs, mould, farLight, farPaint, font, stage, things, tops, walls, piece, bits, front, hud, spark, bloom, guard, picture(p => {
    const light = film(p.uv, stage.sample(p.uv).rgb)
    const c = vec3(pow(vec3(light / (1 + 11 * dot(light, vec3(0.3, 0.5, 0.2)) * guard.sample(p.uv).w)), vec3(0.4545, 0.4545, 0.4545)))
    // A little grain, against bands.
    return vec4(vec3(clamp(c + (fract(52.9829 * fract(p.pixel.x * 0.06711 + p.pixel.y * 0.00584)) - 0.5) * 0.008, 0, 1)), 1)
  })],
})

// Turns the points of a picture into a drawing: the app takes no photos behind the chat, only drawings.
//
// Below lie soft colors. Above them come dark layers, each one darker than the last, and a few light ones for what shines.
// Every layer is the same line, which winds through all the rows of the picture, drawn in dashes: a dash is where the layer covers.
// That says a lot in few characters, so a whole scene fits in the 131,072 the app allows.

export type Points = { rgb: Uint8Array; wide: number; tall: number }

// How many soft colors there may be, and how many cells of them lie side by side.
// More of them make smoother skies and cleaner edges, but leave fewer characters for detail.
const WAYS = [
  { inks: 200, across: 232 },
  { inks: 64, across: 232 },
  { inks: 64, across: 176 },
  { inks: 64, across: 120 },
]
// The least light the darkest layer leaves.
const DARKEST = 0.05
const HIGHLIGHTS = [
  { from: 0.08, opacity: 0.14 },
  { from: 0.24, opacity: 0.24 },
  { from: 0.56, opacity: 0.45 },
]

type Color = readonly [number, number, number]

const brightness = (r: number, g: number, b: number): number => 0.299 * r + 0.587 * g + 0.114 * b
const between = (v: number, low: number, high: number): number => (v < low ? low : v > high ? high : v)

// The same picture with fewer points: each new one is the average of those it covers.
function smaller(from: Points, wide: number, tall: number): Points {
  if (from.wide === wide && from.tall === tall) return from
  const rgb = new Uint8Array(wide * tall * 3)
  for (let y = 0; y < tall; y++) {
    const top = Math.floor((y * from.tall) / tall)
    const bottom = Math.max(top + 1, Math.floor(((y + 1) * from.tall) / tall))
    for (let x = 0; x < wide; x++) {
      const left = Math.floor((x * from.wide) / wide)
      const right = Math.max(left + 1, Math.floor(((x + 1) * from.wide) / wide))
      let r = 0
      let g = 0
      let b = 0
      for (let v = top; v < bottom; v++) {
        for (let u = left; u < right; u++) {
          const at = (v * from.wide + u) * 3
          r += from.rgb[at]!
          g += from.rgb[at + 1]!
          b += from.rgb[at + 2]!
        }
      }
      const count = (bottom - top) * (right - left)
      const to = (y * wide + x) * 3
      rgb[to] = r / count + 0.5
      rgb[to + 1] = g / count + 0.5
      rgb[to + 2] = b / count + 0.5
    }
  }
  return { rgb, wide, tall }
}

const lightOf = ({ rgb, wide, tall }: Points): Float32Array => {
  const light = new Float32Array(wide * tall)
  for (let i = 0; i < light.length; i++) light[i] = brightness(rgb[i * 3]!, rgb[i * 3 + 1]!, rgb[i * 3 + 2]!)
  return light
}

// The line through all the rows: along the first, a step on, back along the second, and so on. It can also wind through the columns.
type Way = { isUpright: boolean; wide: number; tall: number }
const longOf = (way: Way): number => (way.isUpright ? way.tall : way.wide)
const rowsOf = (way: Way): number => (way.isUpright ? way.wide : way.tall)
const winding = (way: Way): string => {
  const [along, on] = way.isUpright ? ['v', 'h'] : ['h', 'v']
  let path = way.isUpright ? 'M.5 0' : 'M0 .5'
  for (let row = 0; row < rowsOf(way); row++) path += `${along}${row % 2 ? '-' : ''}${longOf(way)}${row < rowsOf(way) - 1 ? `${on}1` : ''}`
  return path
}
// The point at each place of the line.
const pointAt = (way: Way, row: number, i: number): number => {
  const j = row % 2 ? longOf(way) - 1 - i : i
  return way.isUpright ? j * way.wide + row : row * way.wide + j
}

// The colors, split where they differ most until there are enough of them.
function palette(colors: Color[], count: number): Color[] {
  const measure = (box: Color[]) => {
    let best = { box, size: -1, channel: 0 }
    for (const channel of [0, 1, 2] as const) {
      let low = 255
      let high = 0
      for (const color of box) {
        if (color[channel] < low) low = color[channel]
        if (color[channel] > high) high = color[channel]
      }
      const size = (high - low) * Math.sqrt(box.length)
      if (size > best.size) best = { box, size, channel }
    }
    return best
  }
  const boxes = [measure(colors)]
  while (boxes.length < count) {
    let widest = 0
    boxes.forEach((box, at) => {
      if (box.size > boxes[widest]!.size) widest = at
    })
    const { box, size, channel } = boxes[widest]!
    if (size <= 0) break
    const sorted = [...box].sort((a, b) => a[channel as 0]! - b[channel as 0]!)
    const half = sorted.length >> 1
    boxes[widest] = measure(sorted.slice(0, half))
    boxes.push(measure(sorted.slice(half)))
  }
  return boxes.map(({ box }) => {
    const mean = (channel: 0 | 1 | 2) => Math.round(box.reduce((sum, color) => sum + color[channel], 0) / box.length)
    return [mean(0), mean(1), mean(2)]
  })
}

// The color of each neighbourhood: the hue of what shines there, as bright as its bright points, so that the layers above mostly darken.
function neighbourhoods(from: Points, light: Float32Array, wide: number, tall: number): Color[] {
  const colors: Color[] = []
  const reach = 0.6
  const counts = new Uint16Array(64)
  for (let cy = 0; cy < tall; cy++) {
    const top = Math.max(0, Math.floor(((cy - reach) * from.tall) / tall))
    const bottom = Math.min(from.tall, Math.ceil(((cy + 1 + reach) * from.tall) / tall))
    for (let cx = 0; cx < wide; cx++) {
      const left = Math.max(0, Math.floor(((cx - reach) * from.wide) / wide))
      const right = Math.min(from.wide, Math.ceil(((cx + 1 + reach) * from.wide) / wide))
      counts.fill(0)
      let r = 0
      let g = 0
      let b = 0
      let weights = 0
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const at = y * from.wide + x
          const shine = light[at]!
          const weight = shine * shine + 0.001
          counts[shine >> 2] = counts[shine >> 2]! + 1
          weights += weight
          r += from.rgb[at * 3]! * weight
          g += from.rgb[at * 3 + 1]! * weight
          b += from.rgb[at * 3 + 2]! * weight
        }
      }
      const all = (bottom - top) * (right - left)
      const tone = (share: number) => {
        let seen = 0
        for (let k = 0; k < 64; k++) {
          const here = counts[k]!
          if (seen + here > share * all) return (k + (share * all - seen) / here) * 4
          seen += here
        }
        return 255
      }
      const high = tone(0.92)
      const middle = tone(0.5)
      // Where little changes, the middle tone is right as it is.
      const contrast = between(((high - tone(0.08)) / (high + 6) - 0.12) / 0.3, 0, 1)
      const own = brightness(r, g, b) / weights
      const flat = contrast <= 0 ? own : middle + (high - middle) * contrast * contrast * (3 - 2 * contrast)
      const more = flat / Math.max(own, 1) / weights
      colors.push([Math.min(255, r * more), Math.min(255, g * more), Math.min(255, b * more)])
    }
  }
  return colors
}

// How much the picture changes close to each point.
function changes(light: Float32Array, wide: number, tall: number): Float32Array {
  const near = 3
  const low = new Float32Array(wide * tall)
  const high = new Float32Array(wide * tall)
  const result = new Float32Array(wide * tall)
  for (let y = 0; y < tall; y++) {
    for (let x = 0; x < wide; x++) {
      let least = 255
      let most = 0
      for (let u = x > near ? x - near : 0; u < wide && u <= x + near; u++) {
        const v = light[y * wide + u]!
        if (v < least) least = v
        if (v > most) most = v
      }
      low[y * wide + x] = least
      high[y * wide + x] = most
    }
  }
  for (let y = 0; y < tall; y++) {
    for (let x = 0; x < wide; x++) {
      let least = 255
      let most = 0
      for (let v = y > near ? y - near : 0; v < tall && v <= y + near; v++) {
        if (low[v * wide + x]! < least) least = low[v * wide + x]!
        if (high[v * wide + x]! > most) most = high[v * wide + x]!
      }
      result[y * wide + x] = (most - least) / (most + 8)
    }
  }
  return result
}

type Soft = { inks: Color[]; chosen: Uint8Array; wide: number; tall: number }

function softColors(from: Points, wide: number, count: number): Soft {
  const tall = Math.max(1, Math.round((wide * from.tall) / from.wide))
  const colors = neighbourhoods(from, lightOf(from), wide, tall)
  const inks = palette(colors, count)
  const chosen = new Uint8Array(colors.length)
  colors.forEach((color, i) => {
    let least = Infinity
    for (let at = 0; at < inks.length; at++) {
      const ink = inks[at]!
      const far = (color[0] - ink[0]) ** 2 + 2 * (color[1] - ink[1]) ** 2 + (color[2] - ink[2]) ** 2
      if (far < least) {
        least = far
        chosen[i] = at
      }
    }
  })
  return { inks, chosen, wide, tall }
}

// How many layers cover each point: dark ones above 0, light ones below.
function covering(picture: Points, soft: Soft, layers: number[]): Int8Array {
  const { wide, tall } = picture
  const light = lightOf(picture)
  const change = changes(light, wide, tall)
  const tones = Float32Array.from(soft.chosen, ink => brightness(...soft.inks[ink]!))
  const levels = new Int8Array(wide * tall)
  const limits = layers.slice(1).map((step, k) => Math.sqrt(step * layers[k]!))
  for (let y = 0; y < tall; y++) {
    // How bright the soft colors are at this point: between the four nearest.
    const v = between(((y + 0.5) * soft.tall) / tall - 0.5, 0, soft.tall - 1.001)
    const row = Math.floor(v) * soft.wide
    const next = soft.tall > 1 ? soft.wide : 0
    for (let x = 0; x < wide; x++) {
      const u = between(((x + 0.5) * soft.wide) / wide - 0.5, 0, soft.wide - 1.001)
      const at = row + Math.floor(u)
      const f = u % 1
      const g = v % 1
      const below = (tones[at]! * (1 - f) + tones[at + 1]! * f) * (1 - g) + (tones[at + next]! * (1 - f) + tones[at + next + 1]! * f) * g
      const i = y * wide + x
      // Where little changes no layer starts: skies stay smooth.
      const calm = 1 - between((change[i]! - 0.06) / 0.16, 0, 1)
      const left = light[i]! / Math.max(below, 4) + calm * 0.13
      let level = 0
      while (level < limits.length && left < limits[level]!) level++
      if (level === 0) {
        const over = (light[i]! - below) / Math.max(255 - below, 8) - calm * 0.04
        while (level > -HIGHLIGHTS.length && over > HIGHLIGHTS[-level]!.from) level--
      }
      levels[i] = level
    }
  }
  return levels
}

// A single point that is only one step off says nothing.
function clean(levels: Int8Array, way: Way) {
  for (let row = 0; row < rowsOf(way); row++) {
    for (let i = 1; i < longOf(way) - 1; i++) {
      const at = pointAt(way, row, i)
      const before = levels[pointAt(way, row, i - 1)]!
      if (before === levels[pointAt(way, row, i + 1)]! && Math.abs(levels[at]! - before) === 1) levels[at] = before
    }
  }
}

// The dashes of all layers, in one walk along the line. A layer covers a point when `isIn` says so.
function dashes(way: Way, count: number, valueAt: (point: number) => number, isIn: (value: number, layer: number) => boolean): number[][] {
  const lists = Array.from({ length: count }, () => [] as number[])
  const last = new Array<number>(count).fill(0)
  const drawn = new Array<boolean>(count).fill(true)
  let now = NaN
  for (let row = 0; row < rowsOf(way); row++) {
    for (let i = 0; i < longOf(way); i++) {
      const value = valueAt(pointAt(way, row, i))
      if (value === now) continue
      now = value
      const place = row * (longOf(way) + 1) + i
      for (let layer = 0; layer < count; layer++) {
        if (isIn(value, layer) === drawn[layer]) continue
        lists[layer]!.push(place - last[layer]!)
        last[layer] = place
        drawn[layer] = !drawn[layer]
      }
    }
  }
  const end = rowsOf(way) * (longOf(way) + 1)
  lists.forEach((list, layer) => list.push(end - last[layer]!))
  return lists
}

const lengthOf = (lists: number[][]): number => lists.reduce((sum, list) => sum + list.reduce((more, n) => more + (n < 10 ? 2 : n < 100 ? 3 : n < 1000 ? 4 : 6), 60), 0)
const hex = (color: Color): string => `#${color.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`
const stepsOf = (layers: number): number[] => Array.from({ length: layers + 1 }, (_, k) => DARKEST + (1 - DARKEST) * (1 - k / layers) ** 1.25)

// The drawing with the most points that is not longer than allowed, with `across` soft colors side by side.
function draw(from: Points, longest: number, across: number, inks: number): { svg: string; wide: number } | undefined {
  const soft = softColors(from, across, inks)
  const colorWay: Way = { isUpright: false, wide: soft.wide, tall: soft.tall }
  const colors = dashes(colorWay, soft.inks.length, i => soft.chosen[i]!, (ink, layer) => ink === layer)
  const room = longest - lengthOf(colors) - soft.tall * 8 - 1200
  // The colors may take less than half.
  if (room < longest / 2) return undefined
  let wide = from.wide
  for (let turn = 0; turn < 8 && wide >= 160; turn++) {
    const tall = Math.round((wide * from.tall) / from.wide)
    const picture = smaller(from, wide, tall)
    const steps = stepsOf(wide > 420 ? 8 : wide > 330 ? 7 : 6)
    const levels = covering(picture, soft, steps)
    const count = steps.length - 1 + HIGHLIGHTS.length
    const isIn = (level: number, layer: number) => (layer < steps.length - 1 ? level > layer : -level > layer - steps.length + 1)
    // Bamboo is short to tell in columns, a skyline in rows.
    const [lists, way] = [false, true]
      .map((isUpright): [number[][], Way] => {
        const line: Way = { isUpright, wide, tall }
        const own = levels.slice()
        clean(own, line)
        return [dashes(line, count, i => own[i]!, isIn), line]
      })
      .sort((a, b) => lengthOf(a[0]) - lengthOf(b[0]))[0]!
    const length = lengthOf(lists) + rowsOf(way) * 8
    if (length <= room) {
      const use = (line: string, paint: string, list: number[]) => `<use href="#${line}" ${paint} stroke-dasharray="${list.join(' ')}"/>`
      // Without sRGB the blur leaves only three or four steps between black and dark gray.
      const blur = (id: string, by: string) => `<filter id="${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${by}"/></filter>`
      const below = colors.map((list, ink) => use('c', `stroke="${hex(soft.inks[ink]!)}"`, list)).join('')
      const dark = steps.slice(1).map((step, k) => use('l', `stroke-opacity="${(1 - step / steps[k]!).toFixed(3)}"`, lists[k]!)).join('')
      const bright = HIGHLIGHTS.map(({ opacity }, k) => use('l', `stroke-opacity="${opacity}"`, lists[steps.length - 1 + k]!)).join('')
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="2 2 ${wide - 4} ${tall - 4}" preserveAspectRatio="xMidYMid slice"><defs><path id="c" d="${winding(colorWay)}"/><path id="l" d="${winding(way)}"/>${blur('a', '.62')}${blur('b', '.5')}</defs><g fill="none"><g filter="url(#a)" stroke-width="1.2" transform="scale(${+(wide / soft.wide).toFixed(4)} ${+(tall / soft.tall).toFixed(4)})">${below}</g><g filter="url(#b)" stroke-width="1.06"><g stroke="#000">${dark}</g><g stroke="#fff">${bright}</g></g></g></svg>`
      return { svg, wide }
    }
    wide = Math.floor((wide * between((room / length) ** 0.62, 0.6, 0.96)) / 4) * 4
  }
  return undefined
}

// A picture as a drawing of at most `longest` characters: with as many soft colors as leave it sharp.
export function drawing(from: Points, longest: number): string | undefined {
  let best: { svg: string; wide: number } | undefined
  for (const { inks, across } of WAYS) {
    best = draw(from, longest, across, inks) ?? best
    if (best !== undefined && best.wide >= from.wide * 0.7) break
  }
  return best?.svg
}

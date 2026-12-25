// Turns the points of a picture into a drawing: the app takes no photos behind the chat, only drawings.
//
// Three pictures lie on top of each other: one of large blocks, one of small cells, one of single points. Each is painted in strokes
// of a few inks, a little blurred, and only where the ones below are wrong. So a sky comes out soft and costs next to nothing,
// and an edge comes out sharp. All strokes of a picture lie on the same line, which winds through its rows: a stroke is two numbers,
// how far to go without paint and how far with it. That says a lot in few characters, so a scene fits in the 131,072 the app allows.
//
// The app reads this code step by step instead of compiling it, and no other hook runs meanwhile. That is why the loops over points
// are long and plain, with all they need in variables of their own, and why the work stops now and then to let others in.

export type Points = { rgb: Uint8Array; wide: number; tall: number }

// So many points side by side make a cell, and so many cells a block.
const CELL = 4
const BLOCK = 3
// How many inks each picture has, and how far they run, in its own cells.
const BLOCKS = { inks: 64, blur: 0.55 }
const CELLS = { inks: 128, blur: 0.5 }
const POINTS = { inks: 192, blur: 0.4 }
// With that blur, each place across a block (or cell) shows so much of the one before, of its own and of the one after.
const BLOCK_SHARES = [0.37, 0.564, 0.066, 0.18, 0.64, 0.18, 0.066, 0.564, 0.37]
const CELL_SHARES = [0.394, 0.566, 0.04, 0.224, 0.67, 0.106, 0.106, 0.67, 0.224, 0.04, 0.566, 0.394]

// How wrong a color is, is its squared distance from the right one. Up to here nobody sees it. In the finest picture that is more than
// in the soft ones: a sharp stroke across a smooth sky shows sooner than the small flaw it mends.
const UNSEEN = 20
const SOFT_UNSEEN = 2
// Neighbours this near make one stretch: in the finest picture, and in the soft ones, where a small step already shows.
const NEAR = 30
const SOFT_NEAR = 4
// Colors are told apart more finely while there are fewer kinds of them than this, if there is room for that.
const FEW_KINDS = 1000
// With more kinds than this, as in noise, nobody sees whether each one has the ink that suits it best.
const MANY_KINDS = 10_000
// What a stroke has to improve at least, even when there is room for more.
const LEAST_PRICE = 15
// Where strokes are this cheap, the picture is a gentle one and leaves room.
const LOW_PRICE = 60
// How many characters an ink takes besides its strokes.
const INK_LENGTH = 62
// And the more inks there are, the longer are the gaps between the strokes of each, which takes more digits. So colors get inks of
// their own only where that mends about as much as so many strokes would. Else a busy picture had many inks and no room to use them.
const INK_WORTH = 40
// So much of the room for strokes should be used.
const FULL = 0.96

// White words stand out four to one from any gray up to 127. This is a little less, as a drawing is not quite its picture.
const READABLE = 125
// The veil has cells of so many points. This much of it is the same everywhere: with more of that, what is dark already would be
// darkened for nothing, and with less a sky would turn into one gray, without its sun.
const VEIL_CELL = 24
const EVEN = 0.5

const between = (v: number, low: number, high: number): number => (v < low ? low : v > high ? high : v)

// Colors in rows, three numbers each. `first` is where they begin, `along` how far it is to the next one, `down` to the next row.
type Grid = { colors: Float32Array; first: number; along: number; down: number; long: number; rows: number }
const gridOf = (colors: Float32Array, long: number, rows: number): Grid => ({ colors, first: 0, along: 3, down: long * 3, long, rows })

// Every second point of every second row tells enough about a neighbourhood. They are scattered, or thin lines could slip through:
// the row to look at instead of an even one, and whether to start at its first point or at its second.
const scattered = (even: number, rows: number) => ({ row: Math.min(rows - 1, even + ((even >> 1) & 1)), shift: (even >> 2) & 1 })

// How often neighbours differ, across and down, as a share of the points looked at: every second one of every second row.
function changes({ rgb, wide, tall }: Points): { across: number; down: number } {
  let across = 0
  let down = 0
  const row = wide * 3
  for (let y = 0; y < tall - 1; y += 2) {
    let at = y * row + 1
    for (let x = 0; x < wide - 1; x += 2) {
      const green = rgb[at]!
      const right = rgb[at + 3]! - green
      const below = rgb[at + row]! - green
      if (right > 10 || right < -10) across++
      if (below > 10 || below < -10) down++
      at += 6
    }
  }
  const all = Math.max(1, (wide >> 1) * (tall >> 1))
  return { across: across / all, down: down / all }
}

// The last cells of a row or column may cover fewer points.
const countOf = (from: Grid, size: number, row: number, i: number): number => Math.min(size, from.rows - row * size) * Math.min(size, from.long - i * size)

// The same picture in cells of `size` by `size`: each one is the average of what it covers.
function coarser(from: Grid, size: number): Grid {
  const source = from.colors
  const { along, long: length } = from
  const long = Math.ceil(length / size)
  const rows = Math.ceil(from.rows / size)
  const colors = new Float32Array(long * rows * 3)
  for (let row = 0; row < from.rows; row++) {
    let at = from.first + row * from.down
    let to = Math.floor(row / size) * long * 3
    for (let i = 0; i < length; i += size) {
      const end = i + size < length ? i + size : length
      let r = 0
      let g = 0
      let b = 0
      for (let j = i; j < end; j++) {
        r += source[at]!
        g += source[at + 1]!
        b += source[at + 2]!
        at += along
      }
      colors[to] = colors[to]! + r
      colors[to + 1] = colors[to + 1]! + g
      colors[to + 2] = colors[to + 2]! + b
      to += 3
    }
  }
  for (let row = 0; row < rows; row++) {
    for (let i = 0; i < long; i++) {
      const count = countOf(from, size, row, i)
      const to = (row * long + i) * 3
      for (let channel = to; channel < to + 3; channel++) colors[channel] = colors[channel]! / count
    }
  }
  return gridOf(colors, long, rows)
}

// Where light and dark lie close together, as in fine lines, their average is neither. There a cell takes the tone that prevails
// in its block, so that only the other one needs strokes. But where they change from point to point nobody could paint them all,
// and the average is best.
function takeSides(points: Grid, cells: Grid, blocks: Grid) {
  const { colors, along, long } = points
  const across = CELL * BLOCK
  const limits = new Float32Array(blocks.long * blocks.rows)
  for (let block = 0; block < limits.length; block++) limits[block] = blocks.colors[block * 3]! + 2 * blocks.colors[block * 3 + 1]! + blocks.colors[block * 3 + 2]!
  // How often light and dark change in a block, and by how many points the light ones prevail.
  const turns = new Float32Array(limits.length)
  const prevails = new Float32Array(limits.length)
  // Of each cell: the red, green and blue of its light points, and how many they are.
  const light = new Float32Array(cells.long * cells.rows * 4)
  for (let row = 0; row < points.rows; row++) {
    let at = points.first + row * points.down
    let to = Math.floor(row / CELL) * cells.long * 4
    const blockRow = Math.floor(row / across) * blocks.long
    let wasLight = false
    for (let i = 0; i < long; i += CELL) {
      const block = blockRow + ((i / across) | 0)
      const limit = limits[block]!
      const end = i + CELL < long ? i + CELL : long
      let r = 0
      let g = 0
      let b = 0
      let many = 0
      let turned = 0
      for (let j = i; j < end; j++) {
        const red = colors[at]!
        const green = colors[at + 1]!
        const blue = colors[at + 2]!
        at += along
        const isLight = red + green + green + blue > limit
        if (isLight !== wasLight) {
          wasLight = isLight
          turned++
        }
        if (!isLight) continue
        r += red
        g += green
        b += blue
        many++
      }
      turns[block] = turns[block]! + turned
      prevails[block] = prevails[block]! + many + many - end + i
      if (many > 0) {
        light[to] = light[to]! + r
        light[to + 1] = light[to + 1]! + g
        light[to + 2] = light[to + 2]! + b
        light[to + 3] = light[to + 3]! + many
      }
      to += 4
    }
  }
  for (let row = 0; row < cells.rows; row++) {
    for (let i = 0; i < cells.long; i++) {
      const block = Math.floor(row / BLOCK) * blocks.long + Math.floor(i / BLOCK)
      const from = (row * cells.long + i) * 4
      const to = (row * cells.long + i) * 3
      const all = countOf(points, CELL, row, i)
      const many = light[from + 3]!
      if (many < all / 4 || many > (all * 3) / 4 || turns[block]! > 0.6 * across * across) continue
      const lights = [0, 1, 2].map(channel => light[from + channel]! / many)
      const darks = [0, 1, 2].map(channel => (cells.colors[to + channel]! * all - light[from + channel]!) / (all - many))
      const apart = lights[0]! - darks[0]! + 2 * (lights[1]! - darks[1]!) + lights[2]! - darks[2]!
      if (apart > 40) cells.colors.set(prevails[block]! > 0 ? lights : darks, to)
    }
  }
}

// One more cell on every side, like the last ones: else the blur would fade at the border.
function around(from: Grid): Grid {
  const long = from.long + 2
  const rows = from.rows + 2
  const colors = new Float32Array(long * rows * 3)
  for (let row = 0; row < rows; row++) {
    const sourceRow = between(row - 1, 0, from.rows - 1)
    for (let i = 0; i < long; i++) {
      const at = (sourceRow * from.long + between(i - 1, 0, from.long - 1)) * 3
      colors.set(from.colors.subarray(at, at + 3), (row * long + i) * 3)
    }
  }
  return gridOf(colors, long, rows)
}

// How painted cells come out once they are blurred, at each of the `size` by `size` places that they cover.
function finer(from: Grid, size: number, shares: number[], long: number, rows: number): Grid {
  const source = from.colors
  const cells = from.long
  const numbers = cells * 3
  const colors = new Float32Array(long * rows * 3)
  const mixed = new Float32Array(numbers)
  for (let row = 0; row < rows; row++) {
    const cell = Math.floor(row / size)
    const own = from.first + cell * from.down
    const above = cell > 0 ? own - from.down : own
    const below = cell < from.rows - 1 ? own + from.down : own
    const part = (row - cell * size) * 3
    const up = shares[part]!
    const here = shares[part + 1]!
    const low = shares[part + 2]!
    for (let i = 0; i < numbers; i++) mixed[i] = source[above + i]! * up + source[own + i]! * here + source[below + i]! * low
    let to = row * long * 3
    let r = mixed[0]!
    let g = mixed[1]!
    let b = mixed[2]!
    let lastR = r
    let lastG = g
    let lastB = b
    for (let i = 0; i < cells; i++) {
      const next = i < cells - 1 ? i * 3 + 3 : i * 3
      const nextR = mixed[next]!
      const nextG = mixed[next + 1]!
      const nextB = mixed[next + 2]!
      const many = i < cells - 1 ? size : long - i * size
      for (let j = 0, share = 0; j < many; j++, share += 3) {
        const left = shares[share]!
        const middle = shares[share + 1]!
        const right = shares[share + 2]!
        colors[to] = lastR * left + r * middle + nextR * right
        colors[to + 1] = lastG * left + g * middle + nextG * right
        colors[to + 2] = lastB * left + b * middle + nextB * right
        to += 3
      }
      lastR = r
      lastG = g
      lastB = b
      r = nextR
      g = nextG
      b = nextB
    }
  }
  return gridOf(colors, long, rows)
}

// How much a wrong color counts in each cell of `size` by `size`.
type Weights = { values: Float32Array; size: number; long: number }
const even = (from: Grid): Weights => ({ values: new Float32Array(from.long * from.rows).fill(1), size: 1, long: from.long })

// Where much is going on nobody looks closely, so there it counts less.
function calmness(points: Grid, below: Grid): Weights {
  const size = CELL * BLOCK
  const { colors, long: length } = points
  const under = below.colors
  const long = Math.ceil(length / size)
  const values = new Float32Array(long * Math.ceil(points.rows / size))
  const counts = new Float32Array(values.length)
  const step = points.along * 2
  const underStep = below.along * 2
  for (let two = 0; two < points.rows; two += 2) {
    const { row, shift } = scattered(two, points.rows)
    let at = points.first + row * points.down + shift * points.along
    let underAt = below.first + row * below.down + shift * below.along
    let to = Math.floor(row / size) * long
    for (let i = 0; i < length; i += size) {
      const end = i + size < length ? i + size : length
      let sum = 0
      let many = 0
      for (let j = i + shift; j < end; j += 2) {
        const r = colors[at]! - under[underAt]!
        const g = colors[at + 1]! - under[underAt + 1]!
        const b = colors[at + 2]! - under[underAt + 2]!
        sum += r * r + g * g + b * b
        many++
        at += step
        underAt += underStep
      }
      values[to] = values[to]! + sum
      counts[to] = counts[to]! + many
      to++
    }
  }
  for (let cell = 0; cell < values.length; cell++) {
    const wrong = values[cell]! / Math.max(1, counts[cell]!)
    values[cell] = (1 + wrong / 100) ** -0.35 / (1 + wrong / 10_000)
  }
  return { values, size, long }
}

// Pieces of the line in nearly one color, row after row. Of each: where it starts, how many points it has (by weight), their average,
// and how wrong it is without paint. A place on the line also counts the steps from row to row, so each row is one longer.
type Stretches = { count: number; starts: Int32Array; sizes: Float32Array; colors: Float32Array; misses: Float32Array; firstOfRow: Int32Array }
const noStretches = (most: number, rows: number): Stretches => ({
  count: 0,
  starts: new Int32Array(most + 1),
  sizes: new Float32Array(most),
  colors: new Float32Array(most * 3),
  misses: new Float32Array(most),
  firstOfRow: new Int32Array(rows + 1),
})

function add(to: Stretches, start: number, size: number, r: number, g: number, b: number, miss: number, weight: number) {
  const count = to.count
  to.starts[count] = start
  to.sizes[count] = size * weight
  to.misses[count] = miss * weight
  to.colors[count * 3] = r / size
  to.colors[count * 3 + 1] = g / size
  to.colors[count * 3 + 2] = b / size
  to.count = count + 1
}

// The stretches of the rows from `top` to `bottom`. One ends where the color changes by more than `near`, and where it starts or stops
// being right already. That is as long as it is no more than `unseen` wrong, and there is nothing to mend then.
function gather(to: Stretches, from: Grid, below: Grid, weights: Weights, near: number, unseen: number, top: number, bottom: number) {
  const { colors, long } = from
  const under = below.colors
  const { values, size: weightSize } = weights
  for (let row = top; row < bottom; row++) {
    // The line comes back along every second row.
    const isBack = row % 2 === 1
    const step = isBack ? -from.along : from.along
    const underStep = isBack ? -below.along : below.along
    let at = from.first + row * from.down + (isBack ? (long - 1) * from.along : 0)
    let underAt = below.first + row * below.down + (isBack ? (long - 1) * below.along : 0)
    const place = row * (long + 1)
    const weightRow = Math.floor(row / weightSize) * weights.long
    to.firstOfRow[row] = to.count
    let size = 0
    let sumR = 0
    let sumG = 0
    let sumB = 0
    let miss = 0
    let firstR = 0
    let firstG = 0
    let firstB = 0
    let wasRight = false
    for (let i = 0; i < long; i++) {
      const r = colors[at]!
      const g = colors[at + 1]!
      const b = colors[at + 2]!
      let farR = r - under[underAt]!
      let farG = g - under[underAt + 1]!
      let farB = b - under[underAt + 2]!
      at += step
      underAt += underStep
      const wrong = farR * farR + farG * farG + farB * farB
      const isRight = wrong <= unseen
      let isNew = isRight !== wasRight
      if (!isNew) {
        farR = r - firstR
        farG = g - firstG
        farB = b - firstB
        isNew = farR * farR + farG * farG + farB * farB > near
      }
      if (isNew || size === 0) {
        if (size > 0) {
          const middle = i - 1 - (size >> 1)
          add(to, place + i - size, size, sumR, sumG, sumB, miss, values[weightRow + (((isBack ? long - 1 - middle : middle) / weightSize) | 0)]!)
        }
        size = 0
        sumR = 0
        sumG = 0
        sumB = 0
        miss = 0
        firstR = r
        firstG = g
        firstB = b
        wasRight = isRight
      }
      size++
      sumR += r
      sumG += g
      sumB += b
      if (!isRight) miss += wrong
    }
    const middle = long - 1 - (size >> 1)
    add(to, place + long - size, size, sumR, sumG, sumB, miss, values[weightRow + (((isBack ? long - 1 - middle : middle) / weightSize) | 0)]!)
  }
  to.firstOfRow[bottom] = to.count
  to.starts[to.count] = bottom * (long + 1)
}

// Inks, three numbers each, and for each stretch where the numbers of the one that suits it begin: -1 where the pictures below will do.
type Inks = { colors: Float32Array; count: number; own: Int16Array }

// Colors by weight, and the group each one is in.
type Kinds = { colors: Float32Array; weights: Float32Array; groups: Int16Array; count: number }

// Parts the colors where they differ most until there are `most` groups, or none differs by more than `least`. The average of each
// is an ink.
function part({ colors, weights, groups, count }: Kinds, most: number, least: number): { inks: Float32Array; many: number } {
  const order = Int32Array.from({ length: count }, (_, i) => i)
  const inks = new Float32Array(most * 3)
  const firsts = new Int32Array(most)
  const ends = new Int32Array(most)
  const channels = new Int32Array(most)
  const spreads = new Float64Array(most)
  const measure = (group: number) => {
    const first = firsts[group]!
    const end = ends[group]!
    let weight = 0
    let r = 0
    let g = 0
    let b = 0
    let rr = 0
    let gg = 0
    let bb = 0
    for (let i = first; i < end; i++) {
      const one = order[i]!
      const heavy = weights[one]!
      const red = colors[one * 3]!
      const green = colors[one * 3 + 1]!
      const blue = colors[one * 3 + 2]!
      weight += heavy
      r += red * heavy
      g += green * heavy
      b += blue * heavy
      rr += red * red * heavy
      gg += green * green * heavy
      bb += blue * blue * heavy
    }
    inks[group * 3] = r / weight
    inks[group * 3 + 1] = g / weight
    inks[group * 3 + 2] = b / weight
    // Eyes see green best.
    const spread = [rr - (r * r) / weight, (gg - (g * g) / weight) * 1.5, bb - (b * b) / weight]
    const widest = Math.max(...spread)
    spreads[group] = end - first > 1 ? widest : 0
    channels[group] = spread.indexOf(widest)
  }
  ends[0] = count
  measure(0)
  let many = 1
  while (many < most) {
    let widest = 0
    for (let group = 1; group < many; group++) if (spreads[group]! > spreads[widest]!) widest = group
    if (spreads[widest]! <= least) break
    const first = firsts[widest]!
    const end = ends[widest]!
    const channel = channels[widest]!
    const middle = inks[widest * 3 + channel]!
    let low = first
    let high = end
    while (low < high) {
      const one = order[low]!
      if (colors[one * 3 + channel]! <= middle) low++
      else {
        high--
        order[low] = order[high]!
        order[high] = one
      }
    }
    if (low === first || low === end) {
      spreads[widest] = 0
      continue
    }
    ends[widest] = low
    firsts[many] = low
    ends[many] = end
    measure(widest)
    measure(many)
    many++
  }
  for (let group = 0; group < many; group++) {
    for (let i = firsts[group]!; i < ends[group]!; i++) groups[order[i]!] = group
  }
  return { inks, many }
}

// Every color goes to its nearest ink.
function regroup({ colors, groups, count }: Kinds, inks: Float32Array, many: number) {
  const end = many * 3
  for (let i = 0; i < count; i++) {
    const r = colors[i * 3]!
    const g = colors[i * 3 + 1]!
    const b = colors[i * 3 + 2]!
    // The one it has is near already, so green alone rules out most of the others.
    let nearest = groups[i]! * 3
    let least = (r - inks[nearest]!) ** 2 + (g - inks[nearest + 1]!) ** 2 + (b - inks[nearest + 2]!) ** 2
    for (let ink = 0; ink < end; ink += 3) {
      const green = g - inks[ink + 1]!
      const farGreen = green * green
      if (farGreen >= least) continue
      const red = r - inks[ink]!
      const blue = b - inks[ink + 2]!
      const far = red * red + farGreen + blue * blue
      if (far >= least) continue
      least = far
      nearest = ink
    }
    groups[i] = nearest / 3
  }
}

// Every ink becomes the average of what it is for: the red, green, blue and weight that were summed up for it.
function average(inks: Float32Array, sums: Float64Array) {
  for (let from = 0, ink = 0; from < sums.length; from += 4, ink += 3) {
    const weight = sums[from + 3]!
    if (weight === 0) continue
    inks[ink] = sums[from]! / weight
    inks[ink + 1] = sums[from + 1]! / weight
    inks[ink + 2] = sums[from + 2]! / weight
  }
}
function sumUp(sums: Float64Array, to: number, colors: Float32Array, at: number, weight: number) {
  sums[to] = sums[to]! + colors[at]! * weight
  sums[to + 1] = sums[to + 1]! + colors[at + 1]! * weight
  sums[to + 2] = sums[to + 2]! + colors[at + 2]! * weight
  sums[to + 3] = sums[to + 3]! + weight
}

// The kinds of colors in some stretches: those that share the first `bits` of red, green and blue are one, which leaves a few thousand
// instead of tens of thousands. `own` gets the kind of each stretch, and keeps -1 for those that are less wrong than `active`.
function kindsOf({ count, colors, sizes, misses }: Stretches, active: number, bits: number, own: Int16Array): Kinds {
  const kindAt = new Uint16Array(1 << (bits * 3))
  const room = Math.min(count, 32_768)
  const kinds: Kinds = { colors: new Float32Array(room * 3), weights: new Float32Array(room), groups: new Int16Array(room), count: 0 }
  const sums = new Float64Array(room * 4)
  const rest = 8 - bits
  for (let i = 0, at = 0; i < count; i++, at += 3) {
    if (misses[i]! < active) continue
    const key = (((colors[at]! >> rest) << (bits * 2)) | ((colors[at + 1]! >> rest) << bits)) | (colors[at + 2]! >> rest)
    let kind = kindAt[key]!
    if (kind === 0) {
      kind = ++kinds.count
      kindAt[key] = kind
    }
    own[i] = kind - 1
    sumUp(sums, (kind - 1) * 4, colors, at, sizes[i]!)
  }
  average(kinds.colors, sums)
  for (let kind = 0; kind < kinds.count; kind++) kinds.weights[kind] = sums[kind * 4 + 3]!
  return kinds
}

// The inks for some stretches: at most `most`, and fewer where one more would not mend `least`. Stretches that are less wrong than
// `active` need none. A little more work makes them `isExact`.
function* inksFor(stretches: Stretches, most: number, least: number, active: number, isExact: boolean, isGentle: boolean): Generator<undefined, Inks, void> {
  const { count } = stretches
  const own = new Int16Array(count).fill(-1)
  let kinds = kindsOf(stretches, active, 5, own)
  for (let bits = 6; bits < 8 && isGentle && kinds.count < FEW_KINDS; bits++) kinds = kindsOf(stretches, active, bits, own)
  if (kinds.count === 0) return { colors: kinds.colors, count: 0, own }
  const { inks, many } = part(kinds, most, least)
  if (isExact && kinds.count < MANY_KINDS) {
    yield
    regroup(kinds, inks, many)
    const better = new Float64Array(many * 4)
    for (let kind = 0; kind < kinds.count; kind++) sumUp(better, kinds.groups[kind]! * 4, kinds.colors, kind * 3, kinds.weights[kind]!)
    average(inks, better)
    yield
    regroup(kinds, inks, many)
  }
  for (let i = 0; i < count; i++) if (own[i]! >= 0) own[i] = kinds.groups[own[i]!]! * 3
  return { colors: inks, count: many, own }
}

// A way along the stretches: which ink from which stretch on, -1 for none. The last of `starts` is where it ends.
type Path = { inks: number[]; starts: number[] }

// The cheapest way from one stretch to another. Each stretch costs what is wrong with it, bare or in the ink it gets,
// and each new stroke costs `price`, since it takes characters. So small flaws stay, and a stroke runs on over what nearly has its color.
// The ink that is best so far may turn out not to be, so three are kept in mind.
function cheapest(stretches: Stretches, inks: Inks, price: number, first: number, end: number): Path {
  const { sizes, colors, misses } = stretches
  const { own, colors: paint } = inks
  // Wherever a way changes its ink it leaves a mark: the ink, the stretch, and the mark before.
  const most = (end - first) * 2 + 1
  const markInks = new Int16Array(most)
  const markStarts = new Int32Array(most)
  const marksBefore = new Int32Array(most)
  markInks[0] = -1
  markStarts[0] = first
  marksBefore[0] = -1
  let marks = 1
  let bare = 0
  let bareMark = 0
  const kept = new Int16Array(3).fill(-1)
  const costs = new Float64Array(3).fill(Infinity)
  const keptMarks = new Int32Array(3)
  for (let i = first, at = first * 3; i < end; i++, at += 3) {
    let best = bare
    let bestMark = bareMark
    for (let k = 0; k < 3; k++) {
      const cost = costs[k]!
      if (cost >= best) continue
      best = cost
      bestMark = keptMarks[k]!
    }
    const limit = best + price
    const size = sizes[i]!
    const r = colors[at]!
    const g = colors[at + 1]!
    const b = colors[at + 2]!
    const mine = own[i]!
    let isKept = false
    let worst = 0
    let dearest = -1
    for (let k = 0; k < 3; k++) {
      const ink = kept[k]!
      let cost = costs[k]!
      if (ink >= 0) {
        if (cost > limit && ink !== mine) {
          kept[k] = -1
          cost = Infinity
        } else {
          if (ink === mine) isKept = true
          if (cost > limit) {
            // A new stroke is cheaper than this old one.
            cost = limit
            markInks[marks] = ink
            markStarts[marks] = i
            marksBefore[marks] = bestMark
            keptMarks[k] = marks++
          }
          const farR = r - paint[ink]!
          const farG = g - paint[ink + 1]!
          const farB = b - paint[ink + 2]!
          cost += (farR * farR + farG * farG + farB * farB) * size
        }
        costs[k] = cost
      }
      if (cost > dearest) {
        dearest = cost
        worst = k
      }
    }
    if (mine >= 0 && !isKept) {
      const farR = r - paint[mine]!
      const farG = g - paint[mine + 1]!
      const farB = b - paint[mine + 2]!
      const cost = limit + (farR * farR + farG * farG + farB * farB) * size
      if (cost < dearest) {
        markInks[marks] = mine
        markStarts[marks] = i
        marksBefore[marks] = bestMark
        kept[worst] = mine
        costs[worst] = cost
        keptMarks[worst] = marks++
      }
    }
    // To stop painting costs nothing.
    if (best < bare) {
      bare = best
      markInks[marks] = -1
      markStarts[marks] = i
      marksBefore[marks] = bestMark
      bareMark = marks++
    }
    bare += misses[i]!
  }
  let mark = bareMark
  for (let k = 0; k < 3; k++) {
    if (costs[k]! >= bare) continue
    bare = costs[k]!
    mark = keptMarks[k]!
  }
  const path: Path = { inks: [], starts: [end] }
  let next = end
  for (; mark >= 0; mark = marksBefore[mark]!) {
    const start = markStarts[mark]!
    if (start === next) continue
    next = start
    path.inks.push(markInks[mark]!)
    path.starts.push(start)
  }
  path.inks.reverse()
  path.starts.reverse()
  return path
}

// How many characters the strokes take. `last` is where each ink was used last.
function lengthOf({ starts }: Stretches, path: Path, last: Int32Array): number {
  const count = path.inks.length
  let length = 0
  let from = starts[path.starts[0]!]!
  for (let i = 0; i < count; i++) {
    const ink = path.inks[i]!
    const to = starts[path.starts[i + 1]!]!
    if (ink >= 0) {
      const gap = from - last[ink]!
      const dash = to - from
      last[ink] = to
      length += (gap < 10 ? 2 : gap < 100 ? 3 : gap < 1000 ? 4 : gap < 10_000 ? 5 : 8) + (dash < 10 ? 2 : dash < 100 ? 3 : dash < 1000 ? 4 : 8)
    }
    from = to
  }
  return length
}

// The search for a price: strokes at `cheap` took more characters than the `aim`, strokes at `dear` left room.
type Try = { price: number; length: number }
type Search = { price: number; aim: number; cheap?: Try; dear?: Try }
function learn(search: Search, length: number) {
  const { price, aim } = search
  const isCheap = length > aim
  const before = isCheap ? search.cheap : search.dear
  const other = isCheap ? search.dear : search.cheap
  const now = { price, length: Math.max(1, length) }
  if (isCheap) search.cheap = now
  else search.dear = now
  let next: number
  if (other === undefined) {
    // The price has to rise much more than the length should fall. How much more, two tries tell.
    const bend = before === undefined ? 2.4 : between(Math.log(price / before.price) / Math.log(before.length / now.length), 2.4, 20)
    next = price * (isCheap ? between((length / aim) ** bend, 1.03, 20) : between((length / aim) ** bend, 0.01, 0.97))
  } else {
    // Twice on the same side: the other try counts less from now on, or the search would creep.
    if (before !== undefined) other.length = Math.sqrt(other.length * aim)
    const share = Math.log(now.length / aim) / Math.log(now.length / other.length)
    next = price * (other.price / price) ** between(share, 0.15, 0.85)
  }
  search.price = Math.max(LEAST_PRICE, next)
}

// The way whose strokes just fit into `room`. A few bands of rows tell first what price that takes, and for a draft that is enough.
type Found = { path: Path; price: number; length: number }
function* fitting(stretches: Stretches, inks: Inks, rows: number, guess: number, room: number, isDraft: boolean): Generator<undefined, Found, void> {
  const aim = (room * (1 + FULL)) / 2
  const sample: Search = { price: Math.max(LEAST_PRICE, guess), aim }
  const band = Math.ceil(rows / 40)
  let isFound = rows < 60
  for (let turn = 0; turn < 5 && !isFound; turn++) {
    const last = new Int32Array(inks.count * 3)
    let length = 0
    let seen = 0
    for (let row = band * 2; row < rows; row += band * 5) {
      const end = Math.min(rows, row + band)
      length += lengthOf(stretches, cheapest(stretches, inks, sample.price, stretches.firstOfRow[row]!, stretches.firstOfRow[end]!), last)
      seen += end - row
    }
    // Strokes that would run on from row to row between the bands make it seem a little too long.
    length *= (0.9 * rows) / seen
    isFound = Math.abs(length / aim - 1) < 0.05 || (length < aim && sample.price <= LEAST_PRICE)
    if (!isFound) learn(sample, length)
  }
  yield
  // Better too few strokes in a draft than more than there will be.
  const search: Search = { price: isDraft && !isFound && sample.dear !== undefined ? sample.dear.price : sample.price, aim }
  let best: Found | undefined
  for (let turn = 0; ; turn++) {
    const { price } = search
    const path = cheapest(stretches, inks, price, 0, stretches.count)
    const length = lengthOf(stretches, path, new Int32Array(inks.count * 3))
    yield
    if (isDraft) return { path, price, length }
    // Of those that fit, the one with the lowest price is the most like the picture. At the least price there is no more to find.
    if (length <= room && (best === undefined || price < best.price)) best = { path, price, length }
    if (best !== undefined && (best.length >= room * FULL || best.price <= LEAST_PRICE || turn > 4)) return best
    // In the end everything fits, once a stroke is dear enough.
    if (turn > 4) search.price *= 2
    else learn(search, length)
  }
}

// Every ink becomes the average of what it really covers.
function remix({ colors, sizes }: Stretches, inks: Inks, path: Path) {
  const sums = new Float64Array(inks.count * 4)
  path.inks.forEach((ink, i) => {
    if (ink < 0) return
    for (let one = path.starts[i]!; one < path.starts[i + 1]!; one++) sumUp(sums, (ink / 3) * 4, colors, one * 3, sizes[one]!)
  })
  average(inks.colors, sums)
}

// Calls `paint` for every piece of a row that a stroke covers, with its ink, its first point and the one after its last.
function eachPiece({ starts }: Stretches, path: Path, long: number, paint: (ink: number, from: number, to: number) => void) {
  path.inks.forEach((ink, i) => {
    if (ink < 0) return
    const end = starts[path.starts[i + 1]!]!
    let place = starts[path.starts[i]!]!
    while (place < end) {
      const row = Math.floor(place / (long + 1))
      const from = place - row * (long + 1)
      const to = Math.min(long, end - row * (long + 1))
      if (row % 2 === 0) paint(ink, row * long + from, row * long + to)
      else paint(ink, (row + 1) * long - to, (row + 1) * long - from)
      place = (row + 1) * (long + 1)
    }
  })
}

const hex = (colors: Float32Array, at: number): string => `#${[...colors.subarray(at, at + 3)].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`

// The line through all the rows: along the first, a step on, back along the second, and so on.
function winding(long: number, rows: number): string {
  let path = 'M0 .5'
  for (let row = 0; row < rows; row++) path += `h${row % 2 ? '-' : ''}${long}${row < rows - 1 ? 'v1' : ''}`
  return path
}
// Without sRGB the blur leaves only three or four steps between black and dark gray.
const lineAndBlur = (line: string, long: number, rows: number, blur: number): string =>
  `<path id="${line}" d="${winding(long, rows)}"/><filter id="${line}b" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${blur}"/></filter>`
const use = (line: string, paint: string, dashes: number[]): string => `<use href="#${line}" ${paint} stroke-dasharray="${dashes.join(' ')}"/>`

// The strokes of a picture. The dashes of an ink are a gap and a stroke by turns, from the start of the line to its end.
function strokesOf({ starts, count }: Stretches, inks: Inks, path: Path, line: string): string {
  const lists = Array.from({ length: inks.count }, () => [0])
  const last = new Int32Array(inks.count)
  path.inks.forEach((at, i) => {
    if (at < 0) return
    const ink = at / 3
    const from = starts[path.starts[i]!]!
    const to = starts[path.starts[i + 1]!]!
    lists[ink]!.push(from - last[ink]!, to - from)
    last[ink] = to
  })
  return lists.map((list, ink) => (list.length === 1 ? '' : use(line, `stroke="${hex(inks.colors, ink * 3)}"`, [...list, starts[count]! - last[ink]!]))).join('')
}

// A soft picture: its strokes, and how it comes out. It has so few cells that its price can simply rise until it fits.
function* soft(line: string, from: Grid, below: Grid, weights: Weights, most: number, guess: number, room: number, isGentle: boolean): Generator<undefined, { strokes: string; shown: Grid }, void> {
  const { long, rows } = from
  const stretches = noStretches(long * rows, rows)
  gather(stretches, from, below, weights, SOFT_NEAR, SOFT_UNSEEN, 0, rows)
  const inks = yield* inksFor(stretches, Math.min(most, Math.ceil(room / INK_LENGTH / 2)), guess * INK_WORTH, 1, false, isGentle)
  let price = guess
  let path = cheapest(stretches, inks, price, 0, stretches.count)
  while (lengthOf(stretches, path, new Int32Array(inks.count * 3)) + inks.count * INK_LENGTH > room) {
    price *= 1.5
    path = cheapest(stretches, inks, price, 0, stretches.count)
  }
  remix(stretches, inks, path)
  const shown = gridOf(new Float32Array(long * rows * 3), long, rows)
  if (below.long === long) shown.colors.set(below.colors)
  eachPiece(stretches, path, long, (ink, start, end) => {
    const color = inks.colors.subarray(ink, ink + 3)
    for (let i = start; i < end; i++) shown.colors.set(color, i * 3)
  })
  return { strokes: strokesOf(stretches, inks, path, line), shown }
}

// Colors the cells anew from what shows between the strokes. `open` says how much of each of their points does.
// Answers how much of each cell does.
function reopen(cells: Grid, from: Grid, open: Float32Array, size: number): Float32Array {
  const { long, colors } = cells
  const source = from.colors
  const sums = new Float32Array(colors.length)
  const shares = new Float32Array(long * cells.rows)
  let point = 0
  for (let row = 0; row < from.rows; row++) {
    let at = from.first + row * from.down
    const toRow = Math.floor(row / size) * long
    for (let i = 0; i < from.long; i++) {
      const share = open[point++]!
      if (share > 0) {
        const to = toRow + ((i / size) | 0)
        shares[to] = shares[to]! + share
        sums[to * 3] = sums[to * 3]! + source[at]! * share
        sums[to * 3 + 1] = sums[to * 3 + 1]! + source[at + 1]! * share
        sums[to * 3 + 2] = sums[to * 3 + 2]! + source[at + 2]! * share
      }
      at += from.along
    }
  }
  const all = size * size
  for (let cell = 0; cell < shares.length; cell++) {
    const share = shares[cell]! / all
    // What it was before still counts a little, for cells that hardly show.
    for (let channel = cell * 3; channel < cell * 3 + 3; channel++) colors[channel] = (sums[channel]! / all + colors[channel]! / 16) / (share + 1 / 16)
    shares[cell] = between(share, 0.02, 1)
  }
  return shares
}

// How much light each of the 256 steps of a color gives.
const LIGHT = Float32Array.from({ length: 256 }, (_, v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4))
// How strong a veil has to be over a color that gives so many thousandths of all light, for white words to stand out.
const NEEDED = Float32Array.from({ length: 1001 }, (_, light) => {
  const gray = 255 * (1.055 * (light / 1000) ** (1 / 2.4) - 0.055)
  return gray > READABLE ? (gray - READABLE) / (gray - 7) : 0
})

// A dark veil keeps white words readable. The brighter a neighbourhood is, the stronger it gets. A dark picture has none.
type Veil = { strengths: number[]; long: number; rows: number }
function veilFor(points: Grid): Veil | undefined {
  const { colors, along } = points
  const long = Math.ceil(points.long / VEIL_CELL)
  const rows = Math.ceil(points.rows / VEIL_CELL)
  const needs = Array.from({ length: long * rows }, () => [] as number[])
  let all = 0
  let bright = 0
  for (let two = 0; two < points.rows; two += 2) {
    const { row, shift } = scattered(two, points.rows)
    let at = points.first + row * points.down + shift * along
    const cells = Math.floor(row / VEIL_CELL) * long
    const next = row < points.rows - 1 ? points.down : 0
    for (let i = shift; i < points.long; i += 2) {
      // A point runs into its neighbours, so four of them together say how bright it is.
      const beside = at + (i < points.long - 1 ? along : 0)
      const r = LIGHT[((colors[at]! + colors[beside]! + colors[at + next]! + colors[beside + next]!) / 4) | 0]!
      const g = LIGHT[((colors[at + 1]! + colors[beside + 1]! + colors[at + next + 1]! + colors[beside + next + 1]!) / 4) | 0]!
      const b = LIGHT[((colors[at + 2]! + colors[beside + 2]! + colors[at + next + 2]! + colors[beside + next + 2]!) / 4) | 0]!
      const need = NEEDED[(212.6 * r + 715.2 * g + 72.2 * b) | 0]!
      needs[cells + ((i / VEIL_CELL) | 0)]!.push(need)
      if (need > 0) bright++
      all++
      at += along * 2
    }
  }
  // A tenth of the picture may stay brighter.
  const spared = Math.floor(all / 10)
  if (bright <= spared) return undefined
  const sorted = needs.map(list => Float32Array.from(list).sort())
  const most = Float32Array.from(needs.flat()).sort()[all - 1 - spared]!
  let strengths = sorted.map(list => EVEN * most + (1 - EVEN) * Math.min(most, list[Math.floor(list.length * 0.85)] ?? 0))
  // Neighbours blend twice, so that the veil itself is not seen.
  for (let turn = 0; turn < 2; turn++) {
    strengths = strengths.map((_, cell) => {
      let sum = 0
      for (const down of [-1, 0, 1]) {
        for (const right of [-1, 0, 1]) sum += strengths[between(Math.floor(cell / long) + down, 0, rows - 1) * long + between((cell % long) + right, 0, long - 1)]!
      }
      return sum / 9
    })
  }
  // Then all of it as strong as it takes, and no stronger.
  const lift = Float32Array.from(sorted.flatMap((list, cell) => Array.from(list, need => need / strengths[cell]!))).sort()[all - 1 - spared]!
  return { strengths: strengths.map(strength => Math.min(0.55, strength * lift)), long, rows }
}

// The veil as text: what goes with the lines, its strokes, and last what lies evenly over everything, which is as much as the least cell needs.
function veilText(veil: Veil | undefined, wide: number, tall: number): { defs: string; body: string; last: string } {
  if (veil === undefined) return { defs: '', body: '', last: '' }
  const { strengths, long, rows } = veil
  const evenly = Math.min(...strengths)
  const last = `<rect width="${wide}" height="${tall}" fill="#05070f" fill-opacity="${evenly.toFixed(3)}"/>`
  // Two more cells on every side, as the blur fades there.
  const across = long + 4
  const end = (rows + 4) * (across + 1)
  const lists = new Map<number, { dashes: number[]; last: number }>()
  let now = 0
  let start = 0
  for (let place = 0; place <= end; place++) {
    const row = Math.floor(place / (across + 1))
    const i = place - row * (across + 1)
    // The step from row to row belongs to what comes before it.
    if (i === across && place < end) continue
    const cell = between(row - 2, 0, rows - 1) * long + between((row % 2 ? across - 1 - i : i) - 2, 0, long - 1)
    // In fiftieths of what the even part lets through.
    const strength = place === end ? 0 : Math.round((1 - (1 - strengths[cell]!) / (1 - evenly)) * 50)
    if (strength === now) continue
    if (now > 0) {
      const list = lists.get(now) ?? { dashes: [0], last: 0 }
      list.dashes.push(start - list.last, place - start)
      list.last = place
      lists.set(now, list)
    }
    now = strength
    start = place
  }
  if (lists.size === 0) return { defs: '', body: '', last }
  const strokes = [...lists].map(([strength, list]) => use('v', `stroke-opacity="${strength / 50}"`, [...list.dashes, end - list.last])).join('')
  return {
    defs: lineAndBlur('v', across, rows + 4, 0.7),
    body: `<g filter="url(#vb)" transform="scale(${VEIL_CELL}) translate(-2 -2)" stroke="#05070f" stroke-width="1">${strokes}</g>`,
    last,
  }
}

// The work, in steps of a few hundredths of a second.
function* draw(from: Points, longest: number): Generator<undefined, string | undefined, void> {
  const { wide, tall } = from
  // Bamboo is short to tell in columns, a skyline in rows: the line goes where less changes.
  const { across, down } = changes(from)
  const isUpright = down < across * 0.95
  const colors = new Float32Array(from.rgb)
  const points: Grid = isUpright ? { colors, first: 0, along: wide * 3, down: 3, long: tall, rows: wide } : gridOf(colors, wide, tall)
  const cells = coarser(points, CELL)
  yield
  takeSides(points, cells, coarser(cells, BLOCK))
  const blocks = coarser(cells, BLOCK)
  yield
  const veil = veilText(veilFor(points), wide, tall)
  // The blur fades at the border, so the view leaves it out.
  const edge = Math.min(2, (Math.min(wide, tall) - 1) >> 2)
  const framed = (defs: string, body: string): string =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${edge} ${edge} ${wide - 2 * edge} ${tall - 2 * edge}" preserveAspectRatio="xMidYMid slice"><defs>${defs}${veil.defs}</defs><g fill="none" stroke-width="1.05"${isUpright ? ' transform="matrix(0 1 1 0 0 0)"' : ''}>${body}${veil.body}</g>${veil.last}</svg>`
  const lines = [lineAndBlur('a', blocks.long + 2, blocks.rows + 2, BLOCKS.blur), lineAndBlur('b', cells.long, cells.rows, CELLS.blur), lineAndBlur('c', points.long, points.rows, POINTS.blur)]
  const places = [` transform="scale(${CELL * BLOCK}) translate(-1 -1)"`, ` transform="scale(${CELL})"`, '']
  const room = longest - framed(lines.join(''), '').length - 300
  if (room < 1000) return undefined
  yield
  const nothing: Grid = { colors: Float32Array.of(-999, -999, -999), first: 0, along: 0, down: 0, long: 0, rows: 0 }
  // What a stroke has to improve. The busier the picture the more, else there would be too many.
  let price = 5000 * (isUpright ? down : across) ** 1.5
  let open = even(cells)
  let spare = 0
  // The first draft shows where strokes will be. Then the soft pictures care only for what shows between them,
  // and the room that a smooth picture leaves goes to more inks.
  for (const isDraft of [true, false]) {
    const isGentle = !isDraft && price < LOW_PRICE
    const more = Math.min(200, Math.floor(spare / INK_LENGTH / 6))
    const wider = around(blocks)
    const lowest = yield* soft('a', wider, nothing, even(wider), BLOCKS.inks, 30, room * 0.12, isGentle)
    const shownBlocks: Grid = { ...lowest.shown, first: lowest.shown.down + 3, long: blocks.long, rows: blocks.rows }
    const belowCells = finer(shownBlocks, BLOCK, BLOCK_SHARES, cells.long, cells.rows)
    yield
    const middle = yield* soft('b', cells, belowCells, open, CELLS.inks + 2 * more, Math.max(1, price / CELL ** 2), room * 0.25 + spare / 2, isGentle)
    yield
    const belowPoints = finer(middle.shown, CELL, CELL_SHARES, points.long, points.rows)
    yield
    const weights = calmness(points, belowPoints)
    const stretches = noStretches(points.long * points.rows, points.rows)
    const third = Math.ceil(points.rows / 3)
    for (let row = 0; row < points.rows; row += third) {
      gather(stretches, points, belowPoints, weights, NEAR, UNSEEN, row, Math.min(points.rows, row + third))
      yield
    }
    const left = room - lowest.strokes.length - middle.strokes.length
    const inks = yield* inksFor(stretches, Math.min(POINTS.inks + more, Math.ceil(left / INK_LENGTH / 3)), price * INK_WORTH, 50, !isDraft, isGentle)
    yield
    const strokeRoom = left - inks.count * INK_LENGTH
    const found = yield* fitting(stretches, inks, points.rows, price, strokeRoom, isDraft)
    price = found.price
    if (isDraft) {
      if (price <= LEAST_PRICE) spare = Math.max(0, strokeRoom - found.length)
      const bare = new Float32Array(points.long * points.rows).fill(1)
      eachPiece(stretches, found.path, points.long, (_, start, end) => bare.fill(0, start, end))
      open = { values: reopen(cells, points, bare, CELL), size: 1, long: cells.long }
      reopen(blocks, cells, open.values, BLOCK)
      yield
      continue
    }
    remix(stretches, inks, found.path)
    const pictures = [lowest.strokes, middle.strokes, strokesOf(stretches, inks, found.path, 'c')]
    const body = pictures.map((strokes, i) => (strokes === '' ? '' : `<g filter="url(#${'abc'[i]}b)"${places[i]}>${strokes}</g>`)).join('')
    return framed(lines.filter((_, i) => pictures[i] !== '').join(''), body)
  }
  return undefined
}

// A picture as a drawing of at most `longest` characters. Between its steps it asks `goOn`, which may let others work first:
// when the answer is no, the drawing is not wanted any more.
export async function drawing(from: Points, longest: number, goOn: () => Promise<boolean> = async () => true): Promise<string | undefined> {
  const steps = draw(from, longest)
  let step = steps.next()
  while (!step.done) {
    if (!(await goOn())) return undefined
    step = steps.next()
  }
  return step.value
}

// Whether this version made the drawing. One that an older version stored is drawn once more.
export const isCurrent = (drawing: string | undefined): boolean => drawing !== undefined && drawing.includes('id="ab"')

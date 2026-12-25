// node tools/lite.mjs [game]...
//
// Makes hooks/lite/<game>.ts: the same game with light graphics, for computers without a fast graphics card.
// It plays at 30 frames a second, and what is painted once at the start is painted smaller, so that a slow card has it
// ready in time. Run this again after changing a game. Without names it makes all of them.
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HOOKS = process.env.HOOKS ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'hooks')
const GAMES = ['horizon', 'rain', 'orbit', 'slash', 'dunes', 'swarm', 'crystals', 'serpent', 'vortex', 'tower']

// The app gives a slow card 150 ms for the first frame. This leaves a little room.
const START = 142

// The app plays nothing below half sharpness, and in windows above 2560 by 1440 it asks for a little more.
const SHARP = 0.505

// What a game needs beside that.
//   swaps   exact replacements: before, after, and how often it is there
//   covers  how much of the window a draw fills: at half sharpness the borders of small shapes count for more
//   whole   tables that keep their size, because the game counts their texels
//   weight  tables that matter more than others: above 1 they stay larger
//   start   less than START, for a game whose frames get cheaper with smaller tables
const NEEDS = {
  horizon: {
    covers: { stars: 0.166, disc: 0.3, rocks: 0.308, sea: 0.54, paths: 0.175, things: 0.72, lights: 0.5, craft: 0.0975, jets: 0.116, hud: 0.046 },
  },
  rain: {
    covers: { sky: 0.48, street: 0.36, ground: 0.58, cars: 0.6, traces: 0.6, car: 0.0705, lights: 0.41, hud: 0.0475 },
    swaps: [
      // The town, the cars and your car are painted at half to a third of their size: they are read as finely as they are painted.
      ['max(log(1140 / res.y) * 1.4427, 0)', 'max(log(580 / res.y) * 1.4427, 0)', 1],
      ['(i < 11.5 ? 26 : 170 / f.y)', '(i < 11.5 ? 26 : 62 / f.y)', 1],
      ['clamp(-grain * 1.4 - 0.7, 0, 1.4)', 'clamp(-grain * 1.4 - 1.4, 0, 1)', 1],
      ['hero.sample(sheet(at0, k), 2.5)', 'hero.sample(sheet(at0, k), 1)', 1],
      ['hero.sample(sheet(at0, k + 12), 5)', 'hero.sample(sheet(at0, k + 12), 3.5)', 1],
    ],
  },
  orbit: {
    swaps: [
      // The unrolled faces of the worlds are smaller too.
      ['const WIDE = 576', 'const WIDE = 320', 1],
      ['const LESS = 424', 'const LESS = 236', 1],
      ['const TALL = 720', 'const TALL = 412', 1],
    ],
    covers: { stars: 0.243, worlds: 0.42, rings: 0.298, moons: 0.0095, lines: 0.175, lights: 0.043, craft: 0.0115, hud: 0.046 },
    whole: ['smeared', 'etched', 'air', 'grit'],
    start: 134,
  },
  slash: {
    covers: { jewels: 0.155, lights: 0.3, front: 0.29, hud: 0.046 },
    swaps: [
      // At half the sharpness the border around every shape counts twice as wide.
      // The smoke and the dark leaves are soft: next to a coarser picture they look the same with half the points.
      ['const fume = buffer({ scale: 0.2', 'const fume = buffer({ scale: 0.14', 1],
    ],
    start: 152,
    weight: { atlas: 6, close: 6, middle: 5, far: 0.3, cloth: 0.5 },
  },
  dunes: {
    covers: { horizon: 0.305, far: 0.328, life: 0.0702, land: 0.745, storm: 0.665, cloth: 0.213, hud: 0.07 },
    start: 100,
    swaps: [
      ['heaven = buffer({ scale: 0.5,', 'heaven = buffer({ scale: 0.4,', 1],
      ['gale = buffer({ scale: 0.44,', 'gale = buffer({ scale: 0.26,', 1],
    ],
  },
  swarm: {
    // At half the sharpness every border counts twice as wide.
    covers: { birds: 0.79, lights: 0.56, foes: 0.352, cubes: 0.0855, craft: 0.0265, hud: 0.046 },
    swaps: [
      // The pictures that are painted once are smaller here, so their rays need fewer steps. That leaves time for larger pictures.
      ['i < 48; i++', 'i < 28; i++', 3],
      ['i < 36; i++', 'i < 24; i++', 1],
      ['i < 22; i++', 'i < 13; i++', 1],
      ['i < 10; i++', 'i < 8; i++', 1],
      // The rings of the giant: four looks for each point, spread over a point of the smaller picture.
      ['- 0.5) / 2048)', '- 0.5) / 960)', 1],
      ['- 0.5) / 1408)', '- 0.5) / 660)', 1],
    ],
    start: 140,
  },
  crystals: {
    covers: { air: 0.08, wall: 0.605, splinters: 0.13, threads: 0.172, orbs: 0.062, bar: 0.05, hud: 0.054 },
    swaps: [
      // Half as sharp, every border counts twice as much, so the light edition needs a little more room.
      // Light this soft can be painted smaller still.
      ['const halos = buffer({ scale: 0.25', 'const halos = buffer({ scale: 0.125', 1],
    ],
    whole: [],
    // A block is far smaller in the window than in its picture, the nave is not.
    weight: { gem: 0.25 },
    start: 142,
  },
  serpent: {
    covers: { life: 0.7, prey: 0.85, dragon: 0.5, head: 0.0468, front: 0.36, hud: 0.053 },
    swaps: [
      // Places in the tables that became smaller.
      ['/ 0.7333 * 704 - 0.5', '/ 0.7333 * idol.size.x - 0.5', 1],
      ['p.uv.y * 960 - 0.5', 'p.uv.y * idol.size.y - 0.5', 1],
      ['0, 703)', '0, idol.size.x - 1)', 1],
      ['0, 959)', '0, idol.size.y - 1)', 1],
      ['hall.at(p.cell)', 'hall.sample(p.uv)', 1],
      // At 30 frames a second a swing of the light is seen later, so the guard against flashing acts earlier.
      ['smoothstep(5.5, 7, count', 'smoothstep(4.5, 6, count', 1],
    ],
    // The rays that look for the head count the texels of this one.
    whole: ['bones'],
  },
  vortex: {
    covers: { sky: 0.32, sea: 0.32, tube: 1.17, walls: 0.62, craft: 0.0305, lights: 0.084, hud: 0.0465 },
  },
  tower: {
    // The picture has half as many points each way: the rims of what is drawn are wider.
    covers: { things: 0.215, tops: 0.208, walls: 0.305, piece: 0.056, bits: 0.232, front: 0.384, hud: 0.046 },
    swaps: [
      // The tiles of the walls, 68 by 102, become 26 by 39. Those of the shape of the stone are twice that.
      ['const form = buffer({ size: [1088, 816]', 'const form = buffer({ size: [416, 312]', 1],
      ['const lit = buffer({ size: [1088, 408]', 'const lit = buffer({ size: [416, 156]', 1],
      ['const paint = buffer({ size: [1088, 408]', 'const paint = buffer({ size: [416, 156]', 1],
      ['p.pixel.x / 136', 'p.pixel.x / 52', 1],
      ['p.pixel.y / 204', 'p.pixel.y / 78', 1],
      ['floor(cell.x / 68), floor(cell.y / 102)', 'floor(cell.x / 26), floor(cell.y / 39)', 1],
      ['mod(cell.x, 68) * 2', 'mod(cell.x, 26) * 2', 1],
      ['mod(cell.y, 102) * 2', 'mod(cell.y, 39) * 2', 1],
      ['* 136 + spot.x', '* 52 + spot.x', 1],
      ['* 204 + spot.y', '* 78 + spot.y', 1],
      ['(spot.x + 0.5) / 68 - 1', '(spot.x + 0.5) / 26 - 1', 1],
      ['(spot.y + 0.5) / 408', '(spot.y + 0.5) / 156', 1],
      ['floor(p.cell.x / 272) + 4 * floor(p.cell.y / 204)', 'floor(p.cell.x / 104) + 4 * floor(p.cell.y / 78)', 2],
      ['mod(floor(p.cell.y / 102), 2)', 'mod(floor(p.cell.y / 39), 2)', 2],
      ['mod(floor(p.cell.x / 68), 4)', 'mod(floor(p.cell.x / 26), 4)', 1],
      ['log(204 / k)', 'log(78 / k)', 2],
      // The far towns: four pictures of 320 and four of 160 become 96 and 48.
      ['const mould = buffer({ size: [1600, 320]', 'const mould = buffer({ size: [480, 96]', 1],
      ['const farLight = buffer({ size: [1600, 320]', 'const farLight = buffer({ size: [480, 96]', 1],
      ['const farPaint = buffer({ size: [1600, 320]', 'const farPaint = buffer({ size: [480, 96]', 1],
      ['at.x > 1280 ? 1 : 0', 'at.x > 384 ? 1 : 0', 1],
      ['(at.x - 1280) / 160 : at.x / 320', '(at.x - 384) / 48 : at.x / 96', 1],
      ['at.y / 160 : at.y / 320', 'at.y / 48 : at.y / 96', 1],
      ['log(320 * s.a.w / res.y)', 'log(96 * s.a.w / res.y)', 1],
      // The roofs: 320 becomes 112.
      ['const roofs = buffer({ size: [1280, 640]', 'const roofs = buffer({ size: [448, 224]', 1],
      ['floor(p.pixel.x / 320)', 'floor(p.pixel.x / 112)', 1],
      ['(p.pixel.x - kind * 320) / 320', '(p.pixel.x - kind * 112) / 112', 1],
      ['mod(p.pixel.y, 320) / 320', 'mod(p.pixel.y, 112) / 112', 1],
      ['p.pixel.y < 320)', 'p.pixel.y < 112)', 1],
      // The clouds, the letters and the sky are half as wide. A point of cloud is looked at once, not four times.
      ['const heaps = buffer({ size: [1024, 288]', 'const heaps = buffer({ size: [512, 144]', 1],
      ['let q = 0; q < 4;', 'let q = 0; q < 1;', 1],
      ['heapAt((p.cell.x + 0.25 + 0.5 * mod(q, 2)) / 1024, (p.cell.y + 0.25 + 0.5 * floor(q / 2)) / 288) * 0.25)', 'heapAt((p.cell.x + 0.5) / 512, (p.cell.y + 0.5) / 144))', 1],
      ['const font = buffer({ size: [640, 352]', 'const font = buffer({ size: [320, 176]', 1],
      ['p.pixel.y > 96)', 'p.pixel.y > 48)', 1],
      ['(p.pixel.x - 128) / 120, (p.pixel.y - 224) / 120', '(p.pixel.x - 64) / 60, (p.pixel.y - 112) / 60', 1],
      ['p.pixel.y / 96 - 0.5', 'p.pixel.y / 48 - 0.5', 1],
      ['const heaven = buffer({ size: [2048, 1072]', 'const heaven = buffer({ size: [1024, 536]', 1],
      [
        'p.pixel.y < 512 ? planet(p.pixel.x, p.pixel.y) : vec4(galaxy(p.pixel.x, p.pixel.y - 48), 1)',
        'p.pixel.y < 256 ? planet(p.pixel.x * 2, p.pixel.y * 2) : vec4(galaxy(p.pixel.x * 2, p.pixel.y * 2 - 48), 1)',
        1,
      ],
    ],
    whole: ['form', 'lit', 'paint', 'dice', 'mould', 'farLight', 'farPaint', 'roofs', 'heaps', 'font', 'heaven'],
  },
}

const MODULE = `import type { Register } from 'claude-code'
export const register: Register = on => {
  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if (e.surface !== 'desktop') return next(e)
    const { Shader, Svg } = $.ui.resolve(e)
    return <Shader module="./game.ts"><Svg source={'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"/>'} alt="A game" /></Shader>
  })
}
`

// What Claude Code says of a game: whether it runs on any graphics card, and what each part costs.
const judge = (text, game) => {
  const folder = mkdtempSync(join(tmpdir(), 'chat-arcade-'))
  mkdirSync(join(folder, '.claude-plugin'))
  mkdirSync(join(folder, 'hooks'))
  writeFileSync(join(folder, '.claude-plugin', 'plugin.json'), '{ "name": "one-game", "version": "0.1.0", "description": "One game" }')
  writeFileSync(join(folder, 'hooks', 'hooks.json'), '{ "modules": ["./register.tsx"] }')
  writeFileSync(join(folder, 'hooks', 'register.tsx'), MODULE)
  writeFileSync(join(folder, 'hooks', 'game.ts'), text)
  const claude = process.env.CLAUDE_CODE_EXECPATH
  const { stdout } = claude
    ? spawnSync(claude, ['plugin', 'validate', '--json', folder], { encoding: 'utf8' })
    : spawnSync(`claude plugin validate --json "${folder}"`, { encoding: 'utf8', shell: true })
  rmSync(folder, { recursive: true, force: true })
  if (!stdout?.includes('{')) {
    console.error('The claude command is missing. Install the Claude Code command line, or ask Claude to run this in a session.')
    process.exit(1)
  }
  const find = value => {
    if (value === null || typeof value !== 'object') return undefined
    if (!Array.isArray(value) && 'verdict' in value && 'cost' in value) return value
    for (const part of Object.values(value)) {
      const found = find(part)
      if (found) return found
    }
    return undefined
  }
  const found = find(JSON.parse(stdout.slice(stdout.indexOf('{'))))
  if (!found?.cost) throw new Error(`${game}: Claude Code refuses it (lines counted without the comment lines): ${JSON.stringify(found?.refusal)}`)
  return found
}

// The tables that are painted once: their names, and their options in the text.
const tablesOf = text =>
  [...text.matchAll(/const (\w+)(?:: Buffer)? = buffer\(\{([^}]*)\}/dg)]
    .filter(found => found[2].includes('once: true'))
    .map(found => ({ name: found[1], options: found[2], from: found.indices[2][0], to: found.indices[2][1] }))

const eighth = n => Math.max(8, Math.round(n / 8) * 8)

// The game with each table this many times its size. A table as sharp as the picture counts as half a texel a point,
// about what a slow card draws.
const resize = (text, size) => {
  const tiles = {}
  for (const { name, options, from, to } of tablesOf(text).reverse()) {
    const by = size[name] ?? 1
    const tile = /size: \[([A-Z]+) \* 2, \1 \* 2\]/.exec(options)
    if (tile) {
      tiles[tile[1]] = Math.min(tiles[tile[1]] ?? 1, by)
      continue
    }
    if (by >= 1) continue
    const changed = /size: \[/.test(options)
      ? options.replace(/size: \[(\d+), (\d+)\]/, (_, wide, high) => `size: [${eighth(wide * by)}, ${eighth(high * by)}]`)
      : /scale: /.test(options)
        ? options.replace(/scale: ([\d.]+)/, (_, scale) => `scale: ${+(scale * by).toFixed(3)}`)
        : `${options.trimEnd()}, scale: ${+(by * 0.5).toFixed(3)} `
    text = text.slice(0, from) + changed + text.slice(to)
  }
  for (const [name, by] of Object.entries(tiles)) text = text.replace(new RegExp(`const ${name} = (\\d+)`), (_, n) => `const ${name} = ${eighth(n * by)}`)
  return text
}

const sum = list => list.reduce((all, n) => all + n, 0)

const lighten = game => {
  const { swaps = [], covers = {}, whole = [], weight = {}, start = START } = NEEDS[game] ?? {}
  // The notes stay in the full game: Claude Code takes no file above 131,072 bytes, and some are close to it.
  let text = readFileSync(join(HOOKS, `${game}.ts`), 'utf8').replace(/^[ \t]*\/\/.*\r?\n/gm, '').replace(/fps: 60/, 'fps: 30')
  for (const [before, after, times] of swaps) {
    const there = text.split(before).length - 1
    if (there !== times) throw new Error(`${game}: "${before}" is there ${there} times, not ${times}. Change it in NEEDS too.`)
    text = text.replaceAll(before, after)
  }
  for (const [name, cover] of Object.entries(covers)) {
    const declared = new RegExp(`(const ${name} = shapes\\(\\{[^}]*? cover: )[\\d.]+`)
    if (!declared.test(text)) throw new Error(`${game}: no draw is named ${name}. Change it in NEEDS too.`)
    text = text.replace(declared, (_, start) => start + cover)
  }
  const names = new Set(tablesOf(text).map(table => table.name).filter(name => !whole.includes(name)))
  const passes = judge(text, game).cost.passes
  const cost = Object.fromEntries(passes.filter(pass => names.has(pass.name)).map(pass => [pass.name, Math.max(pass.startMs.weak, 1e-6)]))
  let room = start - sum(passes.filter(pass => !names.has(pass.name)).map(pass => pass.startMs.weak))
  for (let turn = 0; ; turn++) {
    // Dear tables shrink more than cheap ones. Those that fit whole leave the rest of their share to the others.
    const size = {}
    let open = Object.keys(cost)
    let left = room
    while (open.length > 0) {
      const share = left / sum(open.map(name => Math.sqrt(cost[name] * (weight[name] ?? 1))))
      for (const name of open) size[name] = Math.sqrt(share * Math.sqrt((weight[name] ?? 1) / cost[name]))
      const fits = open.filter(name => size[name] >= 1)
      if (fits.length === 0) break
      left -= sum(fits.map(name => cost[name]))
      open = open.filter(name => !fits.includes(name))
    }
    const light = resize(text, size)
    const { verdict, cost: price } = judge(light, game)
    const first = sum(price.passes.map(pass => pass.startMs.weak))
    if (first > 150 && turn < 4) {
      room *= START / first
      continue
    }
    mkdirSync(join(HOOKS, 'lite'), { recursive: true })
    writeFileSync(join(HOOKS, 'lite', `${game}.ts`), `// Light graphics, made from ../${game}.ts by tools/lite.mjs. Change that file, not this one.\n${light}`)
    const smaller = Object.entries(size).filter(([, by]) => by < 1).map(([name, by]) => `${name} ${by.toFixed(2)}`).join(' ')
    const isFine = verdict === 'any' && price.sharpness.weak >= SHARP
    console.log(`${game}: ${isFine ? 'runs on any graphics card' : 'NEEDS A FAST CARD'}, sharpness ${price.sharpness.weak.toFixed(3)}, first frame ${first.toFixed(0)} ms${smaller && `; ${smaller}`}`)
    return isFine
  }
}


const asked = process.argv.slice(2)
const unknown = asked.filter(game => !GAMES.includes(game))
if (unknown.length > 0) {
  console.error(`No such game: ${unknown.join(', ')}. There are ${GAMES.join(', ')}.`)
  process.exit(1)
}
const isFine = (asked.length > 0 ? asked : GAMES).map(lighten).every(Boolean)
process.exit(isFine ? 0 : 1)

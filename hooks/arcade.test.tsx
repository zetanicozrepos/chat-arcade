import type { On, ThemeSetArgs } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { calm, frosted, readColor } from './background'
import { drawing } from './drawing'
import { soundOf } from './sound'

const GAMES = ['horizon', 'rain', 'orbit', 'slash', 'dunes', 'swarm', 'crystals', 'serpent', 'vortex', 'tower']

const backdrop = {
  plugin: 'chat-arcade',
  surface: 'desktop',
  component: 'Backdrop',
  props: { scene: 'arcade', plugin: 'chat-arcade', glass: false },
} as const

const bar = {
  plugin: 'chat-arcade',
  surface: 'desktop',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 100, scroll: { offset: 0, bodyRows: 10 }, view: {} } as never,
} as const

const moduleOf = (shader: unknown) => String((shader as { props: { module: string } }).props.module)

// Stands in for the parts of the engine the mod writes to, and keeps what it wrote.
const world = (on: On) => {
  const memory = new Map<string, unknown>()
  const looks: ThemeSetArgs[] = []
  // isBare: a computer whose desktop picture can't be read, such as a Mac.
  const now = { id: 'a', isBare: false }
  on('session.id', () => ({ value: now.id }) as never)
  on('store.get', (_, e) => ({ value: memory.get(e.key) }) as never)
  on('store.set', (_, e) => {
    memory.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } } as never
  })
  on('store.delete', (_, e) => {
    memory.delete(e.key)
    return { value: { isDeleted: true, version: 0 } } as never
  })
  on('theme.set', (_, e) => {
    looks.push(e as unknown as ThemeSetArgs)
    return { value: undefined } as never
  })
  on('tool.register', (_, e) => ({ value: { tool: `mcp__chat-arcade__${e.name}` } }) as never)
  // Blue, green, red and a spare byte for each dot, as Windows answers.
  on('process.run', (_, e) => ({ value: { exitCode: JSON.stringify(e).includes('gone.jpg') || now.isBare ? 1 : 0, stdout: 'wLCgAMCwoADAsKAA'.repeat(JSON.stringify(e).includes('480') ? 48000 : 1000 / 3) + (JSON.stringify(e).includes('480') ? '' : 'wLCgAA=='), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }) as never)
  // The still pictures the mod ships: here each one only says which game it is.
  on('fs.read', (_, e) => ({ value: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><g id="${/stills.(\w+)\.svg$/.exec(e.path)?.[1]}"/></svg>` }) as never)
  on('command.register', () => ({ value: undefined }) as never)
  on('session.start', () => ({ cwd: 'C:/test' }) as never)
  return { memory, looks, now }
}

test('the arrows go round all ten games, both ways', async ($, on) => {
  const { memory } = world(on)
  await $.session.start({ source: 'startup', cwd: 'C:/test' } as never)
  const row = await $.ui.mount(bar)
  const view = await $.ui.mount(backdrop)
  const seen: string[] = []
  for (let i = 0; i < GAMES.length; i++) {
    seen.push(moduleOf(await view.find({ type: 'Shader' })))
    expect(await view.find({ type: 'Svg' })).toBeDefined()
    await row.press({ key: 'next' })
  }
  expect(seen).toEqual(GAMES.map(g => `hooks/${g}.ts`))
  expect(moduleOf(await view.find({ type: 'Shader' }))).toBe('hooks/horizon.ts')
  await row.press({ key: 'back' })
  expect(moduleOf(await view.find({ type: 'Shader' }))).toBe('hooks/tower.ts')
  expect(memory.get('game:a')).toBe(9)
  await row.unmount()
  await view.unmount()
})

test('each session has its own game and finds it again', async ($, on) => {
  const { now } = world(on)
  const open = async (id: string) => {
    now.id = id
    await $.session.start({ source: 'startup', cwd: 'C:/test' } as never)
    const view = await $.ui.mount(backdrop)
    const name = moduleOf(await view.find({ type: 'Shader' }))
    await view.unmount()
    return name
  }
  expect(await open('a')).toBe('hooks/horizon.ts')
  expect(await open('b')).toBe('hooks/rain.ts')
  expect(await open('a')).toBe('hooks/horizon.ts')
  expect(await open('b')).toBe('hooks/rain.ts')
})

test('the settings change music, effects and panels, and are kept', async ($, on) => {
  const { memory, looks } = world(on)
  await $.session.start({ source: 'startup', cwd: 'C:/test' } as never)
  expect(looks.at(-1)!.sound?.ambience).toBeDefined()
  expect(looks.at(-1)!.sound?.cues?.click).toBeDefined()
  const row = await $.ui.mount(bar)
  await row.press({ key: 'settings' })
  for (let i = 0; i < 6; i++) await row.press({ key: 'music-less' })
  expect(looks.at(-1)!.sound?.ambience).toBe(undefined)
  expect(looks.at(-1)!.sound?.cues?.done).toBeDefined()
  for (let i = 0; i < 6; i++) await row.press({ key: 'effects-less' })
  expect(looks.at(-1)!.sound).toBe(undefined)
  for (let i = 0; i < 9; i++) await row.press({ key: 'music-more' })
  expect((memory.get('settings') as { music: number }).music).toBe(5)
  expect((memory.get('settings') as { effects: number }).effects).toBe(0)
  await row.press({ key: 'lang' })
  expect((memory.get('settings') as { lang: string }).lang).toBe('it')
  await row.unmount()
})

test('pause shows the still picture, resume brings the game back', async ($, on) => {
  world(on)
  await $.session.start({ source: 'startup', cwd: 'C:/test' } as never)
  const row = await $.ui.mount(bar)
  const view = await $.ui.mount(backdrop)
  await row.press({ key: 'settings' })
  await row.press({ key: 'pause' })
  expect(await view.find({ type: 'Shader' })).toBe(undefined)
  // Each game stands still in its own picture.
  for (const game of GAMES) {
    await $.command.run({ command: 'arcade', args: game } as never)
    await row.press({ key: 'pause' })
    const still = (await view.find({ type: 'Svg' })) as unknown as { props: { source: string; alt: string } }
    expect(still.props.source.includes(`id="${game}"`)).toBe(true)
    expect(still.props.alt.toLowerCase().startsWith(game)).toBe(true)
  }
  await row.press({ key: 'pause' })
  expect(await view.find({ type: 'Shader' })).toBeDefined()
  await row.unmount()
  await view.unmount()
})

test('every sound stays in the ranges the app takes', async () => {
  const within = (n: number | undefined, low: number, high: number) => n === undefined || (n >= low && n <= high)
  for (const game of GAMES) {
    for (const volume of [1, 5]) {
      const sound = soundOf(game, volume, volume)!
      const sets = [sound.ambience!, ...Object.values(sound.cues!)]
      expect(sets.length).toBe(8)
      for (const set of sets) {
        expect(set.layers.length > 0 && set.layers.length <= 8).toBe(true)
        expect(within(set.reverb, 0, 1)).toBe(true)
        for (const layer of set.layers) {
          expect(within(layer.gain, 0, 1)).toBe(true)
          expect(within(layer.pan, -1, 1)).toBe(true)
          expect(within(layer.filter?.hz, 20, 10000)).toBe(true)
          expect(within(layer.filter?.to, 20, 10000)).toBe(true)
          expect(within(layer.tremolo?.hz, 0.05, 30)).toBe(true)
          if ('scatter' in layer) expect(within(layer.scatter, 0.02, 10)).toBe(true)
          if ('release' in layer) expect(within(layer.release, 0.01, 4)).toBe(true)
          if ('attack' in layer) expect(within(layer.attack, 0.002, 2)).toBe(true)
          if ('notes' in layer) expect(layer.notes.length > 0 && layer.notes.length <= 16).toBe(true)
        }
      }
    }
  }
  expect(soundOf('rain', 0, 0)).toBe(undefined)
})

test('a calm background replaces the games, is kept, and new sessions start with it', async ($, on) => {
  const { memory, looks, now } = world(on)
  await $.session.start({ source: 'startup', cwd: 'C:/test' } as never)
  const row = await $.ui.mount(bar)
  const view = await $.ui.mount(backdrop)
  await row.press({ key: 'settings' })
  await row.press({ key: 'mode' })
  expect(await view.find({ type: 'Shader' })).toBe(undefined)
  const seen = new Set<string>()
  for (let i = 0; i < 8; i++) {
    seen.add(String(((await view.find({ type: 'Svg' })) as unknown as { props: { source: string } }).props.source))
    await row.press({ key: 'next' })
  }
  // The photo has no path yet, so it shows the aurora.
  expect(seen.size).toBe(7)
  expect(memory.get('background:a')).toBe('glass')
  expect(looks.at(-1)!.sound?.ambience).toBe(undefined)
  expect(looks.at(-1)!.sound?.cues?.done).toBeDefined()
  await row.unmount()
  await view.unmount()
  now.id = 'b'
  await $.session.start({ source: 'startup', cwd: 'C:/test' } as never)
  const second = await $.ui.mount(backdrop)
  expect(await second.find({ type: 'Shader' })).toBe(undefined)
  await second.unmount()
})

test('settings saved by the first version still open on the games', async ($, on) => {
  const { memory } = world(on)
  memory.set('settings', { music: 2, effects: 2, glass: 1, lang: 'it' })
  await $.session.start({ source: 'startup', cwd: 'C:/test' } as never)
  const view = await $.ui.mount(backdrop)
  expect(await view.find({ type: 'Shader' })).toBeDefined()
  await view.unmount()
})

test('colors are read and kept dark enough for white words', async () => {
  expect(readColor('#ABC')).toBe('#aabbcc')
  expect(readColor('red')).toBe(undefined)
  expect(calm('#05070f')).toBe('#05070f')
  expect(calm('#ffffff') < '#707070').toBe(true)
  expect(frosted({ rgb: new Uint8Array(3), wide: 1, tall: 1 })).toBe(undefined)
  expect(frosted({ rgb: new Uint8Array(3000).fill(255), wide: 40, tall: 25 })!.length < 100_000).toBe(true)
})

test('Claude can set a picture, a color, a game and the panels', async ($, on) => {
  const { looks } = world(on)
  await $.session.start({ source: 'startup', cwd: 'C:/test' } as never)
  const view = await $.ui.mount(backdrop)
  const source = async () => String(((await view.find({ type: 'Svg' })) as unknown as { props: { source: string } } | undefined)?.props.source)
  const set = (input: object) => $.tool.call({ tool: 'mcp__chat-arcade__set_background', ...input } as never) as Promise<unknown>
  await set({ picture: 'C:/pictures/sea.jpg' })
  expect((await source()).includes('stroke="#a0b0c0"')).toBe(true)
  const missing = await set({ picture: 'C:/pictures/gone.jpg' }).catch(error => ({ deny: String(error) }))
  expect(JSON.stringify(missing).includes('read')).toBe(true)
  await set({ color: '#0a1020' })
  expect((await source()).includes('#0a1020')).toBe(true)
  await set({ panels: 0 })
  expect((looks.at(-1)!.style!.AssistantMessage as { backgroundColor: string }).backgroundColor).toBe('#03050c75')
  await set({ game: 'dunes' })
  expect(await view.find({ type: 'Shader' })).toBeDefined()
  await view.unmount()
})

test('a busy picture still fits what the app takes', async () => {
  const [wide, tall] = [480, 300]
  const busy = new Uint8Array(wide * tall * 3)
  const waves = new Uint8Array(wide * tall * 3)
  let seed = 7
  for (let i = 0; i < busy.length; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648
    busy[i] = (seed >> 12) & 255
    waves[i] = 128 + 90 * Math.sin((i % (wide * 3)) / 40) * Math.cos(i / (wide * 3) / 9)
  }
  const [one, two] = [busy, waves].map(rgb => drawing({ rgb, wide, tall }, 118_000))
  expect(one === undefined || one.length <= 118_000).toBe(true)
  expect(two!.length <= 118_000).toBe(true)
  expect(two!.includes('NaN') || two!.includes('undefined')).toBe(false)
})

test('two open sessions do not undo each other\'s settings', async ($, on) => {
  const { memory } = world(on)
  await $.session.start({ source: 'startup', cwd: 'C:/test' } as never)
  const kept = () => memory.get('settings') as Record<string, unknown>
  await $.command.run({ command: 'arcade', args: 'music 4' } as never)
  // Another session turns the effects off and picks Italian.
  memory.set('settings', { ...kept(), effects: 0, lang: 'it' })
  await $.command.run({ command: 'arcade', args: 'music 2' } as never)
  expect(kept().music).toBe(2)
  expect(kept().effects).toBe(0)
  expect(kept().lang).toBe('it')
})

test('commands say what is wrong instead of pretending', async ($, on) => {
  const { memory, now } = world(on)
  await $.session.start({ source: 'startup', cwd: 'C:/test' } as never)
  const say = async (args: string) => String(((await $.command.run({ command: 'arcade', args } as never)) as { text?: string }).text)
  expect((await say('lang french')).includes('/arcade lang en')).toBe(true)
  expect((await say('background photo')).includes('/arcade photo')).toBe(true)
  expect(memory.get('background:a')).toBe(undefined)
  expect((await say('music loud')).includes('0 to 5')).toBe(true)
  expect((await say('nonsense')).includes('horizon')).toBe(true)
  await say('background night')
  expect((await say('pause')).includes('No game')).toBe(true)
  now.isBare = true
  expect((await say('background glass')).includes('desktop picture')).toBe(true)
  expect((await say('photo C:/pictures/gone.jpg')).includes('path')).toBe(true)
  expect((await say('background games')).includes('games')).toBe(true)
})

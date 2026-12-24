import type { On, ThemeSetArgs } from 'claude-code'
import { expect, test } from 'claude-code/testing'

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
  const now = { id: 'a' }
  on('session.id', () => ({ value: now.id }) as never)
  on('store.get', (_, e) => ({ value: memory.get(e.key) }) as never)
  on('store.set', (_, e) => {
    memory.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } } as never
  })
  on('theme.set', (_, e) => {
    looks.push(e as unknown as ThemeSetArgs)
    return { value: undefined } as never
  })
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
  expect(await view.find({ type: 'Svg' })).toBeDefined()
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

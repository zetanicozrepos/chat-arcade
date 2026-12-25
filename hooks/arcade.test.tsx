import type { On, ThemeSetArgs } from 'claude-code'
import { type Engine, expect, test } from 'claude-code/testing'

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

// Stands in for the parts of the engine the mod reaches, and keeps what it did.
const world = (on: On) => {
  const memory = new Map<string, unknown>()
  const versions = new Map<string, number>()
  const looks: ThemeSetArgs[] = []
  // Lines the mod wrote in the chat, where the person reads them.
  const lines: string[] = []
  // The programs it started: only a picture needs one.
  const runs: string[] = []
  // Its calls to the store and to its own pictures, by name.
  const calls: string[] = []
  // What the menu says about /arcade.
  const abouts: string[] = []
  const now = {
    id: 'a',
    surfaces: ['desktop'],
    // A computer whose desktop picture can't be read, such as a Mac.
    isBare: false,
    // Another session is writing to the store.
    isLocked: false,
    // The store answers nothing at all.
    isBroken: false,
    // The person has an /arcade of their own.
    isTaken: false,
    // Something another session does right before a write arrives.
    before: (_key: string) => {},
    stills: GAMES,
    // Holds back a picture until it is let go.
    wait: undefined as Promise<void> | undefined,
    // Holds back one call, or turns away one write.
    holds: (_call: string): Promise<void> | undefined => undefined,
    refuses: (_key: string): boolean => false,
    // Engines before 2.1.355 don't tell versions apart.
    knowsVersions: false,
  }
  on('session.id', () => ({ value: now.id }) as never)
  on('session.surfaces', () => ({ value: now.surfaces }) as never)
  on('session.attach', (_, e) => ({ clientId: e.clientId }) as never)
  on('classic.SessionStart', () => ({}) as never)
  on('clock.sleep', () => ({ value: undefined }) as never)
  on('store.get', async (_, e) => {
    calls.push(`store.get ${e.key}`)
    await now.holds(`store.get ${e.key}`)
    now.knowsVersions ||= e.isVersioned === true
    if (now.isBroken) return { deny: 'store file is malformed' } as never
    const value = memory.get(e.key)
    return { value, ...(e.isVersioned ? { version: versions.get(e.key) ?? 0 } : {}) } as never
  })
  on('store.set', async (_, e) => {
    calls.push(`store.set ${e.key}`)
    await now.holds(`store.set ${e.key}`)
    now.before(e.key)
    if (now.isLocked || now.isBroken || now.refuses(e.key)) return { deny: 'Lock file is already being held' } as never
    const version = versions.get(e.key) ?? 0
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } } as never
    memory.set(e.key, JSON.parse(JSON.stringify(e.value)))
    versions.set(e.key, version + 1)
    return { value: { isSet: true, version: version + 1 } } as never
  })
  on('store.keys', () => (now.isBroken ? { deny: 'store file is malformed' } : { value: [...memory.keys()] }) as never)
  on('store.delete', async (_, e) => {
    calls.push(`store.delete ${e.key}`)
    await now.holds(`store.delete ${e.key}`)
    if (now.isBroken) return { deny: 'store file is malformed' } as never
    memory.delete(e.key)
    return { value: { isDeleted: true, version: 0 } } as never
  })
  on('theme.set', (_, e) => {
    looks.push(e as unknown as ThemeSetArgs)
    return { value: undefined } as never
  })
  on('ui.log', (_, e) => {
    if (e.to !== 'debug') lines.push(e.text)
    return { value: undefined } as never
  })
  on('tool.register', (_, e) => ({ value: { tool: `mcp__chat-arcade__${e.name}` } }) as never)
  // Blue, green, red and a spare byte for each dot, as Windows answers.
  on('process.run', async (_, e) => {
    const asked = JSON.stringify(e)
    runs.push(asked)
    await now.holds(`process.run ${runs.length}`)
    await now.wait
    const isThere = !asked.includes('gone') && !now.isBare
    const dots = asked.includes('480') ? 480 * 300 : 40 * 25
    return { value: { exitCode: isThere ? 0 : 1, stdout: btoa('\xc0\xb0\xa0\0'.repeat(dots)), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
  })
  // The still pictures the mod ships: here each one only says which game it is.
  on('fs.read', async (_, e) => {
    const name = String(/stills.(\w+)\.svg$/.exec(e.path)?.[1])
    calls.push(`fs.read ${name}`)
    await now.holds(`fs.read ${name}`)
    if (!now.stills.includes(name)) return { deny: `ENOENT: no such file or directory, open '${e.path}'` } as never
    return { value: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><g id="${name}"/></svg>` } as never
  })
  on('command.register', (_, e) => {
    if (now.isTaken) return { deny: 'it is the user\'s /arcade' } as never
    abouts.push(e.description)
    return { value: { command: e.name } } as never
  })
  on('session.start', () => ({ cwd: 'C:/test' }) as never)
  return { memory, versions, looks, lines, runs, calls, abouts, now }
}

const start = ($: Engine) => $.session.start({ source: 'startup', cwd: 'C:/test' } as never)
const say = async ($: Engine, args: string) => String(((await $.command.run({ command: 'arcade', args } as never)) as { text?: string }).text)
const set = async ($: Engine, input: object) => JSON.stringify(await ($.tool.call({ tool: 'mcp__chat-arcade__set_background', ...input } as never) as Promise<unknown>).catch(error => ({ isError: true, why: String(error) })))

// What is behind the chat: the name of a game that runs, or the words for screen readers and the source of a drawing.
const behind = async ($: Engine) => {
  const view = await $.ui.mount(backdrop)
  const shader = await view.find({ type: 'Shader' })
  const still = (await view.find({ type: 'Svg' })) as unknown as { props: { source: string; alt: string } }
  await view.unmount()
  return shader ? { game: moduleOf(shader).replace(/^hooks.|\.ts$/g, ''), alt: '', source: '' } : { game: '', ...still.props }
}

// Every word of the bar, or undefined where the app would take the bar away.
const barWords = async ($: Engine) => {
  try {
    const row = await $.ui.mount(bar)
    const all = [...(await row.findAll({ type: 'Text' })), ...(await row.findAll({ type: 'Button' })), ...(await row.findAll({ type: 'Input' })), ...(await row.findAll({ type: 'Link' }))]
    await row.unmount()
    return JSON.stringify(all.map(part => [(part as { text?: string }).text, (part as { props: object }).props]))
  } catch {
    return undefined
  }
}

// Lets the mod work until something has happened. The bar waits for nothing, but a game waits for its picture.
const until = async ($: Engine, isDone: () => boolean) => {
  for (let i = 0; i < 500 && !isDone(); i++) await barWords($)
  expect(isDone()).toBe(true)
}

// A promise and the hand that lets it go.
const gate = () => {
  let open = () => {}
  const shut = new Promise<void>(done => (open = done))
  return { shut, open: () => open() }
}

const attach = ($: Engine) => $.session.attach({ surface: 'desktop', clientId: 'app' } as never)

test('the arrows go round all the games, both ways', async ($, on) => {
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
  expect(moduleOf(await view.find({ type: 'Shader' }))).toBe(`hooks/${GAMES.at(-1)}.ts`)
  expect(memory.get('game:a')).toBe(GAMES.length - 1)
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

test('pause stops the music too, resume starts it again', async ($, on) => {
  const { looks } = world(on)
  await start($)
  const music = () => (looks.at(-1) as { sound?: { ambience?: unknown; cues?: unknown } }).sound
  expect(music()?.ambience).toBeDefined()
  await say($, 'pause')
  expect([music()?.ambience === undefined, music()?.cues !== undefined]).toEqual([true, true])
  await say($, 'resume')
  expect(music()?.ambience).toBeDefined()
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
    expect(await view.find({ type: 'Shader' })).toBe(undefined)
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

test('a busy picture still fits what the app takes', { timeoutMs: 60_000 }, async () => {
  const [wide, tall] = [480, 300]
  const busy = new Uint8Array(wide * tall * 3)
  const waves = new Uint8Array(wide * tall * 3)
  let seed = 7
  for (let i = 0; i < busy.length; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648
    busy[i] = (seed >> 12) & 255
    waves[i] = 128 + 90 * Math.sin((i % (wide * 3)) / 40) * Math.cos(i / (wide * 3) / 9)
  }
  // Black and white by turns, as in a screenshot of pixel art, is the worst there is.
  const checks = busy.map((_, i) => ((Math.floor(i / 3) % wide) + Math.floor(i / (wide * 3))) % 2 ? 255 : 0)
  const [one, two] = [await drawing({ rgb: busy, wide, tall }, 118_000), await drawing({ rgb: waves, wide, tall }, 118_000)]
  expect(one!.length <= 118_000).toBe(true)
  expect(two!.length <= 118_000).toBe(true)
  expect((await drawing({ rgb: checks, wide, tall }, 118_000))!.length <= 118_000).toBe(true)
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
  const { now } = world(on)
  await start($)
  expect((await say($, 'lang french')).includes('/arcade lang en')).toBe(true)
  expect((await say($, 'background photo')).includes('/arcade photo')).toBe(true)
  expect((await behind($)).game).toBe('horizon')
  expect((await say($, 'music loud')).includes('0 to 5')).toBe(true)
  expect((await say($, 'color blue')).includes('#1b2a5e')).toBe(true)
  // An unknown word brings the games and the other words.
  const help = await say($, 'nonsense')
  expect(help.includes('horizon') && help.includes('photo') && help.includes('lang')).toBe(true)
  await say($, 'background night')
  expect((await say($, 'pause')).includes('No game')).toBe(true)
  expect((await say($, 'music 4')).includes('calm background')).toBe(true)
  now.isBare = true
  expect((await say($, 'background glass')).includes('desktop picture')).toBe(true)
  expect((await say($, 'photo C:/pictures/gone.jpg')).includes('path')).toBe(true)
  expect(await say($, 'background games')).toBe('Background: Games.')
  // White words need a dark color, so the answer names the one that is drawn.
  expect((await say($, 'color #ffffff')).includes('darker')).toBe(true)
  expect(await say($, 'settings')).toBe('The settings are above the message box.')
  expect(await say($, 'settings')).toBe('The settings are closed.')
})

test('the answers speak the language of the person', async ($, on) => {
  world(on)
  await start($)
  const asked = ['nonsense', 'settings', 'settings', 'pause', 'resume', 'music 3', 'music 0', 'music x', 'panels 2', 'photo', 'photo C:/pictures/sea.jpg', 'photo C:/pictures/gone.jpg', 'photo //far/sea.jpg', 'background', 'background night', 'pause', 'color x', 'color #0a1020', 'room x', 'room https://example.com', 'room', 'rain']
  const answers = async () => {
    const all: string[] = []
    for (const args of asked) all.push(await say($, args))
    return all
  }
  const english = await answers()
  expect(await say($, 'lang it')).toBe('Lingua: italiano.')
  const italian = await answers()
  asked.forEach((args, i) => expect([args, italian[i]]).not.toEqual([args, english[i]]))
  await say($, 'pause')
  expect((await behind($)).alt).toBe('Rain, fermo')
})

test('a picture that can not be read takes nothing away', async ($, on) => {
  const { memory, now, runs } = world(on)
  await start($)
  await say($, 'rain')
  await say($, 'photo C:/pictures/gone.jpg')
  expect((await behind($)).game).toBe('rain')
  await say($, 'photo C:/pictures/sea.jpg')
  const photo = (await behind($)).source
  expect(photo.includes('<use')).toBe(true)
  await say($, 'photo C:/pictures/gone.jpg')
  expect((await behind($)).source).toBe(photo)
  expect((memory.get('settings') as { picture: string }).picture).toBe('C:/pictures/sea.jpg')
  // The file is moved later: the drawing stays, and passing over it does not read it again.
  now.isBare = true
  runs.length = 0
  const row = await $.ui.mount(bar)
  await row.press({ key: 'back' })
  await row.press({ key: 'next' })
  await row.unmount()
  expect(runs.length).toBe(0)
  expect((await behind($)).source).toBe(photo)
  now.id = 'b'
  await start($)
  expect((await behind($)).source).toBe(photo)
})

test('a slow picture does not cover what was picked after it', async ($, on) => {
  const { now, runs } = world(on)
  await start($)
  let letGo = () => {}
  now.wait = new Promise(done => (letGo = done))
  const slow = set($, { picture: 'C:/pictures/sea.jpg' })
  await until($, () => runs.length > 0)
  await say($, 'background night')
  const night = (await behind($)).source
  letGo()
  expect((await slow).includes('something else')).toBe(true)
  expect((await behind($)).source).toBe(night)
})

test('an empty field forgets the picture', async ($, on) => {
  const { memory } = world(on)
  await start($)
  await say($, 'photo C:/pictures/sea.jpg')
  expect(memory.has('scene:photo')).toBe(true)
  const row = await $.ui.mount(bar)
  await row.input({ key: 'picture', text: '' } as never)
  await row.unmount()
  expect(memory.has('scene:photo')).toBe(false)
  expect((memory.get('settings') as { picture: string }).picture).toBe('')
  expect((await say($, 'background photo')).includes('/arcade photo')).toBe(true)
})

test('a picture on another computer is not opened', async ($, on) => {
  const { runs } = world(on)
  await start($)
  for (const path of ['\\\\far\\share\\sea.jpg', '//far/share/sea.jpg', '"\\\\far\\share\\sea.jpg"']) expect((await set($, { picture: path })).includes('another computer')).toBe(true)
  expect(runs.length).toBe(0)
})

test('nothing the person writes takes the bar away', async ($, on) => {
  const { memory } = world(on)
  await start($)
  for (const link of [`https://${'a'.repeat(2045)}`, 'https://', 'https://a b', 'http://example.com']) {
    expect((await say($, `room ${link}`)).includes('https://')).toBe(true)
    expect(await barWords($)).toBeDefined()
  }
  // What a path becomes when its backslashes are not doubled.
  await set($, { picture: 'C:\backup\foto.jpg' })
  expect(await barWords($)).toBeDefined()
  // What an older version may have stored.
  memory.set('settings', { ...(memory.get('settings') as object), background: 'photo', picture: 'C:\backup\foto.jpg', room: 'https://a b' })
  await start($)
  expect(await barWords($)).toBeDefined()
  await say($, 'color #112233')
  const row = await $.ui.mount(bar)
  await row.input({ key: 'color', text: 'blue' } as never)
  await row.unmount()
  expect((await barWords($))!.includes('Type a color like this')).toBe(true)
})

test('a session keeps its game when another one picks a background', async ($, on) => {
  const { now } = world(on)
  await start($)
  now.id = 'b'
  await start($)
  await say($, 'background ocean')
  now.id = 'a'
  await start($)
  expect((await behind($)).game).toBe('horizon')
})

test('after /clear the session still has its game and its background', async ($, on) => {
  const { now, memory } = world(on)
  await start($)
  await say($, 'tower')
  await say($, 'background night')
  now.id = 'after'
  await $.classic.SessionStart({ source: 'clear' } as never)
  expect([memory.get('game:after'), memory.get('background:after')]).toEqual([GAMES.indexOf('tower'), 'night'])
})

test('a store that is busy stops nothing', async ($, on) => {
  const { memory, now, looks, lines } = world(on)
  await start($)
  await say($, 'music 5')
  now.isLocked = true
  now.id = 'b'
  await start($)
  expect(await say($, 'tower')).toBe('Tower: click to drop the floor.')
  expect((await behind($)).game).toBe('tower')
  expect(looks.at(-1)!.sound?.ambience).toBeDefined()
  now.isLocked = false
  await say($, 'effects 1')
  expect((memory.get('settings') as { music: number }).music).toBe(5)
  expect(lines.length).toBe(0)
})

test('sessions opened at the same moment get different games', async ($, on) => {
  const { memory, versions, now } = world(on)
  await start($)
  // Another session takes the second game between the look at the line and the step on.
  let isFirst = true
  now.before = key => {
    if (key !== 'next' || !isFirst) return
    isFirst = false
    memory.set('next', 2)
    versions.set('next', versions.get('next')! + 1)
  }
  now.id = 'b'
  await start($)
  // An engine that knows no versions can't see the other session.
  expect([memory.get('game:a'), memory.get('game:b'), memory.get('next')]).toEqual(now.knowsVersions ? [0, 2, 3] : [0, 1, 2])
})

test('the choices of very old sessions make room for new ones', async ($, on) => {
  const { memory } = world(on)
  memory.set('settings', { music: 4 })
  for (let i = 0; i < 1003; i++) memory.set(`game:${i}`, 1).set(`background:${i}`, 'games')
  await start($)
  // The new session adds two: of 2008 the first eight go.
  expect([...memory.keys()].filter(key => key !== 'next').slice(0, 2)).toEqual(['settings', 'game:4'])
  expect([memory.size, memory.get('game:a')]).toEqual([2002, 0])
})

test('a terminal takes no game and reads no picture until the app is there', async ($, on) => {
  const { memory, now, runs } = world(on)
  memory.set('settings', { background: 'glass' })
  now.surfaces = []
  await start($)
  expect(runs.length).toBe(0)
  expect(memory.has('next') || memory.has('game:a') || memory.has('background:a')).toBe(false)
  now.surfaces = ['desktop']
  await $.session.attach({ surface: 'desktop', clientId: 'app' } as never)
  await until($, () => runs.length > 0)
  expect([memory.get('game:a'), memory.get('background:a'), memory.get('next')]).toEqual([0, 'glass', 1])
})

test('in a terminal the command says that nothing of this shows there', async ($, on) => {
  const { now } = world(on)
  now.surfaces = []
  await start($)
  expect(await say($, 'tower')).toBe('Tower: click to drop the floor. A terminal shows none of this: open the session in the Claude desktop app.')
  now.surfaces = ['desktop']
  expect(await say($, 'tower')).toBe('Tower: click to drop the floor.')
})

test('a game without a still picture shows the aurora and says nothing in the chat', async ($, on) => {
  const { now, lines } = world(on)
  now.stills = []
  await start($)
  await say($, 'swarm')
  await say($, 'pause')
  expect((await behind($)).alt).toBe('A slow aurora with discs of glass')
  expect(lines.length).toBe(0)
})

test('the games come back playing after a pause and a calm background', async ($, on) => {
  world(on)
  await start($)
  await say($, 'pause')
  await say($, 'background night')
  await say($, 'background games')
  expect((await behind($)).game).toBe('horizon')
})

test('the tool says done only for what was done', async ($, on) => {
  const { now } = world(on)
  await start($)
  expect((await set($, { picture: '   ' })).includes('isError')).toBe(true)
  expect((await set($, { background: 'photo' })).includes('path')).toBe(true)
  expect((await set($, { background: 'ocean', color: '', picture: '' })).includes('ocean')).toBe(true)
  expect((await set($, { color: 'blue' })).includes('#1b2a5e')).toBe(true)
  expect((await set($, { panels: 9 })).includes('5 of 5')).toBe(true)
  now.isBare = true
  const answer = await set($, { background: 'glass' })
  expect([answer.includes('The background is'), answer.includes('read here')]).toEqual([false, true])
})

test('nothing the store holds takes the bar away', async ($, on) => {
  const { memory } = world(on)
  memory.set('settings', { background: 'photo', picture: 'C:\backup\foto.jpg', room: `https://${'a'.repeat(2045)}` })
  await start($)
  expect((await barWords($))?.includes('your own picture')).toBe(true)
})

test('the path of a picture never becomes part of the command', async ($, on) => {
  const { runs } = world(on)
  await start($)
  await say($, `photo C:/it's a "sea"; $(calc) \`n.jpg`)
  const { argv, init } = JSON.parse(runs[0]!) as { argv: string[]; init: { env: Record<string, string> } }
  expect(init.env.ARCADE_PICTURE).toBe(`C:/it's a "sea"; $(calc) \`n.jpg`)
  expect(argv.join('\n').includes('calc')).toBe(false)
})

test('a photo is drawn again only when an old version drew it', async ($, on) => {
  const { memory, now, runs } = world(on)
  const old = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><defs><path id="a" d="M0 0h1"/></defs><use href="#a"/></svg>'
  memory.set('settings', { background: 'photo', picture: 'C:/pictures/sea.jpg' })
  memory.set('scene:photo', old)
  await start($)
  await until($, () => memory.get('scene:photo') !== old)
  const drawn = (await behind($)).source
  expect([runs.length, drawn === memory.get('scene:photo')]).toEqual([1, true])
  now.id = 'b'
  await start($)
  for (let i = 0; i < 20; i++) await behind($)
  expect([runs.length, (await behind($)).source === drawn]).toEqual([1, true])
})

test('the bar gives way to a survey and stays out of a terminal', async ($, on) => {
  world(on)
  await start($)
  const title = async (more: object) => {
    const row = await $.ui.mount({ ...bar, ...more } as never).catch(() => undefined)
    const button = await row?.find({ key: 'next' } as never).catch(() => undefined)
    await row?.unmount()
    return button !== undefined
  }
  expect([await title({}), await title({ props: { ...(bar.props as object), hasSurvey: true } }), await title({ surface: 'terminal' })]).toEqual([true, false, false])
})

test('the picture field of the bar takes a path', async ($, on) => {
  world(on)
  await start($)
  await say($, 'background photo').catch(() => '')
  const calm = await $.ui.mount(bar)
  await calm.press({ key: 'settings' })
  await calm.press({ key: 'mode' })
  await calm.press({ key: 'back' })
  await calm.input({ key: 'picture', text: 'C:/pictures/sea.jpg' } as never)
  await calm.unmount()
  expect((await behind($)).source.includes('<use')).toBe(true)
})

test('a new session shows the drawing in the store and reads no picture', async ($, on) => {
  const { memory, runs } = world(on)
  const drawn = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><defs><path id="a" d="M0 0h1"/><filter id="ab"/></defs><use href="#a"/></svg>'
  memory.set('settings', { background: 'photo', picture: 'C:/pictures/sea.jpg' })
  memory.set('scene:photo', drawn)
  await start($)
  for (let i = 0; i < 20; i++) await behind($)
  expect([runs.length, (await behind($)).source === drawn]).toEqual([0, true])
})

test('a store that is broken stops nothing', async ($, on) => {
  const { now, lines, looks } = world(on)
  now.isBroken = true
  await start($)
  expect(await say($, 'tower')).toBe('Tower: click to drop the floor.')
  expect((await behind($)).game).toBe('tower')
  expect(await say($, 'photo C:/pictures/sea.jpg')).toBe('Your picture is behind the chat.')
  expect(await say($, 'music 5')).toBe('Music: 5 / 5. The music plays with the games: a calm background has only the effects.')
  expect([looks.length > 0, lines.length]).toEqual([true, 0])
})

test('a change the store refused is not undone by the next one', async ($, on) => {
  const { memory, now } = world(on)
  await start($)
  await say($, 'effects 2')
  now.isLocked = true
  expect((await say($, 'music 5')).startsWith('Music: 5 / 5.')).toBe(true)
  now.isLocked = false
  await say($, 'effects 1')
  expect((memory.get('settings') as { music: number }).music).toBe(5)
})

test('a link is a button however it was written', async ($, on) => {
  world(on)
  await start($)
  const drawn: unknown[] = []
  for (const link of ['https://example.com/caffè', 'https://Example.com/Room', 'https://example.com:443/a']) {
    expect(await say($, `room ${link}`)).toBe('The game room button is above the message box.')
    const row = await $.ui.mount(bar)
    drawn.push(((await row.find({ type: 'Link' })) as { props: { href: string } } | undefined)?.props.href)
    await row.unmount()
  }
  expect(drawn).toEqual(['https://example.com/caff%C3%A8', 'https://example.com/Room', 'https://example.com/a'])
})

test('a path that means another computer is not opened, whichever way it is written', async ($, on) => {
  const { runs } = world(on)
  await start($)
  expect(await say($, 'photo \\??\\UNC\\far\\share\\sea.jpg')).toBe('That picture is on another computer. Copy it to this one first.')
  expect(runs.length).toBe(0)
})

test('a session keeps its game even if a background was picked while it opened', async ($, on) => {
  const { memory, calls, now } = world(on)
  now.surfaces = []
  await start($)
  now.surfaces = ['desktop']
  const slow = gate()
  now.holds = call => (call === 'store.set next' ? slow.shut : undefined)
  await attach($)
  await until($, () => calls.includes('store.set next'))
  await say($, 'background night')
  slow.open()
  now.holds = () => undefined
  await until($, () => memory.has('next'))
  for (let i = 0; i < 20; i++) await behind($)
  expect(memory.get('game:a')).toBe(0)
})

test('the tool does not say glass is there when a game was picked meanwhile', async ($, on) => {
  const { runs, now } = world(on)
  await start($)
  const slow = gate()
  now.wait = slow.shut
  const glass = set($, { background: 'glass' })
  await until($, () => runs.length > 0)
  await say($, 'rain')
  slow.open()
  const answer = await glass
  expect([(await behind($)).game, answer.includes('The background is glass')]).toEqual(['rain', false])
})

test('the command does not say glass is there when a game was picked meanwhile', async ($, on) => {
  const { runs, now } = world(on)
  await start($)
  const slow = gate()
  now.wait = slow.shut
  const glass = say($, 'background glass')
  await until($, () => runs.length > 0)
  await set($, { game: 'rain' })
  slow.open()
  const answer = await glass
  expect([(await behind($)).game, answer]).toEqual(['rain', 'Something else was picked in the meantime.'])
})

test('the first of two pictures is not answered with the line of the second', async ($, on) => {
  const { runs, now } = world(on)
  await start($)
  const slow = gate()
  now.wait = slow.shut
  const one = set($, { picture: 'C:/pictures/one.jpg' })
  await until($, () => runs.length > 0)
  const two = set($, { picture: 'C:/pictures/two.jpg' })
  await until($, () => runs.length > 1)
  slow.open()
  expect([(await one).includes('Drawing'), await two]).toEqual([false, '{"result":"The picture is behind the chat."}'])
})

test('the line in the bar changes language with the rest', async ($, on) => {
  const { now } = world(on)
  await start($)
  now.isBare = true
  await say($, 'background glass')
  expect((await barWords($))!.includes('Your desktop picture')).toBe(true)
  await say($, 'lang it')
  expect((await barWords($))!.includes('Your desktop picture')).toBe(false)
})

test('the menu says what /arcade does in the language of the person', async ($, on) => {
  const { abouts } = world(on)
  await start($)
  await say($, 'lang it')
  expect(abouts.at(-1)?.startsWith('Il gioco')).toBe(true)
})

test('the desktop picture shows even if a wrong path was tried while it was read', async ($, on) => {
  const { runs, now } = world(on)
  await start($)
  const slow = gate()
  now.holds = call => (call === 'process.run 1' ? slow.shut : undefined)
  const glass = say($, 'background glass')
  await until($, () => runs.length > 0)
  await say($, 'photo C:/gone.jpg')
  slow.open()
  await glass
  expect((await behind($)).source.includes('id="f"')).toBe(true)
})

test('a background picked right after a game is not taken away by the game', async ($, on) => {
  const { calls, now } = world(on)
  await start($)
  await say($, 'background ocean')
  const slow = gate()
  now.holds = call => (call === 'fs.read tower' ? slow.shut : undefined)
  const game = say($, 'tower')
  await until($, () => calls.includes('fs.read tower'))
  await say($, 'background night')
  slow.open()
  await game
  expect((await behind($)).game).toBe('')
})

test('a game is drawn with its own picture from the first moment, because a new one would start it over', async ($, on) => {
  const { calls, now } = world(on)
  await start($)
  await say($, 'background ocean')
  const slow = gate()
  now.holds = call => (call === 'fs.read tower' ? slow.shut : undefined)
  const game = say($, 'tower')
  await until($, () => calls.includes('fs.read tower'))
  let isDrawn = false
  const first = $.ui.mount(backdrop).then(view => ((isDrawn = true), view))
  for (let i = 0; i < 10; i++) await barWords($)
  expect(isDrawn).toBe(false)
  slow.open()
  const view = await first
  const still = (await view.find({ type: 'Svg' })) as unknown as { props: { source: string } }
  await view.unmount()
  await game
  expect(still.props.source.includes('id="tower"')).toBe(true)
})

test('what is picked right after forgetting the picture stays', async ($, on) => {
  const { calls, now } = world(on)
  await start($)
  await say($, 'photo C:/pictures/sea.jpg')
  const slow = gate()
  now.holds = call => (call === 'store.delete scene:photo' ? slow.shut : undefined)
  const row = await $.ui.mount(bar)
  const forgotten = row.input({ key: 'picture', text: '' } as never)
  await until($, () => calls.includes('store.delete scene:photo'))
  await say($, 'background night')
  const night = (await behind($)).source
  slow.open()
  await forgotten
  await row.unmount()
  expect((await behind($)).source === night).toBe(true)
})

test('a choice stored at the second try does not cover a later one', async ($, on) => {
  const { memory, calls, now } = world(on)
  await start($)
  const slow = gate()
  let tries = 0
  now.holds = call => (call === 'store.set background:a' && ++tries === 2 ? slow.shut : undefined)
  now.refuses = key => key === 'background:a' && tries === 1
  const night = say($, 'background night')
  await until($, () => calls.filter(call => call === 'store.set background:a').length > 1)
  await say($, 'background ocean')
  slow.open()
  await night
  expect(memory.get('background:a')).toBe('ocean')
})

test('a session that waited for the app starts with the last background chosen', async ($, on) => {
  const { memory, now } = world(on)
  now.surfaces = []
  await start($)
  memory.set('settings', { music: 0, effects: 3, glass: 0, lang: 'it', background: 'ocean', color: '#1b2a5e', picture: '', room: '' })
  now.surfaces = ['desktop']
  await attach($)
  await until($, () => memory.has('background:a'))
  expect(memory.get('background:a')).toBe('ocean')
})

test('light graphics play every game from its lighter file, and are kept', async ($, on) => {
  const { memory } = world(on)
  await start($)
  const row = await $.ui.mount(bar)
  const view = await $.ui.mount(backdrop)
  const file = async () => ((await view.find({ type: 'Shader' })) as unknown as { props: { module: string } }).props.module
  expect((await say($, 'lite')).startsWith('Light graphics are on')).toBe(true)
  expect((memory.get('settings') as { light: boolean }).light).toBe(true)
  for (const game of GAMES) {
    await say($, game)
    expect((await file()).endsWith(`/lite/${game}.ts`)).toBe(true)
  }
  await row.press({ key: 'settings' })
  await row.press({ key: 'light' })
  expect((memory.get('settings') as { light: boolean }).light).toBe(false)
  for (const game of GAMES) {
    await say($, game)
    expect((await file()).endsWith(`/${game}.ts`)).toBe(true)
    expect((await file()).includes('lite')).toBe(false)
  }
  await row.unmount()
  await view.unmount()
})

test('where a game can not play, its still picture says what to do', async ($, on) => {
  world(on)
  await start($)
  const source = async (surface: string) => {
    const view = await $.ui.mount({ ...backdrop, surface } as never)
    const still = (await view.find({ type: 'Svg' })) as unknown as { props: { source: string } }
    await view.unmount()
    return still.props.source
  }
  await say($, 'rain')
  const said = await source('desktop')
  expect(said.includes('Type /arcade lite')).toBe(true)
  expect(said.endsWith('</svg>')).toBe(true)
  // The pictures differ in size: without a frame of its own the sign is outside the smaller ones.
  expect(said.includes('<svg width="100%" height="100%" viewBox="0 0 796 496"><g class="sign"')).toBe(true)
  // The app takes animations out of a still, and with them went a sign that was to fade in.
  expect(/animation|transition|@keyframes|opacity:0/i.test(said)).toBe(false)
  // A phone plays no shader at all, and those who chose light graphics or a pause need no advice.
  expect((await source('mobile')).includes('/arcade')).toBe(false)
  await say($, 'pause')
  expect((await source('desktop')).includes('/arcade')).toBe(false)
  await say($, 'resume')
  await say($, 'lang it')
  expect((await source('desktop')).includes('Scrivi /arcade lite')).toBe(true)
  await say($, 'lite')
  expect((await source('desktop')).includes('/arcade')).toBe(false)
})

test('light graphics say so when no game can be moving', async ($, on) => {
  world(on)
  await start($)
  const tail = async (command: string) => (await say($, command)).slice(-120)
  expect((await tail('lite')).endsWith('/arcade full brings the full graphics back.')).toBe(true)
  await say($, 'pause')
  expect((await tail('full')).endsWith('Paused. /arcade resume starts the game again.')).toBe(true)
  await say($, 'background ocean')
  expect((await tail('lite')).endsWith('/arcade background games brings the games back.')).toBe(true)
})

test('in a terminal Claude hears too that nothing of this shows there', async ($, on) => {
  const { now } = world(on)
  now.surfaces = []
  await start($)
  const run = (args: object) => $.tool.run({ tool: 'mcp__chat-arcade__set_background', ...args } as never) as unknown as Promise<{ result?: string; deny?: string }>
  const terminal = 'A terminal shows none of this: open the session in the Claude desktop app.'
  expect((await run({ game: 'rain' })).result).toBe(`Rain is behind the chat. ${terminal}`)
  expect((await run({ background: 'ocean' })).result).toBe(`The background is ocean. ${terminal}`)
  expect((await run({})).deny).toBe('Say a background, a picture, a color, a game, light graphics, panels or a command.')
  now.surfaces = ['desktop']
  expect((await run({ game: 'rain' })).result).toBe('Rain is behind the chat.')
})

test('Claude can set light graphics too', async ($, on) => {
  const { memory } = world(on)
  await start($)
  const run = (args: object) => $.tool.run({ tool: 'mcp__chat-arcade__set_background', ...args } as never) as unknown as Promise<{ result?: string; deny?: string }>
  expect((await run({ light: true })).result!.startsWith('Light graphics are on')).toBe(true)
  expect((memory.get('settings') as { light: boolean }).light).toBe(true)
  expect((await run({ light: false, game: 'orbit' })).result).toBe('Orbit is behind the chat.')
  expect((memory.get('settings') as { light: boolean }).light).toBe(false)
})

test('an open session takes over the picture another one picked or forgot', async ($, on) => {
  const { memory } = world(on)
  await start($)
  const kept = () => memory.get('settings') as Record<string, unknown>
  // Another session picks a picture: this one can show it too.
  memory.set('scene:photo', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><!-- chat-arcade --><g id="first"/></svg>')
  memory.set('settings', { ...kept(), picture: 'C:/pictures/first.jpg' })
  expect(await say($, 'background photo')).toBe('Background: My picture.')
  await say($, 'photo C:/pictures/sea.jpg')
  const mine = (await behind($)).source
  // The other one picks a new picture, and this one changes a volume.
  const theirs = mine.replace('<use', '<g id="theirs"/><use')
  memory.set('scene:photo', theirs)
  memory.set('settings', { ...kept(), picture: 'C:/pictures/other.jpg' })
  await say($, 'music 2')
  expect((await behind($)).source).toBe(theirs)
  expect(kept().picture).toBe('C:/pictures/other.jpg')
  // The other one forgets it.
  memory.delete('scene:photo')
  memory.set('settings', { ...kept(), picture: '' })
  expect((await say($, 'background photo')).includes('/arcade photo')).toBe(true)
  expect((await behind($)).source.includes('theirs')).toBe(false)
})

test('a person who has an /arcade of their own keeps the rest of the mod', async ($, on) => {
  const { now } = world(on)
  now.isTaken = true
  await start($)
  expect((await behind($)).game).toBe('horizon')
  expect((await set($, { color: '#112233' })).includes('#112233')).toBe(true)
  await set($, { command: 'lang it' })
  expect((await barWords($))!.includes('Impostazioni')).toBe(true)
})

test('the backdrop of another mod stays its own', async ($, on) => {
  world(on)
  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') return next(e)
    const { Svg } = $.ui.resolve(e)
    return <Svg source='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>' alt="Another mod" />
  })
  await start($)
  const view = await $.ui.mount({ ...backdrop, props: { ...backdrop.props, plugin: 'another-mod' } } as never)
  expect(await view.find({ type: 'Shader' })).toBe(undefined)
  expect(((await view.find({ type: 'Svg' })) as unknown as { props: { alt: string } }).props.alt).toBe('Another mod')
  await view.unmount()
  expect((await behind($)).game).toBe('horizon')
})

test('a color another session picked is behind this chat too, not only in its field', async ($, on) => {
  const { memory } = world(on)
  await start($)
  await say($, 'color #112233')
  memory.set('settings', { ...(memory.get('settings') as object), color: '#331122' })
  await say($, 'music 2')
  expect((await behind($)).source.includes('#331122')).toBe(true)
  expect((await barWords($))!.includes('#331122')).toBe(true)
})

test('a change of language does not start the game over', async ($, on) => {
  world(on)
  await start($)
  const view = await $.ui.mount(backdrop)
  const still = async () => ((await view.find({ type: 'Svg' })) as unknown as { props: { source: string } }).props.source
  const before = await still()
  expect(before.includes('Not moving yet?')).toBe(true)
  await say($, 'lang it')
  expect(await still()).toBe(before)
  await say($, 'panels 3')
  expect(await still()).toBe(before)
  // The next game speaks Italian, and so does this one after a pause.
  await say($, 'rain')
  expect((await still()).includes('Ancora fermo?')).toBe(true)
  await say($, 'lang en')
  await say($, 'pause')
  await say($, 'resume')
  expect((await still()).includes('Not moving yet?')).toBe(true)
  await say($, 'lite')
  await say($, 'lang it')
  await say($, 'full')
  expect((await still()).includes('Ancora fermo?')).toBe(true)
  await view.unmount()
})

test('a complaint leaves the bar when the person goes on', async ($, on) => {
  world(on)
  await start($)
  const isThere = async () => (await barWords($))!.includes('can’t be read')
  for (const next of ['music 1', 'settings', 'pause', 'panels 1']) {
    await say($, 'photo C:/pictures/gone.jpg')
    expect(await isThere()).toBe(true)
    await say($, next)
    expect([next, await isThere()]).toEqual([next, false])
  }
})

test('a bright color in the field says that it is made darker', async ($, on) => {
  world(on)
  await start($)
  await say($, 'color #112233')
  const row = await $.ui.mount(bar)
  await row.input({ key: 'color', text: '#ffffff' } as never)
  await row.unmount()
  expect((await barWords($))!.includes('darker than you asked')).toBe(true)
  await say($, 'color #112233')
  expect((await barWords($))!.includes('darker than you asked')).toBe(false)
})

test('a path with the hidden mark of Windows is read', async ($, on) => {
  const { memory, runs } = world(on)
  await start($)
  expect(await say($, 'photo \u202aC:/pictures/sea.jpg')).toBe('Your picture is behind the chat.')
  expect((memory.get('settings') as { picture: string }).picture).toBe('C:/pictures/sea.jpg')
  runs.length = 0
  expect((await say($, 'photo \u202a//far/share/sea.jpg')).includes('another computer')).toBe(true)
  expect(runs.length).toBe(0)
})

test('a paused game does not send the person to the speaker', async ($, on) => {
  world(on)
  await start($)
  expect((await say($, 'music 4')).includes('speaker')).toBe(true)
  await say($, 'pause')
  const line = await say($, 'music 5')
  expect([line.includes('speaker'), line.includes('/arcade resume')]).toEqual([false, true])
})

test('Claude can do what the command does', async ($, on) => {
  const { memory } = world(on)
  await start($)
  const kept = () => memory.get('settings') as Record<string, unknown>
  expect((await set($, { command: 'music 0' })).includes('Music: 0 / 5.')).toBe(true)
  expect(kept().music).toBe(0)
  expect((await set($, { command: '/arcade effects 2' })).includes('Effects: 2 / 5.')).toBe(true)
  expect(kept().effects).toBe(2)
  expect((await set($, { command: 'pause' })).includes('Paused')).toBe(true)
  expect((await behind($)).game).toBe('')
  expect((await set($, { command: 'resume' })).includes('back')).toBe(true)
  expect((await behind($)).game).toBe('horizon')
  expect((await set($, { command: 'music loud' })).includes('0 to 5')).toBe(true)
  // A link in the bar is up to the person: a page that Claude reads could ask for one.
  for (const command of ['room https://example.com/x', '/arcade room https://example.com/x', 'photo C:/pictures/sea.jpg', 'dance']) {
    expect([command, (await set($, { command })).includes('takes only')]).toEqual([command, true])
  }
  expect([kept().room, kept().picture]).toEqual(['', ''])
})

test('the line that says why the aurora is there stays as long as the aurora', async ($, on) => {
  const { now } = world(on)
  await start($)
  now.isBare = true
  await say($, 'background glass')
  await say($, 'music 1')
  expect((await barWords($))!.includes('Your desktop picture can’t be read here')).toBe(true)
  await say($, 'background games')
  await say($, 'photo C:/pictures/gone.jpg')
  await say($, 'music 2')
  expect((await barWords($))!.includes('can’t be read')).toBe(false)
})

test('forgetting the picture leaves a game where it is', async ($, on) => {
  const { memory } = world(on)
  await start($)
  await say($, 'photo C:/pictures/sea.jpg')
  await say($, 'rain')
  expect(await say($, 'photo off')).toBe('Your picture is forgotten.')
  expect((await behind($)).game).toBe('rain')
  expect([memory.has('scene:photo'), (memory.get('settings') as { picture: string }).picture]).toEqual([false, ''])
  await say($, 'photo C:/pictures/sea.jpg')
  expect((await set($, { command: 'photo off' })).includes('forgotten')).toBe(true)
  expect(memory.has('scene:photo')).toBe(false)
  expect((await behind($)).source.includes('<use')).toBe(false)
})

import type { EngineInterface, Register, ThemeSetArgs } from 'claude-code'

import { BACKGROUNDS, type BackgroundId, calm, isBackground, type Look, readColor, readPicture, sceneOf } from './background'
import { isCurrent } from './drawing'
import { makeColors } from './make-colors.js'
import { SCENE } from './scene'
import { soundOf } from './sound'
import { type Lang, type Line, WORDS } from './words'

const { theme, problems } = makeColors({
  label: 'Chat Arcade',
  only: 'dark',
  contrast: 'more',
  dark: {
    roles: { accent: '#7fb8ff', danger: '#ff7f9c', success: '#62e6b6', warning: '#ffcb70', pro: '#cba4ff' },
    gray: {
      anchors: {
        'surface-0': '#04060b',
        'surface-1': '#080b12',
        'surface-2': '#0d111a',
        'surface-3': '#121722',
        'text-primary': '#ffffff',
        'text-secondary': '#e2e8f3',
        'text-muted': '#c0cadb',
      },
    },
  },
})

// Replies are smoked glass. The app draws its own opaque rows when white words could fall under 3:1,
// which happens below about 45% here, so the clearest step stops at 46%.
const smoke = (glass: number) => Math.round((0.46 + glass * 0.094) * 255).toString(16).padStart(2, '0')

const styleOf = (glass: number): ThemeSetArgs['style'] => ({
  UserMessage: {
    color: '#ffffff',
    backgroundColor: '#4a35d6',
    fill: { gradient: { angle: 120, stops: ['#5b3df5', '#1277c9'] } },
    radius: [20, 20, 6, 20],
    paddingX: 16,
    paddingY: 10,
    shadow: { y: 6, blur: 24, color: '#4a35d666' },
  },
  AssistantMessage: {
    color: '#ffffff',
    backgroundColor: `#03050c${smoke(glass)}`,
    borderColor: '#ffffff24',
    radius: 18,
    paddingX: 18,
    paddingY: 14,
  },
  ToolUse: { color: '#ffffff', backgroundColor: `#03050c${smoke(glass)}`, radius: 10, paddingX: 10 },
})

const GAMES = [
  { id: 'horizon', name: 'Horizon', en: 'steer the ship, click to fire', it: 'il mouse guida la nave, il clic spara' },
  { id: 'rain', name: 'Rain', en: 'steer, pass close to the cars, click for nitro', it: 'il mouse sterza, sfiora le auto, il clic dà il nitro' },
  { id: 'orbit', name: 'Orbit', en: 'click to leap to the next world', it: 'un clic per saltare sul prossimo pianeta' },
  { id: 'slash', name: 'Slash', en: 'slice the gems, spare the dark ones', it: 'taglia le gemme col mouse, evita quelle scure' },
  { id: 'dunes', name: 'Dunes', en: 'hold to dive, let go to fly', it: 'tieni premuto per scendere, lascia per volare' },
  { id: 'swarm', name: 'Swarm', en: 'move to survive, click for a shockwave', it: 'il mouse ti muove, il clic lancia l’onda d’urto' },
  { id: 'crystals', name: 'Crystals', en: 'move the paddle, break the glass', it: 'muovi la racchetta, rompi la vetrata' },
  { id: 'serpent', name: 'Serpent', en: 'eat the pearls, avoid the jellyfish', it: 'mangia le perle, evita le meduse' },
  { id: 'vortex', name: 'Vortex', en: 'circle the tunnel, slip through the gaps', it: 'gira nel tubo e passa nei varchi' },
  { id: 'tower', name: 'Tower', en: 'click to drop the floor', it: 'un clic posa il piano' },
] as const

// The words /arcade takes beside the names of the games.
const COMMANDS = ['background', 'color', 'photo', 'music', 'effects', 'panels', 'lite', 'full', 'pause', 'resume', 'settings', 'room', 'lang']

const TOP = 5

type Settings = {
  music: number
  effects: number
  glass: number
  // The games drawn lighter, for graphics cards that are too slow for the full ones.
  light: boolean
  lang: Lang
  // What new sessions start with, and the color, picture and game page the person chose.
  background: BackgroundId
  color: string
  picture: string
  room: string
}

const DEFAULTS: Settings = { music: 3, effects: 3, glass: 0, light: false, lang: 'en', background: 'games', color: '#1b2a5e', picture: '', room: '' }

let chosen = 0
let settings: Settings = DEFAULTS
let isLoaded = false
let isAwake = false
let isOpen = false
let isPaused = false
let background: BackgroundId = 'games'
let pictures: { glass?: string; photo?: string } = {}
let scene = SCENE
const stills: Partial<Record<string, string>> = {}
// The line in the bar, by its name in words.ts, so that it changes language with the rest.
let note: Line | '' = ''
// Changes made here that are not in the store yet.
let unsaved: Partial<Settings> = {}
// Counts what the person picked, so that a picture that was slow to draw never covers a later choice.
let moves = 0
// Counts the games alone: a session that is still opening takes its game in line unless one was picked.
let plays = 0

const words = () => WORDS[settings.lang]

const isGame = (n: unknown): n is number => Number.isInteger(n) && Number(n) >= 0 && Number(n) < GAMES.length

const level = (n: unknown, fallback: number): number => (Number.isInteger(n) ? Math.min(Math.max(Number(n), 0), TOP) : fallback)

// The app takes the whole bar away over one control character in a field, or over a link that is too long.
const isOdd = (text: string): boolean => /[\u0000-\u001f\u007f-\u009f]/.test(text)
// It makes no button of a link written another way than the browser writes it, or with a name and a password in it.
const pageOf = (link: unknown): string | undefined => {
  if (typeof link !== 'string' || link.length > 2048 || /\s/.test(link) || !/^https:\/\/[^/]/i.test(link)) return undefined
  try {
    const { href, username, password } = new URL(link)
    return username === '' && password === '' && href.length <= 2048 ? href : undefined
  } catch {
    return undefined
  }
}
// Windows would sign in to the other computer to open such a path, and it may come from anywhere.
const isElsewhere = (path: string): boolean => /^[\\/](?:[\\/]|\?\?)/.test(path)

const look = (): Look => ({ background, color: settings.color, ...pictures })

const whisper = ($: EngineInterface, error: unknown) => $.ui.log(String(error), { to: 'debug' })

// Remembers something, as it is at that moment, and answers what it wrote. The store is refused while another session
// holds it: here the choice counts all the same.
async function keep<T extends string | number | Settings>($: EngineInterface, key: string, value: () => T | undefined): Promise<T | undefined> {
  for (let time = 0; time < 3; time++) {
    const current = value()
    if (current === undefined) return undefined
    try {
      await $.store.set(key, current)
      if (current === value()) return current
    } catch (error) {
      whisper($, error)
    }
  }
  return undefined
}

async function recall($: EngineInterface, key: string): Promise<unknown> {
  try {
    return await $.store.get(key)
  } catch (error) {
    whisper($, error)
    return undefined
  }
}

async function forget($: EngineInterface, key: string) {
  try {
    await $.store.delete(key)
  } catch (error) {
    whisper($, error)
  }
}

// The choices of the last thousand sessions stay. Older ones make room, a few at a time, so the store never fills up.
async function tidy($: EngineInterface) {
  try {
    const choices = (await $.store.keys()).filter(key => key.startsWith('game:') || key.startsWith('background:'))
    for (const key of choices.slice(0, -2000).slice(0, 20)) await $.store.delete(key)
  } catch (error) {
    whisper($, error)
  }
}

async function paint($: EngineInterface) {
  const base: ThemeSetArgs = {
    colors: theme,
    backdrop: { scene: 'arcade', glass: { blur: 0, opacity: 0.02 + settings.glass * 0.12, tint: '#080618' } },
    overrideColorScheme: 'dark',
  }
  // The music belongs to a game that plays: a pause and a calm background are silent, but for the effects.
  const sound = soundOf(GAMES[chosen]!.id, background === 'games' && !isPaused ? settings.music : 0, settings.effects)
  // Older builds refuse a whole set over one part they don't know, so fall back part by part.
  const style = styleOf(settings.glass)
  const tries: ThemeSetArgs[] = [{ ...base, style, ...(sound ? { sound } : {}) }, { ...base, style }, base]
  for (const attempt of tries) {
    try {
      await $.theme.set(attempt)
      return
    } catch (error) {
      whisper($, error)
    }
  }
}

// The game standing still, as a drawing: for pause, for slow graphics cards, and for those who prefer less motion.
async function hold($: EngineInterface, id: string = GAMES[chosen]!.id) {
  if (stills[id] !== undefined) return
  try {
    stills[id] = await $.fs.read(`${$.plugin.root}/stills/${id}.svg`)
  } catch (error) {
    // The aurora stands in, and the file is not asked for again.
    stills[id] = ''
    whisper($, error)
  }
}

// The still stands alone where the full graphics are too much. Nobody can tell the mod, so the picture itself says what to do.
// Where the game plays, it covers this. The sign is there from the first moment: the app takes animations out of a still,
// and starts the game over when the still changes later. It has a frame of its own, because the pictures differ in size,
// and in a narrow window, which cuts the sides of the picture off, it moves inwards.
const NARROW = [['3/2', 58], ['5/4', 120], ['1/1', 182], ['3/4', 244]] as const
const signed = (picture: string): string => {
  const at = picture.lastIndexOf('</svg>')
  const line = (y: number, weight: number, text: string) => `<text x="711" y="${y}" font-weight="${weight}">${text}</text>`
  const sign = `<svg width="100%" height="100%" viewBox="0 0 796 496"><g class="sign" fill="#fff" font-family="system-ui,Segoe UI,sans-serif" font-size="8.4" text-anchor="middle"><rect x="666" y="106" width="90" height="36" rx="7" fill="#05070f" fill-opacity=".78" stroke="#fff" stroke-opacity=".22" stroke-width=".6"/>${line(121, 600, words().stuck)}${line(133, 400, words().cure)}</g></svg>`
  const inwards = NARROW.map(([shape, by]) => `@media(max-aspect-ratio:${shape}){.sign{transform:translateX(-${by}px)}}`).join('')
  const style = `<style>${inwards}@media(prefers-reduced-motion:reduce){.sign{display:none}}</style>`
  return at < 0 ? picture : picture.slice(0, at) + style + sign + picture.slice(at)
}

// A game that runs keeps the sign it started with, whatever the language is now. Whatever starts a game over empties this.
let signs: Partial<Record<string, string>> = {}

async function play($: EngineInterface, number: number) {
  chosen = (number + GAMES.length) % GAMES.length
  signs = {}
  moves++
  plays++
  note = ''
  isPaused = false
  const still = hold($)
  if (background !== 'games') await dress($, 'games')
  await still
  $.ui.invalidate('ui.render')
  await keep($, `game:${await $.session.id()}`, () => chosen)
  await paint($)
}

// Between the steps of a long drawing everything else gets its turn. It goes on while nothing else was picked.
const stillWanted = ($: EngineInterface, move: number) => async () => {
  await $.clock.sleep(1)
  return move === moves
}

// Reads the picture a background needs and builds the scene. A photo is drawn when it is picked:
// here only where no drawing of it is left, or one that an older version made.
async function prepare($: EngineInterface) {
  const id = background
  const move = moves
  if (id === 'glass' || (id === 'photo' && settings.picture !== '' && !isCurrent(pictures.photo))) {
    const drawing = await readPicture($, id, settings.picture, stillWanted($, move))
    // The person may have moved on while the picture was being read. The desktop picture is worth keeping all the same.
    if (move !== moves && (id === 'photo' || drawing === undefined)) return
    if (drawing !== undefined) {
      pictures = { ...pictures, [id]: drawing }
      await keep($, `scene:${id}`, () => pictures[id])
    } else if (pictures[id] === undefined) {
      note = id === 'glass' ? 'bare' : 'missing'
    }
  }
  scene = sceneOf(look())
  $.ui.invalidate('ui.render')
}

// Puts a background on this session, and on the ones opened after it.
async function dress($: EngineInterface, id: BackgroundId, more: Partial<Settings> = {}) {
  background = id
  signs = {}
  moves++
  note = ''
  if (id === 'games') isPaused = false
  const saved = save($, { ...more, background: id })
  scene = sceneOf(look())
  $.ui.invalidate('ui.render')
  await saved
  await keep($, `background:${await $.session.id()}`, () => background)
  await paint($)
  await prepare($)
}

const turn = ($: EngineInterface, step: number) => {
  const at = BACKGROUNDS.findIndex(b => b.id === background)
  return dress($, BACKGROUNDS[(at + step + BACKGROUNDS.length) % BACKGROUNDS.length]!.id)
}

async function change($: EngineInterface, next: Partial<Settings>) {
  if (next.lang === undefined) hush()
  if (next.light !== undefined) signs = {}
  const saved = save($, next)
  $.ui.invalidate('ui.render')
  await saved
  await paint($)
  if (next.lang !== undefined) await announce($)
}

// Whatever is in the store, only values this version can use come out.
const clean = (kept: Partial<Settings>): Settings => ({
  music: level(kept.music, DEFAULTS.music),
  effects: level(kept.effects, DEFAULTS.effects),
  glass: level(kept.glass, DEFAULTS.glass),
  light: kept.light === true,
  lang: kept.lang === 'it' ? 'it' : 'en',
  background: isBackground(kept.background) ? kept.background : DEFAULTS.background,
  color: readColor(String(kept.color ?? '')) ?? DEFAULTS.color,
  picture: typeof kept.picture === 'string' && !isOdd(kept.picture) && !isElsewhere(kept.picture) ? kept.picture : '',
  room: pageOf(kept.room) ?? '',
})

const stored = async ($: EngineInterface) => ((await recall($, 'settings')) ?? {}) as Partial<Settings>

// All open sessions share the settings, so only what changed here is written over what is there now.
async function save($: EngineInterface, next: Partial<Settings>) {
  const was = settings.picture
  settings = { ...settings, ...next }
  unsaved = { ...unsaved, ...next }
  settings = clean({ ...settings, ...(await stored($)), ...unsaved })
  // What another session picked meanwhile shows here too: its color, its language, and its picture with the drawing of it.
  const { picture } = settings
  if (next.picture === undefined && picture !== was) {
    const photo = picture === '' ? undefined : await recall($, 'scene:photo')
    if (settings.picture === picture) pictures = { glass: pictures.glass, ...(typeof photo === 'string' ? { photo } : {}) }
  }
  scene = sceneOf(look())
  $.ui.invalidate('ui.render')
  const kept = await keep($, 'settings', () => settings)
  if (kept === undefined) return
  unsaved = Object.fromEntries(Object.entries(unsaved).filter(([key, value]) => kept[key as keyof Settings] !== value))
}

// Refused where the person has an /arcade of their own. The rest of the mod works all the same.
async function announce($: EngineInterface) {
  try {
    await $.command.register({ name: 'arcade', description: words().about })
  } catch (error) {
    whisper($, error)
  }
}

// What this session had, or what a new one starts with.
async function load($: EngineInterface) {
  const move = moves
  const id = await $.session.id()
  const kept = await stored($)
  const own = await recall($, `background:${id}`)
  const [glass, photo] = [await recall($, 'scene:glass'), await recall($, 'scene:photo')]
  const saved = await recall($, `game:${id}`)
  const next = await recall($, 'next')
  isLoaded = true
  // What the person picked in the meantime counts more.
  if (move !== moves) return
  settings = clean({ ...kept, ...unsaved })
  background = isBackground(own) ? own : settings.background
  pictures = { ...(typeof glass === 'string' ? { glass } : {}), ...(typeof photo === 'string' ? { photo } : {}) }
  scene = sceneOf(look())
  chosen = isGame(saved) ? saved : isGame(next) ? next : 0
}

// A new session takes the next game in line and keeps it, whatever others pick later.
async function settle($: EngineInterface) {
  const id = await $.session.id()
  const play = plays
  if (!isBackground(await recall($, `background:${id}`))) await keep($, `background:${id}`, () => background)
  if (isGame(await recall($, `game:${id}`))) return
  for (let time = 0; time < 5; time++) {
    try {
      // Older builds of Claude Code know no versions and answer with the bare value.
      const held = (await $.store.get('next', { isVersioned: true })) as unknown
      const { value, version } = (typeof held === 'object' && held !== null ? held : { value: held }) as { value?: unknown, version?: number }
      const next = isGame(value) ? value : 0
      const after = (next + 1) % GAMES.length
      if (version === undefined) await $.store.set('next', after)
      // Refused when another session, opened at the same moment, took this game first.
      else if (!(await $.store.set('next', after, { ifVersion: version })).isSet) continue
      if (play !== plays) return
      chosen = next
      break
    } catch (error) {
      whisper($, error)
    }
  }
  await hold($)
  $.ui.invalidate('ui.render')
  await keep($, `game:${id}`, () => chosen)
  await paint($)
  await tidy($)
}

// Whether the app is there. Builds that can't say so are taken at their word that something draws.
async function isDrawn($: EngineInterface): Promise<boolean> {
  try {
    return (await $.session.surfaces()).some(surface => surface === 'desktop' || surface === 'mobile')
  } catch {
    return true
  }
}

// A terminal draws nothing of this, so it takes no game and reads no picture: that waits for the app to be there.
async function wake($: EngineInterface, isLate = false) {
  if (!isLoaded || isAwake || !(await isDrawn($)) || isAwake) return
  isAwake = true
  // The app may come long after the start: what was picked elsewhere in the meantime counts.
  if (isLate && moves === 0) await load($)
  await settle($)
  // The desktop picture may have changed since the last time.
  if (background === 'glass' || background === 'photo') void prepare($)
}

// A line in the bar, until something is picked.
function tell($: EngineInterface, line: Line) {
  note = line
  $.ui.invalidate('ui.render')
}

// A complaint goes as soon as the person goes on. The line of a picture that is being drawn stays,
// and so does the one that says why the aurora is there in place of a picture.
const hush = () => {
  const isBlank = (background === 'glass' || background === 'photo') && pictures[background] === undefined
  if (note !== 'drawing' && !isBlank) note = ''
}

async function pickColor($: EngineInterface, text: string): Promise<boolean> {
  const color = readColor(text)
  if (color === undefined) {
    tell($, 'hex')
    return false
  }
  await dress($, 'color', { color })
  if (background === 'color' && calm(settings.color) !== settings.color) tell($, 'darker')
  return true
}

// Reads a picture first and shows it after, so that a wrong path takes nothing away.
// Answers with the line that says why not, or with nothing when the picture is there.
async function pickPicture($: EngineInterface, text: string): Promise<Line | ''> {
  // Windows puts a mark that nobody sees before a path copied from the properties of a file.
  const path = text.trim().replace(/^[\u200e\u200f\u202a-\u202e]+|[\u200e\u200f\u202a-\u202e]+$/g, '').replace(/^"(.*)"$/, '$1').trim()
  const move = ++moves
  if (path === '' || isElsewhere(path)) {
    const line = path === '' ? 'ask' : 'away'
    tell($, line)
    return line
  }
  tell($, 'drawing')
  const photo = isOdd(path) ? undefined : await readPicture($, 'photo', path, stillWanted($, move))
  if (move !== moves) return 'passed'
  if (photo === undefined) {
    tell($, 'missing')
    return 'missing'
  }
  pictures = { ...pictures, photo }
  // The drawing is stored before its path, so that no session finds the path of one picture with the drawing of another.
  const kept = keep($, 'scene:photo', () => pictures.photo)
  await dress($, 'photo', { picture: path })
  await kept
  return background === 'photo' ? '' : 'passed'
}

// A game or another background that is there stays.
async function forgetPicture($: EngineInterface) {
  pictures = { glass: pictures.glass }
  const shown = background === 'photo' ? dress($, 'photo', { picture: '' }) : change($, { picture: '' })
  const move = moves
  await forget($, 'scene:photo')
  await shown
  if (move === moves && background === 'photo') tell($, 'forgotten')
}

function toggleSettings($: EngineInterface) {
  hush()
  isOpen = !isOpen
  $.ui.invalidate('ui.render')
}

async function togglePause($: EngineInterface) {
  hush()
  signs = {}
  isPaused = !isPaused
  $.ui.invalidate('ui.render')
  await paint($)
}

const nameOf = (id: BackgroundId): string => BACKGROUNDS.find(b => b.id === id)?.[settings.lang] ?? words().games

// A photo needs a drawing, or a path to draw it from. Another session may have picked one, or forgotten it.
async function hasPhoto($: EngineInterface): Promise<boolean> {
  await save($, {})
  return pictures.photo !== undefined || settings.picture !== ''
}

// Light or full graphics, and why no game may be moving all the same.
async function lighten($: EngineInterface, light: boolean): Promise<string> {
  await change($, { light })
  const still = background !== 'games' ? words().noGame : isPaused ? words().paused : ''
  return `${words()[light ? 'lite' : 'full']} ${still}`.trim()
}

// What /arcade does with the words after it, and what it answers.
async function answer($: EngineInterface, args: string): Promise<string> {
  const [word = '', value = ''] = args.trim().toLowerCase().split(/\s+/)
  // Paths and links keep their capitals and spaces.
  const rest = args.trim().replace(/^\S+\s*/, '').replace(/^"(.*)"$/, '$1')
  if (word === 'background') {
    if (!isBackground(value)) return `${words().backgrounds}: ${BACKGROUNDS.map(b => b.id).join(', ')}, games.`
    if (value === 'photo' && !(await hasPhoto($))) return words().ask
    await dress($, value)
    const problem = background === value ? note : 'passed'
    return problem === '' ? `${words().background}: ${nameOf(value)}.` : words()[problem]
  }
  if (word === 'color') {
    if (!(await pickColor($, value))) return words().hex
    const drawn = calm(settings.color)
    return `${words().background}: ${drawn}.${drawn === settings.color ? '' : ` ${words().darker}`}`
  }
  if (word === 'photo') {
    if (rest === '') return words().ask
    if (rest.toLowerCase() === 'off') {
      await forgetPicture($)
      return words().forgotten
    }
    return words()[(await pickPicture($, rest)) || 'shown']
  }
  if (word === 'room') {
    const page = pageOf(rest)
    if (rest !== '' && page === undefined) return words().link
    await change($, { room: page ?? '' })
    return rest === '' ? words().roomGone : words().roomShown
  }
  if (word === 'music' || word === 'effects' || word === 'panels') {
    const wanted = value === 'off' ? 0 : value === 'on' ? 3 : Number(value || NaN)
    if (!Number.isInteger(wanted) || wanted < 0 || wanted > TOP) return `${words().number}: /arcade ${word} 3`
    await change($, { [word === 'panels' ? 'glass' : word]: wanted })
    const isSilent = word === 'panels' || wanted === 0
    const more = isSilent ? '' : word === 'music' && background !== 'games' ? words().silent : word === 'music' && isPaused ? words().paused : words().hint
    return `${words()[word]}: ${wanted} / ${TOP}. ${more}`.trim()
  }
  if (word === 'lite' || word === 'full') {
    return await lighten($, word === 'lite')
  }
  if (word === 'lang') {
    if (value !== 'it' && value !== 'en') return words().language
    await change($, { lang: value })
    return words().spoken
  }
  if (word === 'pause' || word === 'resume') {
    if (background !== 'games') return words().noGame
    if (isPaused !== (word === 'pause')) await togglePause($)
    return isPaused ? words().paused : words().resumed
  }
  if (word === 'settings') {
    toggleSettings($)
    return isOpen ? words().opened : words().closed
  }
  const found = GAMES.findIndex(g => g.id === word)
  if (word !== '' && found < 0) {
    return `${words().games}: ${GAMES.map(g => g.id).join(', ')}. ${words().more}: ${COMMANDS.join(', ')}.`
  }
  await play($, found >= 0 ? found : chosen + 1)
  return `${GAMES[chosen]!.name}: ${GAMES[chosen]![settings.lang]}.`
}

type Asked = { background?: unknown; picture?: unknown; color?: unknown; game?: unknown; light?: unknown; panels?: unknown; command?: unknown }

// What Claude's tool does with its input, and what it answers.
async function serve($: EngineInterface, asked: Asked): Promise<{ result: string } | { deny: string }> {
  const [picture, color, command] = [asked.picture, asked.color, asked.command].map(text => (typeof text === 'string' ? text.trim() : ''))
  if (typeof asked.panels === 'number') await change($, { glass: level(asked.panels, settings.glass) })
  const lit = typeof asked.light === 'boolean' ? await lighten($, asked.light) : ''
  const game = GAMES.findIndex(g => g.id === asked.game)
  if (game >= 0) {
    await play($, game)
    return { result: `${GAMES[game]!.name} is behind the chat.` }
  }
  if (picture) {
    const problem = await pickPicture($, picture)
    return problem === '' ? { result: 'The picture is behind the chat.' } : { deny: problem === 'passed' ? 'The person picked something else in the meantime.' : words()[problem] }
  }
  if (color) {
    if (await pickColor($, color)) return { result: `The background is ${calm(settings.color)}.` }
    return { deny: 'Give the color like this: #1b2a5e' }
  }
  if (asked.background === 'photo' && !(await hasPhoto($))) return { deny: 'Give the full path of a picture in `picture`.' }
  if (isBackground(asked.background)) {
    await dress($, asked.background)
    const problem = background === asked.background ? note : 'passed'
    if (problem !== '') return { deny: words()[problem] }
    return { result: `The background is ${asked.background}.` }
  }
  // Only what the tool's description names: a link in the bar is up to the person.
  const wish = (command ?? '').replace(/^\/?arcade\b\s*/i, '')
  if (/^(music|effects|pause|resume|lang|photo off)\b/i.test(wish)) return { result: await answer($, wish) }
  if (wish !== '') return { deny: 'The command takes only music, effects, pause, resume, lang and photo off.' }
  if (lit !== '') return { result: lit }
  return typeof asked.panels === 'number' ? { result: `The panels are at ${settings.glass} of ${TOP}.` } : { deny: 'Say a background, a picture, a color, a game, light graphics, panels or a command.' }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    isAwake = false
    await load($)
    await hold($)
    await announce($)
    const unpainted = problems.find(line => line.startsWith("Desktop won't paint"))
    if (unpainted !== undefined) whisper($, unpainted)
    $.ui.invalidate('ui.render')
    await paint($)
    await $.tool.register({
      name: 'set_background',
      description: 'Changes what is behind the chat in the Claude desktop app. Use it when the person asks for a background, a color, their own picture, or a game behind the chat, when the game stands still or runs slowly, when the replies are hard to read, or to change its music, effects, pause or language.',
      inputSchema: {
        type: 'object',
        properties: {
          background: { type: 'string', enum: ['games', ...BACKGROUNDS.map(b => b.id)], description: 'games: a game to play. glass: the desktop picture, blurred. photo: the picture at `picture`. color: the color in `color`.' },
          picture: { type: 'string', description: 'Full path of a picture on this computer. Windows only.' },
          color: { type: 'string', description: 'A color such as #1b2a5e.' },
          game: { type: 'string', enum: GAMES.map(g => g.id) },
          light: { type: 'boolean', description: 'true: lighter graphics, for a computer where the games stand still. false: the full graphics.' },
          panels: { type: 'integer', minimum: 0, maximum: TOP, description: 'How solid the reply panels are. It starts at 0, the most see-through. 2 or 3 is easier to read.' },
          command: { type: 'string', description: 'Everything else, as the person can type it after /arcade: music 3, effects 0 (each 0 to 5), pause, resume, lang it, lang en, photo off (forgets the picture).' },
        },
      },
    })
    await wake($)
    return next(e)
  })

  on('session.attach', async ($, e, next) => {
    void wake($, true)
    return next(e)
  })

  // After /clear the session goes on under a new id: it keeps its game and its background.
  on('classic.SessionStart', async ($, e, next) => {
    if (e.source === 'clear' && isAwake) {
      const id = await $.session.id()
      await keep($, `game:${id}`, () => chosen)
      await keep($, `background:${id}`, () => background)
    }
    return next(e)
  })

  on('tool.run', { tool: 'mcp__chat-arcade__set_background' }, async ($, e) => {
    const done = await serve($, e as unknown as Asked)
    return 'deny' in done || (await isDrawn($)) ? done : { result: `${done.result} ${words().terminal}` }
  }).catch(() => ({ deny: words().slow }))

  on('command.run', { command: 'arcade' }, async ($, e) => {
    const text = await answer($, e.args)
    // The answer is for the person: it is not sent to Claude with the next message.
    return { text: (await isDrawn($)) ? text : `${text} ${words().terminal}`, isTextDisplayOnly: true }
    // The engine drops an answer that took too long. The picture still comes.
  }).catch(() => ({ text: words().slow }))

  // The bar above the message box: arrows, and the settings under them.
  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    if (e.props.hasSurvey || (e.surface !== 'desktop' && e.surface !== 'mobile')) return next(e)
    const { Box, Button, Input, Link, Text } = $.ui.resolve(e)
    const game = GAMES[chosen]!
    const says = words()
    const isGames = background === 'games'
    const at = Math.max(BACKGROUNDS.findIndex(b => b.id === background), 0)
    const calmOne = BACKGROUNDS[at]!
    const title = isGames ? game.name : calmOne[settings.lang]
    const hint = isGames
      ? `${chosen + 1} ${says.of} ${GAMES.length}: ${game[settings.lang]}`
      : `${at + 1} ${says.of} ${BACKGROUNDS.length}: ${settings.lang === 'it' ? calmOne.itHint : calmOne.enHint}`
    const dial = (key: 'music' | 'effects' | 'glass', name: string, none: string) => (
      <Box key={key} flexDirection="row" gap="xs" alignItems="center">
        <Text>{name}</Text>
        <Button key={`${key}-less`} label="−" onPress={() => change($, { [key]: Math.max(settings[key] - 1, 0) })} />
        <Text bold>{settings[key] === 0 ? none : `${settings[key]} / ${TOP}`}</Text>
        <Button key={`${key}-more`} label="+" onPress={() => change($, { [key]: Math.min(settings[key] + 1, TOP) })} />
      </Box>
    )
    return (
      <Box flexDirection="column" gap="xs">
        <Box flexDirection="row" gap="sm" alignItems="center">
          <Button key="back" label="◀" onPress={() => (isGames ? play($, chosen - 1) : turn($, -1))} />
          <Text bold>{title}</Text>
          <Button key="next" label="▶" onPress={() => (isGames ? play($, chosen + 1) : turn($, 1))} />
          <Box flexGrow={1}>
            <Text dimColor wrap="end">{note === '' ? hint : says[note]}</Text>
          </Box>
          {settings.room !== '' ? <Link href={settings.room} label={says.room} /> : null}
          <Button key="settings" label={isOpen ? says.close : says.settings} onPress={() => toggleSettings($)} />
        </Box>
        {background === 'color' ? (
          <Input key="color" label={says.color} placeholder="#1b2a5e" value={settings.color} submitLabel={says.apply} onSubmit={value => pickColor($, value)} />
        ) : null}
        {background === 'photo' ? (
          <Input
            key="picture"
            label={says.picture}
            placeholder={says.example}
            value={settings.picture}
            submitLabel={says.apply}
            onSubmit={value => (value.trim() === '' ? forgetPicture($) : pickPicture($, value))}
          />
        ) : null}
        {isOpen ? (
          <Box flexDirection="row" gap="md" alignItems="center" flexWrap="wrap">
            <Button key="mode" label={isGames ? says.calm : says.behind} onPress={() => dress($, isGames ? 'glass' : 'games')} />
            {isGames ? dial('music', says.music, says.off) : null}
            {dial('effects', says.effects, says.off)}
            {dial('glass', says.panels, says.clear)}
            {isGames ? <Button key="light" label={settings.light ? says.fullest : says.lighter} onPress={() => change($, { light: !settings.light })} /> : null}
            {isGames ? <Button key="pause" label={isPaused ? says.play : says.pause} onPress={() => togglePause($)} /> : null}
            <Button key="lang" label={settings.lang === 'it' ? 'English' : 'Italiano'} onPress={() => change($, { lang: settings.lang === 'it' ? 'en' : 'it' })} />
          </Box>
        ) : null}
        {isOpen ? <Text dimColor>{says.hint}</Text> : null}
      </Box>
    )
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') return next(e)
    if (e.props.plugin !== $.plugin.name || e.props.scene !== 'arcade') return next(e)
    const { Shader, Svg } = $.ui.resolve(e)
    const { id, name } = GAMES[chosen]!
    if (background !== 'games') return <Svg source={scene} alt={words().chosen} />
    // The app starts a game over when its still changes, so no game is drawn before its still is read.
    await hold($, id)
    const { light } = settings
    const picture = stills[id] || SCENE
    const still = <Svg source={stills[id] && !isPaused && !light && e.surface === 'desktop' ? (signs[id] ??= signed(picture)) : picture} alt={stills[id] ? `${name}, ${words().still}` : words().aurora} />
    if (isPaused) return still
    // Each file is named inside its own Shader: the app reads the name from the source.
    switch (id) {
      case 'rain':
        return light ? <Shader module="./lite/rain.ts">{still}</Shader> : <Shader module="./rain.ts">{still}</Shader>
      case 'orbit':
        return light ? <Shader module="./lite/orbit.ts">{still}</Shader> : <Shader module="./orbit.ts">{still}</Shader>
      case 'slash':
        return light ? <Shader module="./lite/slash.ts">{still}</Shader> : <Shader module="./slash.ts">{still}</Shader>
      case 'dunes':
        return light ? <Shader module="./lite/dunes.ts">{still}</Shader> : <Shader module="./dunes.ts">{still}</Shader>
      case 'swarm':
        return light ? <Shader module="./lite/swarm.ts">{still}</Shader> : <Shader module="./swarm.ts">{still}</Shader>
      case 'crystals':
        return light ? <Shader module="./lite/crystals.ts">{still}</Shader> : <Shader module="./crystals.ts">{still}</Shader>
      case 'serpent':
        return light ? <Shader module="./lite/serpent.ts">{still}</Shader> : <Shader module="./serpent.ts">{still}</Shader>
      case 'vortex':
        return light ? <Shader module="./lite/vortex.ts">{still}</Shader> : <Shader module="./vortex.ts">{still}</Shader>
      case 'tower':
        return light ? <Shader module="./lite/tower.ts">{still}</Shader> : <Shader module="./tower.ts">{still}</Shader>
      default:
        return light ? <Shader module="./lite/horizon.ts">{still}</Shader> : <Shader module="./horizon.ts">{still}</Shader>
    }
  })
}

import type { EngineInterface, Register, ThemeSetArgs } from 'claude-code'

import { BACKGROUNDS, type BackgroundId, calm, isBackground, type Look, readColor, readPicture, sceneOf } from './background'
import { makeColors } from './make-colors.js'
import { SCENE } from './scene'
import { soundOf } from './sound'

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

type Lang = 'en' | 'it'

const GAMES = [
  { id: 'horizon', name: 'Horizon', en: 'steer the ship, click to fire', it: 'il mouse guida la nave, il clic spara' },
  { id: 'rain', name: 'Rain', en: 'steer, graze the cars, click for nitro', it: 'il mouse sterza, sfiora le auto, il clic dà il nitro' },
  { id: 'orbit', name: 'Orbit', en: 'click to leap to the next world', it: 'un clic per saltare sul prossimo pianeta' },
  { id: 'slash', name: 'Slash', en: 'slice the gems, spare the dark ones', it: 'taglia le gemme col mouse, evita quelle scure' },
  { id: 'dunes', name: 'Dunes', en: 'hold to dive, let go to fly', it: 'tieni premuto per scendere, lascia per volare' },
  { id: 'swarm', name: 'Swarm', en: 'move to survive, click for a shockwave', it: 'il mouse ti muove, il clic libera l’onda' },
  { id: 'crystals', name: 'Crystals', en: 'move the paddle, break the glass', it: 'il mouse muove la racchetta' },
  { id: 'serpent', name: 'Serpent', en: 'eat the pearls, avoid the jellyfish', it: 'mangia le perle, evita le meduse' },
  { id: 'vortex', name: 'Vortex', en: 'turn around the tube, take the gaps', it: 'gira nel tubo e passa nei varchi' },
  { id: 'tower', name: 'Tower', en: 'click to drop the slab', it: 'un clic posa la lastra' },
] as const

const WORDS = {
  en: { settings: 'Settings', close: 'Close', music: 'Music', effects: 'Effects', glass: 'Panels', play: 'Resume game', pause: 'Pause game', off: 'off', clear: 'clear', hint: 'To hear it, turn on the speaker in the title bar.', of: 'of', behind: 'Games behind the chat', calm: 'Calm background', room: 'Game room', color: 'Color', apply: 'use it', picture: 'Picture', missing: 'That picture can’t be read. Check the path.', bare: 'Your desktop picture can’t be read here, so this is the aurora.', ask: 'Say which picture: /arcade photo C:\\Pictures\\sea.jpg' },
  it: { settings: 'Impostazioni', close: 'Chiudi', music: 'Musica', effects: 'Effetti', glass: 'Pannelli', play: 'Riprendi gioco', pause: 'Pausa gioco', off: 'spento', clear: 'trasparenti', hint: 'Per sentirlo, accendi l’altoparlante nella barra del titolo.', of: 'di', behind: 'Giochi dietro la chat', calm: 'Sfondo calmo', room: 'Sala giochi', color: 'Colore', apply: 'usa', picture: 'Foto', missing: 'Non riesco a leggere quella foto. Controlla il percorso.', bare: 'Qui non riesco a leggere lo sfondo del desktop, quindi vedi l’aurora.', ask: 'Dimmi quale foto: /arcade photo C:\\Pictures\\mare.jpg' },
}

const TOP = 5

type Settings = {
  music: number
  effects: number
  glass: number
  lang: Lang
  // What new sessions start with, and the color, picture and game page the person chose.
  background: BackgroundId
  color: string
  picture: string
  room: string
}

const DEFAULTS: Settings = { music: 3, effects: 3, glass: 0, lang: 'en', background: 'games', color: '#1b2a5e', picture: '', room: '' }

let chosen = 0
let settings: Settings = DEFAULTS
let isOpen = false
let isPaused = false
let background: BackgroundId = 'games'
let pictures: { glass?: string; photo?: string } = {}
let scene = SCENE
const stills: Partial<Record<string, string>> = {}
let note = ''
// Changes made here that are not in the store yet.
let unsaved: Partial<Settings> = {}
let saving = 0

const isGame = (n: unknown): n is number => Number.isInteger(n) && Number(n) >= 0 && Number(n) < GAMES.length

const level = (n: unknown, fallback: number): number => (Number.isInteger(n) ? Math.min(Math.max(Number(n), 0), TOP) : fallback)

const look = (): Look => ({ background, color: settings.color, ...pictures })

async function paint($: EngineInterface) {
  const base: ThemeSetArgs = {
    colors: theme,
    backdrop: { scene: 'arcade', glass: { blur: 0, opacity: 0.02 + settings.glass * 0.12, tint: '#080618' } },
    overrideColorScheme: 'dark',
  }
  // The music belongs to the games: a calm background is silent, but for the effects.
  const sound = soundOf(GAMES[chosen]!.id, background === 'games' ? settings.music : 0, settings.effects)
  // Older builds refuse a whole set over one part they don't know, so fall back part by part.
  const style = styleOf(settings.glass)
  const tries: ThemeSetArgs[] = [{ ...base, style, ...(sound ? { sound } : {}) }, { ...base, style }, base]
  for (const attempt of tries) {
    try {
      await $.theme.set(attempt)
      return
    } catch (error) {
      $.ui.log(String(error))
    }
  }
}

// The game standing still, as a drawing: for pause, for slow graphics cards, and for those who prefer less motion.
async function hold($: EngineInterface) {
  const { id } = GAMES[chosen]!
  if (stills[id] !== undefined) return
  try {
    stills[id] = await $.fs.read(`${$.plugin.root}/stills/${id}.svg`)
  } catch (error) {
    $.ui.log(String(error))
  }
}

async function play($: EngineInterface, number: number) {
  chosen = (number + GAMES.length) % GAMES.length
  isPaused = false
  await hold($)
  if (background !== 'games') await dress($, 'games')
  $.ui.invalidate('ui.render')
  await $.store.set(`game:${await $.session.id()}`, chosen)
  await paint($)
}

// Reads the picture a background needs, once, and builds the scene.
async function prepare($: EngineInterface) {
  const id = background
  // A photo with no path yet has nothing to read.
  if (id === 'glass' || (id === 'photo' && settings.picture !== '')) {
    const path = settings.picture
    const drawing = await readPicture($, id, path)
    // The person may have moved on while the picture was being read.
    if (background !== id || (id === 'photo' && settings.picture !== path)) return
    if (drawing !== undefined) {
      pictures = { ...pictures, [id]: drawing }
      await $.store.set(`scene:${id}`, drawing)
    } else if (id === 'photo') {
      note = WORDS[settings.lang].missing
      pictures = { glass: pictures.glass }
      await $.store.delete('scene:photo')
    } else if (pictures.glass === undefined) {
      note = WORDS[settings.lang].bare
    }
  }
  scene = sceneOf(look())
  $.ui.invalidate('ui.render')
}

// Puts a background on this session, and on the ones opened after it.
async function dress($: EngineInterface, id: BackgroundId, more: Partial<Settings> = {}) {
  background = id
  note = ''
  const saved = save($, { ...more, background: id })
  scene = sceneOf(look())
  $.ui.invalidate('ui.render')
  await saved
  await $.store.set(`background:${await $.session.id()}`, id)
  await paint($)
  await prepare($)
}

const turn = ($: EngineInterface, step: number) => {
  const at = BACKGROUNDS.findIndex(b => b.id === background)
  return dress($, BACKGROUNDS[(at + step + BACKGROUNDS.length) % BACKGROUNDS.length]!.id)
}

async function change($: EngineInterface, next: Partial<Settings>) {
  const saved = save($, next)
  $.ui.invalidate('ui.render')
  await saved
  await paint($)
}

// Whatever is in the store, only values this version can use come out.
const clean = (kept: Partial<Settings> | undefined): Settings => ({
  music: level(kept?.music, DEFAULTS.music),
  effects: level(kept?.effects, DEFAULTS.effects),
  glass: level(kept?.glass, DEFAULTS.glass),
  lang: kept?.lang === 'it' ? 'it' : 'en',
  background: isBackground(kept?.background) ? kept.background : DEFAULTS.background,
  color: readColor(String(kept?.color ?? '')) ?? DEFAULTS.color,
  picture: typeof kept?.picture === 'string' ? kept.picture : '',
  room: typeof kept?.room === 'string' ? kept.room : '',
})

const stored = async ($: EngineInterface) => (await $.store.get('settings')) as Partial<Settings> | undefined

// All open sessions share the settings, so only what changed here is written over what is there now.
async function save($: EngineInterface, next: Partial<Settings>) {
  settings = { ...settings, ...next }
  unsaved = { ...unsaved, ...next }
  saving++
  try {
    settings = clean({ ...(await stored($)), ...unsaved })
    await $.store.set('settings', settings)
  } finally {
    saving--
    if (saving === 0) unsaved = {}
  }
}

// Every session has its own game. A new one gets the next in line.
async function load($: EngineInterface) {
  settings = clean(await stored($))
  const own = await $.store.get(`background:${await $.session.id()}`)
  background = isBackground(own) ? own : settings.background
  const [glass, photo] = [await $.store.get('scene:glass'), await $.store.get('scene:photo')]
  pictures = { ...(typeof glass === 'string' ? { glass } : {}), ...(typeof photo === 'string' ? { photo } : {}) }
  scene = sceneOf(look())
  const key = `game:${await $.session.id()}`
  const saved = await $.store.get(key)
  if (isGame(saved)) {
    chosen = saved
    return
  }
  const next = await $.store.get('next')
  chosen = isGame(next) ? next : 0
  await $.store.set(key, chosen)
  await $.store.set('next', (chosen + 1) % GAMES.length)
}

async function pickColor($: EngineInterface, text: string) {
  const color = readColor(text)
  if (color === undefined) return
  await dress($, 'color', { color })
}

async function pickPicture($: EngineInterface, text: string) {
  await dress($, 'photo', { picture: text.trim().replace(/^"(.*)"$/, '$1') })
}

function toggleSettings($: EngineInterface) {
  isOpen = !isOpen
  $.ui.invalidate('ui.render')
}

function togglePause($: EngineInterface) {
  isPaused = !isPaused
  $.ui.invalidate('ui.render')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await load($)
    await hold($)
    await $.command.register({
      name: 'arcade',
      description: 'The game behind the chat: /arcade rain, /arcade music 3, /arcade effects 0, /arcade pause, /arcade background glass, /arcade color #1b2a5e, /arcade lang it',
    })
    const unpainted = problems.find(line => line.startsWith("Desktop won't paint"))
    if (unpainted !== undefined) $.ui.log(unpainted)
    $.ui.invalidate('ui.render')
    await paint($)
    await $.tool.register({
      name: 'set_background',
      description: 'Changes what is behind the chat in the Claude desktop app. Use it when the person asks for a background, a color, their own picture, or a game behind the chat.',
      inputSchema: {
        type: 'object',
        properties: {
          background: { type: 'string', enum: ['games', ...BACKGROUNDS.map(b => b.id)], description: 'games: a game to play. glass: the desktop picture, blurred. photo: the picture at `picture`. color: the color in `color`.' },
          picture: { type: 'string', description: 'Full path of a picture on this computer. Windows only.' },
          color: { type: 'string', description: 'A color such as #1b2a5e.' },
          game: { type: 'string', enum: GAMES.map(g => g.id) },
          panels: { type: 'integer', minimum: 0, maximum: TOP, description: 'How solid the reply panels are. 0 is the most see-through.' },
        },
      },
    })
    // The desktop picture may have changed since the last time, and versions before 1.5 drew a photo far less sharp.
    if (background === 'glass' || (background === 'photo' && !pictures.photo?.includes('<use'))) void prepare($)
    return next(e)
  })

  on('tool.run', { tool: 'mcp__chat-arcade__set_background' }, async ($, e) => {
    const asked = e as unknown as { background?: unknown; picture?: unknown; color?: unknown; game?: unknown; panels?: unknown }
    if (typeof asked.panels === 'number') await change($, { glass: level(asked.panels, settings.glass) })
    const game = GAMES.findIndex(g => g.id === asked.game)
    if (game >= 0) {
      await play($, game)
      return { result: `${GAMES[game]!.name} is behind the chat.` }
    }
    if (typeof asked.picture === 'string' && asked.picture !== '') {
      await pickPicture($, asked.picture)
      return note === '' ? { result: 'The picture is behind the chat.' } : { deny: note }
    }
    if (typeof asked.color === 'string') {
      const color = readColor(asked.color)
      if (color === undefined) return { deny: 'Give the color like this: #1b2a5e' }
      await pickColor($, color)
      return { result: `The background is ${calm(color)}.` }
    }
    if (asked.background === 'photo' && settings.picture === '') return { deny: 'Give the full path of a picture in `picture`.' }
    if (isBackground(asked.background)) {
      await dress($, asked.background)
      if (note !== '') return { deny: note }
      return { result: `The background is ${asked.background}.` }
    }
    return typeof asked.panels === 'number' ? { result: `The panels are at ${settings.glass} of ${TOP}.` } : { deny: 'Say a background, a picture, a color or a game.' }
  })

  on('command.run', { command: 'arcade' }, async ($, e) => {
    const [word = '', value = ''] = e.args.trim().toLowerCase().split(/\s+/)
    // Paths and links keep their capitals and spaces.
    const rest = e.args.trim().replace(/^\S+\s*/, '').replace(/^"(.*)"$/, '$1')
    if (word === 'background') {
      if (!isBackground(value)) return { text: `Backgrounds: ${BACKGROUNDS.map(b => b.id).join(', ')}, games.` }
      if (value === 'photo' && settings.picture === '') return { text: WORDS[settings.lang].ask }
      await dress($, value)
      return { text: note || `Background: ${value}.` }
    }
    if (word === 'color') {
      const color = readColor(value)
      if (color === undefined) return { text: 'Say a color like this: /arcade color #1b2a5e' }
      await pickColor($, color)
      return { text: `Background: ${color}.` }
    }
    if (word === 'photo') {
      if (rest === '') return { text: WORDS[settings.lang].ask }
      await pickPicture($, rest)
      return { text: note || 'Your picture is behind the chat.' }
    }
    if (word === 'room') {
      if (rest !== '' && !rest.startsWith('https://')) return { text: 'Say a link that starts with https://' }
      await change($, { room: rest })
      return { text: rest === '' ? 'The game room button is gone.' : 'The game room button is above the message box.' }
    }
    if (word === 'music' || word === 'effects') {
      const wanted = value === 'off' ? 0 : value === 'on' ? 3 : Number(value || NaN)
      if (!Number.isInteger(wanted) || wanted < 0 || wanted > TOP) return { text: `Say a number from 0 to ${TOP}: /arcade ${word} 3` }
      await change($, { [word]: wanted })
      return { text: `${WORDS[settings.lang][word]}: ${wanted} / ${TOP}. ${WORDS[settings.lang].hint}` }
    }
    if (word === 'lang') {
      if (value !== 'it' && value !== 'en') return { text: 'Say a language: /arcade lang en, /arcade lang it' }
      await change($, { lang: value })
      return { text: settings.lang === 'it' ? 'Lingua: italiano.' : 'Language: English.' }
    }
    if (word === 'pause' || word === 'resume') {
      if (background !== 'games') return { text: 'No game is behind the chat now. /arcade background games brings them back.' }
      if (isPaused !== (word === 'pause')) togglePause($)
      return { text: isPaused ? 'Paused. /arcade resume brings the game back.' : 'The game is back.' }
    }
    if (word === 'settings') {
      toggleSettings($)
      return { text: 'The settings are above the message box.' }
    }
    const found = GAMES.findIndex(g => g.id === word)
    if (word !== '' && found < 0) return { text: `Games: ${GAMES.map(g => g.id).join(', ')}.` }
    await play($, found >= 0 ? found : chosen + 1)
    return { text: `${GAMES[chosen]!.name}: ${GAMES[chosen]![settings.lang]}.` }
  })

  // The bar above the message box: arrows, and the settings under them.
  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    if (e.props.hasSurvey || (e.surface !== 'desktop' && e.surface !== 'mobile')) return next(e)
    const { Box, Button, Input, Link, Text } = $.ui.resolve(e)
    const game = GAMES[chosen]!
    const words = WORDS[settings.lang]
    const isGames = background === 'games'
    const at = BACKGROUNDS.findIndex(b => b.id === background)
    const calm = BACKGROUNDS[Math.max(at, 0)]!
    const title = isGames ? game.name : calm[settings.lang]
    const hint = isGames
      ? `${chosen + 1} ${words.of} ${GAMES.length}: ${game[settings.lang]}`
      : note || `${at + 1} ${words.of} ${BACKGROUNDS.length}: ${settings.lang === 'it' ? calm.itHint : calm.enHint}`
    const dial = (key: 'music' | 'effects' | 'glass', none: string) => (
      <Box key={key} flexDirection="row" gap="xs" alignItems="center">
        <Text>{words[key]}</Text>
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
            <Text dimColor wrap="end">{hint}</Text>
          </Box>
          {settings.room !== '' ? <Link href={settings.room} label={words.room} /> : null}
          <Button key="settings" label={isOpen ? words.close : words.settings} onPress={() => toggleSettings($)} />
        </Box>
        {background === 'color' ? (
          <Input key="color" label={words.color} placeholder="#1b2a5e" value={settings.color} submitLabel={words.apply} onSubmit={value => pickColor($, value)} />
        ) : null}
        {background === 'photo' ? (
          <Input key="picture" label={words.picture} placeholder="C:\\Pictures\\sea.jpg" value={settings.picture} submitLabel={words.apply} onSubmit={value => pickPicture($, value)} />
        ) : null}
        {isOpen ? (
          <Box flexDirection="row" gap="md" alignItems="center" flexWrap="wrap">
            <Button key="mode" label={isGames ? words.calm : words.behind} onPress={() => dress($, isGames ? 'glass' : 'games')} />
            {isGames ? dial('music', words.off) : null}
            {dial('effects', words.off)}
            {dial('glass', words.clear)}
            {isGames ? <Button key="pause" label={isPaused ? words.play : words.pause} onPress={() => togglePause($)} /> : null}
            <Button key="lang" label={settings.lang === 'it' ? 'English' : 'Italiano'} onPress={() => change($, { lang: settings.lang === 'it' ? 'en' : 'it' })} />
          </Box>
        ) : null}
        {isOpen ? <Text dimColor>{words.hint}</Text> : null}
      </Box>
    )
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') return next(e)
    if (e.props.scene !== 'arcade') return next(e)
    const { Shader, Svg } = $.ui.resolve(e)
    const { id, name } = GAMES[chosen]!
    const still = <Svg source={stills[id] ?? SCENE} alt={stills[id] ? `${name}, standing still` : 'A slow aurora with discs of glass'} />
    if (background !== 'games') return <Svg source={scene} alt="The background you chose" />
    if (isPaused) return still
    // Each file is named inside its own Shader: the app reads the name from the source.
    switch (id) {
      case 'rain':
        return <Shader module="./rain.ts">{still}</Shader>
      case 'orbit':
        return <Shader module="./orbit.ts">{still}</Shader>
      case 'slash':
        return <Shader module="./slash.ts">{still}</Shader>
      case 'dunes':
        return <Shader module="./dunes.ts">{still}</Shader>
      case 'swarm':
        return <Shader module="./swarm.ts">{still}</Shader>
      case 'crystals':
        return <Shader module="./crystals.ts">{still}</Shader>
      case 'serpent':
        return <Shader module="./serpent.ts">{still}</Shader>
      case 'vortex':
        return <Shader module="./vortex.ts">{still}</Shader>
      case 'tower':
        return <Shader module="./tower.ts">{still}</Shader>
      default:
        return <Shader module="./horizon.ts">{still}</Shader>
    }
  })
}

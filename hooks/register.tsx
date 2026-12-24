import type { EngineInterface, Register, ThemeSetArgs } from 'claude-code'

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

const STYLE: ThemeSetArgs['style'] = {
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
    color: '#f3f5ff',
    backgroundColor: '#070a16ea',
    borderColor: '#ffffff24',
    radius: 18,
    paddingX: 18,
    paddingY: 14,
  },
  ToolUse: { color: '#cdd4ef', backgroundColor: '#0a0f20ea', radius: 10, paddingX: 10 },
}

type Lang = 'en' | 'it'

const GAMES = [
  { id: 'horizon', name: 'Horizon', en: 'steer the ship, click to fire', it: 'il mouse guida la nave, il clic spara' },
  { id: 'rain', name: 'Rain', en: 'steer, graze the cars, click for nitro', it: 'il mouse sterza, sfiora le auto, il clic dà il nitro' },
  { id: 'orbit', name: 'Orbit', en: 'click to leap to the next world', it: 'un clic per saltare sul prossimo pianeta' },
  { id: 'slash', name: 'Slash', en: 'slice the gems, spare the dark ones', it: 'taglia le gemme col mouse, evita quelle scure' },
  { id: 'dunes', name: 'Dunes', en: 'hold to dive, let go to fly', it: 'tieni premuto per scendere, lascia per volare' },
  { id: 'swarm', name: 'Swarm', en: 'move to survive, click for a shockwave', it: 'il mouse ti muove, il clic libera l’onda' },
  { id: 'crystals', name: 'Crystals', en: 'move the paddle, break the glass', it: 'il mouse muove la racchetta' },
  { id: 'serpent', name: 'Serpent', en: 'eat the pearls, avoid the red urchins', it: 'mangia le perle, evita i ricci rossi' },
  { id: 'vortex', name: 'Vortex', en: 'turn around the tube, take the gaps', it: 'gira nel tubo e passa nei varchi' },
  { id: 'tower', name: 'Tower', en: 'click to drop the slab', it: 'un clic posa la lastra' },
] as const

const WORDS = {
  en: { settings: 'Settings', close: 'Close', music: 'Music', effects: 'Effects', glass: 'Panels', play: 'Resume game', pause: 'Pause game', off: 'off', clear: 'clear', hint: 'To hear it, turn on the speaker in the title bar.', of: 'of' },
  it: { settings: 'Impostazioni', close: 'Chiudi', music: 'Musica', effects: 'Effetti', glass: 'Pannelli', play: 'Riprendi gioco', pause: 'Pausa gioco', off: 'spento', clear: 'trasparenti', hint: 'Per sentirlo, accendi l’altoparlante nella barra del titolo.', of: 'di' },
}

const TOP = 5

type Settings = { music: number; effects: number; glass: number; lang: Lang }

const DEFAULTS: Settings = { music: 3, effects: 3, glass: 1, lang: 'en' }

let chosen = 0
let settings: Settings = DEFAULTS
let isOpen = false
let isPaused = false

const isGame = (n: unknown): n is number => Number.isInteger(n) && Number(n) >= 0 && Number(n) < GAMES.length

const level = (n: unknown, fallback: number): number => (Number.isInteger(n) ? Math.min(Math.max(Number(n), 0), TOP) : fallback)

async function paint($: EngineInterface) {
  const base: ThemeSetArgs = {
    colors: theme,
    backdrop: { scene: 'arcade', glass: { blur: 0, opacity: 0.02 + settings.glass * 0.12, tint: '#080618' } },
    overrideColorScheme: 'dark',
  }
  const sound = soundOf(GAMES[chosen]!.id, settings.music, settings.effects)
  // Older builds refuse a whole set over one part they don't know, so fall back part by part.
  const tries: ThemeSetArgs[] = [{ ...base, style: STYLE, ...(sound ? { sound } : {}) }, { ...base, style: STYLE }, base]
  for (const look of tries) {
    try {
      await $.theme.set(look)
      return
    } catch (error) {
      $.ui.log(String(error))
    }
  }
}

async function play($: EngineInterface, number: number) {
  chosen = (number + GAMES.length) % GAMES.length
  isPaused = false
  $.ui.invalidate('ui.render')
  await $.store.set(`game:${await $.session.id()}`, chosen)
  await paint($)
}

async function change($: EngineInterface, next: Partial<Settings>) {
  settings = { ...settings, ...next }
  $.ui.invalidate('ui.render')
  await $.store.set('settings', settings)
  await paint($)
}

// Every session has its own game. A new one gets the next in line.
async function load($: EngineInterface) {
  const kept = (await $.store.get('settings')) as Partial<Settings> | undefined
  settings = {
    music: level(kept?.music, DEFAULTS.music),
    effects: level(kept?.effects, DEFAULTS.effects),
    glass: level(kept?.glass, DEFAULTS.glass),
    lang: kept?.lang === 'it' ? 'it' : 'en',
  }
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
    await $.command.register({
      name: 'arcade',
      description: 'The game behind the chat: /arcade rain, /arcade music 3, /arcade effects 0, /arcade pause, /arcade lang it',
    })
    const unpainted = problems.find(line => line.startsWith("Desktop won't paint"))
    if (unpainted !== undefined) $.ui.log(unpainted)
    $.ui.invalidate('ui.render')
    await paint($)
    return next(e)
  })

  on('command.run', { command: 'arcade' }, async ($, e) => {
    const [word = '', value = ''] = e.args.trim().toLowerCase().split(/\s+/)
    if (word === 'music' || word === 'effects') {
      const wanted = value === 'off' ? 0 : value === 'on' ? 3 : Number(value || NaN)
      if (!Number.isInteger(wanted) || wanted < 0 || wanted > TOP) return { text: `Say a number from 0 to ${TOP}: /arcade ${word} 3` }
      await change($, { [word]: wanted })
      return { text: `${WORDS[settings.lang][word]}: ${wanted} / ${TOP}. ${WORDS[settings.lang].hint}` }
    }
    if (word === 'lang') {
      await change($, { lang: value === 'it' ? 'it' : 'en' })
      return { text: settings.lang === 'it' ? 'Lingua: italiano.' : 'Language: English.' }
    }
    if (word === 'pause' || word === 'resume') {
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
    const { Box, Button, Text } = $.ui.resolve(e)
    const game = GAMES[chosen]!
    const words = WORDS[settings.lang]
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
          <Button key="back" label="◀" onPress={() => play($, chosen - 1)} />
          <Text bold>{game.name}</Text>
          <Button key="next" label="▶" onPress={() => play($, chosen + 1)} />
          <Box flexGrow={1}>
            <Text dimColor wrap="end">{`${chosen + 1} ${words.of} ${GAMES.length}: ${game[settings.lang]}`}</Text>
          </Box>
          <Button key="settings" label={isOpen ? words.close : words.settings} onPress={() => toggleSettings($)} />
        </Box>
        {isOpen ? (
          <Box flexDirection="row" gap="md" alignItems="center" flexWrap="wrap">
            {dial('music', words.off)}
            {dial('effects', words.off)}
            {dial('glass', words.clear)}
            <Button key="pause" label={isPaused ? words.play : words.pause} onPress={() => togglePause($)} />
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
    const still = <Svg source={SCENE} alt="A slow aurora with discs of glass" />
    if (isPaused) return still
    // Each file is named inside its own Shader: the app reads the name from the source.
    switch (GAMES[chosen]!.id) {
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

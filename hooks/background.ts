import type { EngineInterface } from 'claude-code'

import { drawing, type Points } from './drawing'
import { SCENE } from './scene'

// The calm backgrounds of the chat. `games` puts a game there instead.
export const BACKGROUNDS = [
  { id: 'glass', en: 'Glass', it: 'Vetro', enHint: 'your desktop picture through frosted glass', itHint: 'il tuo sfondo del desktop dietro un vetro satinato' },
  { id: 'aurora', en: 'Aurora', it: 'Aurora', enHint: 'slow lights and glass discs', itHint: 'luci lente e dischi di vetro' },
  { id: 'night', en: 'Night', it: 'Notte', enHint: 'deep blue mist', itHint: 'nebbia blu intenso' },
  { id: 'ocean', en: 'Ocean', it: 'Oceano', enHint: 'teal and green mist', itHint: 'nebbia verde acqua' },
  { id: 'sunset', en: 'Sunset', it: 'Tramonto', enHint: 'warm orange and pink mist', itHint: 'nebbia arancio e rosa' },
  { id: 'forest', en: 'Forest', it: 'Foresta', enHint: 'moss green mist', itHint: 'nebbia verde muschio' },
  { id: 'color', en: 'My color', it: 'Il mio colore', enHint: 'any color you like, such as #1b2a5e', itHint: 'il colore che vuoi, come #1b2a5e' },
  { id: 'photo', en: 'My picture', it: 'La mia foto', enHint: 'your own picture, from this computer', itHint: 'una tua foto, presa dal computer' },
] as const

export type BackgroundId = (typeof BACKGROUNDS)[number]['id'] | 'games'

export const isBackground = (id: unknown): id is BackgroundId => id === 'games' || BACKGROUNDS.some(b => b.id === id)

// Three soft lights that wander for a minute at a time over a dark base.
const mist = (base: string, one: string, two: string, three: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<style>
.a{animation:a 52s ease-in-out infinite alternate}
.b{animation:b 64s ease-in-out infinite alternate}
.c{animation:c 76s ease-in-out infinite alternate}
@keyframes a{from{transform:translate(-60px,-20px)}to{transform:translate(180px,90px)}}
@keyframes b{from{transform:translate(80px,40px)}to{transform:translate(-190px,-70px)}}
@keyframes c{from{transform:translate(-50px,50px)}to{transform:translate(150px,-90px)}}
</style>
<defs>
<radialGradient id="ga"><stop offset="0" stop-color="${one}" stop-opacity=".62"/><stop offset=".5" stop-color="${one}" stop-opacity=".2"/><stop offset="1" stop-color="${one}" stop-opacity="0"/></radialGradient>
<radialGradient id="gb"><stop offset="0" stop-color="${two}" stop-opacity=".55"/><stop offset=".5" stop-color="${two}" stop-opacity=".18"/><stop offset="1" stop-color="${two}" stop-opacity="0"/></radialGradient>
<radialGradient id="gc"><stop offset="0" stop-color="${three}" stop-opacity=".5"/><stop offset=".5" stop-color="${three}" stop-opacity=".16"/><stop offset="1" stop-color="${three}" stop-opacity="0"/></radialGradient>
</defs>
<rect width="1600" height="1000" fill="${base}"/>
<g class="a"><ellipse cx="260" cy="180" rx="820" ry="560" fill="url(#ga)"/></g>
<g class="b"><ellipse cx="1380" cy="820" rx="880" ry="600" fill="url(#gb)"/></g>
<g class="c"><ellipse cx="1240" cy="120" rx="620" ry="420" fill="url(#gc)"/></g>
</svg>`

const MISTS = {
  night: mist('#05070f', '#2b4bd0', '#5a35b8', '#1779a8'),
  ocean: mist('#030b0f', '#0d8f9c', '#0c6a78', '#12a07c'),
  sunset: mist('#0f0609', '#c4512b', '#a82c6a', '#c98a2c'),
  forest: mist('#050b07', '#2c7a43', '#5d7f2a', '#13786a'),
}

const HEX = /^#[0-9a-f]{6}$/

// `#abc`, `abc` and `#aabbcc` all count.
export function readColor(text: string): string | undefined {
  const raw = text.trim().toLowerCase().replace(/^#/, '')
  const full = raw.length === 3 ? [...raw].map(c => c + c).join('') : raw
  return HEX.test(`#${full}`) ? `#${full}` : undefined
}

// The words are white, so a bright color is darkened until they read well.
export function calm(color: string): string {
  let parts = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255)
  const light = () => {
    const [r = 0, g = 0, b = 0] = parts.map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  while (light() > 0.1) parts = parts.map(v => v * 0.94)
  return `#${parts.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`
}

const plain = (color: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="none"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".07"/><stop offset=".5" stop-color="#ffffff" stop-opacity="0"/><stop offset=".5" stop-color="#000000" stop-opacity="0"/><stop offset="1" stop-color="#000000" stop-opacity=".25"/></linearGradient></defs><rect width="1600" height="1000" fill="${calm(color)}"/><rect width="1600" height="1000" fill="url(#g)"/></svg>`

const WIDE = 40
const TALL = 25

// A picture as a small mosaic, blurred: the app takes no photos in a scene, and frosted glass needs no more.
export function frosted({ rgb }: Points): string | undefined {
  if (rgb.length !== WIDE * TALL * 3) return undefined
  let tiles = ''
  for (let i = 0; i < WIDE * TALL; i++) {
    const color = [0, 1, 2].map(k => rgb[i * 3 + k]!.toString(16).padStart(2, '0')).join('')
    tiles += `<path d="M${i % WIDE} ${Math.floor(i / WIDE)}h1.1v1.1h-1.1z" fill="#${color}"/>`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="1 1 ${WIDE - 2} ${TALL - 2}" preserveAspectRatio="xMidYMid slice"><defs><filter id="f" x="0" y="0" width="1" height="1"><feGaussianBlur stdDeviation=".75"/></filter><linearGradient id="s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".1"/><stop offset=".35" stop-color="#ffffff" stop-opacity="0"/><stop offset="1" stop-color="#ffffff" stop-opacity=".05"/></linearGradient></defs><g filter="url(#f)">${tiles}</g><rect width="${WIDE}" height="${TALL}" fill="#05070f" fill-opacity=".58"/><rect width="${WIDE}" height="${TALL}" fill="url(#s)"/></svg>`
}

const PHOTO_WIDE = 480
const PHOTO_TALL = 300
const LONGEST = 118_000

// Shrinks a picture with what Windows has built in. With no path it takes the desktop picture.
const shrinker = (wide: number, tall: number) => `$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$p=$env:ARCADE_PICTURE
if(-not $p){
$p=(Get-ItemProperty 'HKCU:\\Control Panel\\Desktop').WallPaper
if(-not $p -or -not (Test-Path -LiteralPath $p)){$p=Join-Path $env:APPDATA 'Microsoft\\Windows\\Themes\\TranscodedWallpaper'}
}
$i=[Drawing.Image]::FromFile($p)
foreach($n in $i.PropertyIdList){if($n -eq 274){$o=$i.GetPropertyItem(274).Value[0];$r=@{2='RotateNoneFlipX';3='Rotate180FlipNone';4='Rotate180FlipX';5='Rotate90FlipX';6='Rotate90FlipNone';7='Rotate270FlipX';8='Rotate270FlipNone'}[[int]$o];if($r){$i.RotateFlip($r)}}}
$b=New-Object Drawing.Bitmap ${wide},${tall},([Drawing.Imaging.PixelFormat]::Format32bppRgb)
$g=[Drawing.Graphics]::FromImage($b)
$g.InterpolationMode='HighQualityBicubic'
$g.PixelOffsetMode='Half'
$k=[Math]::Max(${wide}/$i.Width,${tall}/$i.Height)
$w=${wide}/$k
$h=${tall}/$k
$g.DrawImage($i,(New-Object Drawing.Rectangle 0,0,${wide},${tall}),[single](($i.Width-$w)/2),[single](($i.Height-$h)/2),[single]$w,[single]$h,'Pixel')
$d=$b.LockBits((New-Object Drawing.Rectangle 0,0,${wide},${tall}),'ReadOnly',$b.PixelFormat)
$a=New-Object byte[] (${wide * tall * 4})
[Runtime.InteropServices.Marshal]::Copy($d.Scan0,$a,0,$a.Length)
[Convert]::ToBase64String($a)`

// The colors of a picture, or undefined where it can't be read (no Windows, no such file).
async function shrink($: EngineInterface, path: string, wide: number, tall: number): Promise<Points | undefined> {
  try {
    const { exitCode, stdout } = await $.process.run(['powershell', '-NoProfile', '-NonInteractive', '-Command', shrinker(wide, tall)], {
      env: { ARCADE_PICTURE: path },
      timeoutMs: 20_000,
    })
    if (exitCode !== 0) return undefined
    // Blue, green, red and an unused byte for each point.
    const bytes = atob(stdout.trim())
    if (bytes.length !== wide * tall * 4) return undefined
    const rgb = new Uint8Array(wide * tall * 3)
    for (let i = 0; i < wide * tall; i++) for (const k of [0, 1, 2]) rgb[i * 3 + k] = bytes.charCodeAt(i * 4 + 2 - k)
    return { rgb, wide, tall }
  } catch {
    return undefined
  }
}

// The desktop picture behind frosted glass, or the person's own picture drawn sharp.
// `goOn` is asked now and then while a photo is drawn: whether it is still wanted.
export async function readPicture($: EngineInterface, id: 'glass' | 'photo', path: string, goOn: () => Promise<boolean>): Promise<string | undefined> {
  const points = await (id === 'glass' ? shrink($, '', WIDE, TALL) : shrink($, path, PHOTO_WIDE, PHOTO_TALL))
  try {
    return points === undefined ? undefined : id === 'glass' ? frosted(points) : await drawing(points, LONGEST, goOn)
  } catch {
    return undefined
  }
}

export type Look = { background: BackgroundId; color: string; glass?: string; photo?: string }

// What to draw. The aurora stands in for a picture that isn't there.
export function sceneOf(look: Look): string {
  switch (look.background) {
    case 'night':
    case 'ocean':
    case 'sunset':
    case 'forest':
      return MISTS[look.background]
    case 'color':
      return plain(look.color)
    case 'glass':
      return look.glass || SCENE
    case 'photo':
      return look.photo || SCENE
    default:
      return SCENE
  }
}

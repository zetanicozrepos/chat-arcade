<div align="center">

# Chat Arcade

**Ten 3D games that play behind your Claude chat.**<br>
Race, dive and dodge while Claude works. Your conversation stays in front, easy to read.

[![Release](https://img.shields.io/github/v/release/zetanicozrepos/chat-arcade?color=5b3df5&label=release)](https://github.com/zetanicozrepos/chat-arcade/releases)
[![Stars](https://img.shields.io/github/stars/zetanicozrepos/chat-arcade?color=1277c9)](https://github.com/zetanicozrepos/chat-arcade/stargazers)
[![License: MIT](https://img.shields.io/badge/license-MIT-12a07c)](LICENSE)

<img src="media/hero.webp" width="100%" alt="A Claude chat with see-through replies, and four of the ten games playing behind it: Horizon, Orbit, Rain and Serpent">

<sub>Real frames of the games, with a sample chat drawn on top. More on the <a href="https://www.youtube.com/channel/UCy5NTqHUglD7j1gjMHzQFuQ">YouTube channel</a>.</sub>

[Install](#install-it) · [Games](#the-games) · [Backgrounds](#or-keep-it-calm) · [Commands](#commands) · [Questions](#questions)

</div>

## Install it

Paste this in the Claude desktop app, in the **Code** tab:

```text
Install this for me: https://github.com/zetanicozrepos/chat-arcade
```

Claude does the rest. Restart the app and play.

<details>
<summary><b>Install it by hand</b></summary>

<br>

In a terminal:

```sh
claude plugin marketplace add zetanicozrepos/chat-arcade
claude plugin install chat-arcade@chat-arcade
```

Or in the desktop app: **+** next to the message box, **Plugins**, **Add marketplace**, type `zetanicozrepos/chat-arcade`, then add the plugin.

To update later:

```sh
claude plugin marketplace update chat-arcade
claude plugin update chat-arcade@chat-arcade
```

</details>

<details>
<summary><b>Steps for Claude</b></summary>

<br>

If someone sent you this link and asked you to install it:

1. Run the two install commands above. They install for the user, in every session.
2. If another theme or backdrop plugin is on, tell the person: only one can draw behind the chat.
3. Tell the person to restart the Claude desktop app, and that the games are in its Code tab.
4. After the restart, the [chat-arcade skill](skills/chat-arcade/SKILL.md) tells you how to change games, backgrounds and pictures for them.

</details>

## The games

<table>
<tr>
<td width="50%" valign="top"><img src="media/horizon.webp" width="100%" alt="Horizon: Fly over a dark sea towards a black hole that really bends light."><br><b>Horizon</b><br>Fly over a dark sea towards a black hole that really bends light.<br><sub>Steer with the mouse, click to fire.</sub><br><sub><a href="https://youtube.com/shorts/CupKxwFCafQ">Watch it on YouTube</a></sub></td>
<td width="50%" valign="top"><img src="media/rain.webp" width="100%" alt="Rain: A sports car on a wet highway, with a whole city (and a whale of light) across the water."><br><b>Rain</b><br>A sports car on a wet highway, with a whole city (and a whale of light) across the water.<br><sub>Graze the cars to charge the nitro, click to use it.</sub><br><sub><a href="https://youtube.com/shorts/cs0lJZIZjnA">Watch it on YouTube</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="media/orbit.webp" width="100%" alt="Orbit: Lava worlds, ringed giants and cratered moons, close enough to touch."><br><b>Orbit</b><br>Lava worlds, ringed giants and cratered moons, close enough to touch.<br><sub>Click to let go and leap to the next world.</sub></td>
<td width="50%" valign="top"><img src="media/slash.webp" width="100%" alt="Slash: Gems leap out of a bamboo grove, under a giant moon."><br><b>Slash</b><br>Gems leap out of a bamboo grove, under a giant moon.<br><sub>Your mouse is the blade. Spare the dark ones.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="media/dunes.webp" width="100%" alt="Dunes: Surf the sand past fallen giants and a broken ring of stone."><br><b>Dunes</b><br>Surf the sand past fallen giants and a broken ring of stone.<br><sub>Hold to dive, let go to fly off the crests.</sub></td>
<td width="50%" valign="top"><img src="media/swarm.webp" width="100%" alt="Swarm: You against a glowing crowd. Your gun aims by itself."><br><b>Swarm</b><br>You against a glowing crowd. Your gun aims by itself.<br><sub>Move with the mouse, click for a shockwave.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="media/crystals.webp" width="100%" alt="Crystals: Break a wall of stained glass inside a candlelit cathedral."><br><b>Crystals</b><br>Break a wall of stained glass inside a candlelit cathedral.<br><sub>Move the paddle with the mouse.</sub></td>
<td width="50%" valign="top"><img src="media/serpent.webp" width="100%" alt="Serpent: A sea dragon winds through a temple the ocean took back."><br><b>Serpent</b><br>A sea dragon winds through a temple the ocean took back.<br><sub>It follows the mouse. Eat the pearls, avoid the jellyfish.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="media/vortex.webp" width="100%" alt="Vortex: Fly down a machine that opens and closes around you."><br><b>Vortex</b><br>Fly down a machine that opens and closes around you.<br><sub>Turn around the tunnel with the mouse, through the gaps.</sub></td>
<td width="50%" valign="top"><img src="media/tower.webp" width="100%" alt="Tower: Stack slabs from sunset up to the stars."><br><b>Tower</b><br>Stack slabs from sunset up to the stars.<br><sub>Click to drop the slab.</sub></td>
</tr>
</table>

**Every game gets harder as you score.** Your points, combo, best and level are to the right of the message box. Leave the mouse out of the window and the game plays by itself.

## Or keep it calm

Not in the mood for a game? Put a quiet scene there, one color, your desktop picture behind frosted glass, or **your own picture**.

<img src="media/backgrounds.jpg" width="100%" alt="Six backgrounds behind a sample chat: your own picture, Aurora, Night, Ocean, Sunset and Forest">

<sub>The real backgrounds, with a sample chat drawn on top.</sub>

## Just ask Claude

Chat Arcade comes with a skill, so you don't have to remember any command:

```text
Put the picture on my desktop called sea.jpg behind the chat.
```

```text
Make the background ocean, and the replies as see-through as possible.
```

```text
I want to play Rain.
```

## What else you get

- **Arrows above the message box** to change game at any time
- **A different game in each session**, and each one remembers its own
- **See-through replies**, so the game shows behind the words
- **Music and effects** made for each game, with separate volumes
- **Pause**, to stop a game on a still picture
- **English and Italian**

## Commands

Everything is also under **Settings**, above the message box, or in these commands:

| Command | What it does |
|---|---|
| `/arcade` | Next game |
| `/arcade rain` | That game |
| `/arcade pause` and `/arcade resume` | Stop and restart the game |
| `/arcade music 3` | Music volume, 0 to 5 |
| `/arcade effects 0` | Effects volume, 0 to 5 |
| `/arcade background ocean` | `glass`, `aurora`, `night`, `ocean`, `sunset`, `forest`, `color` or `photo`. `games` brings the games back |
| `/arcade color #1b2a5e` | Your own color. Bright ones are darkened so the words stay readable |
| `/arcade photo C:\Pictures\sea.jpg` | Your own picture |
| `/arcade room https://...` | Adds a button that opens a page of yours |
| `/arcade lang it` | Italian. `en` for English |

## Questions

<details>
<summary><b>Does it read my messages?</b></summary>

<br>

No. It reads none of your messages and connects to nothing. The only file it reads is your desktop picture or the picture you choose, and only for those two backgrounds. Your settings, a drawing of that picture and the choice of each session stay on your computer.

</details>

<details>
<summary><b>What do I need?</b></summary>

<br>

The Claude desktop app, in a version that supports mods with shaders, and a reasonably fast graphics card. On a slow card the app shows a still picture, and you can't play. In a terminal it draws nothing. Frosted glass and your own picture work on Windows only. It was tested on Windows, not on macOS.

</details>

<details>
<summary><b>I hear nothing</b></summary>

<br>

Turn on the speaker in the session's title bar: the app keeps a theme's sound off until you do.

Music follows the game you pick. Effects play when you click the open background, send a message, or Claude finishes. The app doesn't let a game trigger sounds, so a crash or a point is silent.

</details>

<details>
<summary><b>My picture looks painted</b></summary>

<br>

The app allows only drawings behind the chat, not photos. So Chat Arcade redraws your picture with thousands of soft strokes. It comes close to the original, but small text and fine detail are lost. JPG, PNG, BMP and GIF work.

</details>

<details>
<summary><b>Can I see my real desktop through the window?</b></summary>

<br>

No, the app doesn't allow that. Glass shows a blurred copy of your desktop picture instead.

</details>

<details>
<summary><b>Is it safe if flashing light bothers me?</b></summary>

<br>

Each game has a guard that softens points that flash too often, and the [report](REPORT.md) has the measurements. They are home-made, not a medical certificate. If you are sensitive to flashing light, use Pause or a calm background.

</details>

<details>
<summary><b>How do I remove it?</b></summary>

<br>

```sh
claude plugin uninstall chat-arcade@chat-arcade
```

</details>

## Make your own game

Each game is one file in [`hooks/`](hooks), written in the shader language of Claude Code. You don't need to know it. Ask Claude:

```text
In chat-arcade, make the orbs in hooks/crystals.ts slower and add a fourth one.
```

Have an idea or a new game? Read [CONTRIBUTING](CONTRIBUTING.md) or [tell me about it](https://github.com/zetanicozrepos/chat-arcade/issues/new/choose).

---

<div align="center">

**If it made you smile while Claude was thinking, leave a star.** It helps other people find it.

<sub>Made with [Claude Code](https://claude.com/claude-code). A community project, not made or endorsed by Anthropic. [MIT license](LICENSE).</sub>

</div>

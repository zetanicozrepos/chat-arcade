<div align="center">

# Chat Arcade

**Ten 3D games that play behind your Claude chat.**<br>
Race, dive and dodge while Claude works. Your conversation stays in front, easy to read.

[![Release](https://img.shields.io/github/v/release/zetanicozrepos/chat-arcade?color=5b3df5&label=release)](https://github.com/zetanicozrepos/chat-arcade/releases)
[![Stars](https://img.shields.io/github/stars/zetanicozrepos/chat-arcade?color=1277c9)](https://github.com/zetanicozrepos/chat-arcade)
[![License: MIT](https://img.shields.io/badge/license-MIT-12a07c)](LICENSE)

<img src="media/hero.webp" width="100%" alt="A Claude chat with see-through replies, and six of the ten games playing behind it: Horizon, Tower, Serpent, Orbit, Crystals and Rain">

<sub>Real frames of the games, with a sample chat drawn on top. More on the <a href="https://www.youtube.com/channel/UCy5NTqHUglD7j1gjMHzQFuQ">YouTube channel</a>.</sub>

[Install](#install-it) · [Games](#the-games) · [Backgrounds](#or-keep-it-calm) · [Commands](#commands) · [Questions](#questions)

</div>

## Install it

In the Claude desktop app, open the **Code** tab, start a session on your computer (**Local**, not **Cloud**) and paste this:

```text
Install this for me: https://github.com/zetanicozrepos/chat-arcade
```

Claude does the rest. If it asks, let it open this page and run the install commands. Then start a new session, send it a first message, such as "hello", and play.

<details>
<summary><b>Install it by hand</b></summary>

<br>

In the desktop app, in a session on your computer: press **+** next to the message box and choose **Add plugins**, or **Plugins** and then **Browse plugins**. On the page that opens, press the **Add** button, choose **Add marketplace** and type `zetanicozrepos/chat-arcade`. Then add chat-arcade, start a new session and send it a message.

Or in a terminal, if you have the Claude Code command line and [Git](https://git-scm.com/downloads):

```sh
claude plugin marketplace add zetanicozrepos/chat-arcade
claude plugin install chat-arcade@chat-arcade
```

To update later, ask Claude to update the chat-arcade plugin, or run these two and start a new session:

```sh
claude plugin marketplace update chat-arcade
claude plugin update chat-arcade@chat-arcade
```

If you installed it from the ZIP, these commands find nothing new. Download the ZIP again, unpack it over the same folder and start a new session.

</details>

<details>
<summary><b>Steps for Claude</b></summary>

<br>

If someone sent you this link and asked you to install it:

1. Check that this session runs on the person's computer. In a cloud, SSH or WSL session the games don't show: ask the person to start a **Local** session and to paste the link there.
2. Run the two install commands above. They install for the user, in every session.
3. If `claude` is not found, the person has the desktop app without the command line. The app's own engine takes the same commands. In Bash write `"$CLAUDE_CODE_EXECPATH"` in place of `claude`, in PowerShell `& (Get-Process -Id $env:CLAUDE_PID).Path`.
4. If the first command answers `Command 'git' not found`, the person has no Git. Offer to install it (on Windows, `winget install --id Git.Git -e`), then ask them to quit the app, open it again and paste the link once more. If they'd rather not, download this repository as a ZIP, unpack it in a folder that stays, and write that folder in place of `zetanicozrepos/chat-arcade`.
5. If another theme or backdrop plugin is on, tell the person: only one can draw behind the chat.
6. Tell the person to start a new session in the Code tab and to send it a first message, such as "hello": the game appears with it, not before. If it doesn't, they can quit the app and open it again.
7. In new sessions, the [chat-arcade skill](skills/chat-arcade/SKILL.md) tells you how to change games, backgrounds and pictures for them.

</details>

## The games

<table>
<tr>
<td width="50%" valign="top"><img src="media/horizon.webp" width="100%" alt="Horizon: Fly over a dark sea toward a black hole that really bends light."><br><b>Horizon</b><br>Fly over a dark sea toward a black hole that really bends light.<br><sub>Steer with the mouse, click to fire.</sub><br><sub><a href="https://youtube.com/shorts/CupKxwFCafQ">Watch it on YouTube</a></sub></td>
<td width="50%" valign="top"><img src="media/rain.webp" width="100%" alt="Rain: A sports car on a wet highway, with a whole city (and a whale of light) across the water."><br><b>Rain</b><br>A sports car on a wet highway, with a whole city (and a whale of light) across the water.<br><sub>Steer with the mouse. Pass close to the cars to charge the nitro, click to use it.</sub><br><sub><a href="https://youtube.com/shorts/cs0lJZIZjnA">Watch it on YouTube</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="media/orbit.webp" width="100%" alt="Orbit: Lava worlds, ringed giants and cratered moons, close enough to touch."><br><b>Orbit</b><br>Lava worlds, ringed giants and cratered moons, close enough to touch.<br><sub>Click to let go and leap to the next world.</sub></td>
<td width="50%" valign="top"><img src="media/slash.webp" width="100%" alt="Slash: Gems leap out of a bamboo grove, under a giant moon."><br><b>Slash</b><br>Gems leap out of a bamboo grove, under a giant moon.<br><sub>Your mouse is the blade. Spare the dark ones.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="media/dunes.webp" width="100%" alt="Dunes: Surf the sand past fallen giants and a broken ring of stone."><br><b>Dunes</b><br>Surf the sand past fallen giants and a broken ring of stone.<br><sub>Hold to dive, let go to fly off the crests. Stay ahead of the sandstorm.</sub></td>
<td width="50%" valign="top"><img src="media/swarm.webp" width="100%" alt="Swarm: Hold out against a glowing swarm, from a broken moon to a spiral galaxy."><br><b>Swarm</b><br>Hold out against a glowing swarm, from a broken moon to a spiral galaxy.<br><sub>Move with the mouse, click for a shockwave. Your gun aims by itself.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="media/crystals.webp" width="100%" alt="Crystals: Break a wall of stained glass inside a candlelit cathedral."><br><b>Crystals</b><br>Break a wall of stained glass inside a candlelit cathedral.<br><sub>Move the paddle with the mouse.</sub></td>
<td width="50%" valign="top"><img src="media/serpent.webp" width="100%" alt="Serpent: A sea dragon winds through a temple the ocean took back."><br><b>Serpent</b><br>A sea dragon winds through a temple the ocean took back.<br><sub>It follows the mouse. Eat the pearls, avoid the jellyfish.</sub><br><sub><a href="https://youtube.com/shorts/5OX-xOgZqzM">Watch it on YouTube</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="media/vortex.webp" width="100%" alt="Vortex: Fly down a machine that opens and closes around you."><br><b>Vortex</b><br>Fly down a machine that opens and closes around you.<br><sub>Circle the tunnel with the mouse and slip through the gaps.</sub></td>
<td width="50%" valign="top"><img src="media/tower.webp" width="100%" alt="Tower: Build a palace above the clouds, one floor at a time."><br><b>Tower</b><br>Build a palace above the clouds, one floor at a time.<br><sub>Click to drop the floor. What hangs over is cut off. Miss the tower, and you build a new one.</sub></td>
</tr>
</table>

**Every game gets harder as you score.** To the right of the message box are your points, with a bar for the combo above and your best and your level below. A mistake costs points, but there is no game over: only in Tower a floor that misses takes them all. Points and best are not kept: they start from zero again after a pause, a calm background, a change of game or graphics, and when you open another session and come back. Leave the mouse out of the window and the game plays by itself.

## Or keep it calm

Not in the mood for a game? Press **Settings** above the message box, then **Calm background**, and choose with the arrows: a quiet scene, one color or, on Windows, your desktop picture behind frosted glass and **your own picture**. New sessions start with the last one you chose. **Games behind the chat** brings the games back.

<img src="media/backgrounds.jpg" width="100%" alt="A mountain lake behind a sample chat, as your own picture. Beside it six more backgrounds: your desktop behind frosted glass, Aurora, Night, Ocean, Sunset and Forest">

<sub>The real backgrounds, with a sample chat drawn on top. The lake was made for this page.</sub>

## Just ask Claude

Chat Arcade comes with a skill, so you don't have to remember any command:

```text
Put sea.jpg from my desktop behind the chat.
```

```text
Make the background ocean, and the replies easier to read.
```

```text
I want to play Rain.
```

```text
Turn the music off.
```

## What else you get

- **Arrows above the message box** to change game at any time
- **A different game in each session**, and each one remembers its own. The color and the picture are the same in all of them
- **See-through replies**, so the game shows behind the words
- **Music and effects** made for each game, with separate volumes
- **Pause**, to put a still picture in place of the game and stop the music
- **Light graphics**, so that the games also move on a laptop without a fast graphics card
- **English and Italian**

## Commands

Music, effects, panels, graphics, pause and language are also under **Settings**, above the message box. While Claude is working, use those buttons: a command typed then waits until Claude has finished.

| Command | What it does |
|---|---|
| `/arcade` | Next game |
| `/arcade rain` | That game |
| `/arcade pause` and `/arcade resume` | Stop and restart the game |
| `/arcade music 3` | Music volume, 0 to 5 |
| `/arcade effects 0` | Effects volume, 0 to 5 |
| `/arcade panels 2` | How solid the replies are, from 0 (the most see-through, where it starts) to 5 |
| `/arcade lite` | Light graphics, for a computer where the games stand still or run slowly. `/arcade full` goes back |
| `/arcade background ocean` | `glass`, `aurora`, `night`, `ocean`, `sunset`, `forest`, `color` or `photo`. `games` brings the games back |
| `/arcade color #1b2a5e` | Your own color. Bright ones are darkened so the words stay readable |
| `/arcade photo C:\Pictures\sea.jpg` | Your own picture, on Windows only. `/arcade photo off` forgets it |
| `/arcade room https://...` | Adds a **Game room** button that opens the web page you give. `/arcade room` alone removes it |
| `/arcade lang it` | Italian. `en` for English |
| `/arcade settings` | Opens or closes the settings above the message box |

## Questions

<details>
<summary><b>Does it read my messages?</b></summary>

<br>

No. It reads none of your messages and connects to nothing. The only file of yours it reads is your desktop picture or the picture you choose, and only for those two backgrounds. Your settings, a drawing of that picture and the choice of each session stay on your computer.

</details>

<details>
<summary><b>What do I need?</b></summary>

<br>

The Claude desktop app with Claude Code 2.1.329 or later (type `/status` in the Code tab to see yours), a paid Claude plan, which the Code tab needs, and [Git](https://git-scm.com/downloads) for the installation. The full graphics need a fast graphics card. With `/arcade lite` the games run on slower ones too. It plays in sessions on your computer, not in cloud, SSH or WSL sessions, and in a terminal it draws nothing. Frosted glass and your own picture work on Windows only. It was tested on Windows with Claude Code 2.1.355, not on macOS or Linux.

</details>

<details>
<summary><b>I see no game, or a picture that stands still</b></summary>

<br>

If the chat looks as before, start a new session in the Code tab, on your computer, and send it a message: the game appears with the first one, not before. If that changes nothing, quit the app and open it again, and check that it is up to date. When two sessions are side by side, only one of them shows its game.

If the picture stands still, type `/arcade lite`: your graphics card may be too slow for the full graphics. The game may also be paused: `/arcade resume` starts it again. The app also shows a still picture when motion is reduced, in your computer's settings or in the app under **Settings**, **Appearance** (**General** in older versions), **Motion**. And after a game that ran too slowly, the app starts none for five minutes, and none by itself after that: wait, then change the game or start a new session.

</details>

<details>
<summary><b>I hear nothing</b></summary>

<br>

Press the speaker in the session's title bar (**Turn on theme sound**): the app keeps a theme's sound off until you do. The menu beside it has the volume.

Each game has its own music, and calm backgrounds have none. The music plays while you use the chat's window, and stops while Claude is asking you something. Effects play when you click the open background or send a message, and when Claude uses a tool, asks you something, stops on an error, shortens a long chat or finishes. The app doesn't let a game trigger sounds, so a crash or a point is silent.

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

Each game has a guard that softens the parts of the picture that flash too often, and the [report](REPORT.md) has the measurements. They are home-made, not a medical certificate. If you are sensitive to flashing light, set **Motion** to **Reduced** in the app, under **Settings**, **Appearance** (**General** in older versions), before you install: then no game moves. Or choose a calm background: new sessions start with it too. Pause is not enough: the next session starts with a game, and a paused one can play again when you come back to it later.

</details>

<details>
<summary><b>How do I remove it?</b></summary>

<br>

Ask Claude to remove the chat-arcade plugin, or press **+** next to the message box, **Plugins**, **Manage plugins**: there you can also turn it off for a while. Or in a terminal:

```sh
claude plugin marketplace remove chat-arcade
```

The command removes the mod and the copy of this repository it came from. Two things stay in `.claude/plugins`, in your user folder: old copies of the mod in `cache/chat-arcade`, and in `store` a small file whose name starts with `chat-arcade`, with your settings and the drawing of your picture. Delete both if you want nothing left. If Chat Arcade ever stops remembering your choices, deleting that small file helps too.

To forget only your picture, type `/arcade photo off`.

</details>

<details>
<summary><b>Does it use my Claude plan, or slow my computer?</b></summary>

<br>

Playing uses none of your plan, and the `/arcade` commands almost nothing: Claude sees the line you typed with your next message. Asking Claude to change something is a normal message. The games run on your graphics card, so a laptop on battery runs down sooner. Light graphics use less, Pause or a calm background least.

</details>

## Make your own game

Each game is one file in [`hooks/`](hooks), written in the shader language of Claude Code. You don't need to know it. Ask Claude in a copy of this repository:

```text
Make the marbles in hooks/crystals.ts slower and add a fourth one.
```

The app plays the installed copy, so your change does not show yet: [CONTRIBUTING](CONTRIBUTING.md) tells you how to load yours.

Have an idea or a new game? [Tell me about it](https://github.com/zetanicozrepos/chat-arcade/issues/new/choose).

---

<div align="center">

**If it made you smile while Claude was thinking, leave a star.** It helps other people find it.

<sub>Made with [Claude Code](https://claude.com/claude-code). A community project, not made or endorsed by Anthropic. [MIT license](LICENSE).</sub>

</div>

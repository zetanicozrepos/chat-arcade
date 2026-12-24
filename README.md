# Chat Arcade

**Ten 3D games that play behind your Claude chat.** Your conversation stays in front, easy to read. Behind it you fly past a black hole, race through a rainy neon city, or leap from planet to planet while Claude works.

![Chat Arcade: the ten games](media/chat-arcade.webp)

<sub>Real frames of the ten games, with a sample chat drawn on top.</sub>

## Install it: just send Claude this link

Open Claude Code and paste this:

```text
Install this for me: https://github.com/zetanicozrepos/chat-arcade
```

Claude reads the steps below and does it. Then restart the Claude desktop app.

### By hand

In a terminal:

```sh
claude plugin marketplace add zetanicozrepos/chat-arcade
claude plugin install chat-arcade@chat-arcade
```

In the desktop app: **+** next to the message box, **Plugins**, **Add marketplace**, type `zetanicozrepos/chat-arcade`, then add the plugin.

### Steps for Claude

If someone sent you this link and asked you to install it:

1. Run the two commands above. They install for the user, in every session.
2. If another theme or backdrop plugin is on, tell the person: only one can draw behind the chat.
3. Tell the person to restart the Claude desktop app, and that the games are in its Code tab.

## The games

| | Game | You | Watch out for |
|---|---|---|---|
| ![](media/horizon.jpg) | **Horizon**: fly through a neon canyon towards a black hole that really bends light | Steer with the mouse, click to fire | Mines that start to chase you |
| ![](media/rain.jpg) | **Rain**: a wet highway, a lit city and its mirror image in the road | Steer with the mouse, graze the cars to charge the nitro, click to use it | Traffic that fills two lanes out of three |
| ![](media/orbit.jpg) | **Orbit**: gas giants, oceans, lava worlds and rings | Click to let go and leap to the next world | Smaller worlds, and less time on each |
| ![](media/slash.jpg) | **Slash**: gems leap out of a bamboo grove under a giant moon | Your mouse is the blade | Dark gems. Do not cut them |
| ![](media/dunes.jpg) | **Dunes**: surf a desert at sunset as a paper-light bird | Hold to dive into the valleys, let go to fly off the crests | The sandstorm right behind you |
| ![](media/swarm.jpg) | **Swarm**: you against a glowing crowd. Your gun aims by itself | Move with the mouse, click for a shockwave | Everyone |
| ![](media/crystals.jpg) | **Crystals**: three orbs and a wall of glass that shatters | Move the paddle with the mouse | Faster and faster orbs |
| ![](media/serpent.jpg) | **Serpent**: a dragon of light in a deep sea | It follows the mouse. Eat the pearls | Red urchins, more of them each level |
| ![](media/vortex.jpg) | **Vortex**: race inside a tube that twists | Turn around the tube with the mouse | Gaps that shrink |
| ![](media/tower.jpg) | **Tower**: stack slabs from sunset up to the stars | Click to drop the slab | It speeds up with every floor |

Every game gets **harder as you score**. Your points, combo, best and level are to the right of the message box. Leave the mouse out of the window and the game plays by itself.

## What you get

- **Arrows above the message box** to change game at any time
- **A different game in each session.** Each one remembers its own
- **Music and effects**, made for each game, with separate volumes
- **A new look for the chat**: gradient message bubbles, dark reply cards, clear panels
- **Calm backgrounds** when you don't want a game there: frosted glass over your desktop picture, five soft scenes, any color, or your own photo
- **See-through replies**, so the game shows behind the words. Panels in Settings makes them more solid
- **A skill for Claude**: say "put this picture behind the chat" or "make it ocean" and Claude does it
- **Pause**, to stop a game on a still picture
- **English and Italian**

## Settings

Press **Settings** above the message box, or type a command:

| Command | What it does |
|---|---|
| `/arcade` | Next game |
| `/arcade rain` | That game |
| `/arcade music 3` | Music volume, 0 to 5 |
| `/arcade effects 0` | Effects volume, 0 to 5 |
| `/arcade pause` and `/arcade resume` | Stop and restart the game |
| `/arcade background glass` | A calm background: `glass`, `aurora`, `night`, `ocean`, `sunset`, `forest`, `color`, `photo`. `games` brings the games back |
| `/arcade color #1b2a5e` | Your own color. Bright ones are darkened so the words stay readable |
| `/arcade photo C:\Pictures\sea.jpg` | Your own picture behind the chat |
| `/arcade room https://...` | Adds a button that opens a page of yours, such as a game to keep beside the chat |
| `/arcade lang it` | Italian. `en` for English |

**No sound?** The app keeps a theme's sound off until you turn on the speaker in the session's title bar.

## Good to know

- It needs the **Claude desktop app** (Code tab) and a build that supports mods with shaders. In a terminal it draws nothing.
- It needs a **reasonably fast graphics card**. On a slow one the app shows a still aurora instead.
- The app doesn't let a game trigger sounds. So music follows the game you pick, and effects play when you click the open background, send a message, or Claude finishes. A crash or a point makes no sound of its own.
- In click games, a click on the chat also counts as a move.
- The best score lasts until you change game or restart.
- **Flicker:** each game has a guard that softens points that flash too often, so fast moments can leave soft trails. If you are sensitive to flashing light, use Pause.
- **Glass is not a real see-through window**: the app doesn't allow that. It shows a blurred copy of your desktop picture. Glass and photo work on Windows. Elsewhere you get the aurora.
- It reads none of your messages and connects to nothing. The only file it reads is the desktop picture or the photo you choose, and only with those two backgrounds. It keeps your settings, a simplified drawing of that picture and the choice of each session on your computer.

## Change it, or make your own

Each game is one file in [`hooks/`](hooks), written in the shader language of Claude Code. Ask Claude to change one:

```text
In chat-arcade, make the orbs in hooks/crystals.ts slower and add a fourth one.
```

Check your work with `claude plugin validate .` and `claude plugin test .`. Pull requests are welcome.

## Remove it

```sh
claude plugin uninstall chat-arcade@chat-arcade
```

---

Made with [Claude Code](https://claude.com/claude-code). A community project, not made or endorsed by Anthropic. [MIT license](LICENSE).

If it made you smile while Claude was thinking, leave a star.

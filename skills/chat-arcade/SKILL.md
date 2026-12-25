---
name: chat-arcade
description: Changes what is behind the Claude chat with the Chat Arcade mod - ten games, calm backgrounds, any color, or the person's own picture. Use when someone asks to change the chat background, put their own image or wallpaper behind the chat, make replies more see-through or more solid, switch or pause the game, change the music and effects volume or the language, or update, turn off or remove Chat Arcade, and when the game behind the chat stands still, runs slowly or makes no sound.
---

# Chat Arcade

Do it for the person with the `mcp__chat-arcade__set_background` tool. If the tool isn't there, give them the `/arcade` command to type.

## Their own picture

1. Get the full path of the picture, such as `C:\Users\Ana\Pictures\sea.jpg`. If they attached a picture, use the path of the attachment. If they only described one, look for it in their Pictures and Downloads folders and confirm the match.
2. Call the tool with `picture` set to that path.
3. If it answers that the picture can't be read, check the path. JPG, PNG, BMP and GIF work. WEBP, HEIC and AVIF don't: convert those to PNG first, next to the original, and never replace the original.

The app allows only drawings behind the chat, so the mod redraws the picture with thousands of soft strokes. It comes close to the original, but small text and fine detail are lost: say so before using a picture that depends on them. The picture never leaves the computer. This works on Windows only.

The person can also type `/arcade photo C:\path\to\picture.jpg`.

## What else to set

| They want | Tool input | Command |
| --- | --- | --- |
| A game behind the chat | `game`: `horizon`, `rain`, `tower`, `crystals`, `swarm`, `vortex`, `orbit`, `slash`, `dunes`, `serpent` | `/arcade rain` |
| The games back | `background: "games"` | `/arcade background games` |
| Their desktop picture behind frosted glass | `background: "glass"` | `/arcade background glass` |
| A calm scene | `background`: `aurora`, `night`, `ocean`, `sunset`, `forest` | `/arcade background ocean` |
| One color. Bright ones are darkened, so that the words stay easy to read: say so | `color: "#1b2a5e"` | `/arcade color #1b2a5e` |
| Games that move on a slow computer, when they stand still there | `light: true`, or `false` for the full graphics | `/arcade lite`, `/arcade full` |
| Replies that are easier to read, or more see-through | `panels`: 0 to 5. It starts at 0, the most see-through; more is more solid. "Clearer" mostly means easier to read: 2 or 3 | `/arcade panels 3` |
| Music and effects volume, 0 to 5 | `command: "music 3"`, `command: "effects 0"` | `/arcade music 3`, `/arcade effects 0` |
| Pause a game, and start it again | `command: "pause"`, `command: "resume"` | `/arcade pause`, `/arcade resume` |
| Italian or English | `command: "lang it"`, `command: "lang en"` | `/arcade lang it` |
| Their picture forgotten, with the drawing of it | `command: "photo off"` | `/arcade photo off` |

## Good to know

- The games and backgrounds show only in the Claude desktop app, in a session on the person's computer. A terminal, cloud, SSH or WSL session shows nothing.
- A game stands still? Set `light: true`. Still no movement: it may be paused (`/arcade resume`). Motion may be reduced, in the computer's settings or in the app under Settings, Appearance (General in older versions), Motion. Or the app stopped a game that was too slow: then it starts none for five minutes, and after that only when the person changes the game or starts a new session.
- Each session keeps its own game and background. The color and the picture are the same in all sessions. New sessions start with the last background chosen.
- A picture must be on this computer: paths on a network are refused.
- Panels at 0 are still about half solid. Below that the app draws its own opaque ones, so the words stay readable.
- Glass is a blurred copy of the desktop picture. The app has no real see-through window.
- Sound needs the speaker in the title bar turned on.
- Pause is not kept: a paused session can play again when the person comes back to it later, and a game that is resumed starts from zero points. For someone sensitive to flashing light set a calm background: new sessions start with it.

## Update, turn off or remove it

Run these in the shell. If `claude` is not found, the person has only the app, whose own engine takes the same commands: in Bash write `"$CLAUDE_CODE_EXECPATH"` in place of `claude`, in PowerShell `& (Get-Process -Id $env:CLAUDE_PID).Path`. New sessions show the change, from their first message on.

- Update: `claude plugin marketplace update chat-arcade`, then `claude plugin update chat-arcade@chat-arcade`. If `claude plugin marketplace list` shows a folder as the source of chat-arcade, it came from the ZIP, and "already at the latest version" means nothing there: download the ZIP of the repository again, unpack it over that folder and start a new session.
- Turn off and on: `claude plugin disable chat-arcade@chat-arcade` and `claude plugin enable chat-arcade@chat-arcade`.
- Remove: `claude plugin marketplace remove chat-arcade`. Old copies of the mod stay in `.claude/plugins/cache/chat-arcade` in their user folder, and a file with their settings and the drawing of their picture in `.claude/plugins/store`, whose name starts with `chat-arcade`. Delete them only if the person asks.

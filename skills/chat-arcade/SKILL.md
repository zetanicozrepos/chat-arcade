---
name: chat-arcade
description: Changes what is behind the Claude chat with the Chat Arcade mod - ten games, calm backgrounds, any color, or the person's own picture. Use when someone asks to change the chat background, put their own image or wallpaper behind the chat, make replies more see-through, switch game, or change the music and effects volume.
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
| Their desktop behind frosted glass | `background: "glass"` | `/arcade background glass` |
| A calm scene | `background`: `aurora`, `night`, `ocean`, `sunset`, `forest` | `/arcade background ocean` |
| One color | `color: "#1b2a5e"` | `/arcade color #1b2a5e` |
| Clearer or more solid replies | `panels`: 0 (clearest) to 5 | Settings, above the message box |
| Music and effects volume | not in the tool | `/arcade music 3`, `/arcade effects 0` |
| Pause a game | not in the tool | `/arcade pause`, `/arcade resume` |
| Italian or English | not in the tool | `/arcade lang it` |

## Good to know

- Each session keeps its own game and background. New sessions start with the last background chosen.
- Panels at 0 are still about half solid. Below that the app draws its own opaque ones, so the words stay readable.
- Glass is a blurred copy of the desktop picture. The app has no real see-through window.
- Sound needs the speaker in the title bar turned on.

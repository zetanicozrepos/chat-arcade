# Contributing

Ideas, fixes and new games are welcome.

## Change something

1. Fork the repository and clone your copy.
2. Load your copy in the desktop app. Turn off the installed one, name your folder in `.claude/settings.json` in your user folder, and restart the app. A terminal shows nothing of the mod.

   ```json
   { "env": { "CLAUDE_CODE_PLUGIN_DIRS": "C:\\code\\chat-arcade" } }
   ```

3. After changing a game, make its version with light graphics again: `node tools/lite.mjs rain`. It needs [Node](https://nodejs.org) and the `claude` command, and says whether the game runs on any graphics card.
4. Check it: `claude plugin validate .` and `claude plugin test .` If `claude` is not found, ask Claude to do steps 3 and 4 in a session in your folder, in Bash: there `"$CLAUDE_CODE_EXECPATH"` stands for `claude`, and step 3 finds it by itself.
5. Open a pull request. A short clip or a picture helps a lot.

## Add a game

1. Copy the game in [`hooks/`](hooks) that is closest to your idea.
2. Add it to the `GAMES` list and to the `Backdrop` part of [`register.tsx`](hooks/register.tsx), and to the `GAMES` list in [`lite.mjs`](tools/lite.mjs). Then make its version with light graphics: `node tools/lite.mjs yourgame`.
3. Add its music in [`sound.ts`](hooks/sound.ts).
4. Add it to the `GAMES` list in [`arcade.test.tsx`](hooks/arcade.test.tsx), in the same place.
5. Add it to the table in the [README](README.md) and to the list in the [skill](skills/chat-arcade/SKILL.md).

Pause shows a drawing of the game standing still, from [`stills/`](stills). Without one it shows an aurora: say so in the pull request and I'll make it.

A game sits behind words that people are reading, so:

- Keep the middle of the picture dark and calm.
- Keep the flicker guard at the end of the file.
- Make it harder as the score grows.
- Make it play by itself when the mouse is away.

If a part of your game is missing or blinks in the app, look at these two first. Neither gives an error.

- `cover` says how much of the window a `shapes` draw fills, and the app hides the whole draw in every frame in which it fills more. Count your busiest moment, in a tall window too, and leave some room. Light graphics need more, because rims are wider there: put those numbers under `covers` in [`lite.mjs`](tools/lite.mjs).
- `pow(x, y)` with an `x` of 0 is not a number on some graphics cards, and a shape with such a corner is gone. Write `pow(max(x, 0.0001), y)`.

# Contributing

Ideas, fixes and new games are welcome.

## Change something

1. Fork the repository and clone your copy.
2. Try your copy in a session of its own: `claude --plugin-dir .`
3. Check it: `claude plugin validate .` and `claude plugin test .`
4. Open a pull request. A short clip or a picture helps a lot.

## Add a game

1. Copy the game in [`hooks/`](hooks) that is closest to your idea.
2. Add it to the `GAMES` list and to the `Backdrop` part of [`register.tsx`](hooks/register.tsx).
3. Add its music in [`sound.ts`](hooks/sound.ts).
4. Update the number of games in [`arcade.test.tsx`](hooks/arcade.test.tsx).

A game sits behind words that people are reading, so:

- Keep the middle of the picture dark and calm.
- Keep the flicker guard at the end of the file.
- Make it harder as the score grows.
- Make it play by itself when the mouse is away.

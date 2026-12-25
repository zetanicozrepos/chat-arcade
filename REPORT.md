# Report

What Chat Arcade 2.0.0 contains, and what was checked.

## Features

- Ten games drawn by shaders behind the chat, all rebuilt from scratch between 1.4.0 and 2.0.0.
- Light graphics (`/arcade lite`): every game a second time, simpler and at 30 frames a second, for slower graphics cards.
- A still picture of each game, for pause and for computers set to show less motion.
- Difficulty that rises with the score in every game: speed, number of enemies, size of the targets or time to react. The level is next to the best score.
- Music and effects written for each game, with separate volumes from 0 to 5.
- A bar above the message box: arrows, the rules of the game in one line, and the settings.
- The `/arcade` command, with the same options as the bar.
- One game for each session, remembered, also after `/clear`.
- Gradient message bubbles, dark reply cards and panels you can make clearer or darker.
- Calm backgrounds: frosted desktop picture, five soft scenes, a color, your own picture.
- A skill and a tool, so Claude can change the game, the background, the panels, the volumes and the language when asked.
- English and Italian.

## How the picture is kept calm

A game behind text must not flash. First, each game is drawn so that what passes quickly is soft: small bright things melt into streaks, as in a long exposure. Then a counter notes how often each point changes between light and dark. Where a large patch still does so too often, the points that flash are held near their usual light for a moment. What stands still doesn't change, and the score is always easy to read.

## Checks

| Check | Result |
|---|---|
| `claude plugin validate .` | Passed with version 2.1.355, and with seven type warnings with 2.1.332. All twenty shaders compile: ten games, each with full and with light graphics |
| The same with `--profile directory --strict`, the checks of the official plugin directory | Passed with version 2.1.355 |
| `claude plugin test .` | 68 passed, 0 failed, with both versions |
| TypeScript, strict | No errors |
| Every game run in a WebGL2 page, by itself, with a moving mouse and with fast shaking, at a low and a high score, in windows of 1280 by 800, 1920 by 1080 and 2560 by 1440 | They play, score and draw with no console errors |
| Every part of every game, full and light, counted in the app's own shader player in nine windows, wide, square and upright: from 900 by 700 to 3440 by 1440 and 1080 by 1920 | Nothing is left out. (The app hides a part that fills more of the window than the game has announced.) |
| Every game with a clock that has run for ten hours | They look and play the same |
| Time to draw one frame on the test PC, at 1920 by 1080 | 0.3 to 0.6 ms. The screen allows 16 ms for 60 frames a second |
| 39 pictures, from photos to fine lines and noise, drawn as a background in the app's own engine | Half of them in under 0.45 seconds, the slowest in 1.1 seconds. White words stay readable (contrast of 4 to 1) on at least 90% of every bright picture |
| Eight sessions opened in the same moment | Eight different games, and no setting lost |
| Music and effects of the ten games given to the real desktop app at volumes 1, 3 and 5 | 30 of 30 accepted. Not judged by ear |
| Install from the public link, then compare with this repository | It installs and loads |
| Flicker | See below |

### Flicker

The meter counts the points that change brightness more than three times in a second, inside a window of 340 by 256 pixels. The usual accessibility guideline (WCAG 2.3.1) allows about 21,800 pixels. The target here was 10,000. Worst of eight runs for each game and window: by itself, with a slow mouse, with a fast mouse and with the mouse shaken, each at a low and a high score.

| Game | 1280 by 800 | 1920 by 1080 | 2560 by 1440 |
|---|---|---|---|
| Horizon | 6,608 | 7,776 | 9,104 |
| Rain | 3,840 | 5,872 | 7,792 |
| Orbit | 4,272 | 7,136 | 6,784 |
| Slash | 3,248 | 4,512 | 5,840 |
| Dunes | 208 | 1,616 | 3,968 |
| Swarm | 3,952 | 6,768 | 6,096 |
| Crystals | 1,328 | 4,192 | 7,536 |
| Serpent | 1,680 | 5,184 | 7,360 |
| Vortex | 3,488 | 5,088 | 7,648 |
| Tower | 832 | 2,240 | 5,136 |

All ten are under the target.

This is a home-made measurement, not a medical certificate. If you are sensitive to flashing light, set **Motion** to **Reduced** in the app, under **Settings**, **Appearance** (**General** in older versions): then no game moves.

## Known limits

- The app does not let a game trigger sounds, so a crash or a point is silent. Effects follow clicks on the background, messages and what Claude does.
- The app keeps a theme's sound off until the person turns on the speaker in the title bar.
- On a slow graphics card the full graphics show only a still picture. With light graphics (`/arcade lite`) the games play there too.
- Frosted glass and your own picture work on Windows only.
- Measured on one Windows PC. macOS was not tested.

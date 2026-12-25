# Report

What Chat Arcade 1.8.2 contains, and what was checked.

## Features

- Ten games drawn by shaders behind the chat. They are being rebuilt from scratch, one by one: Horizon in 1.4.0, Rain and Serpent in 1.5.0, Orbit in 1.6.0, Crystals and Slash in 1.7.0, Dunes and Vortex in 1.8.0.
- A still picture of each rebuilt game, for pause, slow graphics cards and computers set to show less motion. New in 1.5.0. The other games show a drawing of an aurora.
- Difficulty that rises with the score in every game: speed, number of enemies, size of the targets or time to react. The level is next to the best score.
- Music and effects written for each game, with separate volumes from 0 to 5.
- A bar above the message box: arrows, the rules of the game in one line, and the settings.
- The `/arcade` command, with the same options as the bar.
- One game for each session, remembered.
- Gradient message bubbles, dark reply cards and panels you can make clearer or darker.
- Calm backgrounds: frosted desktop picture, five soft scenes, a color, your own picture. New in 1.1.0.
- A skill and a tool, so Claude can change the background when asked. New in 1.1.0.
- English and Italian.

## How the picture is kept calm

A game behind text must not flash. A counter notes how often each point changes between light and dark. Where a large patch does so too often, the game steps in for a moment. In Horizon, Rain and Vortex the points that flash are held near their usual light, as in a long exposure, so what stands still does not change. In Orbit, Slash, Dunes, Crystals and Serpent the bright light there is turned down. In the two games that are not rebuilt yet, the light there changes more slowly instead, like a trail on film. The score is always easy to read.

## Checks

| Check | Result |
|---|---|
| `claude plugin validate .` | Passed. All ten shaders compile |
| `claude plugin test .` | 12 passed, 0 failed |
| TypeScript, strict | No errors |
| Every game run in a WebGL2 page at 1280 by 800, by itself, with a moving mouse and with fast shaking, at a low and a high score | They play, score and draw with no console errors |
| Time to send one frame to the graphics card on the test PC | 0.2 to 0.7 ms. The app's own estimate allows 60 frames a second on a fast card |
| Music and effects of the ten games given to the real desktop app at volumes 1, 3 and 5 | 30 of 30 accepted. Not judged by ear |
| Install from the public link, then compare with this repository | It installs and loads |
| Every part of every game, counted in the app's own shader player in windows of 1576 by 900, 2560 by 1080 and 1250 by 800 | Nothing is left out. New in 1.8.2: before, nine games lost parts |
| Flicker | See below |

### Flicker

The meter counts the points that change brightness more than three times in a second, inside a window of 340 by 256 pixels. The usual accessibility guideline (WCAG 2.3.1) allows about 21,800 pixels. The target here was 10,000. Worst case of the six runs for each game. For the eight rebuilt games each run lasts 16 seconds, for the others 7:

| Game | Worst case, pixels |
|---|---|
| Horizon | 7,024 |
| Rain | 7,806 |
| Orbit | 5,792 |
| Slash | 6,512 |
| Dunes | 2,624 |
| Swarm | 6,272 |
| Crystals | 2,928 |
| Serpent | 4,624 |
| Vortex | 7,888 |
| Tower | 8,752 |

All ten are under the target. Seven games were measured again for 1.8.2, at 1920 by 1080, because the app now draws all of them: only Rain went above its old number.

This is a home-made measurement, not a medical certificate. If you are sensitive to flashing light, use Pause.

## Known limits

- The app does not let a game trigger sounds, so a crash or a point is silent. Effects follow clicks on the background, messages and the end of Claude's work.
- The app keeps a theme's sound off until the person turns on the speaker in the title bar.
- On a slow graphics card the app shows a still picture, and the games cannot be played.
- Measured on one Windows PC. macOS was not tested.

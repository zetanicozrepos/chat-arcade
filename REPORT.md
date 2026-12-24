# Report

What Chat Arcade 1.1.0 contains, and what was checked.

## Features

- Ten games drawn by shaders behind the chat. Six come from an earlier private theme. Rain, Orbit, Slash and Dunes are new.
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

A game behind text must not flash. Each one has three stages: the full picture, a counter that notes how often each point changes brightness, and a slow average that replaces the points that change too often. In Dunes the bird is left out of the counter, so it stays sharp.

## Checks

| Check | Result |
|---|---|
| `claude plugin validate .` | Passed. All ten shaders compile |
| `claude plugin test .` | 10 passed, 0 failed |
| TypeScript, strict | No errors |
| Every game run in a WebGL2 page at 1280 by 800, by itself, with a moving mouse and with fast shaking, at a low and a high score | They play, score and draw with no console errors |
| Time to send one frame to the graphics card on the test PC | 0.1 to 0.5 ms. The app's own estimate allows 60 frames a second on a fast card |
| Music and effects of the ten games given to the real desktop app at volumes 1, 3 and 5 | 30 of 30 accepted. Not judged by ear |
| Install from the public link, then compare with this repository | It installs and loads |
| Flicker | See below |

### Flicker

The meter counts the points that change brightness more than three times in a second, inside a window of 340 by 256 pixels. The usual accessibility guideline (WCAG 2.3.1) allows about 21,800 pixels. The target here was 10,000. Worst case of the six runs for each game:

| Game | Worst case, pixels |
|---|---|
| Horizon | 3,072 |
| Rain | 3,376 |
| Orbit | 6,864 |
| Slash | 7,216 |
| Dunes | 10,608 |
| Swarm | 3,664 |
| Crystals | 4,880 |
| Serpent | 4,640 |
| Vortex | 5,616 |
| Tower | 6,992 |

Dunes is a little over the target and about half of the guideline.

This is a home-made measurement, not a medical certificate. If you are sensitive to flashing light, use Pause.

## Known limits

- The app does not let a game trigger sounds, so a crash or a point is silent. Effects follow clicks on the background, messages and the end of Claude's work.
- The app keeps a theme's sound off until the person turns on the speaker in the title bar.
- On a slow graphics card the app shows the still picture.
- Measured on one Windows PC. macOS was not tested.

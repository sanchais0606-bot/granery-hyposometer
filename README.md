# G1175: Granary Hypsometer

A zero-dependency, keyboard- and pointer-controlled canvas arcade game. Calibrate barometric tubes across five silo elevations, carry the readings back to the ground-floor manifold, and keep the survey cart intact through three escalating shifts.

## Run

Open `index.html` in a modern browser. No build step, package installation, or server is required. Synthesized sound effects begin after the first key press.

## Controls

| Action | Input |
| --- | --- |
| Start / restart | `Enter` or click the game canvas |
| Drive along a catwalk | `A` / `D` or `Left` / `Right` arrows |
| Ride the central lift | `W` / `S` or `Up` / `Down` arrows while in the shaft |
| Heat a nearby tube | Hold `Space` or `E`; release in its green temperature band |
| Steam purge | `Q` or `Shift` |

## Field notes

- Each tube has an altitude-dependent target: 100 C at 0 m, down to 92 C at 200 m. The green window is plus or minus 1.5 C; heating more than 2 C past target ruptures the tube.
- Move to the central dock on the 0 m catwalk to bank carried readings and refill fuel, water, hull, and pressure. Unbanked readings are lost on a failed run.
- CYAN gates are open, AMBER gates slow the lift, and RED gates repel the cart. Successful calibration holds the phase in CYAN for 3.5 seconds.
- Clogged augers eject grain clumps. A steam purge costs 15 water and clears nearby projectiles and dust.
- Banking two tiers advances to Shift 2; four advances to Shift 3. Deposit all five elevations to win.

## Implementation

The scene is rendered at a logical 960 x 640 resolution and scales responsively. The game loop uses a 60 Hz fixed simulation step with `requestAnimationFrame`; rendering, movement, collision handling, phase timing, UI, and Web Audio use browser APIs only.

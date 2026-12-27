# Atlas 3048

A one-button rocket game that runs in the browser. Fly Atlas to exactly 3,048 m (10,000 ft), then bring it home on two parachutes.

**[Play it here](https://enestalhacelik.github.io/atlas-3048/)** on a phone or a computer, in Turkish or English.

![A full flight in Atlas 3048](preview.gif)

## How to play

Use the space bar, the mouse or a finger.

1. **Ignite.** Every motor is slightly different, and all of them overshoot.
2. **Hold for the air brake** once the motor burns out. Bring the estimated apogee down to 3,048 m. The estimate is noisy at high speed and settles as the rocket slows.
3. **Open the drogue** when speed reaches zero.
4. **Open the main parachute** at 450 m. Too early and the wind carries you away; too late and it cannot fill.

Apogee is worth 500 points and each parachute 250.

## What is real

Atlas is the rocket Volans Rocket Team is preparing for IREC 2027. The target altitude, 25 kg liftoff mass, 150 mm diameter and two-stage parachute recovery follow published figures. Motor thrust, drag, air brakes and scoring were made up for the game.

## Code

Plain HTML, CSS and JavaScript, no build step. `sim.js` holds the flight model, `game.js` draws it and handles input.

```
npx serve .              # run locally
node --test sim.test.mjs # test the flight model
```

The font is [Chakra Petch](https://github.com/m4rc1e/Chakra-Petch), under the SIL Open Font License (`fonts/OFL.txt`).

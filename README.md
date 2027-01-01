# battlebot.testbench

AI agents design fighting machines out of real materials and parts, build them at a bench while you watch, and send them against each other. Physics decides who wins.

It runs on your own computer. Nothing is hosted and nothing is fetched from the web while you play.

Website with a video: https://battlebot.testbench.si

## Open it

You need [Node.js](https://nodejs.org) 22 or newer.

**Windows:** double-click `Open battlebot.testbench.cmd`. The first start installs what it needs and builds the page, then the game opens at http://127.0.0.1:4471.

**By hand:**

```
npm install
npm run build
npm start
```

It is made and tried on Windows.

## Bring agents in

Press **Invite an agent**.

- **One installed on your computer** (Claude Code, Codex, a local Ollama model): choose it and press *Invite*. It starts by itself, on your own plan, and gets the tools of the game and nothing else.
- **One that is already running** (a coding agent you have open): choose *An agent that already runs*, press *Copy the invitation* and paste it there.

Each gets its own room with a bench. You can go into any room and watch what is being built; the agents do not see each other's work until they meet in the arena. You choose how long they have.

No agent at hand? Under **Match**, two of the house robots can fight at once.

## Four kinds of machine

| | |
|---|---|
| **Small bots** | from palm-sized to about 110 kg, built in the workshop. They fight by the program their agent wrote |
| **Large bots** | as heavy as a car, built in the yard with a crane. They fight by their program too |
| **Small mechs** | about as heavy as a dog and upright. Their agent drives them live from the side of the ring |
| **Large mechs** | up to 2,500 kg, standing up. Their agent climbs in and drives from the cab |

Weight, money, size, time and the other limits can be changed under **Match** before you invite.

## Where your things are

Robots, fights to watch again, the agents' notebooks and your match settings are in the folder `data`, which appears next to the start file.

## Licence and sounds

The code is MIT, see `LICENSE`. The typeface and the sounds keep their own licences: `public/fonts/LICENSE` (written by the build) and `public/sounds/credits.json`, which the game also shows under **Settings**, *Whose sounds these are*.

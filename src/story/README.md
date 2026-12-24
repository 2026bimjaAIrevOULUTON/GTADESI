# Story data

The whole story of *Raat Ki EMI*: 27 characters, 7 seasons, 42 chapters, 4 crime endings and 4 marriage endings.
Everything is plain data. `index.js` holds the few rules needed to play it, and has no drawing code.

```js
import { newStory, chapter, options, choose, skip, crimeEnding, marriageEnding } from './story/index.js';

let s = newStory();                       // plain object, safe to put in a save file
chapter(s.at);                            // the chapter to play now
options(s, s.at);                         // the choices that are open
s = choose(s, s.at, 'sukriti');           // returns the next state
crimeEnding(s); marriageEnding(s, { arush: 'ek_ghar', sukriti: 'ek_ghar' });
```

## A chapter

| Field | Meaning |
| --- | --- |
| `id`, `day`, `time`, `place`, `where` | When and where. `day` counts from the wedding; the game opens on day 76, 25 November. `place` is a stable key for the world. |
| `mission` | The mission that already exists for this chapter, if any. |
| `kit` | The mission number in the original story kit. |
| `story`, `play`, `line`, `after` | What happens, what the player does, the key spoken line, and a closing beat. |
| `coop.arush`, `coop.sukriti`, `coop.secret` | What each player does, and the information only one of them has (`who` is arush, sukriti or both). `tell` is the flag set by sharing it. |
| `choice.options[]` | `set` adds flags, `add` moves meters, `needs` hides the option until a flag exists. |
| `variants[]` | Changes that depend on an earlier flag. |
| `romance`, `skip`, `cut` | A romance chapter always has a plain version (`skip`). `cut` is where the camera goes instead of an intimate scene. |

## Rules

- Everybody in a romantic or sexual storyline is an adult and chooses freely.
- No nude or sexual scene is shown or written, blurred or not. The camera stops at the door and `cut` says what is shown instead.
- Before a `romance` chapter in co-op, ask both players privately. If either says no, play `skip` and never say who declined.
- What Vikrant recorded is never shown.
- Jugnu is a fictional drug. Never add real instructions for making, dosing or selling anything.
- Names, venues, companies and police units are invented. Keep them that way.
- Character `id`s never change, even when a display name does.

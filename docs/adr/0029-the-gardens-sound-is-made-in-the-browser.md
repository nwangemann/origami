# 29. The garden's sound is made in the browser

## Context

A quiet garden may have a quiet sound. A recording would be a file to fetch, with a license to keep and a loop to hide, and a page that makes noise unasked is the opposite of calm. Browsers also let a page sound only after a press.

## Decision

- **Off until asked for.** One round control, "Sound", stands in a corner of every page that lies in the garden. The choice is kept on the device. A later visit that finds it on begins with the first press anywhere, as browsers require.
- **Made with the Web Audio API alone,** in `src/sound`: no recording, no dependency. The code is fetched, and the sound made, at the first press that wants it, so a silent visit pays only for the control.
- **A bed of air, leaves and far water.** Each is noise or a crowd of small bubbles, worked out once and played round. The pieces have lengths of 17 to 24 seconds that share no measure, their ends pass into their beginnings, and slow swells of unrelated lengths move them, so no seam and no beat is heard. Now and then, at uneven pauses, a drop rings as in a jar buried beside a garden's basin.
- **Paper sounds as a fold lands.** The moment comes from the playhead crossing the end of a fold, so it is right at any speed of play. Only a fold that plays forward at about its own speed is heard: a drag, a step back and a run through several steps are silent.
- **Very low.** The bed lies near −38 dBFS (root mean square), a fold's highest peak near −22 dBFS and a drop's near −33 dBFS.
- **Gone when nobody is there.** It fades out and the audio context rests while the page is hidden, and on pages with no garden, such as the credits.

## Alternatives rejected

- **Recordings of a garden:** hundreds of kilobytes and a license for each, and a loop the ear learns.
- **Music:** it sets a pace, and a visitor folds at their own.
- **On from the start, or a prompt that offers it:** both interrupt.
- **A sound for every control:** the paper is what matters; the interface stays silent.

## Consequences

- Nothing is told by sound alone, so a visitor without it misses no instruction.
- The levels are numbers in `src/sound/numbers.ts`. Small speakers lose the lowest part of the air, so most of the bed lies between 100 and 1600 Hz.
- Each piece does repeat. It holds no event that stands out, which is what keeps the repeat unheard; a change that adds one would bring it out.
- A device's own silent switch may keep the garden silent while the control shows it on.

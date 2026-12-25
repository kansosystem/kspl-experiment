# kssound

kssound makes sounds from a program's own recipe, shapes and mixes them, and writes them as WAV files. A game makes the ring of a blade, a step or a warning this way, and a device its beep. It also reads WAV files, so a recipe can mix a recording in.

It is plain KSPL, with no C library. **It makes sounds; it does not play them.** A game engine, a browser or a sound program plays the files ([`lib/kssound/docs/DESIGN-sound.md`](docs/DESIGN-sound.md)).

## Use it

This writes a bell that rings in a large room:

```kspl
import kssound/synth { Partial, Synth, partial }
import kssound/wave { ., Wave_error }
import std/io
import std/mem { Arena }

priv enum Failure // `!` puts each error in the variant that holds its type
    wave(why: Wave_error)
    io(why: io.Io_error)

fn main(): Void!Failure
    defer arena: = Arena(1 << 20)
    $s: = Synth(1, 44100, arena) // a seed, and the samples a second
    line: = s.silence(2.5) // room for the echo behind the bell
    line.mix(0.0, s.struck(1.5, Partial[]::{ partial(440.0, 1.0, 0.5), partial(1213.0, 0.6, 0.3),
        partial(2377.0, 0.3, 0.15) }))
    bell: = s.room(line, 0.2).close(0.5).level(-20.0)
    io.write_file("bell.wav", wave.encode(bell, arena)!)!
```

And this gives a blade that swings through the air. The noise rises in pitch and falls again:

```kspl
import kssound/sound { ., Point, Sound, on_curve, point }
import kssound/synth { Synth, hump }

fn swing(synth: Synth$@): Sound
    air: = synth.noise(0.24, fn(pitch, time; ) {
        middle: = on_curve(Point[]::{ point(0.0, 800.0), point(0.08, 1500.0), point(0.24, 900.0) },
            time);
        return hump(pitch, middle, 0.33);
    }, 256)
    return air.decay(0.075, 0.04).close(0.06)
```

`kssound/synth` makes sounds. A `Synth` has a rate, a seed and an arena:

| Call | What it gives |
| :-- | :-- |
| `s.silence(seconds)` | An empty line to mix sounds onto |
| `s.tone(seconds, pitch)` | One pure tone; its pitch follows the points, evenly by octaves |
| `s.struck(seconds, partials)` | A thing that is struck: each partial has a pitch, a loudness and a fall |
| `s.noise(seconds, paint, slice)` | Noise whose loudness `paint` gives for each pitch and time; `hump` is a soft band |
| `s.bowed(pitch, seconds, …)` | Low strings, several players at once |
| `s.room(sound, wet, …)` | The sound with the echo of a room |

`kssound/sound` holds the `Sound`: its `samples`, its `rate` and its `arena`. These methods work in place and give the sound back, so calls chain:

| Call | What it does |
| :-- | :-- |
| `.gain(factor)` / `.peak(level)` | Makes it so many times as loud / brings its farthest sample to a level |
| `.shape(points)` / `.decay(attack, fall)` | Follows a curve / rises quickly and falls as a struck thing does |
| `.close(tail, head)` | Fades both ends, so that a cut sound does not click |
| `.mix(seconds, other, gain)` | Adds another sound that starts at a time |
| `.band(low, high)` / `.filter(gain)` | Keeps the pitches between two / makes each pitch as loud as a function says |
| `.saturate(amount)` | Gives a deep tone overtones, so that a small loudspeaker tells of it |
| `.level(lufs, window)` | Brings it to a loudness, with no peak past -3 dB |

* **These give a new sound**: `.copy()`, `.piece(from, seconds)`, `.faster(by)` and `.resampled(rate)`.
* **`.loudness(window)` measures**, in LUFS, the loudest part of that length.
* **A sound shares its samples with a copy of its struct.** Call `.copy()` before a method that works in place, where the first sound is still needed.

`kssound/wave` writes and reads files:

* `encode(sound, arena)` gives a WAV file: one channel, 16 bits a sample.
* `decode(data, arena)` reads 8, 16, 24 and 32 bits as whole numbers, and 32 and 64 as floats. Several channels become one, their average.
* **What cannot be read right is refused** as a `Wave_error`. That is a length past the file's end, or packed samples such as MP3's.

## Run it

Run `make test` from this folder with `ksplc` and a C compiler ([`lib/kssound/Makefile`](Makefile)). [`lib/kssound/ksplc.toml`](ksplc.toml) declares the package name. A copy of this folder runs the same tests independently.

`make test-kssound-fuzz` from the root, or `make test-fuzz` here, reads damaged WAV files on a fixed seed ([`lib/kssound/tests/fuzz_main.kspl`](tests/fuzz_main.kspl)).

## What is here

| File | Content |
| :-- | :-- |
| [`lib/kssound/synth.kspl`](synth.kspl) | The makers: tones, struck things, noise, strings and rooms |
| [`lib/kssound/sound.kspl`](sound.kspl) | The `Sound`: mixing, shaping, filtering, another rate, and the loudness |
| [`lib/kssound/spectrum.kspl`](spectrum.kspl) | The Fourier transform under the filter, the noise and the room |
| [`lib/kssound/wave.kspl`](wave.kspl) | The WAV writer and reader |
| [`lib/kssound/tests/`](tests/) | Each maker and method against values worked out another way, each refusal of the reader, and the fuzz target |

Run `ksplc doc lib/kssound/sound.kspl`, and the same for the other files, to list the published API.

## Pitfalls

* **An arena holds every sound made on the way**, not only the last one. One second takes about 350 KB at 44,100 samples a second. A program that makes many sounds gives each its own arena, or resets one.
* **A sound with an echo needs silence behind it.** `room` gives back a sound as long as the one it got, so mix the sound onto a longer line first.

## Further reading

* [`lib/kssound/docs/DESIGN-sound.md`](docs/DESIGN-sound.md) explains why it stands apart from a game, how loudness is measured, and what is left out.
* [`lib/kssound/SURFACE.txt`](SURFACE.txt) records the published API. `make surface` writes it. `make test-surface` checks it. See [`docs/SPEC-gates.md`](../../docs/SPEC-gates.md).
* [std](../../std/README.md) introduces kssound's only KSPL dependency.

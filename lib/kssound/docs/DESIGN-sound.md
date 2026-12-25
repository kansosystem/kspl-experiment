# How kssound makes a sound

## What it is for

**A program makes its sound files from recipes, when it is built, not while it runs.** A recipe is a few lines of KSPL: a clash of steel is some struck partials, a burst of noise and a short room. The file is made again whenever the recipe changes. So the sounds of a game live beside its code, and need no recording and no other language.

* **Why a package of its own, not a part of one for games**: a device's beep and a page's alert are made the same way. A name for games would hide it from them.
* **Why it stays outside `std`**: few programs make sounds. `std` takes a library when a second package here needs it.

## What is left out, and what would bring it in

| Left out | Why | What would change it |
| :-- | :-- | :-- |
| Playing a sound | It needs a binding to the system's sound device, and code that never waits while it plays. A game engine or a browser already does it | A KSPL program that must sound with neither |
| Compressed files (Ogg Vorbis, MP3) | An encoder is a large piece of code. A short sound as WAV is small enough: one second at 22,050 samples a second is 43 KB | A program whose long music must be made with `ksplc` alone |
| Two channels | A game places a sound in space itself, from one channel | A recipe that places its own parts left and right |
| A loop without a seam | Its noise must fit its length exactly, which another transform does | A program that makes a wind or a sea with `ksplc` alone |

## A whole sound at a time

**Each step works on the whole sound in memory**, as arithmetic on a list of numbers. Libraries for live sound join small units into a graph, and each unit handles a few milliseconds. That is needed to play while computing. Here nothing plays, so a recipe reads from top to bottom. Any step can look at the whole sound: its peak, its loudness, its spectrum.

**A method that keeps the length works in place and gives the sound back.** So calls chain, and a recipe allocates little. A method that changes the length must give a new sound.

**`mix` stops the program where two rates differ.** Mixed as they are, one of them would play too fast. No recipe means that.

## Every sound comes to one loudness

**`level` measures what a person hears, not the peak.** A click and a hum with the same peak are far from equally loud. The measure is ITU-R BS.1770's, which broadcasting uses: a filter that follows the ear, then the mean power in a window. So a game sets each sound's place in the mix once, and a changed recipe does not move it.

* **The window is the caller's**: 0.4 seconds is the recommendation's. A step or a blow is shorter than that, so 0.2 suits it better.
* **The standard's filters are used by their analogue forms**, as gains over pitch. The standard gives its digital filters for 48,000 samples a second alone, and other rates would need others. The two agree to 0.01 dB from 20 to 20,000 Hz.
* **A peak past -3 dB is rounded off**, not cut, and the loudness is made up for. A cut wave crackles.

## The transform

**The Fourier transform is radix 2 and 50 lines of KSPL.** Its lengths are powers of two. A sound is filled up with silence, which a filter needs behind the sound anyway: its end would otherwise run on into its beginning. A library with every length and the machine's vector instructions is faster. But a second of sound is filtered in a few milliseconds, and nobody waits for it live.

**Noise is painted in slices.** White noise is cut into overlapping slices of 512 samples, and each goes through the transform. The recipe's function says how loud each pitch is at that time. The slices are faded in and out so that their powers add up to the same everywhere. That is how one line gives a gust whose pitch climbs.

## How a WAV file is read

**A file can come from anyone, so each length is checked against the file before it is used.** The parts are walked in order. A part that is not known is skipped. The format must come before the samples, as the format's definition asks.

* **The longer header is read too** (`WAVE_FORMAT_EXTENSIBLE`). Many programs write it for 24 bits, and readers that refuse it are a common complaint.
* **A length of 0xFFFFFFFF reaches to the file's end.** A program that writes into a pipe cannot know the length, and ffmpeg writes that.
* **Every width comes back as one kind of number**, -1.0 to 1.0. A reader that gives the raw bytes leaves each program to unpack 24 bits by hand.
* **A sound takes at most eight times the file's bytes**, so a small file cannot ask for much memory.

**The tests hold the package against values from elsewhere:**

* the transform against the sum that defines it;
* the loudness against the values the recommendation states;
* the writer against the bytes of Python's `wave` module.

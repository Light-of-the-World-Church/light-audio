# Living guide: what to do when…

A starter set of rules, in our own words. The program shows a rule next to the warning it answers and in “Help”, with a button that opens
the printed page if you have put the manual in `manuals/`. Your own rules go into `library/guide.md`, one folder above the program:
as soon as that file has rules, it is read instead of this one. A change is visible at once, without a new version.

How a rule is written: a `###` title, then the lines **When**, **Sign** (the names of the warnings, `*` = any continuation),
**Attention**, the numbered steps, **Why** and **Page** (the printed number). **Attention** is one of four: `safe` (at any time) ·
`with care` (it changes the sound, a person at the console does it) · `outside services` · `only look`.
The names of the books are in `lib/guide.mjs` (`BOOKS`).

## No sound

### No channel on the SL32 moves
**When:** no sound, no sound at all, everything is silent, the meters do not move, nobody is heard
**Sign:** signal-lost, avb-errors, avb-streams, superrack-off, usb-missing, sr3-missing
**Attention:** with care
1. While somebody is speaking, watch the input meters in SuperRack.
2. If they are silent, the problem is before it: see whether the 24R is on and whether the ticks in AVB Configuration on the Mac are in place.
3. If they move but the console is silent, the problem is the USB connection to the SL32.
4. A stuck USB connection comes back when the SL32 is restarted. That stops all sound for a while, so first switch off the amplifiers and tell the people.
**Why:** Most channels of the SL32 come by one road: 24R, AVB, Mac, SuperRack, USB. One break stops them all together.
**Page:** AVB 34, SuperRack 30, console 141

### Main on the SL32 moves, but the hall is silent
**When:** the speakers are silent, the console plays, no sound from the speakers, mute all, red button on the 24R
**Sign:** r24-main-mute, r24-main-source, main-lost, offline-r24
**Attention:** with care
1. Do not turn anything up “to hear something”. First bring Main on the SL32 down.
2. See whether the 24R is on and whether its “Mute All” button on the front is lit.
3. See whether Main on the 24R is muted.
4. Then the crossover and the amplifiers: only look at the lamps.
5. When you find the cause, bring Main up slowly.
**Why:** The finished sound of the SL32 goes back over AVB to the 24R and leaves for the crossover from there. “Mute All” stops everything while the meters of the SL32 go on moving.
**Page:** 24R 9, AVB 34, console 141

### Main on the SL32 is muted
**When:** main is muted, main is off, all channels move but Main does not
**Sign:** main-mute
**Attention:** with care
1. Ask whether somebody muted it on purpose.
2. Bring the Main fader all the way down.
3. Unmute Main and bring it up slowly while somebody is speaking.
**Why:** If you open it at the old level and the channels were turned up meanwhile, the sound may come out very loud.
**Page:** console 21, console 5

### The Mac or SuperRack stopped during a service
**When:** the mac froze, the mac restarted, superrack closed, crash, backup path
**Sign:** superrack-off, backup
**Attention:** with care
1. Bring Main down, so that the sound does not come back all at once.
2. Open SuperRack again and see whether the same session is loaded. If the Mac has stopped, start with the Mac.
3. Do not switch the channels to AVB in a hurry, unless the backup scene has been made and tried.
4. Bring Main up slowly when the inputs of the SL32 begin to move.
**Why:** Most microphones pass through the Mac.
**Page:** SuperRack 11, SuperRack 30, console 112

### One channel is not heard
**When:** a microphone is not heard, instrument, one channel, the vocal is silent, the fader is up but no sound
**Sign:** signal-lost-some, dead-channels, closed-*, band-*, group-*
**Attention:** with care
1. The mute and the fader of the channel.
2. The group of the channel: is it muted?
3. Does the meter of the channel move? If not, see where it takes its sound from: Analog, Network or USB.
4. Press the channel in “Connections” and see where its path breaks.
5. For a microphone: battery, transmitter, cable.
**Why:** A channel can be open and still silent if its group is muted or its source was changed.
**Page:** console 141, console 31, console 67

### Only one channel is heard, everything else is silent
**When:** solo, solo in place, SIP, only one channel plays, I pressed solo and everything stopped
**Sign:** sip
**Attention:** with care
1. Bring Main down.
2. Switch “Solo in Place” off on the Monitor screen of the SL32 and press Clear.
3. Bring Main back slowly.
**Why:** In this mode Solo is not only for the headphones: it stops all other channels in the speakers too.
**Page:** console 93, UC 40

### Reverb and delay are not heard
**When:** no effects, reverb, delay, echo, FX is not heard, dry vocals
**Sign:** fx-mute
**Attention:** with care
1. The mute of the effect itself: each has its own button, and there is one for all.
2. The send from the channel to the effect.
3. The return of the effect: fader and mute, separately for each mix.
**Why:** An effect can be stopped in three places, and each of them is silent about it.
**Page:** console 35, console 141, UC 36

## Bad sound

### Feedback
**When:** feedback, howling, squealing, whistling, humming, ringing
**Attention:** with care
1. Bring down the fader of the microphone that howls. Not Main.
2. Move the microphone away from the speaker or the monitor and closer to the mouth.
3. Bring it back slowly, a little quieter than before.
4. Do not touch the crossover.
**Why:** If more than two or three frequencies ring at once, the equaliser does not help: the level is too high or the microphone is in a bad place.
**Page:** console 99, console 97, console 29

### Breaks up, crackles, clicks
**When:** crackles, clicks, pops, dropouts, breaks up, noise on and off, clock, sample rate
**Sign:** clock-*, rate, avb-errors
**Attention:** only look
1. For about a minute after power on or a restart this is normal. Wait.
2. See whether everything is at 48 kHz: both consoles, the aggregate device and SuperRack.
3. See the CPU in SuperRack. Red means that the Mac cannot keep up.
4. See the lamps of the AVB ports and whether the cable sits firmly.
5. Do not change “Network Clock” during a service.
**Why:** AVB devices run on one common clock. Without it the sound crackles or stops.
**Page:** AVB 34, console 101, SuperRack 30, UC 39
**See:** [PreSonus: dropouts and noise over AVB](https://support.presonus.com/hc/en-us/articles/360044129371)

## Cables and network

### Plugging in a microphone, an instrument or 48V
**When:** phantom, 48V, condenser microphone, plugging a cable, DI, ribbon microphone, jack, XLR
**Sign:** phantom
**Attention:** with care
1. First mute the channel or bring its fader down, both in the hall and in the IEM.
2. 48V only for condenser microphones and active DI boxes. A ribbon microphone may be damaged.
3. After switching 48V on or off wait a few seconds before you open the channel.
**Page:** console 15, console 14, 24R 9

### AVB cables and the switch
**When:** avb, switch, SW5E, cable, port, cat6, yellow lamp, audio network
**Sign:** avb-streams, clock-*
**Attention:** only look
1. The lamps of an AVB port: the yellow one is lit steadily, the green one blinks.
2. The cables should be CAT5e, CAT6 or CAT6A, up to 100 metres.
3. Only a switch made for AVB. An ordinary one will not do.
**Page:** AVB 2, AVB 3, AVB 34, switch 16, switch 13
**See:** [PreSonus: cables for AVB](https://support.presonus.com/hc/en-us/articles/360031841952)

### Who gives the clock
**When:** network clock, clock, internal, network stream, PTP, sync
**Sign:** clock-*
**Attention:** only look
1. With firmware 2.8.2 exactly one console is “Internal”, and all other devices follow it (“Network Stream”).
2. On the Mac the clock of the AVB device comes from the incoming stream of the console.
**Why:** Two masters mean crackling or silence.
**Page:** switch 11, UC 39
**See:** [PreSonus: the clock up to 2.8.2 and after 3.1](https://support.presonus.com/hc/en-us/articles/38370718469005)

## Recording

### Studio One breaks up while recording
**When:** studio one, dropout, breaks up while recording, CPU, block size, buffer
**Attention:** with care
1. Preferences → Audio Setup → Processing: a higher level of “Dropout Protection”.
2. A larger Device Block Size, if nobody listens to themselves through Studio One.
3. When you record a service, take the plugins off the song. Put them in later, on a copy.
**Page:** Studio One 5 Audio_Dropout_Protection

### Keeping the song and the recordings
**When:** save as, save to new folder, autosave, I moved a song, a file is missing, copy of the recording
**Attention:** safe
1. For a copy in another place use “Save to New Folder”: it takes the sound too.
2. “Save As” does not copy the sound: the new song still points to the old folder.
3. Autosave does not work while recording or playing: save by hand before and after the service.
**Page:** Studio One 5 Saving_Options

## Playing live

### A musician alone makes their own IEM mix from a phone
**When:** qmix, phone, IEM from the phone, wheel of me, musician, permissions
**Attention:** with care
1. The phone has to be on the network of the console, with the QMix-UC program.
2. In “Permissions” give it only its own mix, not all of them.
3. For a start give only “Wheel of Me”: one wheel, “more of me”, and nothing else to spoil.
4. Set your own access code, or anybody can change the permissions.
**Page:** QMix 6, QMix 8, UC 37, UC 38

### A singer hears themselves with a delay in the ears
**When:** delay, latency, IEM, I hear myself late, echo in the headphones
**Attention:** outside services
1. See in SuperRack which plugins are late. For live use there are the “Live” versions.
2. “Align” in a Latency Group moves all channels to the slowest one. Put everywhere, it makes everything late.
**Page:** SuperRack 46

### Click and backing tracks: only in the ears
**When:** click, metronome, backing track, click in the speakers
**Attention:** with care
1. The interface needs at least 4 outputs: 1/2 for the music, 3/4 for the click.
2. In Ableton Live: Cue Out on 3/4, Main Out on 1/2. In Studio One: a separate output for the click.
3. On the console the click is on its own channel, muted in Main and sent only to the ears.
4. Before people come in: listen to the hall while the click runs.
**Why:** If the click and the music share one output, the console cannot separate them and the hall hears the click.
**Page:** Ableton 417

### The computer on the stage breaks up
**When:** ableton, crackles while playing, buffer size, CPU, the computer is slow, dropouts on the stage
**Attention:** outside services
1. Close everything that is not needed, and plug in the power supply.
2. A larger Buffer Size in the audio settings of the program. Too large is felt as a delay under the fingers.
3. Freeze the tracks that nobody changes any more.
4. Try the whole set once from beginning to end before the day.
**Page:** Studio One 5 Audio_Dropout_Protection

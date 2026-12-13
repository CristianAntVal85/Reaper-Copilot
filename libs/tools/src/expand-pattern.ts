import { CopilotError, NOTE_NAMES, type MidiNote, type NoteName, type PatternBody } from "@reaper-copilot/core";

const EPS = 1e-9;

/** MIDI note number with C4 = 60 (so F1 = 29, A1 = 33). */
export function midiPitch(root: NoteName, octave: number, semitones: number): number {
  return 12 * (octave + 1) + NOTE_NAMES.indexOf(root) + semitones;
}

/**
 * Repeats a pattern body over a section of `sectionBars` bars (4/4). Notes that start at or
 * after the section end are dropped and those that cross it are trimmed.
 */
export function expandPattern(body: PatternBody, sectionBars: number, root: NoteName): MidiNote[] {
  if (!Number.isInteger(sectionBars) || sectionBars < 1) {
    throw new CopilotError("out_of_range", `the section needs a whole number of bars, got ${sectionBars}`);
  }
  const sectionEnd = sectionBars * 4;
  const period = body.bars * 4;
  const out: MidiNote[] = [];
  for (let offset = 0; offset < sectionEnd - EPS; offset += period) {
    for (const note of body.notes) {
      const beat = offset + note.beat;
      if (beat >= sectionEnd - EPS) continue;
      const pitch = midiPitch(root, body.octave, note.semitones);
      if (pitch < 0 || pitch > 127) {
        throw new CopilotError("out_of_range", `the pitch ${pitch} (root ${root}, octave ${body.octave}, ${note.semitones} semitones) is outside 0..127`);
      }
      out.push({ beat, length: Math.min(note.length, sectionEnd - beat), pitch, velocity: note.velocity ?? 100 });
    }
  }
  return out.sort((a, b) => a.beat - b.beat || a.pitch - b.pitch);
}

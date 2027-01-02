import type {
    Accidental,
    Alter,
    Clef,
    Duration,
    KeySignature,
    NoteValue,
    Pitch,
} from "@/domain";

export interface VexClefSpec {
    readonly type: string;
    readonly annotation?: "8va" | "8vb";
}

export function toVexClef(clef: Clef): VexClefSpec {
    switch (clef) {
        case "treble":
            return { type: "treble" };
        case "bass":
            return { type: "bass" };
        case "alto":
            return { type: "alto" };
        case "tenor":
            return { type: "tenor" };
        case "treble-8vb":
            return { type: "treble", annotation: "8vb" };
        case "percussion":
            return { type: "percussion" };
    }
}

const MAJOR_KEY_BY_FIFTHS: Record<number, string> = {
    [-7]: "Cb",
    [-6]: "Gb",
    [-5]: "Db",
    [-4]: "Ab",
    [-3]: "Eb",
    [-2]: "Bb",
    [-1]: "F",
    0: "C",
    1: "G",
    2: "D",
    3: "A",
    4: "E",
    5: "B",
    6: "F#",
    7: "C#",
};

const MINOR_KEY_BY_FIFTHS: Record<number, string> = {
    [-7]: "Abm",
    [-6]: "Ebm",
    [-5]: "Bbm",
    [-4]: "Fm",
    [-3]: "Cm",
    [-2]: "Gm",
    [-1]: "Dm",
    0: "Am",
    1: "Em",
    2: "Bm",
    3: "F#m",
    4: "C#m",
    5: "G#m",
    6: "D#m",
    7: "A#m",
};

export function toVexKeySignature(keySignature: KeySignature): string {
    const table =
        keySignature.mode === "minor" ? MINOR_KEY_BY_FIFTHS : MAJOR_KEY_BY_FIFTHS;
    return table[keySignature.fifths] ?? "C";
}

const VEX_DURATION_MAP: Record<NoteValue, string> = {
    whole: "w",
    half: "h",
    quarter: "q",
    eighth: "8",
    "16th": "16",
    "32nd": "32",
    "64th": "64",
};

export function toVexDuration(duration: Duration, isRest = false): string {
    const base = VEX_DURATION_MAP[duration.value];
    const dots = duration.dots === 2 ? "dd" : duration.dots === 1 ? "d" : "";
    const restSuffix = isRest ? "r" : "";
    return `${base}${dots}${restSuffix}`;
}

export function toVexPitchKey(pitch: Pitch): string {
    const alterStr =
        pitch.alter === 2
            ? "##"
            : pitch.alter === 1
                ? "#"
                : pitch.alter === -1
                    ? "b"
                    : pitch.alter === -2
                        ? "bb"
                        : "";
    return `${pitch.step.toLowerCase()}${alterStr}/${pitch.octave}`;
}

export function toVexAccidental(
    alter: Alter,
    explicitAccidental?: Accidental,
): string | null {
    if (explicitAccidental) {
        switch (explicitAccidental) {
            case "natural":
                return "n";
            case "sharp":
                return "#";
            case "flat":
                return "b";
            case "double-sharp":
                return "##";
            case "double-flat":
                return "bb";
        }
    }
    switch (alter) {
        case 1:
            return "#";
        case 2:
            return "##";
        case -1:
            return "b";
        case -2:
            return "bb";
        case 0:
            return null;
    }
}
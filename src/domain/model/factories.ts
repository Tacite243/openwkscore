import { createDuration } from "./duration";
import { createEntityId } from "./ids";
import type { Clef, KeySignature, TimeSignature } from "./notation";
import {
    OPENWKSCORE_SCHEMA_VERSION,
    type Instrument,
    type Measure,
    type Part,
    type Score,
    type Staff,
} from "./score";

export type ScoreTemplate =
    | "piano"
    | "satb"
    | "vocal-piano"
    | "solo-vocal"
    | "lead-sheet";

export interface CreateScoreOptions {
    title: string;
    composer?: string;
    lyricist?: string;
    tempo?: number;
    measureCount?: number;
    keySignature?: KeySignature;
    timeSignature?: TimeSignature;
}

export function createEmptyMeasure(
    number: number,
    isFinal = false,
): Measure {
    return {
        id: createEntityId("meas"),
        number,
        barline: isFinal ? "final" : "regular",
        voices: [
            {
                id: createEntityId("voice"),
                number: 1,
                items: [
                    {
                        kind: "rest",
                        id: createEntityId("rest"),
                        duration: createDuration("whole"),
                        fullMeasure: true,
                    },
                ],
            },
        ],
    };
}

function createStaff(clef: Clef, measureCount: number): Staff {
    const measures: Measure[] = [];
    for (let i = 1; i <= measureCount; i += 1) {
        measures.push(createEmptyMeasure(i, i === measureCount));
    }
    return {
        id: createEntityId("staff"),
        clef,
        measures,
    };
}

function createPart(
    instrument: Instrument,
    clefs: Clef[],
    measureCount: number,
): Part {
    return {
        id: createEntityId("part"),
        instrument,
        staves: clefs.map((clef) => createStaff(clef, measureCount)),
        mixer: {
            volume: 0.85,
            pan: 0,
            muted: false,
            solo: false,
        },
    };
}

function buildTemplateParts(
    template: ScoreTemplate,
    measureCount: number,
): Part[] {
    const pianoPart = (): Part =>
        createPart(
            {
                id: createEntityId("inst"),
                name: "Piano",
                shortName: "Pno.",
                midiProgram: 0,
                transposeSemitones: 0,
            },
            ["treble", "bass"],
            measureCount,
        );

    switch (template) {
        case "piano":
            return [pianoPart()];

        case "satb":
            return [
                createPart(
                    {
                        id: createEntityId("inst"),
                        name: "Soprano",
                        shortName: "S.",
                        midiProgram: 52,
                        transposeSemitones: 0,
                        vocalRange: { minMidi: 60, maxMidi: 81 }, // C4 - A5
                    },
                    ["treble"],
                    measureCount,
                ),
                createPart(
                    {
                        id: createEntityId("inst"),
                        name: "Alto",
                        shortName: "A.",
                        midiProgram: 52,
                        transposeSemitones: 0,
                        vocalRange: { minMidi: 55, maxMidi: 76 }, // G3 - E5
                    },
                    ["treble"],
                    measureCount,
                ),
                createPart(
                    {
                        id: createEntityId("inst"),
                        name: "Ténor",
                        shortName: "T.",
                        midiProgram: 52,
                        transposeSemitones: 0,
                        vocalRange: { minMidi: 48, maxMidi: 69 }, // C3 - A4
                    },
                    ["treble-8vb"],
                    measureCount,
                ),
                createPart(
                    {
                        id: createEntityId("inst"),
                        name: "Basse",
                        shortName: "B.",
                        midiProgram: 52,
                        transposeSemitones: 0,
                        vocalRange: { minMidi: 40, maxMidi: 64 }, // E2 - E4
                    },
                    ["bass"],
                    measureCount,
                ),
            ];

        case "vocal-piano":
            return [
                createPart(
                    {
                        id: createEntityId("inst"),
                        name: "Chant",
                        shortName: "Voix",
                        midiProgram: 52,
                        transposeSemitones: 0,
                    },
                    ["treble"],
                    measureCount,
                ),
                pianoPart(),
            ];

        case "solo-vocal":
            return [
                createPart(
                    {
                        id: createEntityId("inst"),
                        name: "Voix solo",
                        shortName: "Voix",
                        midiProgram: 52,
                        transposeSemitones: 0,
                    },
                    ["treble"],
                    measureCount,
                ),
            ];

        case "lead-sheet":
            return [
                createPart(
                    {
                        id: createEntityId("inst"),
                        name: "Mélodie",
                        shortName: "Mél.",
                        midiProgram: 0,
                        transposeSemitones: 0,
                    },
                    ["treble"],
                    measureCount,
                ),
            ];
    }
}

export function createScoreFromTemplate(
    template: ScoreTemplate,
    options: CreateScoreOptions,
): Score {
    const measureCount = Math.max(1, Math.min(256, options.measureCount ?? 8));
    const now = new Date().toISOString();

    return {
        schemaVersion: OPENWKSCORE_SCHEMA_VERSION,
        id: createEntityId("score"),
        title: options.title.trim() || "Sans titre",
        composer: options.composer?.trim() ?? "",
        lyricist: options.lyricist?.trim() || undefined,
        tempo: options.tempo ?? 100,
        keySignature: options.keySignature ?? { fifths: 0, mode: "major" },
        timeSignature: options.timeSignature ?? { beats: 4, beatType: 4 },
        parts: buildTemplateParts(template, measureCount),
        createdAt: now,
        updatedAt: now,
    };
}
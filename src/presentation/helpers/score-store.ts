import {
    createDuration,
    createEntityId,
    createPitch,
    createScoreFromTemplate,
    type NoteEvent,
    type Score,
} from "@/domain";
import type { RenderedHitBox } from "@/presentation/renderer/contracts";

export function findNoteAtHit(
    score: Score,
    hit: RenderedHitBox,
): NoteEvent | null {
    if (hit.kind !== "item" || !hit.itemId) return null;
    const part = score.parts.find((p) => p.id === hit.partId);
    const staff = part?.staves.find((s) => s.id === hit.staffId);
    const measure = staff?.measures[hit.measureIndex];
    const voice = measure?.voices.find((v) => v.number === hit.voiceNumber);
    const item = voice?.items.find((it) => it.id === hit.itemId);
    return item?.kind === "note" ? item : null;
}

export function createSatbStarterExample(): Score {
    const score = createScoreFromTemplate("satb", {
        title: "Nzambe Malamu",
        composer: "Chorale OPENWKSCORE",
        tempo: 96,
        keySignature: { fifths: 1, mode: "major" },
        timeSignature: { beats: 4, beatType: 4 },
        measureCount: 8,
    });

    const lyricsM1 = [
        { text: "Nza", syllabic: "begin" as const },
        { text: "mbe", syllabic: "single" as const },
        { text: "ma", syllabic: "begin" as const },
        { text: "la", syllabic: "middle" as const },
    ];

    const m1Patterns = [
        [
            createPitch("G", 4),
            createPitch("B", 4),
            createPitch("D", 5),
            createPitch("B", 4),
        ],
        [
            createPitch("D", 4),
            createPitch("G", 4),
            createPitch("G", 4),
            createPitch("G", 4),
        ],
        [
            createPitch("B", 3),
            createPitch("D", 4),
            createPitch("B", 3),
            createPitch("D", 4),
        ],
        [
            createPitch("G", 2),
            createPitch("G", 2),
            createPitch("B", 2),
            createPitch("G", 2),
        ],
    ];

    const m2Resolution = [
        createPitch("G", 4),
        createPitch("D", 4),
        createPitch("B", 3),
        createPitch("G", 2),
    ];

    score.parts.forEach((part, partIdx) => {
        const v1 = part.staves[0]?.measures[0]?.voices[0];
        const p1 = m1Patterns[partIdx];
        if (v1 && p1) {
            v1.items = p1.map((pitch, idx) => ({
                kind: "note",
                id: createEntityId("note"),
                pitch,
                duration: createDuration("quarter"),
                lyrics:
                    partIdx === 0 && lyricsM1[idx]
                        ? [
                            {
                                verse: 1,
                                text: lyricsM1[idx].text,
                                syllabic: lyricsM1[idx].syllabic,
                            },
                        ]
                        : undefined,
            }));
        }

        const v2 = part.staves[0]?.measures[1]?.voices[0];
        const res = m2Resolution[partIdx];
        if (v2 && res) {
            v2.items = [
                {
                    kind: "note",
                    id: createEntityId("note"),
                    pitch: res,
                    duration: createDuration("half"),
                    lyrics:
                        partIdx === 0
                            ? [{ verse: 1, text: "mu.", syllabic: "end" }]
                            : undefined,
                },
                {
                    kind: "rest",
                    id: createEntityId("rest"),
                    duration: createDuration("half"),
                },
            ];
        }
    });

    return score;
}
import {
    createDuration,
    createEntityId,
    createPitch,
    createScoreFromTemplate,
    type Clef,
    type MusicItem,
    type NoteEvent,
    type Score,
} from "@/domain";
import type { RenderedHitBox } from "@/presentation/renderer/contracts";

export interface CursorTarget {
    readonly partId: string;
    readonly staffId: string;
    readonly measureIndex: number;
    readonly voiceNumber: number;
    readonly itemIndex: number;
    readonly itemId?: string;
}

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

export function findItemAtCursor(
    score: Score,
    cursor: CursorTarget | null,
): MusicItem | null {
    if (!cursor) return null;
    const part = score.parts.find((p) => p.id === cursor.partId);
    const staff = part?.staves.find((s) => s.id === cursor.staffId);
    const measure = staff?.measures[cursor.measureIndex];
    const voice = measure?.voices.find((v) => v.number === cursor.voiceNumber);
    return voice?.items[cursor.itemIndex] ?? null;
}

// Convertit un clic (sur une note ou sur une mesure vide) en curseur d'edition exact
export function resolveCursorFromHit(
    score: Score,
    hit: RenderedHitBox | null,
): CursorTarget | null {
    if (!hit) return null;

    const part = score.parts.find((p) => p.id === hit.partId);
    const staff = part?.staves.find((s) => s.id === hit.staffId);
    const measure = staff?.measures[hit.measureIndex];
    if (!part || !staff || !measure) return null;

    const voiceNumber = hit.voiceNumber ?? 1;
    const voice =
        measure.voices.find((v) => v.number === voiceNumber) ?? measure.voices[0];
    if (!voice) return null;

    const itemIndex = hit.itemIndex ?? 0;
    const item = voice.items[itemIndex];

    return {
        partId: part.id,
        staffId: staff.id,
        measureIndex: hit.measureIndex,
        voiceNumber: voice.number,
        itemIndex: item ? itemIndex : 0,
        itemId: item?.id,
    };
}

// Calcule la position du curseur apres insertion ou lors de la navigation <- / ->
export function stepCursor(
    score: Score,
    current: CursorTarget,
    delta: 1 | -1,
    preferredNextIndex?: number,
): CursorTarget {
    const part = score.parts.find((p) => p.id === current.partId);
    const staff = part?.staves.find((s) => s.id === current.staffId);
    if (!part || !staff) return current;

    const measure = staff.measures[current.measureIndex];
    const voice = measure?.voices.find((v) => v.number === current.voiceNumber);
    if (!voice) return current;

    if (delta === 1) {
        const nextIdx = preferredNextIndex ?? current.itemIndex + 1;
        const sameMeasureItem = voice.items[nextIdx];
        if (sameMeasureItem) {
            return {
                ...current,
                itemIndex: nextIdx,
                itemId: sameMeasureItem.id,
            };
        }

        // Passage a la mesure suivante si disponible
        const nextMeasure = staff.measures[current.measureIndex + 1];
        const nextVoice = nextMeasure?.voices.find(
            (v) => v.number === current.voiceNumber,
        );
        if (nextMeasure && nextVoice) {
            const firstItem = nextVoice.items[0];
            return {
                ...current,
                measureIndex: current.measureIndex + 1,
                itemIndex: 0,
                itemId: firstItem?.id,
            };
        }
        return current;
    }

    // delta === -1
    if (current.itemIndex > 0) {
        const prevIdx = current.itemIndex - 1;
        const prevItem = voice.items[prevIdx];
        return {
            ...current,
            itemIndex: prevIdx,
            itemId: prevItem?.id,
        };
    }

    const prevMeasure = staff.measures[current.measureIndex - 1];
    const prevVoice = prevMeasure?.voices.find(
        (v) => v.number === current.voiceNumber,
    );
    if (prevMeasure && prevVoice && prevVoice.items.length > 0) {
        const lastIdx = prevVoice.items.length - 1;
        const lastItem = prevVoice.items[lastIdx];
        return {
            ...current,
            measureIndex: current.measureIndex - 1,
            itemIndex: lastIdx,
            itemId: lastItem?.id,
        };
    }

    return current;
}

export function getDefaultOctaveForClef(clef: Clef): number {
    switch (clef) {
        case "bass":
            return 3;
        case "alto":
        case "tenor":
            return 3;
        case "treble":
        case "treble-8vb":
        case "percussion":
            return 4;
    }
}

export function getStaffClefAtCursor(
    score: Score,
    cursor: CursorTarget | null,
): Clef {
    if (!cursor) return "treble";
    const part = score.parts.find((p) => p.id === cursor.partId);
    const staff = part?.staves.find((s) => s.id === cursor.staffId);
    return staff?.clef ?? "treble";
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
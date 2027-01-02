import {
    createDuration,
    durationToTicks,
    measureCapacityTicks,
    type NoteValue,
} from "../model/duration";
import { createEntityId } from "../model/ids";
import type { TimeSignature } from "../model/notation";
import type { MusicItem, RestEvent } from "../model/score";

const REST_STEPS_DESC: readonly { readonly value: NoteValue; readonly ticks: number }[] = [
    { value: "whole", ticks: 3840 },
    { value: "half", ticks: 1920 },
    { value: "quarter", ticks: 960 },
    { value: "eighth", ticks: 480 },
    { value: "16th", ticks: 240 },
    { value: "32nd", ticks: 120 },
    { value: "64th", ticks: 60 },
];

// Decompose un nombre de ticks en silences standard, ordonnes du plus court au plus long
// afin de placer les grands silences proprement vers la fin de la mesure
export function decomposeTicksToRests(ticks: number): RestEvent[] {
    if (ticks <= 0) return [];

    let remaining = ticks;
    const chosen: RestEvent[] = [];

    for (const step of REST_STEPS_DESC) {
        while (remaining >= step.ticks) {
            chosen.push({
                kind: "rest",
                id: createEntityId("rest"),
                duration: createDuration(step.value),
            });
            remaining -= step.ticks;
        }
    }

    return chosen.reverse();
}

export function getItemTicks(
    item: MusicItem,
    measureExpectedTicks: number,
): number {
    if (item.kind === "rest" && item.fullMeasure) {
        return measureExpectedTicks;
    }
    return durationToTicks(item.duration);
}

// Normalise une liste d'items : si tous sont des silences, fusionne en un silence de mesure
export function normalizeMeasureRests(
    items: readonly MusicItem[],
    timeSignature: TimeSignature,
): MusicItem[] {
    const expectedTicks = measureCapacityTicks(
        timeSignature.beats,
        timeSignature.beatType,
    );

    if (items.length === 0) {
        return [
            {
                kind: "rest",
                id: createEntityId("rest"),
                duration: createDuration("whole"),
                fullMeasure: true,
            },
        ];
    }

    const allRests = items.every((item) => item.kind === "rest");
    if (allRests) {
        const total = items.reduce(
            (sum, item) => sum + getItemTicks(item, expectedTicks),
            0,
        );
        if (total === expectedTicks) {
            return [
                {
                    kind: "rest",
                    id: createEntityId("rest"),
                    duration: createDuration("whole"),
                    fullMeasure: true,
                },
            ];
        }
    }

    return [...items];
}

export interface RhythmicReplaceResult {
    readonly items: MusicItem[];
    readonly nextCursorIndex: number;
}

// Remplace l'item a itemIndex par newItem en absorbant/decoupant les silences voisins
export function replaceItemWithRhythmicSplit(
    currentItems: readonly MusicItem[],
    itemIndex: number,
    newItem: MusicItem,
    timeSignature: TimeSignature,
): RhythmicReplaceResult {
    const expectedTicks = measureCapacityTicks(
        timeSignature.beats,
        timeSignature.beatType,
    );
    const newTicks = getItemTicks(newItem, expectedTicks);

    // Cas 1 : mesure entierement vide (ou tableau vide)
    if (currentItems.length === 0) {
        if (newTicks > expectedTicks) {
            throw new RangeError("La durée dépasse la capacité de la mesure");
        }
        const trailingRests = decomposeTicksToRests(expectedTicks - newTicks);
        const result = normalizeMeasureRests(
            [newItem, ...trailingRests],
            timeSignature,
        );
        return { items: result, nextCursorIndex: 1 };
    }

    const target = currentItems[itemIndex];
    if (!target) {
        throw new RangeError(`Item index ${itemIndex} out of bounds`);
    }

    const targetTicks = getItemTicks(target, expectedTicks);

    // Cas 2 : meme duree -> remplacement direct O(1)
    if (newTicks === targetTicks) {
        const next = [...currentItems];
        next[itemIndex] = newItem;
        return {
            items: normalizeMeasureRests(next, timeSignature),
            nextCursorIndex: itemIndex + 1,
        };
    }

    // Cas 3 : le nouvel element est plus court -> remplir le reste avec des silences
    if (newTicks < targetTicks) {
        const trailingRests = decomposeTicksToRests(targetTicks - newTicks);
        const next = [
            ...currentItems.slice(0, itemIndex),
            newItem,
            ...trailingRests,
            ...currentItems.slice(itemIndex + 1),
        ];
        return {
            items: normalizeMeasureRests(next, timeSignature),
            nextCursorIndex: itemIndex + 1,
        };
    }

    // Cas 4 : le nouvel element est plus long -> absorber les silences consecutifs qui suivent
    let absorbedTicks = targetTicks;
    let endIndex = itemIndex + 1;
    while (endIndex < currentItems.length && absorbedTicks < newTicks) {
        const nextCandidate = currentItems[endIndex];
        if (!nextCandidate || nextCandidate.kind !== "rest") {
            break;
        }
        absorbedTicks += getItemTicks(nextCandidate, expectedTicks);
        endIndex += 1;
    }

    if (absorbedTicks < newTicks) {
        throw new RangeError(
            "Pas assez de place (ou de silences disponibles) dans cette mesure pour cette durée",
        );
    }

    const leftoverRests = decomposeTicksToRests(absorbedTicks - newTicks);
    const next = [
        ...currentItems.slice(0, itemIndex),
        newItem,
        ...leftoverRests,
        ...currentItems.slice(endIndex),
    ];

    return {
        items: normalizeMeasureRests(next, timeSignature),
        nextCursorIndex: itemIndex + 1,
    };
}
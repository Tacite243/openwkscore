import { durationToTicks, measureCapacityTicks } from "../model/duration";
import type { KeySignature, TimeSignature } from "../model/notation";
import { pitchToMidi, type Pitch } from "../model/pitch";
import type { Score, Staff, VocalRange, Voice } from "../model/score";

export interface MeasureDurationCheck {
    totalTicks: number;
    expectedTicks: number;
    diffTicks: number;
    status: "exact" | "underfull" | "overfull";
}

export function getEffectiveTimeSignature(
    score: Score,
    staff: Staff,
    measureIndex: number,
): TimeSignature {
    for (let i = measureIndex; i >= 0; i -= 1) {
        const measure = staff.measures[i];
        if (measure?.timeSignature) {
            return measure.timeSignature;
        }
    }
    return score.timeSignature;
}

export function getEffectiveKeySignature(
    score: Score,
    staff: Staff,
    measureIndex: number,
): KeySignature {
    for (let i = measureIndex; i >= 0; i -= 1) {
        const measure = staff.measures[i];
        if (measure?.keySignature) {
            return measure.keySignature;
        }
    }
    return score.keySignature;
}

export function validateVoiceMeasureDuration(
    voice: Voice,
    timeSignature: TimeSignature,
): MeasureDurationCheck {
    const expectedTicks = measureCapacityTicks(
        timeSignature.beats,
        timeSignature.beatType,
    );

    let totalTicks = 0;
    for (const item of voice.items) {
        if (item.kind === "rest" && item.fullMeasure) {
            totalTicks += expectedTicks;
        } else {
            totalTicks += durationToTicks(item.duration);
        }
    }

    const diffTicks = totalTicks - expectedTicks;
    const status =
        diffTicks === 0 ? "exact" : diffTicks < 0 ? "underfull" : "overfull";

    return {
        totalTicks,
        expectedTicks,
        diffTicks,
        status,
    };
}

export type VocalRangeStatus = "in-range" | "too-low" | "too-high";

export function checkVocalRange(
    pitch: Pitch,
    range: VocalRange,
): VocalRangeStatus {
    const midi = pitchToMidi(pitch);
    if (midi < range.minMidi) {
        return "too-low";
    }
    if (midi > range.maxMidi) {
        return "too-high";
    }
    return "in-range";
}
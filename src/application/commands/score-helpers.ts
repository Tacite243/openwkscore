import type { EntityId, Measure, Part, Score, Staff, Voice } from "@/domain";

// Met a jour une partie sans cloner les autres (structural sharing O(parts))
export function updatePartById(
    score: Score,
    partId: EntityId,
    updater: (part: Part) => Part,
): Score {
    const partIndex = score.parts.findIndex((p) => p.id === partId);
    const currentPart = score.parts[partIndex];
    if (partIndex === -1 || !currentPart) {
        throw new Error(`Part not found: ${partId}`);
    }

    const nextParts = [...score.parts];
    nextParts[partIndex] = updater(currentPart);

    return {
        ...score,
        parts: nextParts,
        updatedAt: new Date().toISOString(),
    };
}

// Met a jour une portee precise dans une partie
export function updateStaffById(
    score: Score,
    partId: EntityId,
    staffId: EntityId,
    updater: (staff: Staff) => Staff,
): Score {
    return updatePartById(score, partId, (part) => {
        const staffIndex = part.staves.findIndex((s) => s.id === staffId);
        const currentStaff = part.staves[staffIndex];
        if (staffIndex === -1 || !currentStaff) {
            throw new Error(`Staff not found: ${staffId} in part ${partId}`);
        }

        const nextStaves = [...part.staves];
        nextStaves[staffIndex] = updater(currentStaff);
        return { ...part, staves: nextStaves };
    });
}

// Met a jour une mesure precise par index (garde toutes les autres mesures en reference ===)
export function updateMeasureAtIndex(
    score: Score,
    partId: EntityId,
    staffId: EntityId,
    measureIndex: number,
    updater: (measure: Measure) => Measure,
): Score {
    return updateStaffById(score, partId, staffId, (staff) => {
        const currentMeasure = staff.measures[measureIndex];
        if (!currentMeasure) {
            throw new RangeError(
                `Measure index ${measureIndex} out of bounds in staff ${staffId}`,
            );
        }

        const nextMeasures = [...staff.measures];
        nextMeasures[measureIndex] = updater(currentMeasure);
        return { ...staff, measures: nextMeasures };
    });
}

// Met a jour une voix cible dans une mesure donnee
export function updateVoiceInMeasure(
    score: Score,
    partId: EntityId,
    staffId: EntityId,
    measureIndex: number,
    voiceNumber: number,
    updater: (voice: Voice) => Voice,
): Score {
    return updateMeasureAtIndex(
        score,
        partId,
        staffId,
        measureIndex,
        (measure) => {
            const voiceIndex = measure.voices.findIndex(
                (v) => v.number === voiceNumber,
            );
            const currentVoice = measure.voices[voiceIndex];
            if (voiceIndex === -1 || !currentVoice) {
                throw new Error(
                    `Voice ${voiceNumber} not found in measure ${measure.number}`,
                );
            }

            const nextVoices = [...measure.voices];
            nextVoices[voiceIndex] = updater(currentVoice);
            return { ...measure, voices: nextVoices };
        },
    );
}

// Recupere une voix en lecture seule avec fail-fast si la cible n'existe pas
export function getVoiceAt(
    score: Score,
    partId: EntityId,
    staffId: EntityId,
    measureIndex: number,
    voiceNumber: number,
): Voice {
    const part = score.parts.find((p) => p.id === partId);
    if (!part) throw new Error(`Part not found: ${partId}`);

    const staff = part.staves.find((s) => s.id === staffId);
    if (!staff) throw new Error(`Staff not found: ${staffId}`);

    const measure = staff.measures[measureIndex];
    if (!measure) throw new RangeError(`Measure index ${measureIndex} out of bounds`);

    const voice = measure.voices.find((v) => v.number === voiceNumber);
    if (!voice) throw new Error(`Voice ${voiceNumber} not found`);

    return voice;
}
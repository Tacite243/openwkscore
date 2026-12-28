import { describe, expect, it } from "vitest";
import { createScoreFromTemplate } from "./factories";
import {
    OPENWKSCORE_SCHEMA_VERSION,
    deserializeScore,
    serializeScore,
} from "./score";

describe("score model and templates", () => {
    it("creates an SATB choral score with proper clefs and ranges", () => {
        const score = createScoreFromTemplate("satb", {
            title: "Hymne de la Chorale",
            composer: "Auteur Test",
            measureCount: 16,
        });

        expect(score.schemaVersion).toBe(OPENWKSCORE_SCHEMA_VERSION);
        expect(score.parts).toHaveLength(4);
        expect(score.parts[0]?.instrument.name).toBe("Soprano");
        expect(score.parts[0]?.staves[0]?.clef).toBe("treble");
        expect(score.parts[2]?.instrument.name).toBe("Ténor");
        expect(score.parts[2]?.staves[0]?.clef).toBe("treble-8vb");
        expect(score.parts[3]?.instrument.name).toBe("Basse");
        expect(score.parts[3]?.staves[0]?.clef).toBe("bass");
        expect(score.parts[0]?.staves[0]?.measures).toHaveLength(16);
        expect(score.parts[0]?.staves[0]?.measures[15]?.barline).toBe("final");
    });

    it("creates a Piano score with two staves (treble and bass)", () => {
        const score = createScoreFromTemplate("piano", { title: "Prélude" });
        expect(score.parts).toHaveLength(1);
        expect(score.parts[0]?.staves).toHaveLength(2);
        expect(score.parts[0]?.staves[0]?.clef).toBe("treble");
        expect(score.parts[0]?.staves[1]?.clef).toBe("bass");
    });

    it("serializes and deserializes a score losslessly", () => {
        const original = createScoreFromTemplate("satb", {
            title: "Nzambe Malamu",
            tempo: 92,
            keySignature: { fifths: -1, mode: "major" },
            timeSignature: { beats: 3, beatType: 4 },
        });

        const json = serializeScore(original);
        const restored = deserializeScore(json);
        expect(restored).toEqual(original);
    });

    it("rejects corrupted JSON or invalid schemaVersion", () => {
        expect(() => deserializeScore("{invalid")).toThrow();

        const valid = createScoreFromTemplate("solo-vocal", { title: "Test" });
        const wrongVersion = serializeScore(valid).replace(
            `"schemaVersion":1`,
            `"schemaVersion":99`,
        );
        expect(() => deserializeScore(wrongVersion)).toThrow();
    });
});
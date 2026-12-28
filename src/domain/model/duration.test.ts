import { describe, expect, it } from "vitest";
import {
    DurationSchema,
    TICKS_PER_QUARTER,
    createDuration,
    durationToTicks,
    measureCapacityTicks,
} from "./duration";

describe("duration model", () => {
    it("computes exact integer ticks for standard and dotted durations", () => {
        expect(durationToTicks(createDuration("whole"))).toBe(TICKS_PER_QUARTER * 4);
        expect(durationToTicks(createDuration("quarter"))).toBe(960);
        expect(durationToTicks(createDuration("quarter", 1))).toBe(1440);
        expect(durationToTicks(createDuration("quarter", 2))).toBe(1680);
        expect(durationToTicks(createDuration("64th", 2))).toBe(105);
    });

    it("computes exact ticks for triplets and quintuplets", () => {
        const eighthTriplet = createDuration("eighth", 0, { actual: 3, normal: 2 });
        expect(durationToTicks(eighthTriplet) * 3).toBe(TICKS_PER_QUARTER);

        const sixteenthQuintuplet = createDuration("16th", 0, { actual: 5, normal: 4 });
        expect(durationToTicks(sixteenthQuintuplet) * 5).toBe(TICKS_PER_QUARTER);
    });

    it("computes measure capacities for simple and compound meters", () => {
        expect(measureCapacityTicks(4, 4)).toBe(3840);
        expect(measureCapacityTicks(3, 4)).toBe(2880);
        expect(measureCapacityTicks(6, 8)).toBe(2880);
        expect(measureCapacityTicks(2, 2)).toBe(3840);
    });

    it("rejects invalid dots or time signature numerators", () => {
        expect(() => DurationSchema.parse({ value: "quarter", dots: 3 })).toThrow();
        expect(() => measureCapacityTicks(0, 4)).toThrow(RangeError);
    });
});
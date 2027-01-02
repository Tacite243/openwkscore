import { describe, expect, it } from "vitest";
import {
    createDuration,
    createEntityId,
    createPitch,
    createScoreFromTemplate,
} from "@/domain";
import {
    AddMeasureCommand,
    ChangeDurationCommand,
    ChangePitchCommand,
    ChangeTempoCommand,
    DeleteItemCommand,
    InsertItemCommand,
    TransposeScoreCommand,
    type VoiceLocation,
} from "../commands/musical-commands";
import { CommandHistory } from "./command-history";

function getFirstLocation() {
    const score = createScoreFromTemplate("satb", {
        title: "Test SATB",
        measureCount: 4,
    });
    const part = score.parts[0];
    const staff = part?.staves[0];
    if (!part || !staff) throw new Error("Template missing part/staff");

    const location: VoiceLocation = {
        partId: part.id,
        staffId: staff.id,
        measureIndex: 0,
        voiceNumber: 1,
    };
    return { score, location };
}

describe("CommandHistory & Musical Commands (F03)", () => {
    it("reproduces exact CDC 5.2 scenario: add note, change duration, change pitch, undo 3x", () => {
        const { score: initial, location } = getFirstLocation();
        const history = new CommandHistory(initial);
        const noteId = createEntityId("note");

        // Etat initial propre
        expect(history.isDirty()).toBe(false);
        expect(history.canUndo()).toBe(false);

        // 1. Ajouter une note C4 noire
        history.execute(
            new InsertItemCommand(location, 1, {
                kind: "note",
                id: noteId,
                pitch: createPitch("C", 4),
                duration: createDuration("quarter"),
            }),
        );
        // 2. Modifier sa duree en blanche
        history.execute(
            new ChangeDurationCommand(location, noteId, createDuration("half")),
        );
        // 3. Modifier sa hauteur en G4
        history.execute(
            new ChangePitchCommand(location, noteId, createPitch("G", 4)),
        );

        expect(history.isDirty()).toBe(true);
        const modifiedItem =
            history.getScore().parts[0]?.staves[0]?.measures[0]?.voices[0]?.items[1];
        expect(modifiedItem?.kind).toBe("note");
        if (modifiedItem?.kind === "note") {
            expect(modifiedItem.pitch.step).toBe("G");
            expect(modifiedItem.duration.value).toBe("half");
        }

        // Annuler 3 fois -> retour exact a l'etat initial
        history.undo();
        history.undo();
        history.undo();

        expect(history.getScore()).toEqual(initial);
        expect(history.isDirty()).toBe(false);
        expect(history.canRedo()).toBe(true);

        // Redo 1 fois -> la note C4 noire revient
        history.redo();
        const redoneItem =
            history.getScore().parts[0]?.staves[0]?.measures[0]?.voices[0]?.items[1];
        expect(redoneItem?.id).toBe(noteId);
    });

    it("preserves structural sharing for untouched measures (O(1) diffing)", () => {
        const { score: initial, location } = getFirstLocation();
        const history = new CommandHistory(initial);
        const untouchedMeasureBefore = initial.parts[0]?.staves[0]?.measures[2];
        const untouchedPartBefore = initial.parts[2];

        history.execute(
            new InsertItemCommand(location, 1, {
                kind: "note",
                id: createEntityId("note"),
                pitch: createPitch("E", 4),
                duration: createDuration("quarter"),
            }),
        );

        const after = history.getScore();
        // La mesure 2 et la partie Tenor gardent la meme reference memoire stricte
        expect(after.parts[0]?.staves[0]?.measures[2]).toBe(untouchedMeasureBefore);
        expect(after.parts[2]).toBe(untouchedPartBefore);
        expect(after.parts[0]?.staves[0]?.measures[0]).not.toBe(
            initial.parts[0]?.staves[0]?.measures[0],
        );
    });

    it("groups commands atomically in runBatch and rolls back on failure", () => {
        const { score: initial, location } = getFirstLocation();
        const history = new CommandHistory(initial);

        // Batch valide = 1 seul Undo
        history.runBatch("Changer tempo + supprimer silence initial", [
            new ChangeTempoCommand(128),
            new DeleteItemCommand(location, 0),
        ]);
        expect(history.getScore().tempo).toBe(128);
        expect(
            history.getScore().parts[0]?.staves[0]?.measures[0]?.voices[0]?.items,
        ).toHaveLength(0);

        history.undo();
        expect(history.getScore()).toEqual(initial);

        // Batch invalide -> rollback complet sans corrompre la partition
        expect(() =>
            history.runBatch("Batch invalide", [
                new ChangeTempoCommand(140),
                new DeleteItemCommand(location, 99),
            ]),
        ).toThrow();
        expect(history.getScore().tempo).toBe(initial.tempo);
    });

    it("merges rapid pitch changes when allowMerge is enabled", () => {
        const { score: initial, location } = getFirstLocation();
        const history = new CommandHistory(initial);
        const noteId = createEntityId("note");

        history.execute(
            new InsertItemCommand(location, 1, {
                kind: "note",
                id: noteId,
                pitch: createPitch("C", 4),
                duration: createDuration("quarter"),
            }),
        );

        history.execute(
            new ChangePitchCommand(location, noteId, createPitch("D", 4), 1000),
            { allowMerge: true },
        );
        history.execute(
            new ChangePitchCommand(location, noteId, createPitch("E", 4), 1200),
            { allowMerge: true },
        );

        // Un seul Undo revient directement de E4 a C4
        history.undo();
        const note =
            history.getScore().parts[0]?.staves[0]?.measures[0]?.voices[0]?.items[1];
        if (note?.kind === "note") {
            expect(note.pitch.step).toBe("C");
        }
    });

    it("adds measures across all SATB parts and undoes cleanly", () => {
        const { score: initial } = getFirstLocation();
        const history = new CommandHistory(initial);

        history.execute(new AddMeasureCommand());
        expect(history.getScore().parts[0]?.staves[0]?.measures).toHaveLength(5);
        expect(history.getScore().parts[3]?.staves[0]?.measures).toHaveLength(5);
        expect(history.getScore().parts[0]?.staves[0]?.measures[3]?.barline).toBe(
            "regular",
        );
        expect(history.getScore().parts[0]?.staves[0]?.measures[4]?.barline).toBe(
            "final",
        );

        history.undo();
        expect(history.getScore().parts[0]?.staves[0]?.measures).toHaveLength(4);
        expect(history.getScore().parts[0]?.staves[0]?.measures[3]?.barline).toBe(
            "final",
        );
    });

    it("transposes all pitches losslessly and captures periodic snapshots", () => {
        const { score: initial, location } = getFirstLocation();
        const history = new CommandHistory(initial, {
            snapshotInterval: 2,
            maxHistory: 50,
        });
        const noteId = createEntityId("note");

        history.execute(
            new InsertItemCommand(location, 1, {
                kind: "note",
                id: noteId,
                pitch: createPitch("F", 4, 1), // F#4
                duration: createDuration("quarter"),
            }),
        );

        history.execute(new TransposeScoreCommand(2)); // -> G#4
        const transposed =
            history.getScore().parts[0]?.staves[0]?.measures[0]?.voices[0]?.items[1];
        if (transposed?.kind === "note") {
            expect(transposed.pitch).toEqual({ step: "G", alter: 1, octave: 4 });
        }

        // Undo restaure F#4 exact (meme en enharmonie)
        history.undo();
        const restored =
            history.getScore().parts[0]?.staves[0]?.measures[0]?.voices[0]?.items[1];
        if (restored?.kind === "note") {
            expect(restored.pitch).toEqual({ step: "F", alter: 1, octave: 4 });
        }

        expect(history.getSnapshots().length).toBeGreaterThanOrEqual(2);
    });
});
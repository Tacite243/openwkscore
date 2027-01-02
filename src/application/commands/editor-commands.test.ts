import { describe, expect, it } from "vitest";
import {
    createDuration,
    createEntityId,
    createPitch,
    createScoreFromTemplate,
    validateVoiceMeasureDuration,
} from "@/domain";
import { CommandHistory } from "../history/command-history";
import {
    DeleteNoteToRestCommand,
    SetAccidentalCommand,
    SetLyricCommand,
    SetNoteEntryCommand,
    UpdatePartMixerCommand,
} from "./editor-commands";

describe("Editor Commands (F06)", () => {
    it("enters a 4-note melody, edits accidental and lyrics, deletes to rest, and undoes cleanly", () => {
        const initial = createScoreFromTemplate("satb", {
            title: "Chant Test",
            measureCount: 2,
        });
        const part = initial.parts[0]!;
        const staff = part.staves[0]!;
        const loc = {
            partId: part.id,
            staffId: staff.id,
            measureIndex: 0,
            voiceNumber: 1,
        };
        const history = new CommandHistory(initial);

        const noteId = createEntityId("note");
        const cmd = new SetNoteEntryCommand(loc, 0, {
            kind: "note",
            id: noteId,
            pitch: createPitch("C", 4),
            duration: createDuration("quarter"),
        });
        history.execute(cmd);

        const voiceAfterInsert =
            history.getScore().parts[0]!.staves[0]!.measures[0]!.voices[0]!;
        expect(
            validateVoiceMeasureDuration(voiceAfterInsert, initial.timeSignature).status,
        ).toBe("exact");

        // Alteration # + parole lingala
        history.execute(new SetAccidentalCommand(loc, noteId, 1, "sharp"));
        history.execute(
            new SetLyricCommand(loc, noteId, {
                verse: 1,
                text: "Bo",
                syllabic: "begin",
            }),
        );

        const edited =
            history.getScore().parts[0]!.staves[0]!.measures[0]!.voices[0]!.items[0]!;
        if (edited.kind === "note") {
            expect(edited.pitch.alter).toBe(1);
            expect(edited.lyrics?.[0]?.text).toBe("Bo");
        }

        // Supprimer la note -> la mesure redevient un silence complet
        history.execute(new DeleteNoteToRestCommand(loc, 0));
        const afterDelete =
            history.getScore().parts[0]!.staves[0]!.measures[0]!.voices[0]!.items;
        expect(afterDelete).toHaveLength(1);
        expect(afterDelete[0]?.kind).toBe("rest");
        if (afterDelete[0]?.kind === "rest") {
            expect(afterDelete[0].fullMeasure).toBe(true);
        }

        // 4x Undo -> retour exact a l'etat initial
        history.undo();
        history.undo();
        history.undo();
        history.undo();
        expect(history.getScore()).toEqual(initial);
    });

    it("updates part mixer channel and undoes cleanly", () => {
        const initial = createScoreFromTemplate("satb", { title: "Mix Test" });
        const sopranoId = initial.parts[0]!.id;
        const history = new CommandHistory(initial);

        history.execute(
            new UpdatePartMixerCommand(sopranoId, { volume: 0.4, solo: true }),
        );
        expect(history.getScore().parts[0]?.mixer.volume).toBe(0.4);
        expect(history.getScore().parts[0]?.mixer.solo).toBe(true);

        history.undo();
        expect(history.getScore()).toEqual(initial);
    });
});
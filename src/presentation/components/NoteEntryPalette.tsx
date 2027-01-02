import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Accidental, Alter, Dots, NoteValue, Step } from "@/domain";

const DURATION_OPTIONS: readonly {
    readonly value: NoteValue;
    readonly label: string;
    readonly symbol: string;
    readonly shortcut: string;
}[] = [
        { value: "whole", label: "Ronde", symbol: "𝅝", shortcut: "1" },
        { value: "half", label: "Blanche", symbol: "𝅗𝅥", shortcut: "2" },
        { value: "quarter", label: "Noire", symbol: "♩", shortcut: "3" },
        { value: "eighth", label: "Croche", symbol: "♪", shortcut: "4" },
        { value: "16th", label: "Double", symbol: "♬", shortcut: "5" },
    ];

const PITCH_STEPS: readonly { readonly step: Step; readonly solfege: string }[] = [
    { step: "C", solfege: "Do" },
    { step: "D", solfege: "Ré" },
    { step: "E", solfege: "Mi" },
    { step: "F", solfege: "Fa" },
    { step: "G", solfege: "Sol" },
    { step: "A", solfege: "La" },
    { step: "B", solfege: "Si" },
];

interface NoteEntryPaletteProps {
    readonly activeNoteValue: NoteValue;
    readonly activeDots: Dots;
    readonly activeOctave: number;
    readonly hasCursor: boolean;
    readonly canModifyNote: boolean;
    readonly onSelectNoteValue: (value: NoteValue) => void;
    readonly onToggleDot: () => void;
    readonly onChangeOctave: (octave: number) => void;
    readonly onEnterNote: (step: Step) => void;
    readonly onEnterRest: () => void;
    readonly onSetAccidental: (alter: Alter, accidental: Accidental) => void;
    readonly onDeleteToRest: () => void;
}

export function NoteEntryPalette({
    activeNoteValue,
    activeDots,
    activeOctave,
    hasCursor,
    canModifyNote,
    onSelectNoteValue,
    onToggleDot,
    onChangeOctave,
    onEnterNote,
    onEnterRest,
    onSetAccidental,
    onDeleteToRest,
}: NoteEntryPaletteProps) {
    return (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-card/40 px-3 py-1.5 text-xs">
            {/* Groupe durees */}
            <div className="flex flex-wrap items-center gap-1">
                {DURATION_OPTIONS.map((opt) => (
                    <Button
                        key={opt.value}
                        variant={activeNoteValue === opt.value ? "default" : "outline"}
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => onSelectNoteValue(opt.value)}
                        title={`${opt.label} (touche ${opt.shortcut})`}
                    >
                        <span className="mr-1 text-sm leading-none">{opt.symbol}</span>
                        <span className="hidden xl:inline">{opt.label}</span>
                    </Button>
                ))}

                <Button
                    variant={activeDots === 1 ? "default" : "outline"}
                    size="sm"
                    className="h-7 px-2 font-bold"
                    onClick={onToggleDot}
                    title="Note pointée (touche .)"
                >
                    •
                </Button>
            </div>

            <div className="h-5 w-px bg-border" />

            {/* Groupe saisie notes Do..Si + Silence */}
            <div className="flex flex-wrap items-center gap-1">
                {PITCH_STEPS.map((p) => (
                    <Button
                        key={p.step}
                        variant="outline"
                        size="sm"
                        className="h-7 px-2"
                        disabled={!hasCursor}
                        onClick={() => onEnterNote(p.step)}
                        title={`Saisir ${p.solfege} (touche ${p.step})`}
                    >
                        {p.solfege}
                    </Button>
                ))}

                <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2"
                    disabled={!hasCursor}
                    onClick={onEnterRest}
                    title="Insérer un silence (touche 0)"
                >
                    Silence
                </Button>
            </div>

            <div className="h-5 w-px bg-border" />

            {/* Octave + Alterations + Supprimer */}
            <div className="flex flex-wrap items-center gap-1">
                <label className="flex items-center gap-1 text-muted-foreground">
                    <span className="hidden sm:inline">Oct.</span>
                    <select
                        value={activeOctave}
                        onChange={(e) => onChangeOctave(Number(e.currentTarget.value))}
                        className="h-7 rounded-md border border-input bg-background px-1.5 text-xs outline-none focus:ring-2 focus:ring-ring"
                    >
                        {[2, 3, 4, 5, 6].map((oct) => (
                            <option key={oct} value={oct}>
                                {oct}
                            </option>
                        ))}
                    </select>
                </label>

                <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2"
                    disabled={!canModifyNote}
                    onClick={() => onSetAccidental(-1, "flat")}
                    title="Bémol (♭)"
                >
                    ♭
                </Button>
                <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2"
                    disabled={!canModifyNote}
                    onClick={() => onSetAccidental(0, "natural")}
                    title="Bécarre (♮)"
                >
                    ♮
                </Button>
                <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2"
                    disabled={!canModifyNote}
                    onClick={() => onSetAccidental(1, "sharp")}
                    title="Dièse (♯)"
                >
                    ♯
                </Button>

                <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-destructive hover:text-destructive"
                    disabled={!canModifyNote}
                    onClick={onDeleteToRest}
                    title="Supprimer la note (Suppr)"
                >
                    <Trash2 className="h-3.5 w-3.5" />
                </Button>
            </div>
        </div>
    );
}
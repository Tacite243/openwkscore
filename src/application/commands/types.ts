import type { EntityId, Score } from "@/domain";

export interface CommandTarget {
    readonly partId?: EntityId;
    readonly staffId?: EntityId;
    readonly measureIndex?: number;
    readonly voiceNumber?: number;
    readonly fullScore?: boolean;
}

export interface ScoreCommand {
    readonly type: string;
    readonly label: string;
    readonly affected: readonly CommandTarget[];

    execute(score: Score): Score;
    undo(score: Score): Score;

    // Permet de fusionner des micro-actions repetitives (ex: nudging de hauteur au clavier)
    canMergeWith?(next: ScoreCommand): boolean;
    mergeWith?(next: ScoreCommand): ScoreCommand;
}
import type { Score } from "@/domain";
import type { CommandTarget, ScoreCommand } from "../commands/types";

export interface HistorySnapshot {
    readonly revision: number;
    readonly timestamp: string;
    readonly score: Score;
}

export interface HistoryUpdate {
    readonly score: Score;
    readonly affected: readonly CommandTarget[];
    readonly canUndo: boolean;
    readonly canRedo: boolean;
    readonly isDirty: boolean;
}

export interface CommandHistoryOptions {
    readonly maxHistory?: number;
    readonly snapshotInterval?: number;
    readonly maxSnapshots?: number;
}

interface HistoryEntry {
    readonly command: ScoreCommand;
    readonly previousUpdatedAt: string;
    readonly nextUpdatedAt: string;
}

// Regroupe plusieurs commandes atomiques en une seule etape Undo/Redo (avec rollback si erreur)
export class CompositeCommand implements ScoreCommand {
    readonly type = "COMPOSITE";
    readonly affected: readonly CommandTarget[];

    constructor(
        readonly label: string,
        private readonly commands: readonly ScoreCommand[],
    ) {
        this.affected = commands.flatMap((c) => c.affected);
    }

    execute(score: Score): Score {
        let current = score;
        const executed: ScoreCommand[] = [];

        try {
            for (const cmd of this.commands) {
                current = cmd.execute(current);
                executed.push(cmd);
            }
            return current;
        } catch (err) {
            // Rollback propre dans l'ordre inverse si une sous-commande echoue
            for (let i = executed.length - 1; i >= 0; i -= 1) {
                const cmd = executed[i];
                if (cmd) {
                    current = cmd.undo(current);
                }
            }
            throw new Error(
                `Batch command "${this.label}" failed: ${err instanceof Error ? err.message : "unknown error"}`,
                { cause: err },
            );
        }
    }

    undo(score: Score): Score {
        let current = score;
        for (let i = this.commands.length - 1; i >= 0; i -= 1) {
            const cmd = this.commands[i];
            if (cmd) {
                current = cmd.undo(current);
            }
        }
        return current;
    }
}

export class CommandHistory {
    private currentScore: Score;
    private undoStack: HistoryEntry[] = [];
    private redoStack: HistoryEntry[] = [];
    private snapshots: HistorySnapshot[] = [];
    private revision = 0;
    private savedRevision = 0;

    private readonly maxHistory: number;
    private readonly snapshotInterval: number;
    private readonly maxSnapshots: number;

    constructor(initialScore: Score, options: CommandHistoryOptions = {}) {
        this.currentScore = initialScore;
        this.maxHistory = options.maxHistory ?? 200;
        this.snapshotInterval = options.snapshotInterval ?? 25;
        this.maxSnapshots = options.maxSnapshots ?? 10;
        this.captureSnapshot();
    }

    getScore(): Score {
        return this.currentScore;
    }

    canUndo(): boolean {
        return this.undoStack.length > 0;
    }

    canRedo(): boolean {
        return this.redoStack.length > 0;
    }

    getUndoLabel(): string | null {
        return this.undoStack[this.undoStack.length - 1]?.command.label ?? null;
    }

    getRedoLabel(): string | null {
        return this.redoStack[this.redoStack.length - 1]?.command.label ?? null;
    }

    isDirty(): boolean {
        return this.revision !== this.savedRevision;
    }

    markSaved(): void {
        this.savedRevision = this.revision;
    }

    getSnapshots(): readonly HistorySnapshot[] {
        return this.snapshots;
    }

    execute(
        command: ScoreCommand,
        options: { allowMerge?: boolean } = {},
    ): HistoryUpdate {
        const previousUpdatedAt = this.currentScore.updatedAt;
        const nextUpdatedAt = new Date().toISOString();
        const executedScore = command.execute(this.currentScore);

        this.currentScore = {
            ...executedScore,
            updatedAt: nextUpdatedAt,
        };
        this.redoStack = [];

        const lastEntry = this.undoStack[this.undoStack.length - 1];
        if (
            options.allowMerge &&
            lastEntry?.command.canMergeWith?.(command) &&
            lastEntry.command.mergeWith
        ) {
            // On garde le previousUpdatedAt d'origine pour un Undo exact
            this.undoStack[this.undoStack.length - 1] = {
                command: lastEntry.command.mergeWith(command),
                previousUpdatedAt: lastEntry.previousUpdatedAt,
                nextUpdatedAt,
            };
        } else {
            this.undoStack.push({ command, previousUpdatedAt, nextUpdatedAt });
            if (this.undoStack.length > this.maxHistory) {
                this.undoStack.shift();
            }
        }

        this.revision += 1;
        if (this.revision % this.snapshotInterval === 0) {
            this.captureSnapshot();
        }

        return this.buildUpdate(command.affected);
    }

    runBatch(label: string, commands: readonly ScoreCommand[]): HistoryUpdate {
        if (commands.length === 0) {
            return this.buildUpdate([]);
        }
        return this.execute(new CompositeCommand(label, commands));
    }

    undo(): HistoryUpdate | null {
        const entry = this.undoStack.pop();
        if (!entry) return null;

        const undoneScore = entry.command.undo(this.currentScore);
        this.currentScore = {
            ...undoneScore,
            updatedAt: entry.previousUpdatedAt,
        };
        this.redoStack.push(entry);
        this.revision -= 1;

        return this.buildUpdate(entry.command.affected);
    }

    redo(): HistoryUpdate | null {
        const entry = this.redoStack.pop();
        if (!entry) return null;

        const redoneScore = entry.command.execute(this.currentScore);
        this.currentScore = {
            ...redoneScore,
            updatedAt: entry.nextUpdatedAt,
        };
        this.undoStack.push(entry);
        this.revision += 1;

        return this.buildUpdate(entry.command.affected);
    }

    private captureSnapshot(): void {
        this.snapshots.push({
            revision: this.revision,
            timestamp: new Date().toISOString(),
            score: this.currentScore,
        });
        if (this.snapshots.length > this.maxSnapshots) {
            this.snapshots.shift();
        }
    }

    private buildUpdate(affected: readonly CommandTarget[]): HistoryUpdate {
        return {
            score: this.currentScore,
            affected,
            canUndo: this.canUndo(),
            canRedo: this.canRedo(),
            isDirty: this.isDirty(),
        };
    }
}
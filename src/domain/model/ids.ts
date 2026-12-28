import { z } from "zod";

export const EntityIdSchema = z.string().min(1).max(64);

export type EntityId = z.infer<typeof EntityIdSchema>;

export function createEntityId(prefix: string): EntityId {
  const uuid =
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

  return `${prefix}_${uuid}`;
}
import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";

const AppHealthSchema = z.object({
    name: z.string(),
    version: z.string(),
    os: z.string(),
});

export type AppHealth = z.infer<typeof AppHealthSchema>;

export async function getAppHealth(): Promise<AppHealth> {
    const raw = await invoke<unknown>("get_app_health");
    return AppHealthSchema.parse(raw);
}
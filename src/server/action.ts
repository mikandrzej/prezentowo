import "server-only";
import { unstable_rethrow } from "next/navigation";
import { AppError } from "./errors";

export type ActionState = { error?: string; ok?: string; data?: Record<string, unknown> } | null;

/** Opakowuje akcję: błędy AppError trafiają do formularza, reszta jest logowana. */
export async function run(fn: () => Promise<ActionState | void>): Promise<ActionState> {
  try {
    return (await fn()) ?? null;
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof AppError) return { error: err.message };
    console.error(err);
    return { error: "Coś poszło nie tak. Spróbuj ponownie." };
  }
}

export function str(fd: FormData, key: string) {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

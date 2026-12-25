import { crc32 } from "./archiveIntegrity";
import type { Routine } from "./model";

// A comparison label for the routine, independent of the export format,
// selected dancer, local save counter, attached media and practice checklist.
export function routineRevision({ plans: _plans, ...routine }: Routine) {
  const json = JSON.stringify(routine, (_, value) => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      return value;
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, value[key]]),
    );
  });
  const code = crc32(new TextEncoder().encode(json));
  return "Rev " + code.toString(16).padStart(8, "0").toUpperCase();
}

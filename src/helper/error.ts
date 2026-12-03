/** Message of a thrown value: `err.message` for an Error, otherwise the value as a string. */
export const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

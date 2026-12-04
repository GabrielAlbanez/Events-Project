// Runs before any other client code. Zod 4 probes `new Function`, which our CSP reports as a violation.
// Set directly on the global Zod reads, so pages that do not validate anything do not download Zod.
const scope = globalThis as typeof globalThis & { __zod_globalConfig?: { jitless?: boolean } };
scope.__zod_globalConfig = { ...scope.__zod_globalConfig, jitless: true };

export {};

import { AsyncLocalStorage } from "node:async_hooks";

// Next 15 reads this global when "next/server" is first imported. The custom server imports it before
// Next prepares its own environment, so it must be set here, as the first import of server.mts.
const scope = globalThis as typeof globalThis & { AsyncLocalStorage?: typeof AsyncLocalStorage };
scope.AsyncLocalStorage ??= AsyncLocalStorage;

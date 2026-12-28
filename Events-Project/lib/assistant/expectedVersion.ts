import { AsyncLocalStorage } from "node:async_hooks";
import type { Prisma, PrismaClient } from "@prisma/client";

/**
 * Makes an existing service write one event only while it is still the version that the admin saw.
 * `validateEvents` and `solicitarCorrecao` check the status but not `updatedAt`, and checking before calling them would
 * leave a gap. While `withExpectedVersion` runs, the condition goes into their own UPDATE, so the database decides.
 * It fails closed: until that UPDATE matches, any other way to write an event is refused before it reaches the database.
 * What cannot be seen from here (raw SQL outside a transaction, a write nested in another table) leaves the outcome
 * "none", and the caller must not report success. Everything outside it, including other requests at the same time,
 * uses the client as before.
 */
export interface VersionGuard {
  readonly eventId: string; readonly updatedAt: Date;
  /** "written": the UPDATE matched (the transaction may still roll back). "changed": the event was no longer that version. */
  outcome: "none" | "written" | "changed";
}

const active = new AsyncLocalStorage<VersionGuard>();
const wrapped = new WeakSet<object>();
const RAW = new Set(["$executeRaw", "$executeRawUnsafe", "$queryRaw", "$queryRawUnsafe"]);
const READS = new Set(["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy"]);

const refuse = (): never => { throw new Error("Assistant: unexpected event write."); };

function guardedEvents(events: Prisma.TransactionClient["events"], guard: VersionGuard): Prisma.TransactionClient["events"] {
  return new Proxy(events, {
    get(model, key) {
      const value: unknown = Reflect.get(model, key);
      // Before the guarded write, any other write is refused: a service that changes how it writes fails here, it does not skip the check.
      if (guard.outcome === "written" || typeof value !== "function" || typeof key !== "string" || READS.has(key)) return value;
      return async (args: Prisma.EventsUpdateManyArgs) => {
        if (key !== "updateMany" || args.where?.id !== guard.eventId) refuse();
        const result = await model.updateMany({ ...args, where: { ...args.where, updatedAt: guard.updatedAt } });
        guard.outcome = result.count ? "written" : "changed";
        return result;
      };
    },
  });
}

/**
 * The services import the shared client, so its interactive transactions are where the condition can enter.
 * An event write outside a transaction has no such place and is refused. Installed once.
 */
function guardClient(db: PrismaClient): void {
  if (wrapped.has(db)) return;
  wrapped.add(db);
  const original = db.$transaction as (...args: unknown[]) => Promise<unknown>;
  const transaction = (work: unknown, ...rest: unknown[]): Promise<unknown> => {
    const guard = active.getStore();
    if (!guard || typeof work !== "function") return Reflect.apply(original, db, [work, ...rest]);
    const guarded = (tx: Prisma.TransactionClient) => {
      const events = guardedEvents(tx.events, guard);
      return (work as (tx: Prisma.TransactionClient) => Promise<unknown>)(new Proxy(tx, {
        get: (target, key) => key === "events" ? events : RAW.has(String(key)) && guard.outcome !== "written" ? refuse : Reflect.get(target, key),
      }));
    };
    return Reflect.apply(original, db, [guarded, ...rest]);
  };
  db.$transaction = transaction as PrismaClient["$transaction"];

  const direct = new Proxy(db.events, {
    get(model, key) {
      const value: unknown = Reflect.get(model, key), guard = active.getStore();
      return !guard || guard.outcome === "written" || typeof value !== "function" || READS.has(String(key)) ? value : refuse;
    },
  });
  // Only this client: Prisma gives each transaction its own `events`.
  Object.defineProperty(db, "events", { value: direct, configurable: true, enumerable: true, writable: true });
}

export function withExpectedVersion<T>(db: PrismaClient, guard: VersionGuard, work: () => Promise<T>): Promise<T> {
  guardClient(db);
  return active.run(guard, work);
}

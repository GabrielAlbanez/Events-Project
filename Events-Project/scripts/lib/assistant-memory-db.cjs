// Banco em memória dos testes da Mira. Quem precisa de um banco de verdade usa o PostgreSQL local descartável (--database).
const { randomUUID } = require("node:crypto");

/** Só as chamadas que o fluxo faz. Uma transação por vez, desfeita inteira quando falha. */
function memoryDatabase() {
  const tables = {}; let queue = Promise.resolve();
  const same = (a, b) => a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b;
  const matches = (row, where = {}) => Object.entries(where).every(([key, want]) => {
    if (want === undefined) return true;
    if (want === null || typeof want !== "object" || want instanceof Date) return same(row[key] ?? null, want);
    if ("in" in want) return want.in.includes(row[key]);
    if ("not" in want) return row[key] !== want.not;
    return row[key] != null && ("gt" in want ? row[key] > want.gt : row[key] <= want.lte);
  });
  const model = name => {
    const rows = () => tables[name] ??= [];
    const change = (row, data) => Object.assign(row, name === "events" ? { updatedAt: new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1)) } : {}, structuredClone(data));
    const copy = row => row ? structuredClone(row) : null;
    return {
      create: async ({ data }) => { const row = { id: randomUUID(), createdAt: new Date(), ...(name === "events" ? { updatedAt: new Date(), user: null, moderations: [], aiImport: null } : {}), ...structuredClone(data) }; rows().push(row); return copy(row); },
      createMany: async ({ data }) => { for (const item of data) rows().push({ id: randomUUID(), createdAt: new Date(), ...item }); return { count: data.length }; },
      findUnique: async ({ where }) => copy(rows().find(row => matches(row, where))), findFirst: async ({ where, orderBy }) => copy(orderBy?.createdAt === "desc" ? rows().filter(row => matches(row, where)).sort((a, b) => b.createdAt - a.createdAt)[0] : rows().find(row => matches(row, where))),
      findUniqueOrThrow: async ({ where }) => { const row = rows().find(item => matches(item, where)); if (!row) throw new Error("not found"); return copy(row); },
      findMany: async ({ where } = {}) => rows().filter(row => matches(row, where)).map(copy), count: async ({ where } = {}) => rows().filter(row => matches(row, where)).length,
      update: async ({ where, data }) => copy(change(rows().find(row => matches(row, where)), data)),
      updateMany: async ({ where, data }) => { const found = rows().filter(row => matches(row, where)); for (const row of found) change(row, data); return { count: found.length }; },
      deleteMany: async () => { tables[name] = []; },
    };
  };
  const models = Object.fromEntries(["adminAssistantAction", "events", "user", "follow", "favorite", "eventRegistration", "notification", "eventHistory", "aiEventCandidate", "impersonationSession", "aiEventAutomation"].map(name => [name, model(name)]));
  // Como no Prisma, cada transação tem os seus próprios modelos.
  const db = { ...models };
  db.$transaction = work => {
    const run = queue.then(async () => {
      const before = structuredClone(tables);
      try { return await work({ ...models }); } catch (error) { for (const name of Object.keys(tables)) tables[name] = before[name] ?? []; throw error; }
    });
    queue = run.catch(() => {}); return run;
  };
  return db;
}
module.exports = { memoryDatabase };

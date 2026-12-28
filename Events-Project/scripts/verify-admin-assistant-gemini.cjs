// Function calling do Gemini (lib/gemini/tools.ts): formato do pedido, assinatura, fallback, falhas e contagem de uso.
// Offline: fetch falso. Nunca chama a API real.
const assert = require("node:assert/strict");
const { load } = require("./lib/load-ts.cjs");

const { geminiTools } = load("lib/gemini/tools.ts");
const client = load("lib/gemini/client.ts");
const env = { GEMINI_API_KEY: "chave-falsa", GROQ_API_KEY: "groq-falsa", GEMINI_MODEL: "rapido", GEMINI_FALLBACK_MODEL: "reserva" };
const answer = (...parts) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { role: "model", parts } }] }) });
const status = code => ({ ok: false, status: code, json: async () => ({}) });
const fake = (...replies) => {
  const calls = [];
  const fetch = async (url, init) => { calls.push({ url, model: /models\/([^:]+):/.exec(url)[1], headers: init.headers, body: JSON.parse(init.body) }); const reply = replies.shift(); if (reply instanceof Error) throw reply; return reply; };
  return { calls, fetch };
};
const tools = [{ name: "queue_summary", description: "Conta." }];
const request = (over = {}) => ({ system: "sistema", messages: [{ role: "user", text: "quantos?" }], tools, steps: [], allowTools: true, ...over });
const call = { functionCall: { id: "c1", name: "queue_summary", args: {} }, thoughtSignature: "assinatura" };

const tests = {
  async "devolve a chamada e manda a chave só no cabeçalho"() {
    const { calls, fetch } = fake(answer({ text: "pensando", thought: true }, call));
    const result = await geminiTools(request(), { env, fetch });
    assert.deepEqual(result.calls, [{ id: "c1", name: "queue_summary", args: {} }]);
    assert.equal(result.text, "");
    assert.equal(calls[0].model, "rapido");
    assert.equal(calls[0].headers["x-goog-api-key"], "chave-falsa");
    assert.ok(!JSON.stringify([calls[0].url, calls[0].body]).includes("falsa"));
    assert.deepEqual(calls[0].body.tools, [{ functionDeclarations: tools }]);
    assert.equal(calls[0].body.toolConfig.functionCallingConfig.mode, "AUTO");
  },
  async "o passo anterior volta igual, com a assinatura, e a resposta da ferramenta em seguida"() {
    const first = fake(answer({ text: "ok", thought: true, thoughtSignature: "t" }, call));
    const step = await geminiTools(request(), { env, fetch: first.fetch });
    const second = fake(answer({ text: "São 3." }));
    const result = await geminiTools(request({ steps: [{ model: step.model, content: step.content, replies: [{ id: "c1", name: "queue_summary", text: "3" }] }] }), { env, fetch: second.fetch });
    assert.equal(result.text, "São 3.");
    assert.deepEqual(second.calls[0].body.contents.slice(1), [
      { role: "model", parts: [{ text: "ok", thought: true, thoughtSignature: "t" }, call] },
      { role: "user", parts: [{ functionResponse: { id: "c1", name: "queue_summary", response: { result: "3" } } }] },
    ]);
  },
  async "429 passa para o modelo reserva; ele continua o turno e recebe passos de outro modelo como texto"() {
    const first = fake(status(429), answer(call));
    const step = await geminiTools(request(), { env, fetch: first.fetch });
    assert.deepEqual(first.calls.map(item => item.model), ["rapido", "reserva"]);
    assert.equal(step.model, "reserva");
    const second = fake(status(503), answer({ text: "São 3." }));
    await geminiTools(request({ steps: [{ model: step.model, content: step.content, replies: [{ id: "c1", name: "queue_summary", text: "3" }] }] }), { env, fetch: second.fetch });
    assert.deepEqual(second.calls.map(item => item.model), ["reserva", "rapido"]);
    assert.ok(JSON.stringify(second.calls[0].body).includes("assinatura"));
    const flat = JSON.stringify(second.calls[1].body);
    assert.ok(!flat.includes("assinatura") && !flat.includes("functionCall\"") && flat.includes("Resultado da ferramenta queue_summary"));
  },
  async "falhas: rede e resposta vazia tentam o reserva; 400 para; sem chave nem chama; nunca vai ao Groq"() {
    for (const bad of [new Error("rede"), answer(), answer({ text: " " })]) {
      const { calls, fetch } = fake(bad, answer({ text: "oi" }));
      assert.equal((await geminiTools(request(), { env, fetch })).text, "oi");
      assert.equal(calls.length, 2);
    }
    const rejected = fake(status(400));
    assert.equal(await geminiTools(request(), { env, fetch: rejected.fetch }), null);
    assert.equal(rejected.calls.length, 1);
    const down = fake(status(500), status(500));
    assert.equal(await geminiTools(request(), { env, fetch: down.fetch }), null);
    assert.ok(down.calls.every(item => item.url.startsWith("https://generativelanguage.googleapis.com/")));
    const none = fake();
    assert.equal(await geminiTools(request(), { env: { GROQ_API_KEY: "x" }, fetch: none.fetch }), null);
    assert.equal(none.calls.length, 0);
  },
  async "sem ferramentas liberadas, pede só texto e não aceita chamada"() {
    const { calls, fetch } = fake(answer(call), answer({ text: "pronto" }));
    assert.equal((await geminiTools(request({ allowTools: false }), { env, fetch })).text, "pronto");
    assert.equal(calls[0].body.toolConfig.functionCallingConfig.mode, "NONE");
  },
  async "modelo que não responde é cortado no tempo e o reserva assume"() {
    let count = 0;
    const fetch = (_url, init) => count++ ? Promise.resolve(answer({ text: "oi" })) : new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new Error("abort"))));
    const attempts = [];
    assert.equal((await geminiTools(request(), { env, fetch, timeoutMs: 6000, onAttempts: list => attempts.push(...list) })).text, "oi");
    assert.deepEqual(attempts.map(item => item.outcome), ["timeout", "ok"]);
  },
  async "conta cada tentativa no uso, com a tag, e não escreve conteúdo no log"() {
    const seen = []; const logged = [];
    client.setAiUsageSink(async (tag, attempts) => { seen.push([tag, attempts]); });
    const warn = console.warn; console.warn = (...args) => logged.push(args.join(" "));
    try { await geminiTools(request(), { env, fetch: fake(status(429), answer({ text: "segredo" })).fetch }, "assistant"); } finally { console.warn = warn; client.setAiUsageSink(null); }
    assert.deepEqual(seen, [["assistant", [{ provider: "gemini-fast", outcome: "429" }, { provider: "gemini", outcome: "ok" }]]]);
    assert.deepEqual(logged, ["assistant status=429 model=0"]);
  },
};
(async () => {
  const warn = console.warn; console.warn = () => {};
  for (const [name, test] of Object.entries(tests)) { await test(); console.log(`ok - ${name}`); }
  console.warn = warn;
})().catch(error => { console.error(error); process.exitCode = 1; });

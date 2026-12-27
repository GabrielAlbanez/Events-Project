// Event chat visuals: the history carries the event cover and organizer/team roles;
// the header shows the cover with an initials fallback; every sender has a photo, others also name + badge above the bubble.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
let db;
const cache = new Map();
function load(filename) {
  filename = path.resolve(filename);
  if (cache.has(filename)) return cache.get(filename).exports;
  const module = { exports: {} }; cache.set(filename, module);
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const localRequire = name => {
    if (name === "@/lib/prisma") return { __esModule: true, get default() { return db; } };
    if (name.startsWith("@/")) return load(name.slice(2) + ".ts");
    if (name.startsWith(".")) return load(path.resolve(path.dirname(filename), name) + ".ts");
    return require(name);
  };
  new Function("require", "module", "exports", output)(localRequire, module, module.exports);
  return module.exports;
}
const read = file => fs.readFileSync(file, "utf8");

async function run() {
  const eventId = "event-1", ownerId = "owner", staffId = "staff", guestId = "guest", meId = "me";
  let banner = "http://localhost:3000/uploads/123e4567-e89b-12d3-a456-426614174000.jpg";
  const author = (id, name, image) => ({ id, name, image });
  const rows = [
    { id: 1, eventId, authorId: ownerId, clientId: "a", text: "Bem-vindos", createdAt: new Date(0), author: author(ownerId, "Ana Org", "https://lh3.googleusercontent.com/a") },
    { id: 2, eventId, authorId: staffId, clientId: "b", text: "Portão 2", createdAt: new Date(0), author: author(staffId, "Bruno", null) },
    { id: 3, eventId, authorId: guestId, clientId: "c", text: "Oi", createdAt: new Date(0), author: author(guestId, null, null) },
    { id: 4, eventId, authorId: meId, clientId: "d", text: "Oi, pessoal!", createdAt: new Date(0), author: author(meId, "Eu", null) },
  ];
  db = {
    $transaction: async work => work(db),
    user: { findUnique: async () => ({ id: meId, role: "BASIC" }) },
    events: { findUnique: async args => { assert.equal(args.select.banner, true, "access must select the cover"); return { id: eventId, nome: "Cloud Masterclass", userId: ownerId, status: "PUBLISHED", banner }; } },
    eventRegistration: { findUnique: async () => ({ status: "CONFIRMED" }) },
    communityTeamMember: { findMany: async args => { assert.equal(args.where.eventId, eventId); assert.deepEqual(args.select, { userId: true }); return [{ userId: staffId }]; } },
    eventChatMessage: { findMany: async args => rows.slice().sort((a, b) => args.orderBy.id === "asc" ? a.id - b.id : b.id - a.id).slice(0, args.take) },
  };
  const { chatHistory } = load("lib/eventChat/service.ts");
  const actor = { id: meId, role: "BASIC" };
  const history = await chatHistory(eventId, actor, {});
  assert.equal(history.event.name, "Cloud Masterclass");
  assert.equal(history.event.image, "/uploads/123e4567-e89b-12d3-a456-426614174000.jpg", "cover is normalized like the event cards");
  const byId = Object.fromEntries(history.messages.map(m => [m.id, m]));
  assert.equal(byId[1].author.role, "organizer");
  assert.equal(byId[1].author.image, "https://lh3.googleusercontent.com/a");
  assert.equal(byId[2].author.role, "team");
  assert.equal("role" in byId[3].author, false);
  assert.equal(byId[3].author.name, "Participante");
  assert.equal(byId[4].own, true);
  for (const message of history.messages) assert.equal("email" in message.author, false);
  banner = "  ";
  assert.equal((await chatHistory(eventId, actor, {})).event.image, null, "no cover keeps the initials");
  banner = "javascript:alert(1)";
  assert.equal((await chatHistory(eventId, actor, {})).event.image, null, "unsafe cover is dropped");

  const header = read("components/MyComponents/chat/ChatHeader.tsx");
  assert.match(header, /cover \? <ChatCover name=\{name\} src=\{cover\} \/> : <ChatAvatar/);
  const avatar = read("components/MyComponents/ChatAvatar.tsx");
  assert.match(avatar, /export function ChatCover/);
  assert.match(avatar, /size-10 shrink-0[^"]*rounded-xl/, "fixed-size rounded square");
  assert.match(avatar, /width=\{40\} height=\{40\}/);
  assert.match(avatar, /onError=\{\(\) => setFailed\(src\)\}/, "broken cover falls back to initials");
  const hub = read("components/MyComponents/EventChatHub.tsx");
  assert.match(hub, /image=\{chat\.event\?\.partnerImage\} cover=\{privateMode \? undefined : chat\.event\?\.image\}/, "private chats keep the partner photo");
  const bubble = read("components/MyComponents/chat/MessageBubble.tsx");
  assert.match(bubble, /\{showsPhoto && <span className=\{last \? styles\.authorAvatar : styles\.avatarSpacer\}>\{last && <ChatAvatar[^>]*className="size-8 text-xs" \/>\}<\/span>\}/, "photo only on the last bubble of a run");
  assert.match(bubble, /const showsPhoto = !privateMode \|\| !message\.own;/, "own photo in the event chat only");
  assert.match(bubble, /const showsAuthor = !privateMode && !message\.own && first;/);
  assert.match(bubble, /\{showsAuthor && <p className=\{styles\.author\}>/);
  assert.match(bubble, /message\.author\.role === "organizer" \? "Organizador" : "Equipe"/);
  const css = read("components/MyComponents/chat/Chat.module.css");
  assert.match(css, /\.authorAvatar, \.avatarSpacer \{ width: 32px; height: 32px; flex-shrink: 0; \}/);
  assert.match(css, /\.authorName \{ min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; \}/);
  assert.match(css, /\.roleBadge \{ flex-shrink: 0;/);
  console.log("chat event cover checks passed");
}
run().catch(error => { console.error(error); process.exit(1); });

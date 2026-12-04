// Chat notifications look like a messaging app: sender's round photo (lime initials fallback), name as title, message clamped to 2 lines.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
process.chdir(root);
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const load = require("./load-notification-module.cjs");

// 1) Helper: true only for CONNECTION + "party-message:" groupKey.
const { isChatNotification } = load("catalog");
assert.equal(typeof isChatNotification, "function", "catalog exports isChatNotification");
assert.equal(isChatNotification({ type: "CONNECTION", groupKey: "party-message:abc:user" }), true);
assert.equal(isChatNotification({ type: "CONNECTION", groupKey: "party-message:" }), true);
assert.equal(isChatNotification({ type: "CONNECTION", groupKey: "match:abc" }), false, "other connection notices keep the icon");
assert.equal(isChatNotification({ type: "CONNECTION", groupKey: null }), false);
assert.equal(isChatNotification({ type: "CONNECTION" }), false);
assert.equal(isChatNotification({ type: "COMMUNITY", groupKey: "party-message:abc" }), false, "type must be CONNECTION");
assert.equal(isChatNotification({ type: undefined, groupKey: "party-message:abc" }), false);
assert.equal(isChatNotification({ type: "CONNECTION", groupKey: "x-party-message:abc" }), false, "prefix, not substring");

// 2) List (bell dropdown + /notificacoes): avatar replaces the category icon for chat notices only.
const list = read("components/MyComponents/notifications/NotificationList.tsx");
assert.match(list, /import \{[^}]*\bisChatNotification\b[^}]*\} from "@\/lib\/notifications\/catalog";/, "list imports the helper");
assert.match(list, /import \{ ProfileAvatar \} from "\.\.\/ProfileAvatar";/, "list imports ProfileAvatar");
const icon = list.slice(list.indexOf("export function NotificationIcon"), list.indexOf("export function relativeNotificationTime"));
assert.match(icon, /isChatNotification\(item\)/, "NotificationIcon branches on the helper");
assert.match(icon, /<ProfileAvatar [^>]*src=\{item\.image\}/, "avatar photo comes from item.image");
assert.match(icon, /<ProfileAvatar [^>]*name=\{item\.title\}/, "initials come from the sender name (title)");
assert.match(icon, /<ProfileAvatar [^>]*\bdecorative\b/, "avatar is decorative: the title already names the sender");
assert.match(icon, /<ProfileAvatar [^>]*rounded-full/, "photo is round");
assert.match(icon, /fallbackClassName="[^"]*bg-cta[^"]*text-cta-foreground/, "initials use the lime CTA tokens");
assert.match(icon, /icons\[definition\.icon\] \?\? Bell/, "other types keep their category icon");
assert.match(icon, /rounded-2xl \$\{definition\.className\}/, "category icon styling unchanged");
const listBody = list.slice(list.indexOf("export function NotificationList"));
assert.match(listBody, /<NotificationIcon item=\{item\} \/>/);
assert.match(listBody, /isChatNotification\(item\) \|\| compact \? "line-clamp-2" : "whitespace-pre-wrap"/, "chat message clamps to 2 lines, others unchanged");
assert.match(listBody, /onClick=\{\(\) => \{ if \(!item\.readAt\) onRead\(item\); onOpen\?\.\(\); \}\}/, "link still marks as read");

// 3) Banners: chat notice shows the avatar, others keep the bell badge.
const banners = read("components/MyComponents/NotificationBanners.tsx");
assert.match(banners, /import \{[^}]*\bisChatNotification\b[^}]*\} from "@\/lib\/notifications\/catalog";/, "banners import the helper");
assert.match(banners, /import \{ ProfileAvatar \} from "\.\/ProfileAvatar";/, "banners import ProfileAvatar");
assert.match(banners, /isChatNotification\(item\) \?/, "banner branches on the helper");
assert.match(banners, /<ProfileAvatar [^>]*src=\{item\.image\}/);
assert.match(banners, /<ProfileAvatar [^>]*name=\{item\.title\}/);
assert.match(banners, /<ProfileAvatar [^>]*\bdecorative\b/);
assert.match(banners, /fallbackClassName="[^"]*bg-cta[^"]*text-cta-foreground/);
// iOS-style banners: the EventMap app mark sits in the header; only chat notices add the sender avatar on the right.
assert.match(banners, /<NotificationAppMark /, "banner header shows the app mark");
assert.match(banners, /isChatNotification\(item\) \? \(\s*<ProfileAvatar [\s\S]*?\) : null\}/, "non-chat banners have no avatar");
assert.match(banners, /line-clamp-2 break-words/, "banner message clamps to 2 lines");

// 4) Bell renders items through the notification center and the banners above.
const bell = read("components/MyComponents/NotificationBell.tsx");
assert.match(bell, /<NotificationCenter count=\{count\} items=\{items\}/);
assert.match(read("components/MyComponents/notifications/NotificationCenter.tsx"), /<NotificationIcon item=\{item\} \/>/, "center rows reuse the chat-aware icon");
assert.match(bell, /<NotificationBanners items=/);
// A chat notice is rewritten in place (same id, newer createdAt): dedupe banners by id + createdAt so each new message is announced.
assert.match(bell, /const fresh = recent\.filter\(item => !item\.readAt && !seen\.has\(`\$\{item\.id\}:\$\{item\.createdAt\}`\)\);/, "bell checks seen by id + createdAt");
assert.match(bell, /recent\.forEach\(item => seen\.add\(`\$\{item\.id\}:\$\{item\.createdAt\}`\)\);/, "bell records id + createdAt");
assert.doesNotMatch(bell, /seen\.(has|add)\(item\.id\)/, "bell no longer dedupes by id alone");
assert.match(bell, /if \(seen\.size > 500\) \{ const keep = Array\.from\(seen\)\.slice\(-250\);/, "seen trimming kept");

// 5) Service selects image and maps it to a displayable URL.
const service = read("lib/services/notifications.ts");
assert.match(service, /import \{ profileMediaUrl \} from "@\/lib\/profileMediaUrl";/);
assert.match(service, /const select = \{[^}]*\bimage: true\b/, "image is selected");
assert.match(service, /image: profileMediaUrl\(item\.image\)/, "image mapped through profileMediaUrl");

console.log("verify-chat-notification-ui: ok");

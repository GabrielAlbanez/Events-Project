// Glass chat: open conversation and inbox in the brand-tinted glass language of the notification center.
// Static checks: frosted header with solid fallback, brand-blue own bubbles, lime send button, safe-area composer,
// grouped bubble corners, entry motion only for new messages, reduced motion, and no third-party brand naming.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

const files = {
  css: "components/MyComponents/chat/Chat.module.css",
  header: "components/MyComponents/chat/ChatHeader.tsx",
  bubble: "components/MyComponents/chat/MessageBubble.tsx",
  list: "components/MyComponents/chat/MessageList.tsx",
  input: "components/MyComponents/chat/MessageInput.tsx",
  chatList: "components/MyComponents/chat/ChatList.tsx",
  reply: "components/MyComponents/chat/ReplySuggestion.tsx",
  inbox: "components/MyComponents/PartyInbox.tsx",
  conversation: "components/MyComponents/PartyConversation.tsx",
  view: "components/MyComponents/EventChatHub.tsx",
};
const src = Object.fromEntries(Object.entries(files).map(([key, file]) => [key, read(file)]));
const css = src.css;
const rule = selector => {
  const match = css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`));
  assert.ok(match, `rule ${selector} exists`);
  return match[1];
};

// 1) Header: sticky, solid card fallback, blur only inside @supports, blue hairline, round brand-tinted buttons.
assert.match(rule(".header"), /position: sticky; top: 0/, "header is sticky at the top");
assert.match(rule(".header"), /background: var\(--chat-header\)/, "header has a solid fallback background");
assert.match(css, /--chat-header: hsl\(var\(--card\)\)/, "fallback is the opaque card colour");
assert.match(rule(".header"), /border-bottom: 1px solid var\(--chat-hairline\)/);
assert.match(css, /--chat-hairline: hsl\(var\(--primary\) \/ \.\d+\)/, "hairline is blue tinted");
const supports = css.match(/@supports \(\(-webkit-backdrop-filter: blur\(1px\)\) or \(backdrop-filter: blur\(1px\)\)\) \{([\s\S]*?)\n\}/);
assert.ok(supports, "glass is gated by @supports backdrop-filter");
assert.match(supports[1], /\.header, \.listHeading, \.inputRow/);
assert.match(supports[1], /-webkit-backdrop-filter: blur\(24px\)/);
assert.match(supports[1], /background: var\(--chat-glass\)/);
assert.doesNotMatch(css.replace(supports[0], ""), /backdrop-filter: blur\((?!1px\))/, "no blur outside the @supports block");
assert.match(rule(".iconButton"), /background-color: var\(--chat-face\); background-clip: content-box; border-radius: 50%/, "round brand-tinted face");
assert.match(src.header, /backLink && <Link href=\{backLink\.href\} className=\{`\$\{styles\.iconButton\} \$\{styles\.mobileBack\}`\} aria-label=\{`Voltar para \$\{backLink\.label\}`\}>/, "labelled round back link");
assert.match(src.view, /backLink=\{headerBack\}/, "phone-only back link moves into the header");
assert.match(src.conversation, /aria-label="Segurança na conversa" title="Segurança na conversa" className=\{styles\.iconButton\}/, "safety action keeps its label");

// 2) Bubbles: own = brand blue with primary-foreground text; incoming = blue-tinted surface with foreground text.
assert.match(css, /--chat-outgoing: hsl\(var\(--primary\)\)/);
assert.match(rule(".ownBubble"), /background-color: var\(--chat-outgoing\);[^;]*;\s*color: hsl\(var\(--primary-foreground\)\)/);
assert.match(css, /--chat-incoming: hsl\(var\(--primary\) \/ \.07\)/, "light incoming tint");
assert.match(css, /:global\(\.dark\) \.shell \{[^}]*--chat-incoming: hsl\(var\(--primary\) \/ \.14\)/, "dark incoming tint");
assert.match(rule(".incomingBubble"), /var\(--chat-panel\)/, "incoming tint sits on an opaque card for contrast");
assert.match(css, /--chat-radius: 20px/);
assert.match(css, /\.ownBubble\.groupLast \{ border-bottom-right-radius: 5px; \}/, "own tail corner");
assert.match(css, /\.incomingBubble\.groupLast \{ border-bottom-left-radius: 5px; \}/, "incoming tail corner");
assert.match(src.list, /const last = !next \|\| next\.author\.id !== message\.author\.id/, "group end derived from the next message");
assert.match(src.bubble, /\$\{first \? styles\.groupFirst : ""\} \$\{last \? styles\.groupLast : ""\}/);
assert.match(rule(".date span"), /border-radius: 999px/, "day separators are pills");

// 3) Composer: floating glass bar, pill field, lime send button, safe area that does not double the mobile nav inset.
assert.match(rule(".composer"), /env\(safe-area-inset-bottom, 0px\) - var\(--mobile-nav-space, 0px\)/, "safe-area aware above the mobile nav");
assert.match(rule(".inputRow"), /border-radius: 28px/);
assert.match(css, /\.inputRow textarea \{[^}]*border-radius: 22px[^}]*font-size: 16px/, "pill field, 16px avoids zoom on focus");
assert.match(rule(".sendButton"), /background: hsl\(var\(--cta\)\); color: hsl\(var\(--cta-foreground\)\)/, "lime send button");
assert.match(rule(".sendButton:disabled"), /background: var\(--chat-face\); color: var\(--chat-muted\)/, "disabled send looks inactive");
assert.match(src.input, /disabled=\{disabled \|\| \(!value\.trim\(\) && !hasAttachment\)\}/, "empty text cannot be sent");
assert.match(rule(".page"), /100dvh/);
assert.doesNotMatch(css, /100vh/, "no 100vh: the dynamic viewport follows the virtual keyboard");

// 4) Inbox: grouped blue-tinted card in both lists, blue unread badge.
assert.match(rule(".group"), /border-radius: 20px; background: var\(--chat-tint\)/);
assert.match(css, /\.group > \* \+ \* \{ border-top: 1px solid var\(--chat-border\); \}/, "dividers between rows");
assert.match(src.inbox, /<ul className=\{`\$\{styles\.group\} min-w-0`\}>/);
assert.match(src.chatList, /<div className=\{styles\.group\}>/);
assert.match(rule(".badge"), /background: var\(--chat-accent\)/);

// 5) Reply suggestion: brand-tinted pill.
assert.match(src.reply, /rounded-full border border-primary\/15 bg-primary\/\[0\.08\][^"]*text-brand/);

// 6) Motion: new messages only, 250ms on the shared ease, transform/opacity, none with reduced motion.
assert.match(src.list, /enter=\{index > lastKnown\}/, "history and older pages do not animate");
assert.match(src.bubble, /const entering = useRef\(enter\)\.current;/);
assert.match(src.bubble, /const rise = entering && !reduced && message\.id > 0;/);
assert.match(src.bubble, /initial=\{rise \? \{ opacity: 0, y: 8 \} : \{ opacity: 1, y: 0 \}\}/);
assert.match(src.bubble, /transition=\{rise \? \{ duration: \.25, ease: RISE_EASE \} : \{ duration: 0 \}\}/);
assert.match(src.bubble, /const RISE_EASE = \[0\.32, 0\.72, 0, 1\] as const;/);
assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.localEnter \{ animation: chat-rise 250ms var\(--chat-ease\) both; \}/);
assert.match(css, /--chat-ease: cubic-bezier\(\.32, \.72, 0, 1\)/);
assert.match(css, /@keyframes chat-rise \{ from \{ transform: [^}]+\} to \{ transform: none; \} \}/, "transform only");
assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^\n]*\.localEnter \{ animation: none; \}/);

// 7) Inspired by, not copied: no third-party system font or brand names in the changed files.
for (const [key, text] of Object.entries(src)) {
  assert.doesNotMatch(text, /SF Pro|-apple-system|BlinkMacSystemFont|\bApple\b|\biOS\b|iMessage/, `${files[key]} has no third-party font or brand naming`);
}

console.log("verify-glass-chat: ok");

// Header account link: user's photo (or lime initials) + first name on desktop, photo only on mobile.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const header = read("components/MyComponents/SiteHeader.tsx");
const css = read("components/MyComponents/SiteHeader.module.css");

// 1) Avatar reused from ProfileAvatar, decorative, fed by the session (impersonated user during admin impersonation).
assert.match(header, /import \{ ProfileAvatar \} from "\.\/ProfileAvatar";/, "SiteHeader imports ProfileAvatar");
const start = header.indexOf('<Link href="/Profile"');
assert.ok(start > -1, "account link exists");
const accountLink = header.slice(start, header.indexOf("</Link>", start));
assert.match(accountLink, /className=\{styles\.account\} aria-label="Minha conta"/, "link keeps its accessible name");
assert.match(accountLink, /<ProfileAvatar [^>]*src=\{session\?\.user\?\.image\}/, "avatar uses session.user.image");
assert.match(accountLink, /<ProfileAvatar [^>]*name=\{session\?\.user\?\.name\}/, "initials come from session.user.name");
assert.match(accountLink, /<ProfileAvatar [^>]*\bdecorative\b/, "avatar is decorative: screen readers hear only the link name");
assert.match(accountLink, /<ProfileAvatar [^>]*size=\{28\}/);
assert.match(accountLink, /fallbackClassName=\{styles\.avatarFallback\}/, "initials fallback uses the lime style");
assert.match(accountLink, /<span className=\{styles\.accountName\}>\{firstName\}<\/span>/, "first name is shown next to the photo");
assert.doesNotMatch(accountLink, /UserRound/, "generic icon no longer used for the account link");
assert.doesNotMatch(accountLink, />Minha conta</, "no hard-coded label text inside the link");

// 2) First name: first word of the trimmed name, "Minha conta" when missing.
assert.match(header, /const firstName = session\?\.user\?\.name\?\.trim\(\)\.split\(\/\\s\+\/\)\[0\] \|\| "Minha conta";/);

// 3) Loading placeholder keeps its status semantics.
assert.match(header, /<span className=\{styles\.accountLoading\} role="status" aria-label="Carregando conta" \/>/);

// 4) CSS: lime initials, truncated name, ring on /Profile, mobile photo-only, loading skeleton with matching size.
assert.match(css, /\.avatar \{[^}]*width:28px; height:28px;[^}]*border-radius:999px/);
assert.match(css, /\.avatarFallback \{[^}]*background:hsl\(var\(--cta\)\); color:hsl\(var\(--cta-foreground\)\)/, "initials: lime background with dark text");
assert.match(css, /\.avatarFallback \{[^}]*display:inline-flex; align-items:center; justify-content:center; line-height:1;/, "initials centred: fallback overrides .avatar display:block");
assert.ok(css.indexOf(".avatarFallback {") > css.indexOf(".avatar {"), ".avatarFallback comes after .avatar so it wins");
assert.match(css, /\.accountName \{[^}]*max-width:120px;[^}]*text-overflow:ellipsis/);
assert.match(css, /\.account\[aria-current="page"\] \.avatar \{[^}]*outline:2px solid hsl\(var\(--cta\)\); outline-offset:2px/, "lime ring on /Profile");
const mobile = css.slice(css.indexOf("@media(max-width:639px)"));
assert.match(mobile.slice(0, mobile.indexOf("\n")), /\.accountName \{ display:none; \}|\.accountName\s*\{\s*display:none/, "mobile hides the name");
assert.doesNotMatch(mobile.slice(0, mobile.indexOf("\n")), /\.account span/, "mobile rule must not hide the initials span");
assert.match(css, /\.accountLoading::before \{[^}]*width:28px; height:28px;[^}]*border-radius:999px/, "loading circle matches the avatar");
assert.match(css, /\.accountLoading::after \{[^}]*width:64px/, "loading bar roughly the name width");
assert.match(mobile.slice(0, mobile.indexOf("\n")), /\.accountLoading::after \{ display:none; \}/, "mobile loading is the circle only");

// 5) Entrance animation untouched.
assert.match(css, /:global\(html\[data-home-intro="play"\]\) \.header \{ animation:introHeader/);

console.log("verify-header-avatar: ok");

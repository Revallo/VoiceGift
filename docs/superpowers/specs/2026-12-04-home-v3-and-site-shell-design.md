# Home v3 and the site shell: design

Date: 2026-12-04 · Branch: `claude/hopeful-bohr-7cnr6d` (at `main` 5c38b41 when written) · Status: waiting for Revallo's approval.

Revallo saw prototype v3 (laptop + phone) and said "Udah pas, lanjut", then picked approach 1 below ("Pakai no. 1").
His asks are quoted; everything marked *Claude's call* is a choice he can correct.

## Why
The app is a pitch, so the first visit has to feel like a product. Revallo found the current site unconvincing:
everything piled in the middle, a cramped carousel, a flat background, unclear spacing, an ugly header bar, a phone
frame on a laptop, and pages that just cut from one to the next. In his words:
- "gak usah bingkai hape … bisa detect desktop mode sm mobile": no phone frame; the site adapts to laptop and phone.
- "awal awal lgsg bisa nampak website kita … login/signup … pop up aja": the home shows at once; logging in is a pop-up.
- "fit to page gitu tiap part … user bisa lihat di bawahnya": each part of the home fills a screen; the next is a scroll away.
- "backgroundnya boleh tambah aksen aksen": accents behind the parts.
- "no app install open straight from WA (ini delete aja)": that line goes.
- "paddingannya spacingnya gajelas": one type scale, one spacing scale.
- "header nya lebih bagus … trus log in nya": a better header bar and Log in button.
- Pick a gift: "cake depan, card belakang nya ada gambar birthday (icon, text) … bisa graduation … fleksibel … depan dlu
  baru belakang sesekali … random": the gift on the front; now and then a card turns to show a random occasion on its back.
- "antar page gua mau transition yang epic atau aesthetic": a striking transition between pages.

## Approaches (picked: 1)
1. **New home + a new shell for every page (picked).** The home is rebuilt as prototype v3. Every page gets the parts
   that are site-wide by nature: no phone frame at any width, page transitions, the capsule header style. `/new` receives
   the gift that flies from a quick-start card; its steps stay. Record, reveal, manage, account and admin keep their content.
2. Redesign every page at once: the most consistent, the biggest; it reworks record and reveal, where the ASR data is
   collected and the recipient's moment happens, both working and covered by e2e.
3. Home only: the fastest, but the other pages keep the phone frame at 520–899 px and the old header, and the transition
   exists only between home and `/new`.

Why 1: the three site-wide asks are cheapest done once for every page (all pages load `look.css` and share the same
`.top-bar` markup); the flip cards, How it works and the login pop-up only make sense on the home.
Dropped: a single-page app with a client router so Firefox animates too. It means rewriting every page and breaks
"no framework, no build step". Transitions use the browser's own cross-document View Transitions; where they are not
supported, pages just change.

## Goals
- The home of prototype v3, working with real data, at every width.
- No phone frame anywhere; the same capsule header style on every page; a transition between pages.
- A guest sees everything public and logs in through a pop-up at the moment it is needed.

## Non-goals
- No change to the steps, words or behaviour of `/new` (beyond receiving the flying gift and the shell), nor of the
  record, reveal, manage, account, login and admin pages.
- No new library, no build step, no change to storage, ASR or the gift model. The only API change is three additive
  fields (see Data).
- No animation in browsers without cross-document View Transitions (Firefox today).
- Not this round: gifts flying into `/m/` from Your gifts, the login pop-up on `/g/` and `/r/`, an Indonesian UI.

## Anti-goals (a failure even if it works)
- A friend's or recipient's flow made worse: an orange flash on arrival from WhatsApp, a swallowed tap, a slower first view.
- Sideways scroll, or a part cut off, at 390×844, 768×1024 or 1280×800.
- A guest reaching an account-only action without being asked to log in right then.
- A blank or half-drawn page while a transition waits for 3D; two animations fighting each other.
- The guest home over the first-load budget (< 400 KB, `tests/revision.mjs`).

## Constraints
- Plain HTML + ES modules, no framework, no build (CLAUDE.md). CSS order `app.css` → `gifts.css` → `look.css`, then a
  page's own CSS. User text only through `textContent` / `h()`.
- Google login only (`loginBox()` in `auth.js`); in-app browsers keep the "open in Chrome or Safari" hint.
- Mobile first, tested at 390×844 and 1280×800, and now 768×1024 since 520–899 px is no longer a frame.
- Transitions: Chrome/Edge 126+, Safari 18.2+. Reduced motion means no animation.
- Every UI test prints `ERRORS none` after the change.

## Part 1. The shell (every page)

### 1.1 No phone frame at any width
- Remove the 520 px+ frame: in `app.css` the `body` height/overflow and `.app`'s fixed height, radius, shadow and notch
  (`::before`); their overrides in `look.css`; the sheet's "rises from the frame's bottom edge" offset; the decorate
  screen's `min(844px, …)` height; the `-18px` margins that only existed for the frame's padding; the notch's
  `scroll-margin-top`.
- Below 900 px every page is the phone layout at full width, and the window scrolls (not `.app`). From 520 px every
  screen except the home is a centred column of at most 560 px, as from 900 px today; `/new`'s first screen too until
  900 px, then its two columns as today. *Claude's call.*
- Sheets, every page: a bottom sheet below 900 px (at most 440 px wide, centred, touching the bottom edge); a centred
  dialog from 900 px (at most 440 px, radius 30 px, a short pop-in). *Claude's call:* today's desktop sheets float at
  the offset of a frame that no longer exists.

### 1.2 The header: a glass capsule
- Look (from v3): a capsule (`border-radius: 999px`), 56 px tall (60 from 900), translucent ink
  (`rgba(22,20,18,.42)` + `backdrop-filter: blur(18px) saturate(160%)`), a 1 px inner line `rgba(244,239,232,.09)`,
  a soft drop shadow; firmer (`.86`) once the page has scrolled.
- Home: fixed, floating 12 px from the top (16 from 900), as wide as the content (1180 px at most) within the gutter.
  Its contents are in 2.2.
- Every other page: its existing `.top-bar` keeps its children and its three columns (back · pill or title · right)
  and becomes the same capsule, sticky 8 px from the top, its round buttons inside a 5 px rim. No logo there: the back
  button already says where you go. *Claude's call.*
- The visible screen's capsule carries `view-transition-name: site-bar`, so the header stays put and morphs from page to
  page instead of being swallowed by the circle. Hidden screens' bars must not carry the name (two would cancel the transition).
- A page state that hides or dims the bar today (the reveal's dimmed room, say) still does.

### 1.3 Page transitions
The v3 prototype's motion, approved as it is:
- **Forward** (a link or button the person tapped; push or replace): an orange hole grows from the tap point until the
  old page is gone and the screen is orange (0.55 s, `cubic-bezier(.7,0,.3,1)`), then the new page opens as a circle
  from the middle (0.75 s, starting at 0.42 s, `cubic-bezier(.65,0,.2,1)`). About 1.2 s in all. The circle starts in the
  middle when there is no tap point (keyboard, or after the login pop-up: then at the card or button that asked).
- **Back** (a history traverse): the page closes into the middle over the previous page (0.6 s), which settles from
  94 % scale and 30 % opacity (0.7 s).
- **A gift that flies:** the quick-start gift that was tapped morphs to its place on `/new` (1.05 s) and back (Part 3).
- **No transition:** redirects the code makes without a tap (the logging-in bounces in `requireLogin()` and
  `create.js`), reloads, arriving from outside the site, reduced motion, browsers without support.
- How (the builder may refine it): `@view-transition { navigation: auto; }` and the keyframes in `look.css`; a small
  classic script `/assets/vt.js` in every page's `<head>`, before any module, so its `pagereveal` listener exists at the
  first paint. It remembers the tap point, writes it on `pageswap`, reads it on `pagereveal`, sets
  `html[data-vt="fwd|back"]` and `--vt-x` / `--vt-y`, names and unnames the flying gift, and skips the transition for a
  navigation marked automatic (a `redirect(url)` helper that the bounces use). Direction comes from the Navigation API's
  `activation.navigationType` where present, else from a flag the page's own back buttons set (and, for a page loaded
  afresh by going back, `performance.getEntriesByType('navigation')[0].type === 'back_forward'`).
- Back buttons: a top-bar back link goes back in history when it leads to the page you came from (a same-origin
  referrer with that path), so that page closes instead of a new one opening; otherwise it follows its link. *Claude's call.*

## Part 2. The home, rebuilt as v3
Reference: the prototype in `public/_mockup/` (`landing.html`, `mock.css`, `mock.js`, `new.html`; local only, excluded
from git through `.git/info/exclude`, deleted when this is built). The values below are enough without it.
Home styles go in a new `assets/home.css`, loaded only by `index.html` after `look.css`; the home-only rules in
`look.css` (`.home-bar`, `.home-hero`, `.gift-carousel`, `.home-gift`, `.home-sec`, `.site-foot`, `.login-pill`, and
the hero rules the new layout replaces) are deleted. `fitParts()` goes: the parts size from the tokens. Ids that tests
use stay where the thing stays (`#heroGift`, `#makeGift`, `#openToggle`, `#quickSec`, `#scrollHint`, `#giftsSec`,
`#gifts`, `#thanksSec`, `#thanksArchive`, `#footLogout`). *Claude's call.*

### 2.1 Type and spacing
Tokens in `look.css`, available to every page, used by the home (and `/new`'s landing slot) this round:
- spacing `--s1`…`--s9` = 4, 8, 12, 16, 24, 32, 48, 64, 96 px; radii 16 / 22 / 28 px; gutter 24 px
  (from 900: `clamp(40px, 5vw, 72px)`); content at most 1180 px.
- type: display `clamp(40px, 10.6vw, 56px)` (from 900: `clamp(64px, 6.2vw, 100px)`); h2 `clamp(32px, 8.4vw, 42px)`
  (from 900: `clamp(48px, 4.6vw, 72px)`); h3 18 px (20); lead 17 px (19); body 15 px (16); small 13 px; label 11 px
  with `letter-spacing: .16em`.
- Every gap on the home is one of these, and all content lines up with the logo's left edge.

### 2.2 Header
The capsule (1.2) with the logo `VOICE●GIFT` (Archivo 900, wide, 17 px; the dot pulses like a live mic every 2.4 s,
still with reduced motion) and, on the right:
- guest: a **Log in** chip (42 px tall, a translucent paper fill and inner line; a 32 px orange circle with the person
  icon, then "Log in") that opens the login pop-up;
- logged in: an avatar chip (initials on an amber → orange circle, then the first name, hidden below 900) → `/account`.

### 2.3 The parts
Each part is at least one screen tall (`min-height: 100svh`), pads its top by the capsule (`--bar-top + --bar-h + 32px`),
has its accents behind it, and ends with a scroll hint that brings the next part up. `scroll-snap-type: y proximity`
on the home only.
1. **Hero.** Phone: the 3D box (`heroGift3d()`, as today) on top, then the eyebrow, the h1 "Your friends' voices,
   *one gift*" (left-aligned, "one gift" in orange), the lead "Everyone records in secret. It opens at once.", and
   [Make a gift] [Open a gift] side by side. From 900: the words left, the box right. Eyebrow: guest "Birthdays ·
   Weddings · Lebaran" (from 900 "Birthdays · Graduations · Weddings · Lebaran"); logged in "Hi <first name> 👋".
   **No "No app to install" line.** Accents: a masked dot grid; an orange glow and sound-wave rings centred on the box
   (3 still rings, 3 that grow and fade over 6.5 s); the outline word "VOICES" at the bottom left; floating 🎈 and 🎉
   (✨ too from 900). Hint: "How it works" for a guest, "Templates" when logged in. "Open a gift" works as today (the
   paste-a-link sheet, then `/r/…`, which asks to log in itself).
2. **How it works** (guests only). Eyebrow "How it works", h2 "Three steps, one surprise". Three steps, each with an
   orange icon circle (gift / mic / sparkle) and a big outline number: 01 "Make a gift", "Pick a cake, a bouquet or
   lanterns, and who it's for."; 02 "Friends record", "Share the link. Each voice becomes a candle, a flower or a
   lantern. In secret."; 03 "It opens at once", "Send their link at 00:00. They hear everyone together." Phone: three
   rows; from 900: three tall cards. Accents: an amber glow, the outline "00:00", waveform bars along the bottom.
   Hint: "Templates".
3. **Quick start**: the flip cards (2.4). Eyebrow "Quick start", h2 "Pick a gift", the cards, dots on a phone, and
   "Any gift goes with any occasion. You can change everything later." Accents: a glow rising from below, the outline
   "GIFTS", 🎂. Hint: "Your gifts" when logged in.
4. **Your gifts** (logged in; 2.5).
5. **Footer**: an ink-2 panel with rounded top corners: "Made for the moment it turns 00:00." and Log out (logged in),
   then the wordmark "VOICE GIFT" across the full width (14.4vw, an orange → deep red gradient).

A fine grain lies over the whole home (fractal noise at 7 %, fixed, no pointer events). *Claude's call:* home only,
like the other accents.

### 2.4 Quick start: flip cards
- A card per `TEMPLATES` entry (five today). Phone: a snapping row; the card in the middle is 72vw wide and full, its
  neighbours 90 % and dimmed. 520–899 px: 300 px cards. From 900: all five in one row; on hover a card lifts 8 px and
  gets an orange inner line.
- **Front:** the template's gift drawn live in its `look` (as `scene()` draws it today), made out to the person's first
  name ("Dimas" for a guest); its label ("Birthday cake"); a tag with the occasion's icon and name; an orange round arrow.
- **Back:** an orange gradient (`radial-gradient(120% 70% at 80% 0%, #FFB020, #FF5A1F 45%, #C43A0C)`) with ink
  sound-wave rings; the occasion's icon in a 76 px ink circle (64 from 900); "FOR"; the occasion's name on one line, as
  big as fits (40 px down to 16; 34 from 900); "Same <gift>, any moment."; an ink round arrow.
- **Flipping:** 1.6 s after load, then every 3.2–4.6 s on a phone (the card in the middle only) or every 1.9–3.1 s from
  900 (any card not hovered), one card turns to a random live occasion (not retired, not "Other", not the one it showed
  last), stays 2.6 s, and turns back (a 1 s turn with a slight overshoot). Not while the tab is hidden, not with
  reduced motion.
- **Tap:** the front opens `/new?occasion=<the template's>&gift=…&style=…&tpl=…` and its gift flies along (Part 3).
  The back opens `/new` with the card's gift and the occasion on its back; no gift flies, as none is showing.
  *Claude's call.* A guest gets the login pop-up first ("Log in to start the birthday cake."), then goes on.
  Cards stay real links (`href` = the `/new` link), and a card's accessible label follows the side it shows.

### 2.5 Your gifts and thank-yous
- Eyebrow "Your gifts", h2 "Collecting voices". A card per gift, newest first: a live thumbnail of the gift in its own
  design (one lit item per voice, at most 10), "For <recipient>", "<n> voices · <age>", and a chip: **Collecting**
  (orange on the tint) or **Thanked** (paper on ink-3) once the recipient has sent their thank-you. *Claude's call:*
  the app does not know when a link was sent, so v3's "Sent" becomes "Thanked". Phone: rows (an 88 px thumbnail on the
  left, the chip under the name). From 900: three per row, the thumbnail big on top, the chip right of the name.
  A tap opens `/m/<slug>?k=…`. With no gifts: "No gifts yet" + Make a gift, as today.
- No delete on the home; it stays on the gift's own page (`#deleteGift` in `manage.js`). *Claude's call:* one place
  per control.
- Thumbnails draw when they come near the screen, so a long list stays smooth.
- Thank-yous behave as today (a new one pops up once, then waits 7 days), listed inside this part under the cards, each
  as a dark orange row (💌, who sent it and what it is, Play), as in v3.

### 2.6 The login pop-up
- Opens from the Log in chip; from Make a gift and the cards for a guest; and on arrival at `/#gifts` as a guest
  (instead of today's redirect to `/login`).
- Content: a close ×, the 🎁 badge, "Log in", "Make a gift, or open one you received.", a reason line when an action
  is waiting ("Log in to make your gift." / "Log in to start the <template>." / "Log in to see your gifts."), then the
  real `loginBox()` (the Google button; the in-app-browser hint; the dev form under `DEV_LOGIN=1`) and its small print.
- After logging in, a waiting action goes on with its transition (a front's gift still flies). With nothing waiting, the
  home redraws in place, without a reload: the avatar chip, "Hi <name> 👋", How it works gone, Your gifts and the
  thank-yous loaded, the cards made out to the new name.
- Log out (footer): the home redraws in place as a guest, back at the top, with the toast "Logged out" (today it goes
  to `/login`). *Claude's call.*
- `/login` and `/signup` stay for everything else: friends and recipients sent there by `requireLogin()`, old links.

## Part 3. `/new` receives the gift
- From a card's front, the gift lands in the middle of "Pick a look" as itself. To have something to land on at the first
  paint, the tapped gift's picture (from its canvas at tap time, handed over in `sessionStorage`) shows in a slot written
  in `create.html`'s markup (not built by the module) until `/new`'s own gift in that spot has drawn (3D ready, or 2D
  without WebGL), then fades out over 0.45 s. On a phone, nothing above the slot may move when the module fills the page
  (reserve the occasion row's height in CSS), so the gift lands exactly where `/new`'s own gift will be.
- The handed-over data is read in `pagereveal`, not while the page parses: the page may have been prerendered before
  the tap.
- Back to home (its back button when it came from home, or the browser's back): the page closes and the gift flies
  back into the card it came from, only if `/new` still shows that gift unchanged (same gift, not swiped away);
  otherwise nothing flies.
- From anywhere else (Make a gift, Edit, a link): only the circle. Nothing else on `/new` changes.

## Data: three more fields in `GET /api/account?gifts=1`
Per gift: `cake` (its stored design), `customTitle` (the words of "Other") and `thanked` (`Boolean(gift.thanks)`).
They come from the `gift.json` that handler already loads, so no extra storage reads; only the owner gets them; nothing
secret is added (no PIN, no open key, no messages).

## Docs to update
- `CLAUDE.md`: the phone-frame rule (520–899 px) becomes no frame at any width, with the sheet rule; "No animation
  between pages (asked 2026-11-27)" becomes the transitions; the home row of the Pages table (capsule, login pop-up,
  How it works, flip cards, Your gifts thumbnails, Log out stays home); the `/api/account` fields; the new tests.
- `docs/HANDOFF.md`: a dated decision (2026-12-04) pointing to this design.

## Tests
- The existing suites, updated where behaviour changed, all print `ERRORS none`: `tests/e2e.mjs` (the Log in chip opens
  the pop-up; Log out stays home), `tests/look.mjs`, `tests/revision.mjs` (guest actions open the pop-up instead of
  `/login`; for a guest the hero's hint brings up How it works; new selectors for the header and the cards).
- New checks: no frame and no sideways scroll on every page at 390×844, 768×1024 and 1280×800; the capsule on every
  page; the login pop-up (opens, the dev form logs in, the waiting action goes on, or the home redraws in place); the
  flip cards (one turns within about 6 s and turns back; tapping a back opens `/new` with that occasion); a transition
  from a card to `/new` (Chromium: `pagereveal` had a view transition, `data-vt="fwd"` was set, the landing slot showed
  the picture first); no animation with reduced motion; the guest first-load budget.
- The other tests switch transitions off with `sessionStorage['vg-vt-off']`, so no click or screenshot lands
  mid-transition. Not reduced motion: that would also change the hero gift, the reveal and the 3D, which they test.
  *Claude's call.*
- By hand: Safari 18.2+ (the Mac, an iPhone if possible) for the transitions; Firefox (pages just change).
- `dev.mjs` serves HTML with `no-cache` instead of `no-store`, so going back restores the page from the back/forward
  cache locally as it does on Vercel. The 2D flash seen when going back in the prototype came from `no-store`.
  *Claude's call.*

## Left to the builder
- Sizes and values beyond the tokens (take them from the prototype).
- How the gift's picture is captured and handed over; prerender details (a guest's home should not prerender `/new`,
  since the cards and Make a gift open the pop-up instead).
- How lazily the thumbnails draw; the exact accessible wording of a flipped card.
- If the capsule's blur costs too much on a mid-range phone while 3D gifts animate behind it, the firmer fill without
  blur is the fallback.
- Test structure, and which dead CSS to delete along the way.

# Voice Gift — guide for Claude Code

## What this is
A web app where friends record short voice messages for someone. The organizer sends the recipient
their link when they want the surprise to start (e.g. at 00:00 on a birthday); it opens as a scene where every voice is one item: a cake with
candles, a tumpeng with side dishes, a bouquet of flowers, lanterns, an angpao tree, river lights, a gift box with a little present per voice, a Christmas tree with a light per voice or fireworks over a night sky. Built for
Taiwan Mobile's AI team: every message gives **Indonesian speech + the caption the speaker
corrected** — labeled data for our Indonesian ASR (~70% accurate today). The UX is the product;
the data is the side effect. This is a **prototype**: keep it simple and readable.

**Start here:** read `AImustRead.md` (why the app exists; keep it in mind on every prompt) and `ide.md` (all ideas), and `docs/HANDOFF.md` (decisions, live URL, how we work, open ideas).

## Stack (prototype)
- Vercel: static files in `public/`, serverless functions in `api/` (Node 22, ESM, no framework).
- Storage: **Upstash Redis** (Vercel Marketplace, free: 256 MB, 500k commands/month; env `KV_REST_API_URL` + `KV_REST_API_TOKEN`),
  since 2026-11-19 when the account's Vercel Blob Hobby quota ran out (Blob code is kept as a fallback). Locally a `.data/` folder
  with the same interface (`lib/store.js`).
- Frontend: plain HTML + ES modules, **no build step, no framework**. Fonts: **Archivo** (wide 125, 900, caps: display + titles) + **Inter**
  (everything else); Montserrat is gone. The look is **orange & black** (2026-12-02, replacing "Soft"): one dark theme for every page
  and occasion. Tokens: ink #0B0A09, ink-2 #161412, ink-3 #24201C, paper #F4EFE8, mute #A39C93, orange #FF5A1F, amber #FFB020,
  ring #3A342E (secondary rings). `assets/gifts.css` (the gift/scene rules: the orange
  glow behind every gift on a plain stage, "no backdrop = night" rules) and `assets/look.css` (tokens, components, pages) load after `app.css`, in the order `app.css` → `gifts.css` → `look.css`, on every page; `soft.css` is removed.
  **Plain UI (2026-12-05, asked by Revallo; end of `look.css`):** buttons, inputs, chips and icon buttons are rectangles with a 10 px corner
  (`--r-ui`; no pills), the header is a plain bar (no capsule, no glass: nothing behind it at the top, solid ink once scrolled, `.top-bar::before`),
  and **no coloured glow or gradient behind a control, a card or a face**. Gifts keep their own glow (the gift's stage). No underlines.
  The account's face is its Google picture (`user.picture`, kept at login only when it is on `lh3.googleusercontent.com`; `avatar()` in `common.js`),
  else its initials on solid orange. The logo is words only: "Voice" in paper, "Gift" in orange, no icon; the home's profile chip has no box.
  The loader (`.spinner`) is **three orange dots** lighting in turn (2026-12-08, asked by Revallo; the cycling 3D gifts picture is removed).
  Primary button = orange with ink text. The per-occasion pastel washes are dropped: an occasion changes words, stickers and the gift, not the page colour.
  The gifts stay **cute, like stickers** (2026-11-27): flat colours,
  a warm brown outline (`--ol`; pieces cut with clip-path go in an `.ol-wrap`), a face on most cakes (each shape's `face` spot, `faceSvg` in `cake.js`) and on the tumpeng (`coneFace`), thin outlines (`--olt`) on dishes, envelopes and river lights, and
  **no card behind a gift**: the stage has no colour unless a backdrop is picked; a backdrop (and the river's night) is a plain
  rounded picture: no frame, no blurry fade (`gifts.css`, 2026-12-03). Garden = a flower garden with a picket fence, Blue sky = cartoon clouds + sun (SVG in `BACKDROPS`).
- **Recordings: up to 90 seconds** (2026-11-28, was 15): `MAX_RECORDING_SEC` in `recorder.js` (friends and the recipient's thank-you)
  and `lib/gifts.js` (`api/message.js`, `api/thanks.js` refuse > 92 s, < 0.8 s). 90 s of WAV ≈ 2.9 MB (upload limit 4 MB in `lib/http.js`,
  Vercel 4.5 MB). Times read m:ss (`clock()`). A long caption (> 40 words) on the recipient's page scrolls in its own box, following the voice.
  Storage: audio is base64 in Redis, so one 90 s voice ≈ 3.9 MB of the free 256 MB.
  **Never capitals for captions, inputs or what people typed** (CSS `text-transform` only, strings unchanged).
  Icons: `assets/icons.js` (chunky two-tone SVG, fill = `--ico-fill`, now a dark tint, plus one-colour `line()` icons: `trashLine`, `mood*`), re-exported as `icon` from `common.js`;
  Shared page pieces (look.css "Pages v2", 2026-12-04): `.page-head` (eyebrow + `.page-title`, the name in orange `em`), `.glow-stage` + `.glow-rings` (the home's dot grid + orange rings behind a gift; the home's `.acc-*` accents moved to look.css), and on desktop the content centred in the screen. `record-focus.css` is gone and record.html no longer loads `birthday-reveal.css`. Beware: `place-items` on a block container shrinks its children in Chrome (justify-self in block layout); `.kinds-stage` resets it.
 emoji
  only as content (stickers, moods). Shared pieces in `common.js`: `topBar()`, `openSheet()` (a sheet over a
  sheet closes the first one properly). The slide buttons are real sliders (`swipeButton()` in `common.js`); a tap works too.
- Audio: the browser records **16 kHz mono 16-bit WAV** (`public/assets/recorder.js`) — playable
  everywhere and ready for ASR, so no ffmpeg/conversion anywhere.

## Commands
- `npm run dev` → http://localhost:3000 (`dev.mjs` mimics Vercel rewrites + functions). Logging in needs `GOOGLE_CLIENT_ID`
  in `.env`, or `DEV_LOGIN=1` for a plain email form (local only; the e2e test needs it).
- Usernames, friends and the inbox (no browser, a few seconds): `BASE=http://localhost:3000 node tests/social.mjs` must print `ERRORS none`.
- "Gift ready", recording in place and **one gift from Create to the gift's page** (fake mic, phone + laptop, about two minutes; it logs in three times per size, so run it alone): `BASE=http://localhost:3000 node tests/ready.mjs` must print `ERRORS none`. It checks that the document `/new` loaded is still there on `/g/` and `/m/`, that there is exactly one drawing of the gift, in its slot, and that it stands in the same box (< 2 px) on Gift ready, while recording, at the words, at the twist, on the gift's page and after a reload.
- Web Push encryption, VAPID and the endpoint allowlist (node only, no server): `node tests/push.mjs` must print `ERRORS none`.
- End-to-end test with a fake mic: see the header of `tests/e2e.mjs`. Run it after UI changes, with `tests/look.mjs` (computed-style + layout checks: `BASE=http://localhost:3000 node tests/look.mjs`, must print `ERRORS none`);
  it must print `ERRORS none` (it also fails if the page can scroll sideways).

## Pages (see `vercel.json` rewrites)
| URL | File | Who |
| --- | --- | --- |
| `/` | `index.html` + `assets/home.js`, `home-cards.js`, `home.css` | home v3 (2026-12-04, spec `docs/superpowers/specs/2026-12-04-home-v3-and-site-shell-design.md`), **open to guests**, one scrolling page, each part at least one screen with a scroll hint: fixed plain header (logo since 2026-12-05: words only, "Voice" in paper + "Gift" in orange (`.home-brand` in look.css, also on the login page); from 900 px links in the middle of the bar (`.bar-nav`: How it works / Your gifts, Pick a gift, Sample); guest "Log in" chip → login pop-up `openLoginSheet()` in `auth.js`, logged in: avatar chip → `/account`, and left of it an **add-friend icon** (2026-12-05, `#barFriend` in `home.js`): a tap opens a box to its left for a username or Gmail, Enter adds; a Gmail with no account toasts "Waits for their first login"); hero (3D box `hero-gift.js`, "The gift your closest one can hear" (three lines set by hand, "can hear" in orange, 2026-12-05), Make a gift (a rectangle with an arrow in a dark box that slides) / Open a gift (a text link beside it, 2026-12-05), accents: dot grid, glow, sound rings, outline word); How it works (guests only; since 2026-12-05 one live cake that plays the three steps, `home-how.js`: 1 the cake alone, 2 friends' name chips pop in and each leaves a candle, 3 the candles light and "Hear it" opens `/r/sample`; the steps beside it are buttons, the one playing is open and orange; plays only on screen, reduced motion = step 3 still); Quick start = flip cards (`TEMPLATES`; front = the gift alone, drawn live, with its name ("Bouquet", no occasion on the front since 2026-12-05); now and then a card turns to a random occasion on an orange back ("For Valentine's"); no arrow and no icon on either face since 2026-12-05, the whole card is the button: the back is words only, the gift's name small at the top (no line under it: Revallo wants no underlines in the design), "For" + the occasion big at the bottom; every card is the same 4:5 box, one name size for the row, and a card rests between turns (`_busy` in `home-cards.js`: changing a card mid-turn made it jump); the faces swap at the half turn (`visibility`), so the wrong side never shows through; a tap opens `/new` with that gift + the occasion shown, the front = the template's own); Your gifts = compact rows since 2026-12-05 (`renderGifts` in `mine.js`: a 56 px gift, "For <name>", a thin bar + "3 of 12 voices" (`itemCap`), and at the right where it stands as four dots + the word, Collecting / Sent / Opened / Thanked, from `sent` / `opened` / `thanked` in `GET /api/account?gifts=1`; no pill; two columns from 900 px; delete is on `/m/`) + thank-yous; footer (2026-12-05): a closing ask ("Whose turn is it?" for a guest, "Someone else to surprise?" logged in) with the hero's Make a gift button (`#footMake`) and Hear a sample gift, then a quiet row (© · Privacy · Log out, which stays on home) + the giant wordmark, which fills with orange from the left the first time it is seen. A guest's Make a gift / cards / `/#gifts` open the login pop-up, then go on. No emoji and no filler sentences on the home (2026-12-04). `/gifts` is a 302 to `/#gifts` |
| `/new` | `create.html` + `assets/create.js` | organizer, **one screen in three numbered steps** (2026-11-28): 1 What's it for? = a sliding row of 11 occasion tiles (icons; photo tiles are built in `create.js` `OCCASION_PHOTOS` but off: Revallo wants no photos by other people, only our own) (Thank you, Just because, New business are `retired: true` since 2026-12-01: hidden, old gifts keep their words) (`#occasions`; "Other" shows a "What" box for its own title; tapping a tile never moves the row, it only slides gently when the tile is cut off at an edge, 2026-12-04), 2 Pick a look = a carousel of all eight gifts for every occasion (`#kinds`; the occasion's `suggest` gifts first; until a gift is picked, an occasion brings its usual one; decided 2026-11-28: any gift with any occasion, no "more" button), 2's title has an orange "Customize" pill at its right (2026-12-04, glows now and then), a tap on the gift in the middle opens Customize too ("Tap the gift to change colours, words & more" under it). 3 Who is it for? = For/From + "Create gift", one tap since 2026-12-03 (no slide; a second tap while saving does nothing) (no PIN here since 2026-12-03: a random one is made, the organizer sees and changes it under Send on `/m/`). Any gift with any occasion. Customize (`data-screen="decorate"`) is its own page: the big gift with the styles before and after peeking in at the sides (swipe it or tap a peek = style; dots under the name), icon tabs (Style · Color · Accent · Pattern · Topper · Greens · Text · Stickers · Music · Backdrop · Local), one tool at a time, "Save" goes back. `?edit=slug&k=` opens Customize; its Save ("Save changes") saves and goes to `/m/…`; once a real voice exists the gift is locked (only it shows in the carousel). v2 (2026-12-04): eyebrow + "Make a <em>gift</em>", outlined step numbers, the carousel on a glow stage, from 900 px steps left / gift right centred in the screen. **After Create (2026-12-05): no screen of its own, and no page load: the same gift stays on screen** (asked by Revallo: one gift from Create to Send, only the panel beside it changes). `showReady()` notes the gift (sessionStorage `vg-new:<slug>` = the gift, so it draws at once; `vg-back:<slug>` = `/m/…&open=invite`), then `handOver()` in `create.js` with `assets/flow.js`: the picked gift's live scene is dressed as the saved gift (`dressAs()`), its sample items go out, `lift()` pins it where it is on screen, `swapTo('/g/<slug>')` fades the questions out and puts the sections of `record.html` into `main#app` (fetched while the gift was being saved, `preload()`; the body classes and the address follow, `history.replaceState`), then `record.js` is imported and its `giftScene()` lands the scene in the page's gift slot, gliding the rest of the way (a wide screen: it does not move at all; a phone: from mid-page up under the bar, and there the gift goes first: `swapTo()` sets `html.flow-wait`, which holds the new panel and the slot's rings back until `glide()` has the gift nearly in its place). Customize's music preview is closed for good at the hand-over (`tuneAc.close()`). It opens as "Gift ready": the mic records in place, "Skip, invite friends" goes to the gift's page the same way (`flow.onLeave`, see `/g/`). **The gift slot is `.flow-gift` > `.flow-host`** (look.css "One gift, one place"; on `/new` it is `.make-look`): the same size and spot on `/new`, `/g/` and `/m/`. The whole flow is one history entry, so Back or a reload never makes a second gift; Forward into a stale `/new` step (Customize, opened before Create) steps straight back to the gift (`flow.on` in `create.js`'s `popstate`: `history.back()` when the address is `/new`, nothing otherwise; never a reload there: a reloaded `/new` followed by Back left an empty Make a gift under the gift's address, where Create made a second gift). **Anything that fails on the way (fetch, parse, import, no sessionStorage) falls back to `location.replace` to the same address**, which is the page loaded the plain way. No view transitions are used. The bar has no Profile icon (a focused flow has one way out) |
| `/signup`, `/login`, `/account` | `account.html` + `assets/account.js`, `friends.js` | everyone: "Continue with Google". The login page and pop-up have **no picture** (2026-12-04): the wordmark in the bar, "Log in", what is waiting (`To record your voice`…), Google's button; they no longer load `themes.js`. `/account` = Profile: avatar, name, `@username` (a tap copies it), voices/gifts tiles, **Friends** (add by username or Gmail; the × opens Remove / Block; a Blocked list with Unblock), Edit profile (name + username) in the bar, a Notifications row once push keys are set, log out, a Privacy link; back to `/` |
| `/g/:slug` | `record.html` + `assets/record.js` | friend, **one frame** (v2 2026-12-04): capsule = the occasion, eyebrow "For Dimas", title "Your <em>voice</em>"; the gift on a glow stage (its rings follow the voice while recording, `--lvl`); every step happens in the same column, the section's `data-stage` = idle · rec · words · twist · done says what shows (CSS). Idle: name, consent, mic, sample. Rec: stop button, time, meter, **live words** (TWM, see ASR); the form hides. Words: the card (play, check your words, Record again · "OK, next"). **The words card shows at once after Stop (2026-12-08, asked by Revallo: the wait felt long even for a 1 s voice; the "Writing it down" screen and the `wait` stage are gone):** `finishRecording()` makes `pending` (that voice until the upload has answered), `showWords()` shows the card, and `endLive()` then `upload()` run under it, unchanged on the server. While the words are written down (`data-words="writing"` on the card, `ready` after): the box is empty with the placeholder "Writing down what you said…", or holds what the live stream heard as a first draft (`draftWords()`, the sentences still coming go on into it), the three dots sit small in the line under the title (`.writing-note`), the voice plays from the recording itself, they may type, and "OK, next" is off and reads "Still writing…". When the upload answers (`landWords()`): an untouched box gets the ASR's words (a short fade, `.landed`), words they typed stay (the ASR's are on the message as `asrText` either way, Reset puts them in the box). The box never goes to the server before that answer, and never into `asrText`. Record again meanwhile: the wait for TWM ends (`stopLive()` also ends `ending`), an upload already on its way is deleted when it lands, and the next upload waits for that (`tidy`), so no ghost voice and nothing extra against the 3 voices. An upload the server refuses (4xx: no voice in it, too short, the limit, logged out) needs a new recording: the card goes and the error shows by the mic (`backToMic()`), as before. An upload that did not get through (no connection, or a 5xx) keeps the card, the voice and what they typed (`uploadFailed()`, `data-words="failed"`, `pending.failed`): the error shows over the buttons ("No connection. / Something went wrong. Your voice and your words are still here.") and the send button reads "Try again" and sends the same voice again (`retryUpload()`); nothing can be saved for it until it got through. `endLive()` only clears its own stream (a slow ticket answering after Record again used to cut the next voice's live words). Paused before the words landed, the line under the voice follows what is on screen (`pausedHint()`). Leaving mid-upload: as before the request may still land; it stays unsent and is pruned after 30 minutes (`loadMessages`), and if the page lives on it is deleted when it lands (`pending.leaving`). Twist: the still gift becomes the live scene "How Dimas will see it", the words read-only (tap one to fix), "Make it yours", Record again · **Add to the gift** (never "Send": Send is only the organizer's, to the recipient). Done card. **One scene for the whole page (2026-12-05):** `#topGift` in the gift slot (`.flow-gift`, shared with `/new` and `/m/`) holds the only drawing (`topScene`, made by `giftScene()` in `flow.js` = the scene carried from `/new`, else a new one); the twist wakes that same scene (`showSeenScene()`: their own item on it, `.interactive`), `stillGift()` puts it back to rest, and the "How Dimas will see it" note (`#sceneBox`, `.seen-note`) sits under it. There is no second scene (`#seenScene` is gone). On a phone the gift is the first thing under the bar, above the title, a little lower for a bigger gift and with smaller rings (below 900 px: `.flow-host` margin, rings 1.25 × the gift), so no ring shows behind the bar's buttons, also when the rings grow with the voice; from 900 px: steps left, gift right in a sticky screen-tall slot, so it does not move while the panel changes or scrolls, and the panel hangs from one line (`padding-top: max(24px, 50svh - 321px)`, where `/new` has "Make a gift"; not centred: centred, the title moved at every step), the same line on `/m/`. Opened from the gift's page (sessionStorage `vg-back:<slug>`): back goes there and, after Add to the gift, **straight back to `/m/…&added=1`** (no done card). Every way out goes through `leave(url)` (once: a second tap while the panel fades does nothing): inside the flow from Create (`flow.onLeave`), from idle (Skip, the arrow) or after Add to the gift, the scene is lifted and the gift's page takes this one's place in the same document; with a recording going on or an unsent voice, or outside the flow, it is `location.replace(url)` and the unsent voice is deleted (`dropUnsent()` on `pagehide`). **Gift ready (2026-12-05):** straight from Create gift (`vg-new:<slug>`, read once) the capsule says "Gift ready", the title "Add your voice", the name box is hidden when the gift's From is the account's name (a From like "Keluarga Besar" shows in the box, so the voice is not named after a group without them seeing it; `vg-new` stays until the gift's page opens, so a reload keeps Gift ready), "Skip, invite friends" shows under the mic and the arrow goes to the gift's page. Leaving idle, the name, the tick and Skip fold away (`.fold`), on a phone the title too, so the live words stay on screen; the recorder is the stop button, the time, the bar, the meter and the words (the seconds left only show for the last 10). The page has no "Only you and … can hear" line and no "Logged in as" line (asked 2026-12-05: only what matters; the rule itself stays true on the server). "Mic needed" has a back button that returns to the recorder. Test: `tests/ready.mjs` |
| `/m/:slug?k=key` | `manage.html` + `assets/manage.js` | the gift's dashboard for the organizer (only with the key; v2 2026-12-04): capsule with Edit + a one-colour **trash icon** (delete the gift; no text link); **the gift in the shared slot** (2026-12-05, `.board-gift.flow-gift`, the same box as on `/new` and `/g/`: on a phone first under the bar, from 900 px the right column, sticky; `giftScene()` in `flow.js` lands the scene carried from the friends' page, else draws a new one, and `load()` keeps that one scene on Refresh instead of drawing it again; every voice's item shows as its friend picked it, e.g. a gold flower stays gold: `GET /api/manage` gives each message's `candle`, `flower`, `lantern`, `dish`, `item`, which are looks, never words); the panel (`.board-side`, left from 900 px) = eyebrow (where it stands) + "For <em>Dimas</em>", a 4-step line Collecting → Sent → Opened → Thanked (from 900 px on the panel's edges: the first dot under the title's first letter, the last word ending with the stats; centred on a phone, like the title) (`status` from `GET /api/manage`: `sentAt` = first copy/share in the Send sheet via action `mark-sent`, `openedAt` = first successful `GET /api/reveal`, `thankedAt` = `gift.thanks.at`), 3 stats (voices `n/ITEM_CAP` + bar, total length, last voice), the actions (main one orange: Invite while 0 voices, then **Send to Dimas**; the others ghost; **Record yours** only until the organizer has a voice of their own, `mine` from the API), and the voices listed inline (newest first, trash icon each, demo buttons). Invite and Send open a sheet; each has a second half for a logged-in organizer (2026-12-04): Invite = **or invite in the app** (a chip per friend, or type a username / Gmail; someone invited there is a friend, so they get a chip under Send at once). **Send sheet (redesigned 2026-12-05, `#sendPanel`, asked by Revallo: less on it):** a ticket with the link + PIN, one "Copy link" button (2026-12-08: the link alone, no words and no PIN; the PIN is on the ticket beside it; the app buttons still send the words + PIN), icon-only apps (WhatsApp / Instagram / LINE), and "Send to their Voice Gift account" folded (`#sendMore`; asked first; the gift and its PIN land on their home; sent to a second account the toast says the PIN is new). `?open=invite` opens Invite once, `?added=1` toasts "Your voice is on the gift" (both removed from the URL). **Sheets on this page leave the gift in view (2026-12-05, look.css `body:has(.board .flow-gift) .sheet-backdrop`):** from 900 px a sheet takes the panel's place (over the left column, the panel's side under the bar covered in the page's own colour; nothing dimmed or blurred, the gift as clear as before); on a phone it is the bottom sheet under the gift, with a lighter dim and no blur. Other pages' sheets are unchanged. From 900 px two columns: the panel left, hung from the same line as on `/g/`, the gift right |
| `/admin/asr` | `asr.html` + `assets/asr.js` | the team (ADMIN_KEY, typed in, kept for the tab only): which ASR runs, **Timing** (2026-12-08: the functions' region, and on "Measure" the ms for one storage read, one TWM health call, one stream ticket; see ASR), TWM health + latest tasks, how many corrected captions reached TWM, retry the ones that did not |
| `/privacy` | `privacy.html` (static) | everyone: what is kept, who can hear a voice, what can be deleted (2026-12-05); the arrow goes back where they came from on this site, else home |
| `/r/:slug?k=openKey` | `reveal.html` + `assets/reveal.js` | recipient: log in → 4-digit PIN (the 4th digit opens it, no button) → 3-2-1, items light → listen → finale (blow + first slice / throw cap / release lanterns → constellation) → keepsake → thank everyone. **Save video** is the earlier one again (2026-12-08, asked by Revallo: the replayed-gift video of 2026-12-05, `keepsake-video.js`, is removed): `exportKeepsakeVideo()` in `reveal.js` draws a card with the greeting and a dot per voice on a 720×900 canvas and records it with the voices (WebM), else saves the card as a picture. |

Older designed screens: `design/screens/*.jpg` (the journey still holds; the look is now orange & black, see Stack above).

## Gifts and occasions (themes)
- **Two free choices** (decided 2026-11-27: "a wedding, but with a cake" must work; no choice hides another):
  the **gift** `gift.cake.family` = `cake | tumpeng | bouquet | lanterns | angpao | river | giftbox | tree` (the drawing, its items, how it opens)
  and the **occasion** `gift.occasion` = `birthday | graduation | wedding | anniversary | lebaran | imlek | thanks | justbecause | christmas | teacher | valentine | newyear | business | custom`
  (the words: greeting, inscription, sample wish, stickers first, recipient naming). A gift never writes occasion words itself.
  Added 2026-11-28: Christmas, New business, and **Other** (`custom`): the organizer types the occasion (`gift.customTitle`, ≤ 60
  characters, required for `custom`; an edit without it keeps the old one); `customOccasion(title)` builds its words, the title is the
  greeting and, when ≤ 30 characters, the text on the gift. `theme()`/`applyTheme()` take the title as 4th argument; `giftTheme(gift)` passes it.
  Added 2026-12-01: **Teachers' Day** (`teacher`, 25 Nov: a class records for its teacher; `who` = student/students, full name "Bu Sari"),
  **Valentine's** (`valentine`) and **New Year** (`newyear`).
  Each occasion has a `sample` wish in Indonesian, shown on the friend's record page ("e.g. …"). `gift.cake.shape` is the gift's **style**, a key
  of its scene's `SHAPES` (cake shapes, tumpeng cones, bouquet wraps incl. money/snack, lantern shapes incl. ketupat/hoian/capiz/xi,
  angpao pots, river floats).
- Adding an occasion = one object in `OCCASIONS` (+ an icon in `OCC_ICONS`), no drawing.
- `assets/themes.js`: `OCCASIONS` (words, `who` = friend/guest, `age` (topper with years: birthday, anniversary), `suggest` gifts,
  `prefer[gift]` style, `icon`), `GIFTS` (one factory per gift, built for the occasion's `who`), `BY_STYLE` (words of a style:
  money/snack, hoian, ketupat), `COMBO['occasion:gift']` (only where the pair needs its own words or look: graduation bouquet throws
  caps (`caps`), other bouquets shower petals; wedding/anniversary cake "Blow the candles together"; imlek angpao = red pot, dragon
  backdrop). `theme(occasion, shape, family)` merges them; `giftTheme(gift)`, `applyTheme(occasion, shape, family)`, `createScene()`.
  Pages never hard-code "candle" or "birthday": add words there. Pages check `t.scene` / `t.family`, never the occasion, for behaviour.
- `/new`: picking an occasion changes only words and stickers; until a gift is picked (template, tap, slide) it also brings its
  first suggested gift. A new gift resets the decoration to that gift's own; a new style or occasion keeps everything picked,
  except a look it brings (Imlek's red pot, the ketupat's leaf string). The name, stickers and drawing always stay.
- **Old gifts** (no `cake.family`, before 2026-11-27): `normalize()` (client) / `familyOf()` (`lib/gifts.js`, server) read them:
  occasion `tumpeng` or shape `tumpeng` → tumpeng; shape `angpao`/`imlek` → angpao (old `imlek` keeps its look via `dressed`);
  `river` → river; graduation → bouquet; wedding → lanterns; else cake. Occasion `other` → just because.
- Naming: a recipient with `&`, `and`, `dan` or `+` is always called by the full name; else the occasion's rule (wedding,
  anniversary, lebaran, imlek: full; the others: first name).
- **Real 3D (2026-12-03, all eight gifts):** each 2D scene keeps the logic (item buttons, states, stickers, names, page API);
  `gl.js` `attach3d()` draws the gift with three.js r160 (self-hosted `assets/vendor/three.module.min.js`, loaded only where a gift
  shows) from a model per gift (`cake-3d.js`, `tumpeng-3d.js`, `bouquet-3d.js`, `lanterns-3d.js`, `lixi-3d.js`, `krathong-3d.js`,
  `gift-box-3d.js`, `xmas-tree-3d.js`; contract at the top of `gl.js`), hides the 2D drawing (`.gl-on`) and moves the invisible
  buttons over the 3D items. Switched on per gift by `MODELS_READY` in `themes.js`; `?gl=0` or no WebGL = the 2D scenes.
  One shared renderer, renders only on change or while animating (~24 fps), shadows only on change. Preview any model with
  `tests/gl-scene.mjs`. Design: `docs/superpowers/specs/2026-12-03-gifts-3d-design.md`.
- Scenes: `cake.js`, `tumpeng.js`, `bouquet.js`, `lanterns.js`, `lixi.js`, `krathong.js`, `gift-box.js`, `xmas-tree.js`, all built on `stage.js`
- Christmas tree (`xmas-tree.js`, 2026-12-03, spec `docs/superpowers/specs/2026-12-03-christmas-tree-design.md`): a tree in a pot with a string
  of lights wound round it (swags across the front, `bulbSpots(n, shape)`: evenly along the string, index 0 at the bottom, 22-40 px, up to 40).
  Every voice is a bulb the friend picks: shape (`BULB_SHAPES` round/drop/star/heart) + colour (`ITEM_COLORS`), saved as `item {type, color}`.
  The opening lights them up the string; finale "Light the star" (`finaleStart` = `.starlit`: the star shines, a twinkle chases up, snow).
  Decorate: tree `SHAPES` classic/slim/plump/cone, colour `FLAVORS`, skirt `ACCENTS`, unlit decorations `PATTERNS`, `TOPPERS` (star by default).
  Tests: `tests/tree-data.mjs` (node), `tests/tree-scene.mjs` (layout 1-40 on every shape), e2e case `tree`.
- Fireworks (`fireworks.js`, 2026-12-04, asked for New Year; New Year suggests it first): the gift paints its own night sky (rounded, like the river; no Backdrop tool) over
  a ground (`ACCENTS` city/harbour/hills/beach, silhouettes with warm windows). Every voice is a firework the friend picks: burst (`FIREWORK_TYPES` in
  `item-options.js`: peony, willow, ring, palm, glitter, heart) + colour (`ITEM_COLORS`), saved as `item {type, color}` (`cleanItem`). Show `SHAPES`
  classic (a sunflower spiral over the sky) / heart / arch / ring (a faint trail of sparks draws the curve, so it reads with few fireworks; the name sits in
  the ring), sky `FLAVORS`, `PATTERNS` stars/glitter/clouds/plain, `TOPPERS` in the sky (moon by default, low enough to stay inside the sky). No Local tool (`noLocal`, asked 2026-12-04). Lit = a spark rises from the ground (`--rise`)
  and bursts. Finale "Light up the sky": `.grand` (every burst blooms again, gold glitter rains), then each fades into sparks. Cap 24. **2D only for now**
  (not in `MODELS_READY`: no 3D model yet). e2e case `fireworks`.
- Gift box (`gift-box.js`, 2026-11-28): a big wrapped box (paper `FLAVORS`, box `SHAPES` classic/tall/wide/hatbox, ribbon `ACCENTS`,
  print `PATTERNS`, `TOPPERS` incl. age) with a little present per voice around it (an arc over the box, then piles at both sides, up to 40;
  colour `colorFor(i)`, no pick for the friend). Finale "Open the box": `finaleStart()` (lid flies off, a beam of light), then each present
  pops its lid (`finaleOut`), then the usual confetti.
- Cake topper (age or figure) stands on a little stick in the middle of the cake, above the candles (`.topper-pick`, 2026-12-01).
- Local (2026-12-01): bouquet motif on the wrap (whole wrap since 2026-12-04), bold real colours (`WRAP_MOTIFS`); Indonesian cake = janur kuning arches +
  batik cloth + bamboo tampah; tumpeng stands on a cloth in the country's motif and the gift box paper is printed with it (`motifPattern()` in
  `local.js`). River lights have no Far bank / Backdrop / Local tools (`noBackdrop`, `noLocal` in its decorate). Customize shows lit items.
- **A gift is full after `ITEM_CAP` items** (2026-12-04, `themes.js`: cake 12, tumpeng 24, bouquet 20, lanterns 24, angpao 20, river 24, gift box 30, tree 30, fireworks 24). Every later voice is a **little star** round the gift (`stars.js` `withStars()`, applied in `createScene()`; lanterns: a row under them): it lights, is tapped to play, speaks with `--lvl`, goes out in the finale; `scene.candles` = items + stars, so pages keep one index per message. The friend's page says "The candles are full. Your voice becomes a little star by the gift." (`#fullNote`) and hides the item pick. Keep every voice/index available; never drop a message.
- Birthday: up to 12 candles on the cake (`CANDLES_PER_PAGE` = 12, more than 6 stand in two rows in 2D, two rings in 3D); the page machinery (`setActive()`/`light()` open the matching group) stays but with the cap there is one page.
  (scaled stage, drawing layer, shared item states). Same API: `setCandles`, `light`, `setActive`,
  `finaleOrder`/`finaleOut`, `reset`…
- The kind is picked in the carousel on the first screen (or in Customize by swiping the gift / tapping a peeking neighbour, `renderPeeks()`); every strip (`wheel()` in `create.js`) picks whatever stops in the middle; stickers are dragged up onto the gift. In Customize the gift stays on screen and only the picked tool shows; a music plays as soon as it's picked; swiping the big gift slides the Style strip along (`box._to()` on a `wheel()`, 2026-12-04); a new style keeps the items lit (`lightAll()`), so a money bouquet shows its notes. **No Draw tool** (removed 2026-12-04, asked by Revallo): old gifts keep their drawing (`gift.cake.dots`, still drawn by the scenes and kept on edit), new ones have none. On the cake, the age and the figures are pushed into the cream (cut at the bottom, a thin cream rim), among the candles.
- `gift.cake` also has `accent` (cream / ribbon / string), `pattern`, `topper` + `age`, `backdrop` (`BACKDROPS` in `stage.js`), `music` (`TUNES` in `music.js`) and, on the bouquet only, `greens` (leaf/eucalyptus/fern/none, `GREENS` in `bouquet.js`, drawn as SVG); each scene exports its own `ACCENTS`, `PATTERNS`, `TOPPERS`. On the cake the name is an SVG text along the tier's curve (`curvedName()` in `cake.js`).
- `gift.cake {flavor, shape, font, name, dots, stickers}` is reused by every scene: `font` is a key of `NAME_FONTS` in `stage.js`
  (script/serif/hand/round, loaded from Google Fonts by the stage; cake and bouquet names shrink to fit); `flavor` is a key of that scene's
  palette (cake `FLAVORS`, bouquet `WRAPS`, lantern `LIGHTS`; unknown keys fall back to the default); `shape` is a key
  of that scene's `SHAPES` (cake: classic/drip/tower/sheet/naked/rainbow/ruffle/dome/stripe/rosette/pearl/cupcake/pancake, bouquet: classic/box/basket/tied, lanterns:
  classic/sky/star/heart — CSS `data-shape`), picked on `/` or in the decorate step; `setShape()` rebuilds only the body;
  `name` is the text on the cake / wrap / under the lanterns; `stickers` = `[[emoji, x, y]]` (sets in
  `themes.js` → `decorate.stickers`, layer in `stage.js`, drag/remove in `create.js`).
- "Edit design" saves with `PATCH /api/gifts` (manageKey), then back to `/m/…`. Each step is a history entry, so the
  phone's back gesture works.
- After checking their words, a friend may add a twist, one card "Make it yours" with two rows (2026-12-04, was two tabs): Voice (the moods, **one-colour line icons**, `icon` on each of `PICK_MOODS` in voicefx.js, drawn by `line()` in icons.js; no emoji on the page) and their own item: a voice **mood**, **only five to pick for every gift** (2026-12-04, `PICK_MOODS` in `voicefx.js`: Normal, Sad, Videoke, Helium, Dangdut; the other `MOODS` (Angry, Toa, Abang Bakso, Lion dance…) stay only so older messages still play with theirs); each = an intro sound + the voice effect + a show on the gift via `moodShow()`; played
  with Web Audio only, never baked into the WAV; the recipient's player has "🔊 Original voice" to hear it without the mood, and back) and, on the cake, their own candle in three picks: **stick**, **flame colour**,
  **flame shape** (`CANDLES`/`FLAMES`/`FLAME_SHAPES` in `cake.js`; each pick shows only that thing, live). Saved on the message as
  `mood` and `candle {body, flame, shape}` (`PATCH /api/message`); keys checked in `lib/gifts.js`.
- Tumpeng (added 2026-11-20, asked for as a local element): a cone of rice on a bamboo tray + banana leaf; every voice is a **side dish**
  the friend picks after recording (`DISH_TYPES` in `item-options.js`: satay, ketupat, lontong, fried chicken, egg, tempeh, perkedel, krupuk,
  urap, sambal, fried fish, tofu; drawn as SVG in `tumpeng.js`), saved as `dish {type}` (`cleanDish` in `lib/gifts.js`). Dishes are spaced
  evenly along the tray (a second row in front from 13 on, up to 40). Decorate: rice (`FLAVORS`), cone (`SHAPES`), tray (`ACCENTS`),
  garnish (`PATTERNS`), on top (`TOPPERS`, incl. age). Finale: "Cut the tumpeng" (one tap: the top lifts off via `finaleStart()`, the dishes hop).
- Local touches (added 2026-11-25, `assets/local.js`, ideas + sensitivities in `ide local.md`): `gift.cake.local` = `none|id|th|ph|vn` (`LOCAL_KEYS`),
  guessed from the phone's time zone and picked in the decorate step's "Local" row. It puts that country's stickers first, adds its backdrop
  (`BACKDROPS` with `local`) and lantern motif (`PATTERNS` with `local`), and sets the money / snacks of the bouquet kinds `money` and `snack`
  (`treat` in `bouquet.js` SHAPES; theme words per kind via `theme(occasion, shape)`). A snack bouquet friend picks `flower.snack` (`SNACK_TYPES`).
  **The country shows on the gift itself, never by swapping the backdrop** (decided 2026-11-26; local backdrops stay in the Backdrop list):
  every bouquet prints the country's motif on its wrapping paper (`WRAP_MOTIFS` in `bouquet.js`: kawung, Thai gold, banig, mai blossoms);
  the cake stands on the country's mat instead of the white plate, with a garland on it (`cakeMatSvg`/`cakeGarlandSvg` in `local.js`:
  banana leaf + melati, purple silk + phuang malai, banig + sampaguita, red lacquer tray + mai branches); every wedding scene
  (lanterns, angpao, Imlek, river, ketupat) hangs the country's decoration across the top (`drapeSvg`: janur fringe, jasmine garlands,
  capiz strings, red-gold swags); it stays visible over the 3D gift (`.gl-on .local-drape`, 2026-12-04). Every bouquet style shows the country on its **whole** wrap (2026-12-04, asked by Revallo): 2D = every wrap layer front and back; 3D: soft wrap = front and back sheets, flower box = printed sides and lid, basket = a cloth liner over the rim, hand-tied = the paper collar. Changing Local (or the style) re-lays the items and keeps them lit (`relayout()` in `bouquet.js`), so a money bouquet keeps its notes. Scenes take it as `opts.local` and `setLocal(k)`. The tumpeng gets a cloth under its tray (2026-12-01).
  Lanterns add `hoian` (finale: down onto a river, not up), `capiz`, `xi`. Never: flags, maps, real banknote designs, royal/religious symbols, brands.
- Angpao tree and river lights (wedding kinds, 2026-11-26, on trial): the friend picks their envelope design (`ENVELOPE_TYPES`) or the
  flowers on their light (`KRATHONG_TYPES`), saved as `item {type}` on the message (`cleanItem` in `lib/gifts.js`, which also takes the tree's `{type, color}` bulb; scene method `setItemStyle`).
  Finales: "Open the envelopes" (a gold coin pops out of each), "Float the lights".
- The opening and finales (2026-11-26, "WOW"): the reveal dims the room around the gift (`.cine`), counts 3-2-1, and each item lights with
  its friend's first name rising from it (`nameRise`) and a short vibration (`buzz`). While a voice plays, an analyser on the output sets
  `--lvl` on the speaking item: rings grow with the voice (`voiceRing`) and the flame / flower / lantern swells with it. Cake: warm
  candlelight on the cream (`.cake-warm`), curling smoke, then `finaleCut()` puts the first slice on a plate (3D, fixed 2026-12-05: the wedge is centred on its own plate, sized to hold it, beside the stand inside the picture; it used to float apart from a tiny plate). Lanterns: two layers of
  stars, a glowing trail as they rise, then `constellation()` joins a star per guest (names when 14 or fewer). Bouquet: petals open one
  by one as a flower lights, and rain down with the caps.
- Wedding calls the couple by the full recipient ("Rina & Bayu"); the others use the first name.
- All UI text is English. No QR codes.

## Accounts
- **Usernames and friends (2026-12-04).** Every account has a `username` (`^[a-z0-9_]{3,20}$`, unique through `usernames/<username>.json`;
  made from the Gmail name at the first login, `ensureUsername()` in `lib/accounts.js`; changed in Edit profile). Logging in stays Google only:
  the username is how others find you, not a way to log in. **Friends** (`lib/social.js`, `users/<id>/social.json` = `{ friends: [userId], inbox: [item] }`,
  its own file because other accounts write to it): added by `@username` or Gmail, instant and both ways, 40 adds a day; a list is full at 200 (nobody is pushed out: a typed add answers 409, an invite or gift still goes, unlinked). **Since 2026-12-05:** a typed add tells the added person (inbox item `{ kind: 'friend', from, at }`, no slug, one per adder, + a push; `inbox-dismiss {kind: 'friend', username}`); adding a Gmail with no account answers `{ waiting: true }` and waits in `pending/` as `{ kind: 'friend', fromId, at }` until their first login; a speaker's first saved caption makes them and the gift's owner friends (`connect()`, no count, no card, never across a block); every rewrite of a `social.json` or pending file takes a short lock (`alone()`, `locks/<name>.json`, SET NX; a crashed writer's lock is cleared after 10 s by one waiter at a time, `clearStale()`), so two writers at once lose nothing; `friend-remove` / `block` / `unblock` answer ok for an unknown name; both daily limits give the same 429 text; an inbox or pending file over its cap drops the oldest item of the sender holding the most. Pages only ever get
  `{ name, username }` of another person, **never their email or id**. The **inbox** is what others sent this account in the app:
  `{ kind: 'invite' | 'gift', slug, from, recipient, occasion, customTitle, cake, at, k?, pin? }`. An invite (`POST /api/manage` `invite`) goes to
  `/g/<slug>` and leaves once they saved a caption; a gift (`send-to`) carries the recipient's key and PIN, so home's "For you" card opens
  `/r/<slug>?k=…` and `reveal.js` types the PIN for them (sessionStorage `vg-pin:<slug>`): the server still checks key + PIN (`canOpen` is unchanged).
  Home: "For you" above Your gifts (`renderInbox` in `mine.js`), "· 2 for you" in the hero's eyebrow, one pop-up for what is new (`showArrived`,
  seen ids in localStorage `vg-seen-inbox`). **In the browser (2026-12-05, `tests/friends-ui.mjs`):** a `friend` item is a compact row there
  (`friendCard`: a face, "<first name> added you", "@username · friends now", the row goes to `/new`, the × dismisses; no gift drawing) and
  counts in "N for you"; home reads "For you" again when the browser restores it for Back (`pageshow`), Profile reads its friends again on
  `pageshow` / `prerenderingchange`; a friend's sheet on Profile starts with "Invite to a gift" (→ `/#gifts`); `reveal.js` falls back to the
  account's own inbox for the PIN of a gift sent in the app, so a reload or a new tab opens it again without typing. Browser: `assets/friends.js` (`whoBox`, `friendChips`, `personRow`). The links stay first in both sheets:
  an in-app invite is seen when that person opens Voice Gift, or at once if they turned notifications on (below).
- **Outside the app, waiting Gmails, reminders, block (2026-12-05).**
  **Web Push** (`lib/push.js`, no dependency: RFC 8291 aes128gcm + RFC 8292 VAPID with `node:crypto`): **off until `VAPID_PUBLIC_KEY` +
  `VAPID_PRIVATE_KEY` are set** (optional `VAPID_SUBJECT`; the key command is in the file's header). Profile then shows a "Notifications" row
  (`assets/push.js` `pushRow()`, `public/sw.js`); subscriptions in `users/<id>/push.json` (5 at most, dropped on 404/410; only real push
  services are called: FCM, Mozilla, Apple, Windows; 3 s limit). `notify()` is called by `deliver()` (an invite or a gift landed), by the first
  caption save (the gift's owner: "A new voice for …") and by a thank-you note. Logging out turns this browser's off (`logOut()` in `auth.js`).
  A subscription belongs to one account: `push.js` notes whose it is in localStorage `vg-push-for` (`PUSH_FOR` = the account's `createdAt`), and
  `checkPush()` in `auth.js` ends it when the server names someone else or nobody (a session that ran out, another login in the same browser).
  Not yet: iOS (needs Add to Home Screen + a web app manifest, there is none), email.
  **Someone with no account yet:** invite or send to their Gmail and it waits in `pending/<sha256(canonEmail)>.json` (`holdFor()`; `canonEmail` in `lib/accounts.js`: a Gmail without dots or +tag, googlemail.com = gmail.com, used only for this path and, through `emails-canon/<sha256>.json` written at login, for finding an account typed another way; `emails/` is unchanged and a pending file hashed the old way is still claimed); the first login
  (`claimWaiting(user)`) rebuilds each item from the gift as it is then (so a changed PIN is right), makes the two friends and lands it under
  "For you". The gift's page shows the typed address as a dashed chip (`gift.invitedPending`) until then: **whole only to the gift's owner**,
  masked (`bu•••@gmail.com`, `maskEmail` in `api/manage.js`) to anyone else holding the dashboard link. The pending file holds only pointers
  `{ kind, slug, fromId, at }` (no key, no PIN); `unhold()` takes one out when the gift goes to someone else or is deleted (`unholdAll`).
  `reach(me, who, { known })` (`lib/social.js`) answers `{ user }` or `{ email, hold }`: a new address counts against `waitingPerDay` (100, its
  own counter, not the 40 friend adds), one already waiting on this gift is free and is held again; `hold: false` = the address blocked the
  sender, so the answer looks the same but nothing is kept. An invite list is saved even when the loop stops halfway (`finally`).
  **Send-to rules (2026-12-05, `sendTo` / `invite` in `api/manage.js`):** a gift sent in the app to a second account gets a **new random PIN**
  (the link stays the same; `send-to` answers `pinChanged: true` + the new `pin`, and the Send sheet redraws with it) and the first account goes on `gift.unsent`, which reveal, audio and thanks refuse
  whatever key and PIN it holds (`tookBack()` in `lib/gifts.js`, checked before the PIN; sent back to them, also at a waiting Gmail's first login, they come off it). A PIN changed under Send reaches the recipient's card quietly
  (`refresh()` in `lib/social.js`: same `at`, no new pop-up; a card they took off is not put back). `PATCH /api/gifts` never changes the PIN.
  The recipient (account or waiting Gmail) can't be invited to record ("This gift is for them.") and an invite of theirs goes when the gift
  is sent to them; inviting yourself answers "That’s you." in `failed`; someone whose voice is on the gift already is ticked (`recorded: true`)
  but gets no invite; a waiting Gmail leaves `invitedPending` once that person is invited as an account; someone who blocked the gift's owner
  (or the viewer) is left out of `invited` on `/m/` and can't be reminded (404).
  **Invited + Remind:** `gift.invited [{ id, at, remindedAt? }]` (never sent to a page: `publicGift` strips it; `GET /api/manage` gives
  `invited [{ name, username, recorded, remindedAt }]`). In the Invite sheet a tick = invited; tapping a tick asks "Remind …?" and sends the
  invite again (once per 24 h per person, not after they recorded).
  **Block:** `social.json.blocked [userId]`. Profile: the × on a friend opens Remove / Block, a Blocked list has Unblock. A blocker looks like an
  unknown name to the blocked person (never told); `deliver()` drops what a blocked sender sends. Blocking someone you have nothing from (not a friend, nothing in your inbox) counts as a friend add, and someone who blocked you never lands on your Blocked list (the answer is still ok).
  **`/privacy`** (`privacy.html`, static, linked from the login note, Profile and home's footer) says what is kept and who can hear a voice,
  written from the code: keep it true when storage, ASR or sharing changes. The team should review its wording before a wider launch.
- **"Continue with Google" only, for everyone** (decided 2026-11-12, replacing email + password): making a gift, recording and
  opening a gift all need an account (401 without a session, enforced in `api/`). A logged-out friend or recipient goes to
  `/signup?next=<their link>` and comes straight back. No passwords, confirm emails or resets: Google confirmed the email.
- The page shows Google's button (Google Identity Services, `gsi/client`, loaded only on the login box); the ID token is posted
  to `POST /api/account {action: "google"}` and checked with Google's tokeninfo (`lib/google.js`, no library: `aud` = our
  `GOOGLE_CLIENT_ID`, issuer, expiry, `email_verified`). Accounts are found by email, so an account from the email + password
  days joins its Google account (its password is dropped); sessions without a `googleSub` no longer count.
- Inside apps' own browsers (Instagram, Line, Facebook, TikTok, Android `; wv)`), Google refuses with "Error 403:
  disallowed_useragent", so the button is replaced by "open this page in Chrome or Safari" + Copy link (`inAppBrowser()` in
  `auth.js`). WhatsApp opens links in a real browser. Accepted (2026-11-12): most users share by WhatsApp.
- `DEV_LOGIN=1` (never on Vercel): a plain email + name form stands in for Google (`dev-login`), for the e2e test and local work.
- `/new` sends a logged-out visitor to `/login?next=/new`; after logging in, `/login` goes to
  `next` (or `/`). The login page is deliberately simple and no longer wears the occasion's colours (one dark look for every page). The in-place account step at "Create the gift" stays as a fallback (e.g. an expired session).
  Browser: `assets/auth.js` (`me()`, `loginBox()`, the "Your gifts" row). Server: `lib/accounts.js`, `lib/google.js`.
- Every new message gets the friend's `userId` (also in the export). The name is filled in from the account; the name on the
  message is still the one in the box.
- Thank-you: after the finale the recipient can "Thank everyone", **each friend once, in as many rounds as they like** (2026-12-07,
  asked by Revallo: `gift.thanks.to = { friendKey: { at, kind } }`, `thanksTo()` in `lib/gifts.js`; a thank-you from before, without `to`, went to
  everyone; a friend who has one shows "Sent" at the end of the list and can't be ticked; the server skips them and answers 409 when
  only they were asked; the button says "Thank-you sent" once everyone has one; `gift.thanks.at` stays the first send). **Since 2026-12-05 (asked by Revallo) one list, no modes:** the
  friends with an account, ticked (at first everyone without a thank-you yet; Select all / Clear, search when many); "Record for N" or
  "Write" gives the ticked ones a voice or a note, then the ones left are ticked for the next one (one voice for three, another for
  two, a note for the rest); rows say Voice / Note; "Send to N friends" sends it all, and only to those (`to`, `notes` in `POST /api/reveal`).
  What was made stays when the sheet closes or the page reloads (sessionStorage `vg-thanks:<slug>`; it used to start over, so a saved
  voice could be made and sent again). The recorder is the friends' one, copied, not shared (the friends' page is untouched): stop
  button, time, level and TWM's live words (`POST /api/thanks?live=1`, `liveTask` on the upload, as in `api/message.js`), then the
  words to check and fix right away, Save. **TWM slow or half down (2026-12-07: its gateway answered "degraded" and 502s, the
  ASR server ran ~10 s behind; a five-word thank-you sat on "Writing it down" for over a minute, then failed):** the page waits for the
  live stream 12 s at most and then sends the words so far (`livePart=1`, the same task, no second recognition), `api/thanks.js` reads
  TWM back 4 s at most, recognises a WAV with no stream 15 s at most and waits 5 s at most for the correction on Save (not written in
  time = listed on `/admin/asr` to retry); an empty result is typed by the recipient ("Type what you said"). Test: `tests/live-asr.mjs` (live words in the thank-you) and e2e (groups, closing and opening again). Voices go through ASR and the recipient corrects the words (`api/thanks.js`, stored in `gifts/<slug>/thanks/`,
  exported with `kind: "thanks"`: training data too). Each friend who recorded gets a note (`users/<id>/thanks/<slug>.json`)
  that **pops up once** on home; then it waits on home under Thank-you notes (`#thanksArchive`) and is **deleted 7 days after it was opened** (`listThanks`).
  Only that friend can play the voice in it, and only until it expires. Friends who recorded before accounts were required have no `userId` and get none.
- Sessions: a random token in an HttpOnly, SameSite=Lax cookie (`vg_session`, 30 days); storage keeps only its sha256.
- Moving between pages (2026-11-26): `me()` remembers the account for the tab (sessionStorage `vg-me`) so a page draws at once;
  the server is still asked in the background and a different answer reloads the page. Display only: every API checks the cookie.
  **Desktop / mobile view (2026-12-08, `assets/vt.js`, asked by Revallo):** an icon button in the home header (`[data-view-btn]`, left of Log in / the friend icon) shows the site the other way round; the choice is kept in localStorage `vg-view`. Mobile on a wide screen: `window.stop()` and the document becomes a shell with the same address in a 390 px frame (never `document.write`: while the parser runs it only adds to the page), the shell's address and title follow the page inside, "Desktop view" in the shell goes back. Desktop on a phone: the viewport is set 1280 px wide; every other page then has a small button at the bottom right (`.view-float`) to go back. **No cross-document page transitions**: pages change directly; `assets/vt.js` (a classic script in every page's head) only toggles `html.scrolled` so the sticky glass capsule header turns more solid on scroll. Every page has speculation rules (prerender `/`, `/new`, `/account`; prefetch other
  links) and a one-shot reload if a module fails to link; `/assets/*` is served `max-age=0, must-revalidate` (`vercel.json`; was stale-while-revalidate until 2026-12-04: a returning visitor got the new page with last visit's scripts, "Cannot set properties of null").
- Dashboards still open with the key alone (old gifts, co-organizers). Gifts a browser made before accounts
  (localStorage `vg-mine`) join the account when that browser logs in (`claim`, proven by the manage key).
- **Demo voices** (updated 2026-11-19; only birthday, graduation and wedding have recordings, the other occasions (incl. Christmas, Teachers' Day, Valentine's, New Year, New business, Other) hide the button, `hasDemo()`): the gift's page has "+ 5 demo voices" / "+ 15 demo voices" (2026-12-04, `DEMO_COUNTS` in `lib/demo.js`, the choice kept as `gift.demo.count`; 10 recordings per occasion, so voices 11-15 reuse 1-5 under other names) and "Remove demos"; deleted ones can be added back.
  (`POST /api/manage` `add-demo` / `remove-demo`). TTS audio + scripts in `demo/` (bundled via `includeFiles` in `vercel.json`),
  each with a mood and a candle. **Not stored in Blob** (`lib/demo.js`): the gift keeps only `demo: {at, hidden}` and the messages are
  built on each read, marked `demo: true`: never in the export or stats, no ASR call, no thank-you.
- **Blob budget** (Hobby: 2,000 advanced ops = `put` + `list` a month; ran out 2026-11-19): avoid `listPaths` on hot paths. Messages
  are `msg/<id>.json` (read directly), an account's gifts and thank-you slugs are lists in `user.json`, `/api/gift` is edge-cached 30 s.
- Limits (`lib/limits.js`, counters in storage): 3 voices per account per gift, 20 recordings + 10 gifts per account per day.

## API (`api/*.js`)
- `POST /api/gifts` {recipient, organizer, occasion, customTitle?, verifyPin, cake{family,flavor,shape,font,name,dots,stickers}} → {slug, manageKey, openKey} (logged in only); `PATCH` same + {slug, key} → edit (409 if it changes the gift once a real voice exists; never changes the PIN)
- `GET /api/account` → {user} or {user: null}, + `googleClientId`, `devLogin` (`?gifts=1`: + their gifts with keys; `?thanks=1`: + their thank-you notes; `?friends=1`: + `friends` and `blocked` [{name, username}]; `?inbox=1`: + `inbox`; logged in: + `pushKey`, the Web Push public key or null); `PATCH` {name?, username?, bio?}; `POST` actions `friend-add` {who} → {friend} or {waiting: true}, `friend-remove` {username}, `block` / `unblock` {username}, `push-on` {sub} / `push-off` {endpoint}, `inbox-dismiss` {kind, slug} and `google` {credential}, `dev-login` {email, name} (local only), `logout`, `claim`, `thanks-read`
- `GET /api/gift?slug` → public gift + message count (never content)
- `POST /api/message?slug&live=1&consent=1` → { url } a one-time TWM stream for live words (see ASR)
- `POST /api/message?slug&name&consent=1[&liveTask&liveText]` body = WAV (octet-stream), logged in only → stores, runs ASR (or keeps the live stream's words) → {id, token, asrText}
- `PATCH /api/message` {slug,id,token,text,mood?,candle?} → final caption (+ the twist); `DELETE` same body → "record again"
- `GET /api/reveal?slug&k=openKey&pin=1234` → messages **only for a logged-in account with the recipient's key + PIN** (server-side rule); the organizer's own account gets 403
- `POST /api/reveal` {slug, k, pin, text?, voices?: {all} | {each: {friendKey: id}}, notes?: {friendKey: text}, to?: [friendKey]} → {sent, to: {friendKey: kind}, thanked}: the recipient's thank-you, each friend once, in rounds (`to`: only these friends; one voice id may stand under several keys) (GET also returns `friends` [{key, name, sent}] and `thanked` = everyone has one)
- `POST|PATCH|DELETE /api/thanks` → the recipient records / corrects / redoes a thank-you voice (`POST ?live=1` → { url } a TWM stream for live words; the upload takes `liveTask`, `liveText`, `liveNote` like a friend's); `GET /api/thanks?slug&id` → that WAV, only to the friend whose note holds it
- `GET /api/audio?slug&id&k=openKey&pin` logged in (or `&token` for your own recording) → WAV with Range support (iOS); never to the organizer
- `POST /api/manage` action `update-delivery` {verifyPin} → change the 4-digit PIN; `invite` {to: [username or Gmail]} → {invited [{name, username, recorded}], waiting, failed} (`waiting` = Gmails with no account yet), `send-to` {to} → {sentTo, pinChanged} (a person, or `{pending: true, email}`) and `remind` {to: username} → {remindedAt} (404 not invited, 409 already recorded, 429 within 24 h) (all need a logged-in organizer; never to yourself)
- `GET|POST /api/manage` (manageKey) → dashboard data incl. openKey; each message is its name, time, length and the look of its item (`candle`, `flower`, `lantern`, `dish`, `item`), never its words or audio
- `GET /api/export?key=ADMIN_KEY` → JSONL: audio path, asrText, finalText, edited, consent… (+ `userId` if the speaker was logged in)
- `GET /api/asr` (header `X-Admin-Key`) → ASR provider, `region`, TWM health + latest tasks, caption/sync counts, failed syncs; `POST` {action: "retry", slug, id, kind} → sends that caption to TWM again; `POST` {action: "timing"} → `timing` {region, storage, twmHealth, twmTicket: {ms} or {failed}}, measured then (the page's "Measure")
- Admin endpoints use `requireAdmin()` (`lib/http.js`): `X-Admin-Key` header (or the old `?key=`), constant-time compare, 10 tries/min per IP, off unless `ADMIN_KEY` has 12+ characters.
- `GET /api/users?key=ADMIN_KEY` → every account: name, email, joined, last login, number of gifts

Storage layout: `gifts/<slug>/gift.json`, `gifts/<slug>/msg/<id>.json` (older: `<ts>-<id>.json`), `gifts/<slug>/audio/<id>.wav`;
accounts: `users/<id>/user.json` (+ `gifts`/`thanks` slug lists, `username`), `usernames/<username>.json`, `users/<id>/social.json` (friends + inbox + blocked), `users/<id>/push.json` (Web Push subscriptions), `pending/<sha256(email)>.json` (invites and gifts waiting for a first login), `users/<id>/thanks/<slug>.json` (older accounts: `users/<id>/gifts/<slug>.json`), `emails/<sha256>.json`, `emails-canon/<sha256>.json`, `locks/<name>.json` (held for a moment), `sessions/<sha256>.json`;
`limits/<name>/<hash>-<period>.json` (counters).
`asrText` and `finalText` are kept separately — **the difference is the training label**. Don't merge them.

## ASR
**Live words while recording (2026-12-04):** Vercel can't hold a WebSocket, so the page streams to TWM itself, **to the ASR server
directly, not through the gateway**: Chrome refuses the gateway's WebSocket handshake for a real ticket ("Invalid status line") and the
server's own `wss://asrapi.bronci.ai/ws/v1/transcript` only takes its own tickets, so `twmLiveUrl()` logs in at `LIVE_BASE`
(`TWM_ASR_LIVE_URL`, default `TWM_ASR_URL` without `/gateway`; same account; a failed login there waits 10 min) and gets the ticket
there. Uploads and corrections still go through the gateway (same tasks either way). Tested from a real Chromium against TWM
(2026-12-04): TWM sends **no partial words** for our account (only one model, `normalv2`), only finished sentences (the v3.22 spec's history lists partial results as "2.6 Add Partial result (特定版)", a special edition: `enableTransient=1` is the right and only switch, so words while speaking need TWM to give our account that edition or a model that has it), so the stream sets
`minSilenceDurMs=300` (a sentence ends after 0.3 s of quiet). TWM runs **2–13 s behind the voice** (varies with its load): words show
a few seconds after each sentence, and after Stop the page waits for TWM's 204 (≤ 15 s when words already showed, ≤ 5 s when none did yet, 2026-12-05: a 1 s voice no longer loads for 15 s first; the note on `/admin/asr` now says "done N s after stop"; since 2026-12-08 this wait and the upload run under the words card on `/g/`, which shows at once with the live words as a first draft, see the `/g/` row; the thank-you recorder still shows its loader); only then (`complete`) does the upload keep
the stream's task and words; else the WAV is recognised as before. A local check against real TWM: `.env` with `TWM_ASR_USER/PASSWORD`,
then a dev server with `node --env-file=.env dev.mjs` and Chromium with `--use-file-for-fake-audio-capture=demo/birthday-01.wav`.
TWM's `subtitle-json` answers `{ data: [ {id, speaker, startTime, endTime, text} ], extra: [speakers] }` (`subtitleLines()`). `POST /api/message?slug&live=1&consent=1`
(logged in, 40 a day, `countLive`) asks TWM for a one-time stream ticket (~30 s) and returns only `{ url }` (wss:// + ticket; never the login or token;
`{ url: null }` when TWM isn't set up). `assets/live-asr.js` sends the recorder's 16 kHz PCM (`onPcm` in `recorder.js`) as it is recorded
(`type=raw`, `enableTransient=1`, `saveResult=1`), shows the words under the meter (grey while TWM may still change them), sends `EOS` on stop and
waits ≤ 6 s for the last words. The upload then carries `liveTask` (+ `liveText`): the server reads the words back from TWM
(`twmTaskText`, GET subtitle-json; the page's copy only if TWM has none yet), keeps that task as `asrTaskId` (`asrLive: true`) and does **not**
recognise the WAV again. No stream (or it failed): the upload is recognised as before. Test: `node tests/live-asr.mjs` (its own fake TWM + dev server).
**Where the time goes (2026-12-08):** the functions run in `iad1` (US East; `vercel.json` has no `regions`) and TWM's server is in Taiwan, so the login, the ticket, the upload's stream and the read-back each cross the Pacific. `/admin/asr` has a **Timing** block: the region (`VERCEL_REGION`, "local" on a laptop; `region` in `GET /api/asr`) and a **Measure** button (`POST /api/asr` `{action: "timing"}`, `timing()` in `api/asr.js`, one call after the other): one storage read, one TWM health call and one stream ticket, in ms. Only on that button, never with the page's own load or Refresh (it takes a TWM ticket, and with TWM hanging its waits came in front of the page's own); a call that fails reads "failed"; only the times leave the server, never the ticket or its URL. Not done: moving the functions (a `regions` entry near Taiwan would shorten the TWM calls and lengthen the storage ones unless Redis moves too; measure with this block first).
`lib/asr.js` is the only seam (+ `lib/twm-asr.js`). **Company ASR (TWM overseas, added 2026-11-20):** set `TWM_ASR_USER` +
`TWM_ASR_PASSWORD` (optional `TWM_ASR_URL`, default `https://asrapi.bronci.ai/gateway`; `TWM_ASR_MODEL`; `TWM_ASR_LANG`, default `id`, sent as `lang` + `targetLang`: without them TWM
recognises Traditional Chinese, per Kenneth Chou 2026-11-30). It logs in, streams
the WAV over the WebSocket (`type=file`, `saveResult=1`) and keeps the task id as `asrTaskId`; when the speaker saves their caption,
`syncCorrection()` PUTs it to `/api/v1/subtitle/tasks/:id/subtitle-json` as `type: "edited"` (result in `asrSync`). The same text is sent once;
failures are listed on `/admin/asr`. Safety (`twm-asr.js`): HTTPS + `wss://` only, timeouts, a failed login waits 60 s (TWM locks
accounts after wrong logins), task ids must be numeric, sizes capped. TWM keeps original + latest edit itself; we still keep `asrText`/`finalText` too. Spec: BRONCI "Conversational ASR Streaming API" v3.22 + the
subtitle-json mail (2026-11-20). The test gateway `172.27.41.176` is internal, so Vercel can only reach production. Otherwise mock by default (a plausible Indonesian greeting with typical ASR mistakes, with even word
timings). Set `GROQ_API_KEY` for Groq Whisper large-v3 (interim, free tier), or `ASR_URL` (+ `ASR_API_KEY`) for a
generic HTTP API (TWM wins, then this, then Groq; adapt `fromProvider()` to its response shape). Locally, keys go in `.env`.

## Rules
- Insert user text with `textContent`/the `h()` helper — never `innerHTML` with user data.
- Never return message audio/text without a logged-in account, the recipient's key **and** the gift's 4-digit PIN (`canOpen` in `lib/gifts.js`,
  enforced in `api/`, not just the UI). Being logged in alone never opens a gift, and the organizer can never open their own gift.
  Only the speaker and the recipient can hear a voice (the friend's page said so in a line until 2026-12-05; the line is gone, the promise is not): keep that true. No email delivery.
  Friends know the slug (`/g/<slug>`), so the slug alone must never be enough.
  **The one open gift is the sample** (2026-12-05, home's "Hear a sample gift" → `/r/sample`): `SAMPLE_SLUG` in `lib/demo.js`, not in storage,
  its only messages are the demo recordings (TTS, no person's voice). `GET /api/reveal?slug=sample` and `GET /api/audio?slug=sample&id=demoNN`
  answer without an account; no other slug can take that path (a made slug always ends in `-xxxx`). On the page: capsule "Sample gift", no PIN,
  no thank-you, the voices start by themselves once the candles are lit (Play all, once), the keepsake ends in "Make a gift like this". Keep it demo-only: never point it at a stored gift. No unlock time: the
  organizer decides when to send the link. (Old gifts without `openKey` fall back to their `unlockAt`.)
- Consent checkbox on every recording; store `consentVersion`. Accounts are Google only. No phone numbers.
- Never send `googleSub`, session tokens or `ownerId` to a page (`publicUser`, `publicGift`). Another person is only `{ name, username }` (`publicPerson`): never their email. One exception: a Gmail the gift's owner typed themself shows back to that owner on `/m/` while it waits (masked for everyone else).
- `api/` holds 11 functions; Vercel's Hobby plan stops at 12. New endpoints join an existing file (friends live in `api/account.js`).
- Mobile first: test at 390×844 and 1280×800. No phone frame at any width (2026-12-04): below 900 px the phone layout at full width (screens other than home a 560 px column from 520 px; sheets are bottom sheets), from 900 px a wide page (sheets are centred dialogs); every page's `.top-bar` is a sticky glass capsule. Previously: 520–899 px a phone-sized frame (420×844 at most)
  that scrolls inside; **from 900 px a wide page** (2026-12-03, end of `look.css`): no frame, up to 1180 px, the home hero in two columns
  (words left, 3D gift right), Quick start in one row, Make a gift with the gift left and the questions right, other screens a 560 px column.
  Tests: `tests/shell.mjs` (no frame, capsule, no view transitions, sheets, every page × 3 sizes), `tests/home-v3.mjs` (the home's parts, the flip cards: same box, faces fill, one name size; passes since 2026-12-05), `tests/revision.mjs` (guest home, one screen per part, one-tap create, photo tiles, first-load budget < 400 KB).
- Fewer pages, fewer words: secondary things open in a sheet (`openSheet`), choices are swiped or tapped, labels are short
  and in capitals, an icon wherever one says it. Focused flows (create, record, reveal, manage) have a back button. **Back (2026-12-05, `tests/back.mjs`):** a top-bar back whose target is the page just before acts as the phone's back (`common.js`, no history loops like /m/ → /g/ → /m/); an open sheet is a history step, so the phone's back closes it (`openSheet`/`closeSheet`); on "Gift ready" Skip and the back arrow replace the page, so the phone's back never returns to it.
- iOS: create the AudioContext inside the tap (see `recorder.js`, `reveal.js` `openGift`).

## Not built yet (designed)
Per-gift link-preview images; email notifications and iOS push (Web Push itself is built, see Accounts).

## Later: moving to the company server
Keep the API contract. Replace `lib/store.js` with the company storage (same 5 functions) and set
`ASR_URL`. The frontend doesn't change.

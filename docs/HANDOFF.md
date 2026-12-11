# Handoff — context from the planning chat

Read this together with `CLAUDE.md`. It carries over what was decided in the earlier chat with
Claude (claude.ai), so a new session can continue without re-asking.

## Update — 2026-12-03 (later): Part B done

All eight 3D models are written, checked with `tests/gl-scene.mjs` screenshots and their e2e cases, and switched on
(`MODELS_READY` lists all eight). What follows below is the earlier handoff, kept for history.

## Current continuation point — 2026-12-03

This section is the latest snapshot for a friend continuing in a new Claude Code session.
Older decisions below are historical; use `CLAUDE.md` and the latest dated design for current behavior.

**Task:** finish Part B, realistic 3D versions of all eight gifts in Pick a look. Part A (orange/black UI,
guest home, desktop layouts, one-tap create and photo occasion tiles) is already on `main`.
The 3D work is **in progress**, not a finished redesign.

- Commit `396de93` supplies the shared engine (`public/assets/gl.js`), self-hosted three.js r160,
  scene integration in `themes.js`, CSS, screenshot harness and approved cake prototype.
- `public/assets/gift-box-3d.js` is ONLY a smoke-test placeholder: a red box and a ball per voice.
  Replace it with the real model. It does not implement customization, all item states or finales.
- The other seven model files are absent at this handoff. **3D is switched on per gift** by `MODELS_READY` in
  `themes.js` (since 2026-12-03 it holds `cake`: the 3D cake is live; the other seven are still 2D): when a model is
  finished and checked, add its scene key (`cake`, `tumpeng`, `bouquet`, `lanterns`, `lixi`, `krathong`, `giftbox`,
  `xmastree`). To preview a model before that, add it locally only.
- The home hero's CSS 3D gift (`hero-gift.js`) is separate from these eight gift models.

Read `AImustRead.md`, `CLAUDE.md`, `ide.md`, this handoff, then:
`docs/superpowers/specs/2026-12-03-gifts-3d-design.md`,
`docs/superpowers/specs/2026-12-03-gifts-3d-brief.md`,
`docs/superpowers/specs/2026-12-03-cake-prototype.html`, and the contract atop `public/assets/gl.js`.
The brief was written for individual model workers: its old computer path and assumption of an
already-running server are local to the original session. Use your own checkout and check the server first.
Its model-only edit restriction is for individual model tasks; coordinate any necessary engine fixes separately.

| Gift family | Existing 2D scene in `public/assets/` | Required 3D model | E2E case |
| --- | --- | --- | --- |
| cake | cake.js | cake-3d.js | birthday, weddingcake |
| tumpeng | tumpeng.js | tumpeng-3d.js | tumpeng |
| bouquet | bouquet.js | bouquet-3d.js | graduation, teacher |
| lanterns | lanterns.js | lanterns-3d.js | wedding, ketupat, newyear |
| angpao | lixi.js | lixi-3d.js | angpao, imlek |
| river | krathong.js | krathong-3d.js | river |
| giftbox | gift-box.js | gift-box-3d.js (replace placeholder) | other |
| tree | xmas-tree.js | xmas-tree-3d.js | tree |

**Fresh-machine setup:** use Node 22, run `npm ci`, then
`npm install --no-save --package-lock=false playwright` and `npx playwright install chromium`
(Linux may need `npx playwright install --with-deps chromium`). No build step.
For isolated local testing, no production keys or copied `.env` are needed: without storage/ASR
credentials the app uses local `.data/` and mock ASR. In PowerShell start with
`$env:DEV_LOGIN='1'; npm run dev`; in bash use `DEV_LOGIN=1 npm run dev`.
Keep the server terminal open and use another terminal for Claude/tests.
Do not run local tests against production storage or ASR credentials.

**Implementation/validation:** keep the current scene API, accessible item buttons, every voice/index,
customization and finale. Match the realistic cake prototype, preserve the 2D fallback (`?gl=0`),
and preserve all audio/caption/consent/privacy rules in `AImustRead.md` and `CLAUDE.md`.
Use `tests/gl-scene.mjs` (arguments and JSON examples in its header) to render and visually inspect
every model's styles/options, item counts 1/6/20/max, lit/unlit/active/speaking/hidden states and finales.
Put scratch renders outside the repo. Then run `node tests/e2e.mjs <case>` for the relevant case above,
`node tests/look.mjs` and `node tests/revision.mjs`; the default BASE is http://localhost:3000.
Check mobile 390x844 and desktop 1280x800. Resolve failures before calling the models complete.

**Checks at this handoff:** syntax checks passed for `gl.js`, `gift-box-3d.js` and `tests/gl-scene.mjs`.
The six-voice gift-box placeholder rendered with `3D` and `ERRS none`; its screenshot was inspected
and confirms only the placeholder. Full e2e, appearance and revision suites were not rerun for this handoff.
Editor settings (`.vscode/`) and `tests/_grid.tmp.mjs` stay local; the tracked `tests/gl-scene.mjs`
is the current screenshot harness. Secrets, `.data/`, dependencies and terminal history are not in Git.

Work on a feature branch and open a PR for the finished work, as described under How we work below.

## Who and why
- Revallo, intern on Taiwan Mobile's AI team (Indonesian ASR, ~70% accurate today).
  Prefers casual Indonesian, short practical answers, and a clear recommendation over a list of options.
- Voice Gift is a pitch to his manager. The app must make the **user experience** convincing;
  the labeled ASR data (speech + caption the speaker corrected) is the side effect.

## Answers to the manager's objections (keep these true in the product)
- **"Why download an app?"** → It's a web link. Nothing to install, opens from WhatsApp.
- **"Why not just send a voice note?"** → Voice notes arrive scattered, early, one by one.
  Here everyone's voice is collected in secret and opens **together at one moment** (e.g. 00:00 on
  the birthday) as a cake where each voice is a candle: one shared surprise, and a keepsake page.
- Keep it simple. No feature that doesn't serve the surprise or the keepsake.

## Design source
- Canvas with every screen: https://claude.ai/artifact/Ue7LQ6PB7TyHAFbsVNX3Xo
  (rows: Flow1–10 full journey, Decorate, Birthday reveal, Graduation, Wedding).
  Exported images are in `design/screens/`.
- Pitch deck lives outside the repo (Voice_Gift_v4.pptx, 11 slides).

## Deployment (done)
- GitHub: `Revallo/VoiceGift`, branch `main`. Every push to `main` auto-deploys on Vercel (~1 min).
- Live: **https://myvoicegift.com** (since 2026-12-11, Namecheap, same DNS setup as below; links and email use it, `PUBLIC_URL` set on Vercel).
  Before it: **https://voicegift.site** (our own domain since 2026-12-09, bought at Namecheap; DNS there: `A @` + `CNAME www` to Vercel,
  and Resend's DKIM/SPF + a DMARC `p=none` record for email). `https://voicegift-one.vercel.app` still works; share the domain, not the
  per-deployment URLs, which require a Vercel login.
- Storage (2026-11-19): **Upstash Redis** via Vercel Marketplace (free tier). The Vercel Blob store `voicegift` hit the account's
  Hobby limit (2,000 advanced ops/month; locked until 2026-12-19, and no new Blob store can be made while over it), which broke
  every page including login. Data in that store (test accounts/gifts) was not moved. `lib/store.js` uses Redis when
  `KV_REST_API_URL` + `KV_REST_API_TOKEN` are set, else Blob, else `.data/`.
- Not set yet: **`GOOGLE_CLIENT_ID` (without it nobody can log in on the live site)**, `ADMIN_KEY` (export + account list), `TWM_ASR_USER`/`TWM_ASR_PASSWORD` (company ASR, code ready 2026-11-20: recognise + write the corrected caption back; tested only against a fake server so far). Interim ASR: set `GROQ_API_KEY`
  (Groq Whisper large-v3); without it ASR is the mock. Each message stores `asrProvider`.

## How we work
- Local: `npm run dev` → http://localhost:3000 (Windows, PowerShell, VS Code). Put `GOOGLE_CLIENT_ID` in `.env`, or
  `DEV_LOGIN=1` to log in with any email locally (the e2e test needs `DEV_LOGIN=1`). Keep that terminal
  for the server; run Claude in a second terminal. Local data is in `.data/`, separate from Vercel.
- Revallo also asks the claude.ai chat to make changes; it pushes to `main`.
  **Pull before editing** so changes don't collide.
- A friend may join as a GitHub collaborator: work on branches + pull requests; Vercel makes a
  preview link per branch.
- After UI changes, run the e2e test (see `tests/e2e.mjs`), it must print `ERRORS none`.

## Status
- Working end to end for all three occasions: create → decorate → friends record + fix caption →
  dashboard → recipient link → items light → listen → finale → keepsake. Tested in Chromium (fake mic), mobile + desktop.
- Birthday = cake/candles/blow; Graduation = bouquet/flowers/throw your cap; Wedding = lanterns/release
  (QR card to print for the guestbook table).
- Decision (2026-10-02): **no unlock time at all** (no date picker, no countdown, no reminders). The gift
  opens when the organizer sends the recipient their link (e.g. at 00:00). That link carries its own key
  (`/r/<slug>?k=…`) so friends, who know the slug, can't listen early. It's only on the dashboard.
- The dashboard is only reachable with the secret key in its link (`/m/<slug>?k=…`), given to the
  creator at step 3 and listed on their account page (`/account`, any phone).
- Decision (2026-10-09): **accounts** (email + password), only for organizers, so we know who is who. Making a
  gift needs one: step 2's "Create the gift" asks (sign up or log in) when logged out. Friends and the recipient
  never sign up; a friend who happens to be logged in gets `userId` on their message. Gifts a browser made
  before accounts join the account when it logs in. Team list: `/api/users?key=ADMIN_KEY`.
  Not built yet: password reset / email verification (needs an email service).
- Decision (2026-10-14, kept when `main` and `accounts` were merged 2026-11-05): the opening plays **no voices**,
  each item lights with a chime and the friend's name. Voices play when the recipient taps an item or "Play all".
  Only the recipient hears friends' voices: the organizer's preview and dashboard play demo voices only.
- Merge 2026-11-05: `main`'s "accounts for everyone" (name + email, recipient claims the link) clashed with this
  branch's organizer-only email + password; the organizer-only system was kept for now. Not settled with the manager.
  Limit: the recipient's link still works for anyone who has it, including a logged-out organizer. Accounts and
  claims made under the old system don't carry over.
- Decision (2026-11-11): **everyone logs in**. Friends log in to record (name filled in from the account, can be changed); the recipient follows
  link → log in → PIN. This replaces the organizer-only rule above. `/` is now a logged-in home (make a gift / open your gift / thank-you notes); the picker
  moved to `/start`. The look is one deep colour per occasion + one gold accent + Fraunces headings. The recipient can thank everyone once.
- Consent wording is demo-only for now ("I allow my voice to be saved for this gift", `consentVersion`
  `demo-2026-10`). It doesn't mention ASR training: change it (and the version) before collecting real data.
- Decision (2026-11-11): no demo voices, demo logins or preview: to test, use three real accounts (organizer, friend, recipient).
  Changed 2026-11-13: demo voices are back as an optional button on the gift's page ("+ Add 10 demo voices", removable), never training data. One colour per occasion, one accent, Fredoka headings.
- Decision (2026-11-11, same day, after the bright look hurt to look at): **the look is dim**: one dark colour per occasion, one calm accent; the optional backdrops are darkened too.
- Decision (2026-11-11, later): after the dim look still felt too bright and purple, **the look is quiet**: flat near-neutral pages with no gradients, thin lines instead of coloured blocks, Fraunces headings, colour only as a small muted accent per occasion. To change the feel, start with the design, not just the colours.
- Decision (2026-11-12): **log in with Google only** (no passwords, no email service, no Brevo). Tried first: email
  confirmation through Brevo + forgot/reset password, then Google next to it; Revallo chose Google only because it is
  simpler and most Indonesians share links by WhatsApp, which opens a real browser. Inside Instagram/Line/Facebook's own
  browsers Google refuses to log in, so the page asks to open it in Chrome/Safari (accepted). Plus limits (`lib/limits.js`):
  3 voices per account per gift, 20 recordings + 10 gifts per account per day. Fixes known flaws 4–6 in the README.
- Decision (2026-11-12, branch `revallo`): **the Candlelit look**: a warm dark room per occasion (birthday warm ink, graduation
  midnight blue, wedding soft plum) with ONE bright accent each (candle gold, periwinkle, rose champagne) and dark text on it;
  the gift sits in its own glow, the friend's mic button breathes, labels and small print are bigger. Tokens are at the top of
  `app.css`; the component polish is the last block of `app.css` ("Candlelit polish").
- Decision (2026-11-26, branch `redesign-soft`): **the Soft look** replaces Candlelit. Revallo found the old UI ugly (bordered
  boxes, too many words, too many steps) and sent two references (a clean white app with a huge bold title and a floating
  nav; a pastel lavender/peach app with soft blobs). Now: a light page with a pastel wash per occasion, Montserrat only with
  capitals for titles and labels, black pill buttons, round icon buttons, cute two-tone SVG icons (`icons.js`), no card
  boxes, sheets instead of extra pages, a bottom nav on home and account. `/new` is one screen (kind carousel + occasion +
  names + slide "Create gift") with Customize as its own page. Added kinds: wedding `ketupat` (Ramadan feel) and `imlek`
  (red-gold angpao tree, dragon envelopes and backdrop); the bouquet wrap carries the country's motif. All in `soft.css`;
  the old override layers in `app.css` are still there underneath and can be deleted once nothing needs them.
- Decision (2026-11-28, branch `feat/moments-wadah`, from a plan written in the claude.ai chat): **gift (wadah) and occasion (momen)
  stay two free choices**, as built on 2026-11-27. Added the **gift box** (a little present per voice, the finale opens the big box) and
  three occasions: **Christmas**, **New business** and **Other** (the organizer types the title, up to 60 characters). The existing
  eight occasions stay. `/new` stays one screen (not the two screens the plan proposed). Every occasion has a sample wish in
  Indonesian on the friend's page. Demo voices stay hidden on occasions without their own recordings (a birthday wish on a
  Christmas gift would sound wrong); the plan suggested borrowing the birthday ones: not done, ask Revallo if wanted.
- Decision (2026-11-28): **recordings up to 90 seconds** (friends and the recipient's thank-you), was 15. Each 90 s voice is ≈ 2.9 MB
  of WAV (≈ 3.9 MB in Redis as base64), so the free 256 MB Upstash fills after roughly 65 long voices: watch it, or move audio to Blob
  / the company storage. The thank-you flow is unchanged (one voice for everyone / per friend / written).
- Postponed (2026-11-28): **email notifications** to friends (recipient opened the gift / sent a thank-you). Planned as a seam
  `lib/email.js` like `lib/asr.js`; Resend needs a domain of our own to send to other people. Until then the rule "No email delivery" holds.
  Update (2026-12-08): one email is built, to a Gmail with no account yet that is invited or sent a gift (`lib/mail.js`, off until
  `GMAIL_USER` + `GMAIL_APP_PASSWORD` or `RESEND_API_KEY` + `MAIL_FROM` are set on Vercel). Gmail for trials; Resend with a domain of
  our own for the public launch. Other emails (opened, thanked) are still not built.
- Not yet tested on real iPhone/Android microphones.
- Decision (2026-12-02, branch claude/hopeful-bohr-7cnr6d): **orange & black look** replaces Soft. Revallo found the Soft look and the bottom nav ugly; references Bloco (Dribbble) and suno.com; direction A picked. Orange & black on every page, an orange glow behind gifts, ink text on orange, no bottom nav, home scrolls (gifts + thank-yous on it), the friend page is one page. Design + plan in `docs/superpowers/`.
- Decision (2026-12-03): the home hero's burst + cake become a **3D gift** (`hero-gift.js`, CSS 3D, no library): black box, orange ribbon, it opens now and then and on a tap, voices come out (visual only). Revallo picked prototype v7 (keeps the first V of light). Also fixed: Safari drew the hero ~1300 px wide (app.css's old aspect-ratio).

- Decision (2026-12-04, branch claude/hopeful-bohr-7cnr6d): **home v3 + site shell**. Revallo approved prototype v3: no phone frame at any width, a glass capsule header on every page, flip cards (gift front, random occasion back), login as a pop-up, Your gifts as cards with the gift itself, a type + spacing scale, no emoji or filler sentences on the home. Page transitions were built, then removed the same day (Revallo: keep them out); pages change directly. Design `docs/superpowers/specs/2026-12-04-home-v3-and-site-shell-design.md`, plan `docs/superpowers/plans/2026-12-04-home-v3-and-site-shell.md`. Tasks 4–9 were built without running the suites (asked): revision/look/e2e need updating for the new home.
- Decision (2026-12-05, asked by Revallo: "don't change page, only what matters"): **Create gift opens the friends' page as "Gift ready"** and the voice is recorded in place; the old "ready" screen on `/new` is gone, and so are the "Only you and … can hear" and "Logged in as" lines. The Pick a gift cards show the gift alone on the front and the occasion on the back, all the same size. Also built the same day: Web Push (off until the VAPID keys are set on Vercel), invites and gifts that wait for a Gmail's first login, Remind in the Invite sheet, Block, and a `/privacy` page (its wording is waiting for the team's review). Not done, by choice: storage (a plan or company-server decision, not code), Save video (its own piece of work), email notifications (need a mail provider).
- Bug review of that release (2026-12-05, 13 findings, all fixed): a double tap on Create gift no longer skips Gift ready; a browser's notifications follow the account that turned them on (`vg-push-for`); a Gmail with no account has its own daily count (100) instead of the 40 friend adds; a typed Gmail shows whole only to the gift's owner; the waiting file keeps pointers only (no key, no PIN) and is cleaned when the gift is deleted or sent elsewhere. Decided not to add: an end date for a waiting invite (the privacy page says it waits for the first login).

## Ideas offered, not started (ask Revallo before building)
- Indonesian UI language (target users are Indonesian).
- A simple admin page showing recordings + ASR text vs corrected text (to show the data value).
- "Save video" export.

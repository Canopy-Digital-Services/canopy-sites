# Epic 66: Texting Cannon

**Status:** Draft, in the MVP (Michael, 2026-12-24). Nothing is built, and nothing has been signed up for or bought at Twilio (2026-12-24).
**Phase:** 10, Keeping a site true (`docs/canopy-sites/ROADMAP.md`, E66)
**Predecessor:** a chat that lasts as long as its draft, whose `openChat` is how a text finds the conversation it carries on (on branch `claude/project-thread-dh1h8z` as of 2026-12-23, not yet on `dev`). For a gallery photo's link, the tab for images (E50)
**Successor:** RCS on the same number, if the photo check in section 5 or owners ask for it (section 2, Out)

> **Before starting, read `CLAUDE.md` and any referenced docs relevant to the work**, plus `.claude/rules/quick-edit.md`, `.claude/rules/site-tools.md`, `.claude/rules/public-api.md`, `.claude/rules/auth.md`, `.claude/rules/prisma.md` ("Schema changes"), `.claude/rules/env.md`, and `.claude/rules/tests.md`. In `docs/canopy-sites/PRD.md`: D8, D9, D38, D47, D63, D64, D69, D70, and section 4.9. In `apps/portal`: `runQuickEdit` and `runTool` in `src/lib/quick-edit/index.ts`, `context` and `sendQuickEdit` in `src/actions/site-editor.ts`, `src/app/site-photos/route.ts`, the handoff in `src/lib/session.ts` with `src/app/auth/handoff/route.ts`, and `src/lib/site-media/slots.ts`. Twilio's own docs for receiving a message, validating a request, and sending one: read them when building, never from memory.

Cannon is the owner-facing name of Quick Edit's character. The research behind this epic (the channels compared, prices, sources) is the Claude Doc "Texting Cannon: research and recommendation" (2026-12-23).

---

## 1. Goal

An owner texts Cannon from their own phone ("we're closed Friday", with or without a photo) and gets back what changed and a link to the preview, where they publish.

What happens today (code read 2026-12-23, `dev` at dabaab5):

- **The text channel is a person.** An owner texts Michael, who makes the change in Quick Edit acting as the client (PRD section 1, Update channels).
- **Quick Edit's core doesn't know about the browser.** `runQuickEdit` takes an account, a person, a message, and photo ids, and returns a reply and the draft it made. `sendQuickEdit` is its one caller and takes the account and the person from the session.
- **A photo reaches a site through `uploadMedia`**, which `/site-photos` wraps for the browser.
- **A person has a name and an email, and no phone number.** A person belongs to one account and an account has one site, so a person names a site.
- **Publish is only on the preview page**, behind sign-in (PRD D47).
- **Quick Edit's replies speak of what a text doesn't have**: the Preview button, and the request card with Send to Michael.
- **The message box can't open with words in it.**

Six jobs:

1. **The number** (4.1). A Twilio account, one local number, and its registration. Michael's, outside this repo.
2. **Connecting a phone** (4.2). A person proves a phone is theirs by texting Cannon a code.
3. **A text in, a reply out** (4.3). One public route runs a Quick Edit turn for the person the number belongs to.
4. **Links that sign in** (4.4). A link Cannon texts opens the portal signed in, once.
5. **Photos** (4.5). A texted photo is used when it is large enough, and the owner is sent to the portal with the original when it isn't.
6. **Docs, help, and the eval** (4.6).

## 2. Scope

### In

- **The number and its registration (4.1)**, and the portal's three Twilio settings.
- **`User.phone` and the Text Cannon card on the Account page (4.2)**.
- **The inbound route, the reply, and the text turn's note to the model (4.3)**.
- **The sign-in pass on texted links (4.4)**.
- **Texted photos and the link for one that is too small (4.5)**, with the message box opening on words it is given.
- **Docs (4.6)**.

### Out

| Not here | Why / where |
|---|---|
| Publishing by a reply ("YES") | Nothing publishes unseen (PRD D47). It is also the one design a faked sender could use. Revisit only if owners stall at the link |
| RCS: Cannon's name and logo on the thread, buttons, full-size photos | Photos that need full size go through a link (4.5), which was RCS's main gain. It is a separate sender with its own approval of four to six weeks or more and fees Twilio doesn't publish (read 2026-12-23). The successor |
| Cannon texting first: "your change is live", a reminder, telling the admin a draft waits | Cannon only answers a text. It keeps the registration a plain one and the consent simple |
| Texts to a site's visitors | Ruled out by Michael (2026-11-17): "SMS is a tough feature" |
| WhatsApp, Apple Messages for Business, unofficial iMessage services, a short code, a toll-free number | Compared in the research doc. None reaches every owner with nothing to install, or each costs more for less |
| A number for each site | One person, one site: the sender's number already says which |
| `form_emails` by text | It changes who gets a form's mail at once, with no preview, so a faked sender could redirect a client's leads (4.3) |
| A PIN with each text, or checking a phone again later | Not worth their weight: section 8 says what a faked or lost phone can do |
| A second number for dev, a queue that survives a restart, dropping a message Twilio delivers twice | Until one of them costs something real |

## 3. Order

1. **4.1 starts first and by itself**, because it waits on other people: the policy pages, then Twilio's and the carriers' review.
2. **4.2, 4.3, and 4.4** together, one release. They can be built and tested against Twilio's request shape before the number is approved.
3. **4.5**, after the tab for images is on `dev` (until then every photo link goes to Quick Edit).

## 4. Requirements

### 4.1 The number

- **Twilio, an ordinary ten-digit local number in a Sacramento area code**, registered as A2P 10DLC under a Low Volume Standard brand with one low-volume mixed campaign. As read on Twilio's pages on 2026-12-23: about $20 once, under $3 a month, and four to five cents for a text in and its reply.
- **Registration needs a public privacy policy and terms** that cover texting: that a mobile number and its consent are never shared with third parties for marketing, what the program sends, that message and data rates may apply, how often, and STOP and HELP. They also have to cover the portal, the chats it stores, and Twilio and Anthropic as processors, which nothing public does today (the only policy is the marketing site's, read 2026-12-23). The pages are the website repo's and their wording is Michael's, who has written a texting policy for Twilio before.
- **The campaign's opt-in is 4.2 as built**: the person starts it, by texting a code from their own phone. The card is behind sign-in, and Twilio's reviewers need evidence anyone can open, so a screenshot of it goes at a public address.
- **The privacy policy as drafted says a chat is deleted three months after its last message** (Michael, 2026-12-23). Nothing deletes one today, so that deletion ships before the pages go public.
- **Twilio's own handling of STOP and HELP stays on.**
- **Three settings on the production portal**, each in `.claude/rules/env.md` when added: the account's id, its auth token, and the number. Without them the route answers 404 and the Account page shows no card.

### 4.2 Connecting a phone

- **`User.phone`**: one number in the form `+15551234567`, unique, null until connected. It lands with this job, its first reader (PRD D21).
- **A Text Cannon card on the Account page** of every person on a Sites account. It shows Cannon's number and a code, and on a phone one link that opens the messaging app with both filled in. The consent wording sits on this card, beside that link.
- **A text whose whole body is a live code connects the sender's number to the code's person**, taking it off anyone who had it, and Cannon answers with the welcome text: what Cannon is (section 7, item 1), what to text, that rates may apply, and STOP and HELP.
- **A code is short, lasts minutes, works once, and only its hash is stored**, like the portal's other one-time tokens. Guesses are limited per sending number.
- **The card shows a connected number with Remove.** Removing a person takes their number with them.
- **A Global Admin has no card and is never connected** (4.4).
- **A text from a number nobody has connected, with no live code, gets one fixed line** (section 7, item 2), at most once a day per number, and no model call.

Why a code and not a number the operator types: a mistyped or out-of-date number would hand a stranger an owner's drafts and their sign-in links. A code proves the phone, needs no data entry, and makes the first text the person's own.

### 4.3 A text in, a reply out

- **One route on the Sites host that Twilio posts to.** It has no session and no origin to check: what it trusts is Twilio's signature on the request, and a request without a valid one changes nothing. It is rate limited per sending number, and its contract goes in `.claude/rules/public-api.md`.
- **The route answers Twilio at once and sends the reply through Twilio's API when the turn finishes**, because a turn can outlast the time Twilio waits.
- **One turn at a time for each person, in the order their texts came.** Two turns at once on one conversation would each overwrite the other's record. People text in bursts where the portal's chat makes them wait.
- **The sender's number gives the person, and the person the account**, as `context` in `src/actions/site-editor.ts` gives them from a session: an account without Sites is refused, and the source is `QUICK_EDIT`.
- **A text carries on the person's open Quick Edit chat, or starts one** (the predecessor's `openChat`). It is the same conversation the portal shows, so an owner can start by text and finish in the portal.
- **Every Quick Edit tool except `form_emails`.**
- **Each text turn opens with a note to the model, in the conversation and not the system prompt**, as a field's scope does today (PRD D37): this came by text, the reply goes back as one, keep it short, there is no Preview button and no card on this side, and a link is added for the owner.
- **Code adds the link, never the model** (`.claude/rules/quick-edit.md`, Where a rule lives): the preview page when the turn changed the draft; Quick Edit when the turn drafted a request for Michael, where the restored chat shows the card; 4.5's link for a photo that is too small.
- **A refusal goes back as the reply, as written**: someone else is editing (PRD D64), too many messages this hour, a message that is too long.
- **Nothing publishes by text.** Who may publish is PRD D63's, on the preview page.
- **Cannon only answers.** The portal sends no text that isn't the answer to one, and none to a message Twilio handled as STOP or HELP.

### 4.4 Links that sign in

- **Every link Cannon texts carries a one-time pass** that signs its person in and lands them on the link's page. It is the handoff `src/lib/session.ts` already has, given a landing path and a life long enough for a preview to build and be tapped (proposed: 15 minutes, where a handoff between hosts lasts two).
- **The pass is used up by a POST its landing page sends by itself.** A messaging app fetches a link to draw its preview, and a pass spent by a GET would be gone before the owner tapped.
- **Only a person's newest link signs in**, which `createSessionHandoff` already does by dropping the earlier ones. An older or expired link lands on the ordinary sign-in, then the page.
- **The session is an ordinary one**, without Keep me signed in.
- **Never for a Global Admin**, who signs in only with a passkey (PRD D69).

What this changes: a connected phone becomes a way to sign in. Section 8 says what that exposes.

### 4.5 Photos

- **A photo attached to a text is fetched from Twilio at once and staged with `uploadMedia`**, up to the number a message takes in the portal. A file the preflight refuses is answered with its reason.
- **A photo under its spot's size** (`src/lib/site-media/slots.ts`): the tool result of a text turn has the model say that texting shrinks photos and that the original can be added from the link. A photo only under the recommended size can still be used on the owner's say-so, as in the portal.
- **Where that link goes** (Michael, 2026-12-23): the tab for images for a gallery photo; Quick Edit for any other, with the message box holding the owner's own words from the text the photo came with. The words travel with the pass, not in the link, so the link stays short.
- **The message box takes its starting words from the page.** The owner attaches the photo and sends.
- **A texted photo that passes the size check is used with nothing said**, until the check in section 5 says otherwise (section 7, item 3).

### 4.6 Docs, help, and the eval

Section 11, each in the commit that causes it. The note in 4.3 and the tool result in 4.5 are guidance, so the Quick Edit Eval Runbook (Nextcloud) is run with text turns added before release.

## 5. Acceptance

- [ ] On a real iPhone and a real Android phone, a person connects from the Account page with one tap and a send, and the welcome text arrives and says what Cannon is
- [ ] "We're closed Friday" brings a reply naming the change and a link that opens the preview signed in. The admin publishes from it; anyone else's page ends as PRD D63 says
- [ ] The same link tapped again, or after its life, lands on sign-in and then the preview. A messaging app's link preview does not use the pass up
- [ ] A request with a wrong signature is refused and changes nothing. A text from a number nobody connected gets the fixed line once and costs no model call
- [ ] No text reaches `form_emails`, asked plainly or by a pasted instruction
- [ ] Two texts sent seconds apart are both answered, in order, in one conversation, and Quick Edit in the portal shows that conversation
- [ ] While someone else is editing, the reply says who
- [ ] A photo texted from each phone on each carrier at hand: its pixels and bytes as received are written in the progress log. One under size is answered with the link, which lands in the right place with the words filled in
- [ ] STOP ends the replies, and START brings them back
- [ ] A Global Admin can't connect a phone and is never sent a pass
- [ ] The eval passes with text turns. `npm run build`, `lint`, `test` pass, and every guard's test fails with the guard removed

## 6. Decisions

### Michael (2026-12-23)

- **Owners text Cannon**: "the absolute killer app for sites updates". It is one more thing in the pile and displaces nothing.
- **The texting policy is his**: "I've worked on a text policy with Twilio before. That's doable."
- **An ordinary number, no short code.**
- **Photos**: "Cannon can let them know SMS is not optimal for photos and give them a magic link to the images tab", and "a headshot or page image should go to the quick editor with a filled-in prompt if possible".
- **Only the account's admin publishes** (decided the same day; PRD D63 carries it once that change is on `dev`). It holds here unchanged.

### Michael (2026-12-24)

- **In the MVP.**

### Agent calls inside scope (2026-12-23)

Each is Michael's to overturn.

1. **A phone is connected by texting a code**, not by the operator typing a number (4.2 says why). Michael was first told he would enter the numbers; this replaces that.
2. **Publish stays on the preview page.**
3. **"Magic link" is read as a link that signs the person in**: once, for minutes, never a Global Admin.
4. **A local number, not toll-free**: an 8xx number reads as a call center, and the owner saves this one as a contact.
5. **`form_emails` is left out of texts.**
6. **No RCS now.**
7. **The filled-in prompt is the owner's own words**, not something the model writes.

## 7. Open

For Michael. Each has a recommendation.

1. **How Cannon says what it is.** Anthropic's usage policy (read 2026-12-23) has an AI agent that talks to outside users say so at the start of a chat or in the product's interface, and a text thread has no interface. The PRD says Quick Edit isn't marketed as an AI chatbot. *Recommendation:* one plain clause in the welcome text and nowhere else: "I'm Cannon, the AI editor for [site name] from Canopy Sites. Text me a change and I'll send a preview. Msg and data rates may apply. Reply STOP to opt out, HELP for help."
2. **The line to a number Cannon doesn't know.** *Recommendation:* "This is Cannon from Canopy Sites. To text changes to your site, connect this phone on your Account page: sites.canopyds.com"
3. **Whether Cannon mentions shrinking with every texted photo.** The size check counts pixels, not how hard the carrier compressed the file, so a photo can pass and still look soft. *Recommendation:* decide from section 5's photo check, and say nothing until then.

## 8. Known facts that save time

- **A faked sender is one-way.** Twilio's signature proves a request came through Twilio, not that the sender's number is real. Someone faking an owner's number can start a draft and spend a few cents of model use, and never sees a reply or a link. The owner finds unpublished changes they didn't make and discards them.
- **An unlocked phone in the wrong hands** can text drafts and, through 4.4, sign in. The same phone's mail app would reset the password today. The answer is the one for a lost login: remove the number.
- **Twilio's quickstart (read 2026-12-24) puts a brand's approval at minutes and a campaign's review at up to five business days.** The brand needs no policy page, so it can be registered first; the campaign needs both pages public.
- **Twilio signs the public URL.** Behind the proxy the portal has to check the signature against its configured Sites address (`SITES_URL`), not the host the request arrived with.
- **A number that isn't registered yet should still receive** (not verified), so the inbound half can be tried before approval. Its replies to US phones are blocked until then.
- **A reply is billed by segment**, and one character outside the basic SMS alphabet (a curly quote, an emoji) shortens every segment of that message. The runbook already has Quick Edit write plain text.
- **An estimate, not a measurement, puts a texted photo near 1600 by 1200 and 100 KB.** Section 5's check replaces it.
- **A hold lasts 90 seconds without a page asking for it** (`HOLD_TTL_MS`), so a texter's hold lapses between texts. Their draft is still theirs (PRD D64).
- **Whether sites-dev can run a Quick Edit turn** was being changed on 2026-12-23 (ROADMAP, "A builder for the dev environment"). Check before planning a trial there.

## 9. Completion report

Not started.

## 10. Progress log

- 2026-12-24: Michael put it in the MVP. The privacy policy, terms, and texting terms are drafted for his review (a Claude Doc, not this repo), with the wording for Twilio's form.
- 2026-12-23: Researched and drafted after Michael's ask. Read: the Quick Edit and tool-layer code on `dev`, the chat-lasts-as-long-as-its-draft branch, Twilio's pricing and RCS pages, the FCC's opt-out rule in force since 2026-11-25, and Anthropic's usage policy. Twilio's help center could not be opened from the cloud, so brand and campaign fees came from Twilio's product page and guides checked against it.

## 11. Docs this makes stale

Each lands with the change that causes it, never in a later pass.

**This repo**

- `docs/canopy-sites/PRD.md`: section 4.9's sentence that nothing is built; section 1's Update channels row; D69 gains the texted link as a way in.
- `docs/canopy-sites/ROADMAP.md`: E66's brief, and its paragraph under "The MVP".
- `.claude/rules/public-api.md`: the inbound route, what it trusts, and its limits.
- `.claude/rules/auth.md`: the pass on a texted link, and that a connected phone signs in.
- `.claude/rules/quick-edit.md`: the text turn's note and the photo result as guidance in the conversation, and `form_emails` left out.
- `.claude/rules/env.md`: the three Twilio settings.
- `.claude/rules/prisma.md`: only what the schema can't show about `User.phone`.
- `apps/portal/content/docs`: a help page for texting Cannon, registered in `meta.ts`, and the Account page's help.
- `docs/VERIFICATION_CHECKLIST.md`: a text, its reply, and its link in the release smoke.

**Nextcloud**

- The Quick Edit Eval Runbook: cases for text turns.
- The Sites Onboarding Runbook: connecting a phone as a step of handing a site to its owner.
- Engineering, Platforms: a page for Twilio (the account, the number, the registration, where the token lives).

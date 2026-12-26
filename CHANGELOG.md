# Changelog

All notable changes to Foldline. Versions follow [SemVer](https://semver.org); while the
version is `0.x`, anything may still change. Each release is an annotated git tag
(`vX.Y.Z`) with `package.json` at the same version.

## v0.11.0 (2026-10-17)

Tidy a whole shelf at once, and take any of it back.

### Added

- Select several books on the library and change them together: move them to a state, add or take
  off a tag (a new name makes a new tag), put them on or take them off a shelf, or delete them (asked
  first).
- Merge a book that is on your shelf twice: the Shelves page lists books that look the same, and every
  book page has "Merge with another book". Editions, reads, progress, copies, tags and shelves all move
  to the book that stays. Two editions of one book can be merged as well.
- Undo: bulk changes and merges can be taken back for a day, from a calm toast.

### Database migrations

`0011_undo_entries.sql` (applied on dev; run it on prod before this deploys).

### Road to v1.0.0

Still to come: the full CSV / Markdown export, the Goodreads + StoryGraph import, and the license
decision.

## v0.12.0 (2026-10-17)

Your library, in the shapes you need.

### Added

- Settings, "Your data" now offers three downloads: everything as JSON, your library as a spreadsheet
  (CSV, one row per book with a column for each of your own fields), and a zip of Markdown notes, one
  per book with your reads and reflections, ready for Obsidian or any notes app.

### Fixed

- The JSON export now includes every row of a large library (it stopped at 1,000 rows per table).
- The export no longer fails while a new table's migration is still pending.

### Database migrations

None.

### Road to v1.0.0

Still to come: the Goodreads + StoryGraph import, and the license decision.

## v0.13.0 (2026-10-17)

Move in from Goodreads or StoryGraph. Phase 4 is complete.

### Added

- A new Import page (from Settings or an empty library) reads a Goodreads or StoryGraph CSV export in
  your browser, shows what is in it, and leaves out books already on your shelf. Books arrive with their
  states, dates, ratings, reviews, shelves as tags (StoryGraph moods if you like), series, translators and
  owned copies. The whole import can be undone for a day.

### Fixed

- Dropdowns in the selection bar and edition merge are 16px, so phones do not zoom in when tapped.

### Database migrations

None new (`0011_undo_entries.sql` from v0.11.0 is needed for undo).

### Road to v1.0.0

Phases 3, 4 and 5 are done. Left before v1.0.0: decide the license (Phase 9) and keep the data model
free of breaking changes for one release.

## v1.0.0 (2026-10-17)

Foldline 1.0: one place for all your reading, and always free to leave with your data.

Everything a reader needs to rely on Foldline as their only reading tracker is here: a private library
for paper, ebooks and audiobooks, progress in any unit, warm finish moments, opt-in goals, personal stats
and a reading rhythm without streaks, tags, shelves and your own fields, copies and loans, bulk edit,
merge and undo, an installable app that works offline, moving in from Goodreads and StoryGraph, and
moving out as JSON, CSV or Markdown.

### Added

- Foldline is now free software under the GNU AGPL-3.0 (or any later version). The public footer and
  Settings link to the source code.

### Database migrations

None. The data model is unchanged since v0.11.0.

### What 1.0 means

From here, features are minor releases and fixes are patches. A major version is reserved for a
breaking change to exported data, the API or tokens. Next up: Phase 6, starting with KOReader sync.

## v1.1.0 (2026-10-17)

A new home address: Foldline moves to `foldline.bustandeen.com`.

### Added

- The public footer says Foldline is a Bustandeen service, with a plain link (no referrer sent).
- The privacy policy now says where Foldline lives and that nothing from bustandeen.com runs on
  Foldline or sets cookies here.

### Changed

- `docs/SETUP.md` section 7 walks through the move, with a smoke test at the end. The old
  `myfoldline.vercel.app` address keeps working and forwards to the new one. An installed app belongs
  to the address it came from: reinstall it from the new one (your library is safe on the server).

### Database migrations

None.

## v1.2.0 (2026-10-17)

Books the catalogues don't know, written down properly.

### Added

- Adding a book by hand now takes the title in English letters (for a Bangla title), several
  translators, the original title and language of a translation, and the edition or printing as the
  book prints it.
- Pages, minutes, the year and the ISBN accept Bangla digits (৩২০, ১৯৯৬). They are kept as 0-9.
- The book page shows the title in English letters under the title and every translator. The book and
  edition sheets edit the new details, and merging two books fills them in.
- The CSV and Markdown exports include the title in English letters, the original title and language,
  and the edition.

### Database migrations

- `0012_bengali_book_details.sql`: two optional columns, `works.title_romanized` and
  `editions.edition_statement`. Run it on dev and prod before using this version.

## v1.3.0 (2026-12-14)

Smarter book search (including Bengali titles), stronger security, and fixes for larger libraries.

### Added

- Bengali-aware search on the library page and command palette: typing in Bangla script, English
  letters or phonetic variants (such as `adarsha` / `adarsh` / `আদর্শ`) finds matching books across
  title, romanised title, original title, subtitle, series, ISBN and tags.
- Parallel catalogue search: `/app/add` now queries Open Library and Google Books together, merges
  and deduplicates results, and sends romanised query variants for Bangla titles.
- Smarter link pasting on `/app/add`: Google Books volume URLs, Open Library work/edition links,
  and title slugs from Goodreads, Rokomari, Amazon and StoryGraph URLs are recognised instead of
  rejected.
- Protected `/api/cron/keepalive` route (`CRON_SECRET`) for external free-tier schedulers to keep
  the Supabase database active.

### Security

- Tightened `safeNextPath` to reject control characters and backslashes, closing an open-redirect
  bypass on `/auth/callback`.
- Added HTTP security headers (`Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`,
  `Referrer-Policy`, `Permissions-Policy`) in `next.config.ts`.
- Guarded the disabled `requestMagicLink` Server Action, verified image magic bytes on cover and
  avatar uploads, preferred `NEXT_PUBLIC_SITE_URL` in production OAuth redirects, handled malformed
  percent-encoding safely, and matched custom Supabase hostnames in the service worker.

### Fixed

- Paginated past Supabase's 1,000-row cap in the library, stats and command palette so large
  libraries (up to 5,000 imported books) never silently truncate.
- Chunked bulk undo deletes to avoid `414 URI Too Long` errors and preserved undo snapshots if a
  replay step fails.
- Counted rereads in personal stats totals, refreshed UI after background ISBN enrichment, and
  kept the typed search text when switching to "Add by hand" or going back.

### Database migrations

- `0013_security_hardening.sql`: size and shape constraints on `profiles`, `works`, `editions` and
  `authors`, plus revoking write grants from `anon` on `profiles`. Applied on dev and prod.

## v1.4.0 (2026-12-15)

Highlights, private year-end letters, in-browser scanning, shareable photocards, and quiet rules.

### Added

- Highlights & notes hub: save quotes, personal notes, bookmarks, locations, tags, and favourites on
  any book page, browse and search them on `/app/highlights` with Bengali-aware phonetic matching
  and filters, and include them in JSON, CSV, and Markdown exports and book merges.
- Private year-end letter (`/app/stats/letter`): a calm, streak-free summary of a reading year
  (books finished, pages, listening time, formats, languages, reflections, and highlights) with
  standalone Markdown export.
- ISBN barcode scan on `/app/add`: native `BarcodeDetector` with on-demand in-browser WASM
  fallback, requesting camera permission only on tap and falling back gracefully to typing.
- Copyright-page OCR on `/app/add`: lazy-loaded in-browser `tesseract.js` (`eng` + `ben` models)
  that extracts ISBN (including Bengali digits), title, authors, publisher, year, edition statement,
  and language straight into the add-by-hand form.
- Client-side shareable photocards: 1080x1350 PNG book cards and quote cards in four warm Foldline
  styles with `Noto Sans Bengali`, Download PNG, and Web Share API.
- Quiet automation rules on `/app/shelves`: user-defined rules (e.g. putting finished or tagged
  books onto a manual shelf or adding tags) evaluated in TypeScript on book and read changes,
  on-demand reconciliation, and `/api/cron/rules`.
- Shelf & add-flow polish: quick progress logging on Reading cards, richer search result cards with
  "On your shelf" badges and one-tap Quick add, Grid / Compact List view toggle, `?series=`
  library filtering, and preferred edition format defaults.

### Database migrations

- `0014_highlights.sql`: `highlights` table and `highlight_kind` enum with RLS and composite
  foreign keys. Applied on dev and prod.
- `0015_automation_rules.sql`: `automation_rules` table with RLS and size bounds. Applied on dev
  and prod.

## v1.4.1 (2026-12-25)

Fixes only: scanning works on the live site, and a hiccup never looks like lost books.

### Fixed

- Scanning a copyright page was blocked on the live site by our own security policy. The OCR files, and
  the barcode reader's, now come from Foldline itself instead of a CDN, so no third party is contacted
  when you scan.
- When your books cannot be read for a moment, you now see a calm page with "Try again" instead of an
  empty shelf or "this book may have been removed". Unknown addresses get their own page too.
- Changing the state of several books at once uses the date where you are, not the UTC date, and an end
  date filled in for you is never earlier than the start.
- The reading rhythm and "Possibly on your shelf twice" now cover libraries with more than 1,000 reads
  or books.

### Security

- Next.js 16.5.3 and Zod 4.6.7, with fixes for published advisories.

### Database migrations

None.

## v1.5.0 (2026-12-25)

Your progress stays yours, and your days land on the right date.

### Added

- When your profile still counts days in UTC and your device is somewhere else, the library offers your
  device's time zone, once. "Keep UTC" is remembered too, and the profile page can change it any time.

### Fixed

- Progress logged offline is tied to the reader who logged it. If someone else signs in on the same
  device first, it waits there for its own reader instead of being turned away and lost.

### Under the hood

- The signed-in browser tests run on every pull request, against a throwaway local Supabase. On a PC they
  no longer run against a hosted project unless asked to (`E2E_SIGNED_IN=1`).
- Dependabot proposes weekly dependency updates.

### Database migrations

None.

## v1.6.0 (2026-12-25)

Rules that act at the right moment, and never overrule you.

### Changed

- "Run rules now" first says how many books it would change and asks. Afterwards it can be undone for a
  day. Each rule looks only at books its own "When" could have happened to.
- The optional nightly rules job (`/api/cron/rules`) is gone: it could put back a book you had moved by
  hand. If something calls that address on a schedule, remove it.

### Fixed

- Quiet rules also act when you change or tag several books at once, start a book again, import books, or
  log progress on a book you had not started. Undoing a bulk change takes back what rules did as well.
- Changing an earlier read of a book no longer sets off rules about the book's state now.

### Database migrations

None.

## v1.7.0 (2026-12-25)

Room for a big library, and all of your photos to take along.

### Added

- "Your photos" in Settings, "Your data": a zip of the cover photos you took and your profile photo, each
  cover named after its book.

### Changed

- The library page loads far less for a big shelf: every book in brief, and only the books on screen in
  full.
- There is now an upper limit on what one account can keep, far above everyday use: for example 10,000
  books, 100,000 progress entries and 1,000 cover photos of your own. Nothing already there is touched.

### Fixed

- "Show more" on the library page reaches the last book. It used to stop at 960.
- Book cards show covers that come from Google Books, instead of a designed one.

### Database migrations

`0016_user_limits.sql`. The app works before and after it runs.

## v1.7.1 (2026-12-25)

### Fixed

- The privacy policy names the right storage region: Tokyo, not Singapore.

### Database migrations

None.

## v1.8.0 (2026-12-25)

Your download is a real backup now: it comes back in.

### Added

- Restore from Foldline, on the Import page: choose the JSON file from "Download my data", see what is in
  it, and bring it back into this account or a new one. Books, reads, progress, ratings, highlights, tags,
  shelves, goals, loans, rules and your own fields all return with their dates. Books already on your shelf
  stay exactly as they are, and the whole restore can be undone for a day.
- Your photos zip can follow as a second step: each cover finds its book again.

### Fixed

- Undoing an import also removes cover photos added to its books since.
- Importing many books by authors with Bangla names no longer risks a request that is too long.
- Downloads are sent in pieces, so a very large library can still be downloaded.

### Database migrations

None.

## v1.9.0 (2026-12-26)

Pages open much sooner.

### Changed

- The app now runs next to its database (Tokyo) instead of on the other side of the world.
- The library and goals pages ask for everything at once instead of one thing after another.
- Going back to a page you just saw is instant. Anything you save still shows right away.
- Your own cover photos and profile photo load once, not again on every page.

### Security

- Signing out or deleting your account also clears the pages your browser kept.

### Database migrations

None.

## v1.10.0 (2026-12-26)

One place for everything, and fewer things in the way.

### Changed

- Your profile is one card. The camera on your photo changes it, and "Edit profile" turns the same card
  into the form and back.
- The menu: "Add book" is a button at the top, your name opens your profile, and on a short screen the
  whole menu scrolls. On a phone the main places sit in a bar at the bottom.
- The library shows books sooner: one "Filters" button instead of a row of boxes, what is on shows as
  chips you can take off, and goals take a single line.
- On a book's page, merging, removing and deleting a read are under "More". Tags save by themselves, and
  editions have the full width.
- Settings are in four groups, with links to jump between them.

### Fixed

- A cover that cannot be loaded gives way to the designed one instead of a broken picture.
- The search shortcut reads "Ctrl K" where there is no Command key.
- A profile that could not be saved keeps everything you typed.

### Database migrations

None.

## v1.10.1 (2026-12-26)

### Fixed

- Covers from Open Library show again. It keeps them on archive.org, which our own security settings
  blocked.

### Database migrations

None.

## v1.11.0 (2026-12-27)

Finding a book, above all a Bengali one, works much better.

### Added

- Bengali titles and authors typed in Bangla script are also looked up the way libraries spell them
  (হুমায়ূন আহমেদ is "Humāẏūna Āhameda" in most catalogues), so many more Bengali books are found.
- Bengali books that a catalogue lists in Latin letters are shown in Bangla script when every word can be
  read for certain. The catalogue's spelling goes into "Title in English letters".
- "Filters" on the Add book page: title, author, publisher, subject, language and years. They also work
  with nothing in the search box. Results can be put in order by best match, newest, oldest or title.

### Changed

- A search result describes one real edition: the one in the language you look for. Before, it could show
  the publisher and ISBN of any edition.
- Results from Google Books have their own group, with credit and a link to each book, as Google asks.

### Database migrations

None.

## v1.12.0 (2026-12-27)

Look around for your next book, not only for one you already know.

### Added

- "Add book" is now "Add / find books", with a Discover tab next to "Add a book": new books, Bengali
  books, ones coming soon, books published in your region, recent Bengali books, and Bengali stories and
  poems. "See all" opens a row in full.
- Your region is guessed from your time zone. Choose another one (West Bengal has its own) and it is
  remembered.
- A details page for every book there: its description, subjects and edition, and its author with a photo,
  a biography and other books, as far as Open Library knows them. Add it as Want to read, Reading or
  Finished and its own page opens, for dates, rating and notes.
- Books already on your shelf say so and open your own page. "Show details" on that page leads to what the
  catalogue says about the book and its author.
- "Discover books" in the search and actions palette.

### Database migrations

None.

## v0.10.0 (2026-10-15)

A calm reading rhythm, and your library arranged your way.

### Added

- Reading rhythm on the stats page: a calendar of the days you read or logged something, year by
  year. No streak counter and no "broken" state; quiet days are simply quiet.
- Tags on books, your own shelves, and smart shelves that save a library view and keep themselves up
  to date. A new Shelves page lists shelves, tags and books out on loan. The library filters by tag,
  shelf and your own status.
- Your own statuses inside the usual states (for example "Up next" inside Want to read), a choice of
  rating scale (half stars, whole stars, out of 10, or no ratings), and your own fields on every book.
- Copies and loans: note the copies you have, where they live, who you lent one to or borrowed it from.
- The stats page shows the tags on books you finished.

### Database migrations

Applied on dev and prod: `0008_tags_and_shelves.sql`, `0009_statuses_and_fields.sql`,
`0010_copies_and_loans.sql`.

### Road to v1.0.0

Phase 3 is done, and so are the first three Phase 4 items. Still to come before v1.0.0: bulk edit,
merge and undo, the full CSV / Markdown export, the Goodreads + StoryGraph import (the rest of
Phase 4), and the license decision (see `docs/ROADMAP.md`).

## v0.9.1 (2026-10-15)

Checked on the smallest current iPhone screen (iPhone SE, 375 x 667).

### Fixed

- The time zone picker on your profile was squashed to a thin strip on phones.
- Small cover thumbnails (the editions list) now scale their title and author instead of overlapping.
- The installed iPhone app no longer draws under the status bar.

### Changed

- A little more room for content on phones (narrower side margins in the app).
- Larger tap areas for the Privacy and Terms links in the footer.
- A new end-to-end check keeps every app page, sheet and menu inside an iPhone SE screen, with no form
  field small enough to make iOS zoom in.

### Database migrations

None.

## v0.9.0 (2026-10-15)

Foldline as an app, with or without a connection.

### Added

- Install Foldline on your phone or computer: it opens in its own window from the home screen or
  dock. Settings has a "Use Foldline as an app" card with the steps for your browser.
- Works offline: pages you opened recently stay readable, and anything else shows a calm offline
  page instead of an error.
- Log progress without a connection. It is kept on your device and added by itself once you are back
  online (in the background on Chrome and Android), never twice. A small note tells you what is waiting.
- Share a book from another app (a shop page, Open Library, a message with an ISBN) straight into
  Foldline: Add book opens with it already in the search box.

### Changed

- Signing out clears what this device kept for you (cached pages and anything waiting to be sent),
  so the next person on a shared device sees nothing.

### Database migrations

None.

### Road to v1.0.0

Phase 5 is done. Still to come before v1.0.0: the reading rhythm view (Phase 3), the management
phase with imports and the full export (Phase 4), and the license decision (see `docs/ROADMAP.md`).

## v0.8.0 (2026-10-15)

Goals, only if you want them.

### Added

- Opt-in reading goals: books finished or pages read over a year, a month or dates you pick. Set as many
  as you like, or none at all. Progress is shown plainly, never as "behind".
- Pages goals count the pages you log in that time, and finishing a book counts the rest of it.
- A warm moment, once, when you reach a goal. Fold a goal away or remove it any time.
- A small card with your current goals on the library page, and Goals in the sidebar and search palette.

### Database migrations

- `0007_reading_goals.sql`: the `reading_goals` table (private to each reader).

## v0.7.0 (2026-10-03)

A quiet page about your own reading.

### Added

- Stats: how many books are on your shelf and in each state, books finished per year and over the last
  twelve months, pages and listening time, formats and languages, a typical time to finish, your rating
  average and the authors you finished most. Only you can see it, and it never scores you.
- Hide your stats whenever you like. While hidden nothing is calculated and the link disappears.
- Stats in the sidebar and in the search palette.

### Database migrations

None.

## v0.6.0 (2026-10-03)

Calmer covers, a search box that behaves, and a note for where a book came from.

### Added

- Ten designed, softly coloured covers for books with no photo or catalogue cover. One is picked
  at random when you add a book; shuffle or choose another while adding, or later in the edition
  sheet. Your own photo always comes first.
- "Where I got it" on every edition: a shop link or an address, only visible to you.
- A new favicon and home-screen icon drawn from the fold mark.
- Typing an ISBN no catalogue knows now carries the number into "Add it by hand".

### Changed

- The reading-state label sits under the title on shelf cards instead of covering the cover.
- Covers use calm, low-saturation colours instead of bright gradients.

### Fixed

- Typing in the library search could delete the letters just typed.

### Database migrations

- `0006_cover_design_and_source.sql`: two optional columns on `editions` (`cover_design`, `bought_from`).
  Run it before using this version.

## v0.5.0 (2026-10-03)

A warm moment for finishing, a gentle one for putting a book down.

### Added

- Finishing a book opens a short, animated moment with an optional rating and a few words for
  future you. Setting a book down opens a quiet one with an optional note. Both are skippable,
  and nothing is saved unless you ask.

### Fixed

- A reflection saved elsewhere now shows up in the read editor without a reload.

### Database migrations

None.

## v0.4.0 (2026-10-01)

Reach anything from the keyboard.

### Added

- Command palette: press ⌘K (Ctrl+K elsewhere) or tap Search to find a book, add one, jump to
  a page, or log progress without leaving where you are. Works with Bangla titles.

### Database migrations

None.

## v0.3.0 (2026-10-01)

Find your books: search, filter and sort the shelf.

### Added

- Search the library by title or author (Bangla too).
- Filter by reading state (with counts) and by format; sort by recently added, title,
  author, recently finished or rating. The view lives in the page address, so back and
  bookmarks work.
- "Show more books" after the first 60, and a kind message when nothing matches.

### Database migrations

None.

## v0.2.0 (2026-10-01)

Every book now has its own page: fix its details, keep several editions, track each read
and log progress in whatever unit the book speaks.

### Added

- Book page (`/app/books/<id>`), opened from the shelf: cover, authors, series, details,
  description and editions.
- Edit a book's and an edition's details by hand; edited fields are locked against the
  catalogues and can be unlocked again. Refresh an edition from the catalogues by ISBN.
- Editions: add another (format, ISBN, pages or minutes), edit, remove, and give each its
  own cover photo.
- Reads: want to read, reading, resting, finished or didn't finish, with dates; a rating
  in half stars; a few words for future you; read a book again and keep earlier reads.
- Progress in pages, percent, location, minutes or chapter, with a calm history.
- Remove a book with all its reads, progress and cover photos.

### Fixed

- Reads created at the same moment (such as the dev sample library) now agree on which
  one is current, on the shelf and on the book page.

### Database migrations

None.

## v0.1.0 (2026-10-01)

The first usable build: sign in, set up a private profile, add books in English or Bangla
and see them on your shelf. Not yet deployed (Vercel and the prod project come next).

### Added

- Google sign-in, protected `/app`, and a welcoming login page; open sign-up.
- Public landing page with an animated book, features, how it works and FAQ; privacy
  policy and terms in plain language; SEO basics (metadata, Open Graph image, sitemap,
  robots, JSON-LD, `llms.txt`).
- Motion system that honours `prefers-reduced-motion`; dark, warm theme.
- Settings: download all your data as JSON, and delete your account (with its photos and
  covers).
- Rate limits for sign-in, export, deletion, profile changes, book lookups and adding books.
- Core library schema (works, authors, editions, reads, progress) with row-level security
  and same-owner references.
- Book lookup from Open Library and Google Books, cached, with field locks so your own
  edits are never overwritten.
- Private profile page: Google photo or your own, name, bio, timezone, favourite formats
  and genres.
- Add a book: search by title or author, paste an ISBN or a link, or add it by hand (with
  your own cover photo); choose where it goes on your shelf.
- A simple shelf on `/app` with covers (or generated warm covers), state and progress.
- Dev-only sample library script for test accounts.

### Database migrations

Run in order in the Supabase SQL Editor (see `docs/MIGRATIONS.md`):
`0001_create_profiles`, `0002_create_rate_limits`, `0003_create_library`,
`0004_profile_details`, `0005_book_covers`.

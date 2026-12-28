# HallFlix

A self-hosted media service with its own server, web app and design Studio. It runs in Docker and does not need Jellyfin.

- **Fast playback:** files play as-is when the device can handle them; otherwise they are repackaged or converted on the fly.
- **Pre-rolls:** rules and schedules decide which clips play before which titles, the same on every device: seasonal presets, a cinema line-up,
  clips matched by genre, a shuffle where every clip gets a turn, a once-per-hour limit, a test tool, a health check and backups.
- **The Studio** (`/studio`): themes with live preview, a background and logo per library, seasons that switch on by date,
  pre-roll rules, profiles and plugins, plus:
  - **Artwork:** posters, backdrops, logos and thumbs for every title from an upload, a web link, the NAS or TMDb; drag, drop or paste;
    fill missing art in bulk; library tile pictures; a screensaver gallery.
  - **Metadata:** find titles across every library and edit many at once, with a preview, locks that survive rescans, a genre/tag/studio
    manager, CSV export and import, and undo.
  - **Parental controls:** rule sets that hide titles from chosen profiles by tag, genre or rating, enforced by the server in every app.
  - **Access hours:** block chosen profiles from HallFlix at set times on set days (overnight too), in every app. Playback stops when the time comes, and admins are never blocked.
- **Movies and shows:** each library opens on **For you** (a spotlight, Continue watching, new, a Top 10, unwatched picks, under 100
  minutes, decades and genres) or **Browse all** (watched / unwatched / in progress, decade, age rating, A–Z jump, sorts by date, rating and
  length, and three card sizes). Title pages show 4K/HDR/5.1/CC badges, time left on the Play button, the cast, and tabs for Episodes (season
  pills, Up next, air dates, mark a season watched), More like this and Details (release, studio, languages, picture and sound, links out).
  - **Ratings:** IMDb, Rotten Tomatoes and its Popcornmeter, Metacritic, Letterboxd, Trakt and TMDb on each title, and a badge on cards. TMDb is
    built in; OMDb and MDBList take a free key; any JSON ratings API can be added in **Studio → Ratings**, and plugins can add services.
  - **Subtitles:** "Find subtitles online" in the player searches OpenSubtitles, SubDL, your own JSON services and plugin services, ranked by your
    languages and how well each fits the exact file; HallFlix can also fetch them by itself. Subtitle size, look (outline, dark box, yellow) and
    timing can be changed while watching, and the language you pick is remembered.
- **Music:** a Listen now page (quick tiles, jump back in, new albums, your top songs, genre mixes, artists, rediscover), song,
  artist and genre radio, Liked songs, a queue you can reorder (play next, add to queue, drag to move), volume and a sleep timer.
  Now Playing takes its colours from the album art and has time-synced lyrics that sweep across each line (word by word with
  enhanced LRC), full-screen lyrics, timing adjustment, and "Not right?" to search for or paste other lyrics.
  - **Lyrics services:** files on the NAS first, then LRCLIB (built in), any JSON lyrics API added in **Studio → Lyrics**, and
    services from plugins, in the order you set. What they find is kept, and can be saved beside the songs as .lrc files.
- **Books and comics:** an EPUB and PDF reader, and a comics section built like the big comic apps:
  - **Comic reader:** one page, two-page spreads (cover alone, double-page art on its own, spine shadow), a vertical scroll for webtoons (picked
    automatically for tall pages), and panel by panel; manga order; zoom (double-tap, pinch, + and −); a thumbnail strip and page grid; jump back;
    time left; brightness, background and night warmth; settings kept per series; previous and next issue.
  - **Fast CBR/CB7:** the archive type comes from the file itself (many "CBR" files are zips), RAR and 7z are unpacked once into a page cache in the
    background so page turns are instant, `unrar` and 7-Zip back up libarchive, and pages are sent at the size each screen needs.
  - **Comics library:** Continue reading and Up next, new issues, a row per publisher, unread badges and stacked series covers, and filters by
    read status, publisher and genre. Series pages show how far you've got, issues as covers or a list, and "mark read up to here".
- **Profiles:** pictures from an upload (drag, paste or the phone camera), ready-made characters or your library's artwork, framed with a cropper;
  everyone can edit their own name, colour, picture and password; admins see when each profile was last active and on how many devices, and can sign
  a profile out everywhere or clear its history.
- **Ways to browse:** a mood dial, Surprise Me, a timeline by decade, hand-made collections, voice search and a year in review.
- **Light, depth and sound** (Studio → Look and feel):
  - **Glow styles:** natural (soft light that falls off and is cast downward, coloured by each poster's artwork), the original sharp neon, or ambient
    (light only spills underneath); a crisp or travelling "aurora" outline for the title in focus; a slow aurora or film light leak behind the app;
    and a light that follows the pointer.
  - **3D library tiles:** like Apple TV's layered icons, the picture, covers and name move at different depths as a tile turns toward the pointer (or
    sways while it has the remote's focus), with a sliding sheen, a thick edge, and a tile video per library that plays while the tile is in focus.
  - **Sounds:** six packs (soft, arcade, cinema, glass, sci-fi, or only your own); every sound (moving, choosing, opening, going back, signing in,
    messages and the ident) can be tested, replaced with an upload, given its own volume or switched off.
  - **Sign-in music:** songs uploaded or picked from the music library play on the sign-in page, fade in, shuffle if you like, show their name on a
    small pause button, and fade out as someone signs in.
- **Character select sign-in** (Studio → Sign-in and title screen → Style): profiles are picked like fighters in a fighting game: a title bar,
  the chosen profile's full-length art, a gold-framed close-up with a name plate, a honeycomb of tiles and Back / Confirm. Each profile gets its own
  full-length art, close-up, tile picture, name and neon colour (each picture sized and framed with sliders), and the emblem, bars and frame can be
  swapped for your own graphics. Works with a mouse, touch, keyboard and TV remotes, and the PIN is asked for on the same screen.
  Switching between profiles glitches (colour split and torn slices), slides, or cuts, as chosen.
- **Title screen** (Studio → Sign-in and title screen → Title screen): a video game-style opening screen before sign-in, with your own
  background picture or looping video, the logo or title art, and a blinking START button (click, tap or any remote button). START flashes the
  screen, plays an optional cinematic video (skippable), then fades into the sign-in page. The sign-in music plays from the title screen through
  the video and the sign-in page without restarting.
  The Studio preview has a **Title screen** page: drag the logo, START and an optional extra line of words (tagline, copyright, version) into
  place, or set them with across/down and size sliders.
- **Tile backgrounds:** each library's Home tile can have its own picture or video, separate from the library page's background, or always
  show the library's newest artwork; you choose which part of the picture shows.
- **Home page sizes** (Studio → Look and feel → Home page): library tile width and height, the brightness of the tile pictures (each library can
  set its own), and the size of the film's logo on the banner.
- **Several idents:** upload as many as you like; they play shuffled (never the same one twice in a row) or in turn, optionally mixed with the
  built-in animation.
- **Library logos** (Studio → Look and feel): drag each library's logo (or name) to its own spot on a miniature of its Home tile, all tiles
  in one place under **Logo on each tile**, or use a 3×3 position grid and nudge sliders, resize it, hide the title count, and set the logo's height and place at the top of the library's own page (left, centre, right,
  the name instead, or hidden, nudged anywhere); for all libraries or one at a time.
- **Fire TV and Android TV:** a 10-foot layout in the style of Plex, Jellyfin and Emby: a left sidebar that opens with labels, rows that remember
  your place, focus that stays on screen and comes back where you were, Back that closes, goes back, then offers to exit, Play/Pause that pauses or resumes what is playing (the centre button starts things), ☰ for the music while a song is on
  to play it, ⏪ ⏩ to jump along a row, and the heavy effects off so a Fire TV Stick stays smooth.
- **Banner clips from the films themselves:** the spotlight plays short clips cut from each title's own file, from a random moment in its
  opening minutes (no YouTube needed), with a speaker button; the banner shuffles to a new mix each visit (or hour, or day), and shows only
  your picked titles when you pick some.
- **After signing in** (Studio → Sign-in and title screen): the loading screen's picture (your HallFlix logo by default), size, motion and
  background, and a welcome ident video after signing in or each time HallFlix opens, skippable with any key or tap.
  **Profile intros** give each profile its own video there, in place of the shared one, on the website, Fire TV and phones.
  A name and tagline of your choice (“MEGAN HAS ENTERED!”) flash across its last three seconds, drawn over the video so they can be changed any time
  (`web/js/entrance.js`, `web/entrance.css`; `EntranceView.kt` in the Android app).
- **Top rated numbers:** outline, solid, glowing, a small badge on the poster, or hidden; behind the poster or beside it; size, font, colour
  and strength. The Top rated row leaves out the scroll bar unless asked.
- **Tidy rows** (Studio → Look and feel → Rows): limit how many titles each row shows (the last tile becomes “See all”), how many rows show
  before “Show more rows”, add a scroll bar under each row, or hold the rows in their own scrolling panel so the background stays in view. It applies
  to Home and every library, and each library can set its own.
- **Cinema touches:** a logo ident before the feature, scrub previews, skip intro, ambient glow and watch parties.
- **Plugins:** add themes, styles and features from a zip. See [docs/PLUGINS.md](docs/PLUGINS.md).

Install on a UGREEN NAS: [docker/INSTALL.md](docker/INSTALL.md).

## Studio map

The Studio's menu is grouped by job, and related pages share one entry that opens to list them. Press <kbd>/</kbd> (or Ctrl+K) anywhere in the Studio to search every setting by name:
the result opens the right page and tab and points at the setting. Blur, shade, fine position nudges and custom CSS are tucked
away until **Show advanced settings** (bottom of the menu) is on; each card says how many it is hiding.

| Group | Page | What it's for | Code |
| --- | --- | --- | --- |
| | **Dashboard** | What needs a look (scan problems, titles without details or posters, pre-roll gaps, disk space, a newer build, apps behind, a season coming up), each with a button to where it's fixed; library counts; shortcuts | `pages.overview` in `web/studio/studio.js`, `server/src/attention.js` |
| | **Pictures and videos** | Every picture and video spot in one place (site, title and sign-in, each character, each library), plus everything uploaded before; several uploads at once | `web/studio/pictures.js`, `server/src/uploads.js` |
| | **Get the apps** | Fire TV, Android, iPhone (Home Screen steps) and Roku buttons and where they show, mobile data quality, home address | `pages.apps`, `web/js/getapps.js` |
| Library | **Libraries** | Folders, scans, refreshing details, removed titles | `pages.libraries` |
| | **Metadata** | Find titles and change many at once; pre-roll tag column and filter; spreadsheet import/export; undo | `metadata` in `web/studio/tools.js` |
| | **Artwork** | Posters, backdrops, logos, thumbs, library tiles, screensaver | `artwork` in `tools.js` |
| | **Collections** | Franchises, marathons and director sets | `pages.collections` |
| | **Pre-rolls** | Clips, tags, rules and schedules, coverage, test, activity, backup | `prerolls` in `tools.js`, `server/src/prerolls.js` |
| | **Idents** | Shortcut to Look and feel › Ident before a feature | |
| | **Subtitles** | Subtitle services and languages | `pages.subtitles` |
| | **Ratings** / **Lyrics** | Online services | `pages.ratings`, `pages.lyrics` |
| Design | **Look and feel** | The whole app's look (and per phone/TV), with a tab per library | `pages.look` |
| | **Seasons and holidays** | The year at a glance (looks and dated pre-roll rules), each season's look, backgrounds, sign-in music and the pre-rolls in its dates | `pages.seasons` |
| | **Sign-in and title screen** | One page for the style, title screen, character select, background, music and what plays after signing in (the classic style's settings are in Look and feel) | `pages.signin` |
| | **HallFlix Modes** | Whole-site modes, one pill each with its own on/off switch. **Arcade**: Stage Select looks (list, world map, full-screen stage, thumbnail grid, diagonal slices, ring carousel, hexagon mosaic, comic panels, 16-bit pixel), fighter-profile title pages, VS screen, round intro, health-bar HUD, combo counter, pause screen, K.O./Perfect/Season clear, CONTINUE? countdown, character-select search, player card and unlocks, new-challenger alert, Training mode, collection ladders, attract mode, announcer, hit sounds and shake | `pages.modes`, `web/js/fight.js`, `web/js/stages.js`, `server/src/arcade.js` |
| | **Home screen** | Sections on Home, spotlight, announcement | `pages.home` |
| | **Theme gallery** / **Fire TV app** | Ready-made looks; the native Fire TV screens | `gallery.js`, `tvapp.js` |
| People | **Profiles** / **Parental controls** / **Devices** | Who watches, what they can see and when, where they're signed in | `pages.profiles`, `guard` in `tools.js`, `system.js` |
| System | **Health and scans** / **Settings** / **Plugins** | Disks, addresses, skipped files; TMDb key; add-ons | `system.js`, `pages.settings`, `pages.plugins` |

**HallFlix designs** (Studio › Look and feel › Whole app) switch on HallFlix’s own look a piece at a time, each off until
switched on: the Lobby’s doors (Next Up, New on HallFlix and genre rooms, `#/room/<key>`), the phone tab bar, the marquee
banner, Halls (each library’s tab picks marquee, CRT or cel), the ticket-stub title page, one HallFlix score, the cast
roster, VHS seasons, titles under posters and the framed previews. Code: `web/js/palace.js`, the `dz-*` and `hall-*`
classes at the end of `web/app.css`, and `/api/rooms` and `/api/room` in `server/src/catalog.js`.

Addresses can name a tab or a filter, so links from the dashboard land on the right view: `#look/signin`, `#look/lib-3`,
`#prerolls/coverage`, `#artwork/missing=poster`, `#metadata/missing=tmdb`, `#metadata/preroll=none`.

The menu, search, the Basic/Advanced switch, the "Jump to" bar on long pages and the unsaved-changes guard (a warning before
leaving a page with changes that aren't saved, and the same Save / Revert bar on every page that saves with a button) live in
`web/studio/organize.js`. A new page needs an entry in its `NAV` list and a `pages.<id>` function; search finds its settings by
itself. To tuck a new fine-tuning setting under Advanced, match its `data-path` in `ADVANCED` there.

## Layout

| Folder | What it is |
| --- | --- |
| `server/` | Node.js server and video converter, with tests |
| `web/` | The web app and the Studio |
| `docker/` | Compose file and install guide |
| `plugins-examples/` | A sample plugin |

## Developing

```
cd server && npm install
DATABASE_URL=postgres://user@localhost/hallflix_test npm test    # needs Postgres, ffmpeg, poppler-utils and bsdtar (libarchive-tools)
DATABASE_URL=postgres://user@localhost/hallflix_dev node test/dev.js  # a sample HallFlix on http://127.0.0.1:8790 (Jus / reel-2026)
```

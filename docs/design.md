# Interface identity

The interface follows the language of the Yandex Music rebranding case that the
listener pointed at (the «Типографика в айдентике» work on the Sreda festival
site), and the structure of the player screen in their reference screenshot.
It is a reference, not a clone: the accent stays azure, the layout is ours, and
nothing from the original product is copied.

## What was taken from the identity

- **A flash instead of a note.** The mark is a twelve-ray spark
  (`SparkMark` in `apps/web/src/App.tsx`). It replaces the equalizer glyph in the
  sidebar, it is the eyebrow glyph above «Моя волна», and it is the huge, slowly
  turning shape behind the wave hero.
- **Solarity.** One bright element in the centre, everything else arranged
  around it: the wave page is a centred composition (title → actions → presets →
  two shortcut cards), not a left-aligned block.
- **Poster typography.** `Unbounded` (poster grotesque, Cyrillic) carries the
  display layer — the wave title, section headings, card titles, the now-playing
  title. `Golos Text`, the open Cyrillic grotesque of the same family lineage,
  carries the UI. `IBM Plex Mono` keeps the letterspaced uppercase captions.
- **An accent-derived palette.** Every step is mixed from `--accent` with
  `color-mix` (`--accent-100 … --accent-900`), so the whole interface would
  follow a different accent without a second hard-coded blue.

## Wave screen

- Centred hero: spark, «Моя волна», one line of what the wave is currently made
  of (mode · activity · mood · years), then «Слушать» and «Настроить».
- Two preset pills («Для вас», «Тренды») filled with live covers and artist
  names.
- Two shortcut cards: «Мне нравится» with the real like count, «История».
- «Дальше в волне» — one always-mounted list with fixed 54 px rows, so arriving
  results never move the page.
- Right drawer «Настроить Мою волну» with four sections, each backed by real
  state:
  | Section | State | Effect |
  | --- | --- | --- |
  | Под занятие | `waveActivity` | soft bonus for the activity's moods (`preferredMoods` in the recommender) |
  | По характеру | `waveMode` | the five mode tunings (taste / discover / familiar / for-you / radio) |
  | По настроению | `mood` | the hard mood filter, same value as the pill row |
  | По годам | `waveYears` | catalogue filter on the release year |
- Nothing in the drawer is decorative: if a control has no effect on the
  selection, it is not there. «По языку» from the reference screenshot was left
  out because the catalogue carries no language field.

## Shape language

- Pill buttons, 26 px card radius, flat translucent surfaces instead of
  gradients and borders on every box.
- The player is a floating rounded slab above the content instead of a
  full-width strip; on mobile it floats above the tab bar.
- Motion stays slow: 300 / 560 ms tokens, a 96 s spark rotation, no pulsing.

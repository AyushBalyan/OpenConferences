# Design system

The visual system of `apps/web-v2`. This is one of the two documents Phase 3 has to agree; the other is `INFORMATION_ARCHITECTURE.md`.

Sections are added as each Phase 3 card is agreed:

1. Design tokens (this section, card P3-2)
2. Core components (card P3-3)

## 1. Design tokens

Agreed with the owner on 2026-11-30 (card P3-2). The sheet as approved is on the "Design system" page of the Redesign Directions canvas.

A token is a name for a colour, a size or a corner. Screens use the names, never the values. That is what lets one layout appear in two visual styles and six themes (decision D9).

### Where they live

| What                       | Where                                                                                                          |
| -------------------------- | -------------------------------------------------------------------------------------------------------------- |
| The values                 | `apps/web-v2/src/design/themes.ts`. This is the only place a value is written                                  |
| The stylesheet             | `tokenCss()` in the same file turns them into CSS custom properties. The root layout writes it into every page |
| Choosing a style and theme | The attributes `data-style` and `data-theme` on the root element                                               |
| A brand colour             | `fitBrandColour()` in `apps/web-v2/src/design/brand.ts`                                                        |
| The checks                 | `apps/web-v2/src/design/themes.test.ts`                                                                        |

In CSS a role is written in lower case with hyphens: `ink2` is `var(--ink-2)`, `sectionReviews` is `var(--section-reviews)`.

### Styles and themes

| Style         | Themes                         | Starts on |
| ------------- | ------------------------------ | --------- |
| Colour blocks | Classic, Lighter, Pastel, Dark | Classic   |
| Ink and line  | Paper, Slate                   | Paper     |

A new conference starts on Colour blocks, Classic.

### Colour roles

Every role has a value in each of the six themes. The values are in `themes.ts`; this table says what each role is for.

| Role                                          | Used for                                                                                |
| --------------------------------------------- | --------------------------------------------------------------------------------------- |
| **Surfaces and text**                         |                                                                                         |
| Page                                          | The background behind everything                                                        |
| Surface                                       | Cards, panels, modals, fields                                                           |
| Ink                                           | Main text                                                                               |
| Ink 2                                         | Supporting text                                                                         |
| Ink 3                                         | Hints and small labels                                                                  |
| Line                                          | Dividers and field borders                                                              |
| **Accent**                                    |                                                                                         |
| Accent, On accent                             | The overview header and the selected menu item. The one colour an organiser can replace |
| **Actions and attention**                     |                                                                                         |
| Action, On action                             | Main buttons and selected chips                                                         |
| Action text                                   | Links and quiet buttons                                                                 |
| Action tint                                   | Table headers, panel headers, selected rows                                             |
| Attention, On attention                       | The one thing to look at: counts and the current queue                                  |
| Attention soft                                | Notes that ask for a decision                                                           |
| **Status**                                    |                                                                                         |
| Good text, Good tint                          | Submitted, paid, accepted                                                               |
| Late text, Late tint                          | Overdue, declined, needs action                                                         |
| Danger, On danger                             | Buttons that remove or refuse                                                           |
| Danger text, Danger tint                      | Error messages                                                                          |
| **Section colours**                           |                                                                                         |
| Submissions, Reviews, Decisions, Registration | The small square beside each menu item. Decoration only, never text                     |

Three notes on the status colours:

- **Late** reuses the Decisions orange and **Good** reuses the Registration green in Colour blocks.
- **In Ink and line, status is not carried by colour.** Good and Late use the ink colour on a pale tint, so the wording and an icon carry the meaning.
- **In Paper and Slate the accent is already red.** Danger is a darker or lighter red there and always comes with its wording.

### Readable text

Every pair where text of one role sits on another must reach a contrast of 4.5 to 1 in every theme. The pairs are listed in `TEXT_ON_BACKGROUND` in `themes.ts`, and the test checks all of them in all six themes. A new role that carries text, or a changed value, must pass the same test.

### Brand colour

An organiser may give their own colour. It replaces Accent and nothing else.

- The product picks white or the theme's dark ink for the text on it, whichever reads better.
- If neither is readable, the colour is darkened or lightened a little at a time until one is. The screen says so when this happens.
- Section and status colours never change with the brand colour, so "overdue" always looks like overdue.

### Type

|               | Colour blocks     | Ink and line  |
| ------------- | ----------------- | ------------- |
| Body          | Plus Jakarta Sans | Inter         |
| Headings      | Plus Jakarta Sans | Space Grotesk |
| Strong weight | 800               | 700           |
| Medium weight | 600               | 500           |

Sizes are 12, 13, 14, 15, 18, 22 and 30 pixels, written in `rem` so they follow the reader's own text size. Nothing is smaller than 12.

The fonts themselves are loaded with the components (card P3-3). Until then the product falls back to the system font.

### Corners

|        | Colour blocks | Ink and line            |
| ------ | ------------- | ----------------------- |
| Card   | 22            | 6, with a line round it |
| Button | Pill          | 6                       |
| Field  | 12            | 4                       |
| Chip   | Pill          | 3                       |

### Spacing and size

- One scale for every gap and padding: 4, 8, 12, 16, 20, 24, 32 and 48 pixels (`--space-1` to `--space-8`).
- Anything that can be pressed is at least 44 pixels tall (`--min-target`).
- Both are the same in the two styles.

### Rules

- No colour value, font name or corner size is written outside `apps/web-v2/src/design`. A lint rule for this arrives with the components.
- A theme is added by adding one entry to `THEMES`. It must give every role a value and pass the contrast test.

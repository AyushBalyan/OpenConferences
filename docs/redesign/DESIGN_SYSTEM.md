# Design system

The visual system of `apps/web-v2`. This is one of the two documents Phase 3 has to agree; the other is `INFORMATION_ARCHITECTURE.md`.

Sections are added as each Phase 3 card is agreed:

1. Design tokens (this section, card P3-2)
2. Core components (section 2, card P3-3)

## 1. Design tokens

Agreed with the owner on 2026-11-30 (card P3-2). The sheet as approved is on the "Design system" page of the Redesign Directions canvas.

A token is a name for a colour, a size or a corner. Screens use the names, never the values. That is what lets one layout appear in three visual styles and nine themes (decision D9).

### Where they live

| What                         | Where                                                                                                                                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The values                   | `apps/web-v2/src/design/themes.ts`. This is the only place a value is written                                                                                                                                 |
| The stylesheet               | `tokenCss()` in the same file turns them into CSS custom properties. The root layout writes it into every page                                                                                                |
| Choosing a style and theme   | The attributes `data-style` and `data-theme`. The app frame sets them from the conference's `appearance`, which the API returns with every conference                                                         |
| What a conference has chosen | Two conference settings, `appearance.theme` and `appearance.brandColour`. The themes the server accepts are in `packages/schemas/src/appearance.ts`; a test keeps that list equal to the themes the app draws |
| A brand colour               | `fitBrandColour()` in `apps/web-v2/src/design/brand.ts`                                                                                                                                                       |
| The checks                   | `apps/web-v2/src/design/themes.test.ts`                                                                                                                                                                       |

In CSS a role is written in lower case with hyphens: `ink2` is `var(--ink-2)`, `sectionReviews` is `var(--section-reviews)`.

### Styles and themes

| Style         | Themes                         | Starts on |
| ------------- | ------------------------------ | --------- |
| Colour blocks | Classic, Lighter, Pastel, Dark | Classic   |
| Ink and line  | Paper, Slate, Forest           | Paper     |
| Soft          | Sage, Sage night               | Sage      |

A new conference starts on Soft, Sage. Sage night is the dark mode.

### Colour roles

Every role has a value in each of the nine themes. The values are in `themes.ts`; this table says what each role is for.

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
- **Forest is the one Ink and line theme with colour in its actions.** Main buttons and links are forest green, the accent a darker green, and attention is bronze.

### Readable text

Every pair where text of one role sits on another must reach a contrast of 4.5 to 1 in every theme. The pairs are listed in `TEXT_ON_BACKGROUND` in `themes.ts`, and the test checks all of them in all nine themes. A new role that carries text, or a changed value, must pass the same test.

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

The fonts are bundled with the app (the `@fontsource-variable` packages), so no page waits on another site for them.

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
- Both are the same in every style.

### Rules

- No colour value, font name or corner size is written outside `apps/web-v2/src/design`. The test `apps/web-v2/src/design/no-raw-values.test.ts` fails if one is.
- A theme is added by adding one entry to `THEMES`. It must give every role a value and pass the contrast test.

## 2. Core components

Agreed with the owner on 2026-11-30 (card P3-3). The sheets as approved are on the "Design system" page of the Redesign Directions canvas, in both styles.

Screens are built from these components and nothing else. They live in `apps/web-v2/src/components` and are imported from `@/components`. Their styles are in one file, `ui.module.css`, which uses tokens only.

To see every component in every theme, run `pnpm redesign:dev` and open <http://localhost:3100/design>. That page is a working reference; it is not in the product's menu.

### The components

| Component                                      | What it is for                                                                                                                                       | States                                            |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `Button`, `ButtonLink`                         | An action, or a link that looks like one. Kinds: main, second, quiet, danger                                                                         | Pointer over, keyboard focus, not available, busy |
| `IconButton`                                   | A button that shows only an icon; its label is read out                                                                                              | Keyboard focus                                    |
| `TextField`, `TextArea`, `SelectField`         | A field with its label above, an optional hint, and an error under it                                                                                | Focus, error, not available                       |
| `Choice`                                       | A checkbox or radio button with its label                                                                                                            | Ticked, focus                                     |
| `FileDrop`                                     | A box to drop one file on, which also opens the file chooser                                                                                         | Dragging over, file chosen, focus                 |
| `QueueChips`                                   | Chips that filter a list, each with a count. One is current                                                                                          | Current, focus                                    |
| `Badge`                                        | A state said in words. Tones: neutral, good, late, danger, action, attention                                                                         |                                                   |
| `ViewSwitch`                                   | A choice between two or three views of the same thing                                                                                                | Current                                           |
| `Tabs`                                         | Sections of one screen. Arrow keys move between them                                                                                                 | Current                                           |
| `DataList`                                     | The one list every dense screen uses                                                                                                                 | Selected row, loading, empty, "Show more"         |
| `Loading`                                      | What a screen or a part of one shows while it loads: grey shapes laid out like what is coming (`lines`, `card`, `cards`, `form`, `page`, `overview`) |                                                   |
| `SidePanel`                                    | Details of one row, in a sheet over a dimmed page                                                                                                    |                                                   |
| `SheetHeading`                                 | The title of one part of a sheet, with a line and room above it. Every part of a sheet starts with one                                               |                                                   |
| `OptionCards`                                  | A choice of one from a few, each on a card with a line saying what it means. For a decision worth reading first                                      |                                                   |
| `Modal`                                        | A warning or a final confirmation only (decision D21)                                                                                                | Plain, warning                                    |
| `Message`                                      | A message in the page. Tones: good, danger, attention                                                                                                |                                                   |
| `Toasts`                                       | Short messages in the corner after an action                                                                                                         |                                                   |
| `EmptyState`                                   | What a screen shows when it has nothing yet                                                                                                          |                                                   |
| `Skeleton`                                     | A grey bar that stands in for text while it loads                                                                                                    |                                                   |
| `PageHeader`                                   | The title of a screen, one line under it, and a control beside it                                                                                    |                                                   |
| `NavMenu`                                      | The menu inside a conference                                                                                                                         | Current item, pointer over, count                 |
| `SectionCard`                                  | A card with a title                                                                                                                                  | Differs by style                                  |
| `OverviewHeader`                               | The header of a conference's overview                                                                                                                | Differs by style                                  |
| `Illustration`                                 | One of the sixteen drawings                                                                                                                          | Differs by style                                  |
| `Stat`, `SegmentBar`, `ColumnChart`, `BarList` | Charts: one large figure; a bar split into its parts; columns over time; named rows with bars                                                        | Same; corners follow the style                    |

### What differs between the styles

Three parts exist once per style. Everything else is one layout that the tokens restyle.

| Part            | Colour blocks                | Ink and line                      |
| --------------- | ---------------------------- | --------------------------------- |
| Overview header | A block of the accent colour | A white card with a line round it |
| Section card    | No border, large corners     | A line round it, small corners    |
| Illustrations   | Filled shapes                | The same shapes as outlines       |

### Soft, the third style

Added on 2026-12-04 at the owner's request, modelled on the feel of a dashboard the owner likes: rounded, calm and light on its feet. Nothing of that product is used; the typeface is Urbanist, which is open.

- **Shape.** Cards have large corners (20px), controls and fields 12px, chips are pills.
- **Depth.** Cards have no border. A hairline and a long soft shadow lift them off the page (`--card-shadow`, which is `none` in the other two styles). The shadow is mixed from the theme's ink, so it works in the dark theme too.
- **Colour.** One green for the accent and for actions, on a cool grey page. Sage is the light theme and Sage night the dark one.
- **Drawings and filled panels** follow Colour blocks.

### Motion

The same in every style. The values are `MOTION` in `themes.ts`.

| Token         | Value                            | Used for                                 |
| ------------- | -------------------------------- | ---------------------------------------- |
| `--ease`      | `cubic-bezier(0.22, 1, 0.36, 1)` | Everything that moves                    |
| `--dur-quick` | 160ms                            | Hover, press and focus                   |
| `--dur-enter` | 450ms                            | A card, panel, modal or message arriving |
| `--dur-grow`  | 800ms                            | A bar or column growing to its value     |

- **Motion is decoration.** It is written only inside `prefers-reduced-motion: no-preference`, so a person who asks their device for less motion sees none, and nothing waits for an animation to finish.
- **Things arrive from close by:** a card rises 8px, a sheet slides in from the right edge and leaves the same way in 200ms, a modal grows from 97%. The parts of a page arrive top to bottom, 40ms apart.
- **The menu has one highlight, and it slides** to the item that was pressed. The words change colour as it travels.
- **A screen's title rises from behind its own baseline**; the line under it fades in after.
- **The first rows of a list arrive one after another**, 30ms apart, and so does what is inside a side panel or a modal. The page behind a modal dims with a fade.
- **The line under a tab grows in** from the middle.
- **A leading figure counts up** to its value in 800ms (`Stat`). The value finally shown is exactly the text that was given.
- **Pressing gives way a little:** buttons, chips and switches shrink to 97% while held.
- **Nothing loops** except the spinner on a busy button and the slow breathing of the grey shapes shown while something loads.
- **An arriving element keeps no transform afterwards** (`backwards`, not `both`), so sticky panels and modals inside it still work.

### Charts

Charts are for the Overview and wherever a figure reads better as a picture. They follow four rules.

- **A chart never carries meaning by colour alone.** Every part is named and counted in words beside it, and the picture has one sentence for screen readers saying the same.
- **Parts that follow one another share one colour**, from full to light (`strong`, `medium`, `light`); what is left over is `muted`. Only the part somebody should act on is `alert` or `attention`. That keeps charts readable in Paper and Slate, where the theme has one ink and one accent.
- **One figure leads.** Each section opens with a `Stat`, the figure that matters, and the chart explains it.
- **A `SectionCard` can open with a coloured square, a line of text and a small drawing** (`mark`, `text`, `illustration`). The square is the same one the menu shows for that part of the conference.

### Illustrations

Sixteen drawings, each a few simple shapes. Their colours come from the tokens, so every theme recolours them.

| Name              | Where it appears                            |
| ----------------- | ------------------------------------------- |
| `overview`        | The overview header                         |
| `noPapers`        | My papers; Submissions                      |
| `noReviewers`     | Reviewers and invitations; "Add a reviewer" |
| `noReviews`       | My reviews                                  |
| `noDecisions`     | Decisions                                   |
| `noRegistrations` | Registration                                |
| `noMessages`      | Email log; Updates                          |
| `noResults`       | Any search or filter with no results        |
| `allDone`         | A queue with nothing left in it             |
| `startConference` | Create a conference; Dates and phases       |
| `invited`         | Reviewer invitation                         |
| `paperSubmitted`  | After Submit a paper                        |
| `reviewSubmitted` | After the review form                       |
| `paymentReceived` | After paying a registration                 |
| `decisionsSent`   | After announcing decisions                  |
| `notFound`        | Not found; a link that has expired          |

An illustration beside text that says the same thing is hidden from screen readers. One that stands alone carries a short description.

### Rules

- **One main action per screen.** The rest are second or quiet buttons.
- **A button that is not available says why,** in a line beside it.
- **Labels sit above fields.** An error says what to do, under the field it belongs to.
- **A badge says its state in words.** Colour only supports the words.
- **A sheet in which something is read and then decided is wide and in two numbered parts:** what to read first, then the decision in its own tinted box with the main button at its end. The Decisions screen is the model.
- **Choosing an appearance shows the Overview in it.** Under Settings, Appearance, the choices are on one side and a small Overview with invented figures is on the other, drawn with the real components in the chosen style and theme. It follows the choice before anything is saved.
- **Loading is shown as shapes, not as the word.** A screen that is loading shows grey shapes where its content will be, in the same layout, so nothing jumps when it arrives. A list shows grey rows. The words ("Loading the overview") are kept for screen readers.
- **A pressed menu entry is marked at once.** The entry is marked the moment it is pressed, before the server has answered. If its screen arrives within 150 ms it simply appears; if not, the page skeleton takes the old screen's place until it does. The skeleton is not shown through React's own loading boundary, which keeps a skeleton up for at least 300 ms once shown and so made every quick screen slow. A screen that has been seen before opens with the data it had (decision D26).
- **Screens inside a conference are static pages.** They are the same page for everyone; their data is fetched in the browser by the signed-in person. So nothing in `app/c/[conferenceId]` may read the request on the server (cookies, headers, the query), and there is no `loading.tsx` there. A test checks both.
- **Every sheet is the same width** (720px, or the screen less a margin).
- **What to do next can stay in view at the bottom of a sheet** (`footer` on `SidePanel`). The assignment sheets use it for the draft: how much is in it and the button that confirms it, so the sheet need not be closed to assign.
- **A long list inside a sheet has a search box above it**, as the reviewers and the papers in the assignment sheets do.
- **A sheet is divided into titled parts.** Each part starts with a `SheetHeading`; the status of the row and its main link come first, above the first heading.
- **Details open in a sheet** that slides over the page from the right, with the page dimmed behind it (decision D25). Pressing the dimmed part, the close button or Escape closes it. A modal is only for a warning or a final confirmation.
- **An empty screen** names the space, says what will appear there, and offers the next step.
- **Everything works from the keyboard,** and the focused control always shows a ring.
- **Anything pressable is at least 44 pixels tall.**
- **A wide list scrolls sideways inside its own box** on a narrow screen; the page never does.

### Adding a component

A new component goes in `apps/web-v2/src/components`, uses tokens only, has a test, and is added to the `/design` page in the same change.

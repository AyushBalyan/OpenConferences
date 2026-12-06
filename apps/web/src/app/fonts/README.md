# Web fonts

The fonts the web app uses, kept in the repository so that a build never has to
download them. They used to come from Google Fonts on every build, and the build
failed whenever that download did.

## What is here

| Folder                   | Family                | Version | Weights                  | Subsets                                                                |
| ------------------------ | --------------------- | ------- | ------------------------ | ---------------------------------------------------------------------- |
| `inter/`                 | Inter                 | 4.001   | 100 to 900 (variable)    | latin, latin-ext, cyrillic, cyrillic-ext, greek, greek-ext, vietnamese |
| `literata/`              | Literata              | 3.103   | 600, 700 (variable)      | latin, latin-ext, cyrillic, cyrillic-ext, greek, greek-ext, vietnamese |
| `manrope/`               | Manrope               | 4.505   | 400, 500, 600 (variable) | latin, latin-ext, cyrillic, cyrillic-ext, greek, vietnamese            |
| `ibm-plex-sans/`         | IBM Plex Sans         | 3.201   | 500                      | latin, latin-ext, cyrillic, cyrillic-ext, greek, vietnamese            |
| `atkinson-hyperlegible/` | Atkinson Hyperlegible | 1.006   | 400, 700                 | latin, latin-ext                                                       |
| `barlow-condensed/`      | Barlow Condensed      | 1.408   | 500, 600, 700, 800, 900  | latin, latin-ext, vietnamese                                           |

- `index.ts` declares every file with `next/font/local` and exports the six
  families the root layout uses.
- `fallback.css` declares the resized system font each family falls back to.
- A file named `…-variable.woff2` holds every weight of its family; the others
  hold the one weight in their name.

## Where the files came from

They are the files Google Fonts serves for these families, unchanged: the ones
Next.js downloaded from Google for the build of 5 December 2026. Google splits
each family into one file per subset and tells the browser, with
`unicode-range`, which characters each file covers. `index.ts` repeats those
ranges, so a browser still fetches only the subsets a page needs.

Only the Latin files are preloaded, as before.

## Licences

All six families are under the SIL Open Font License 1.1, which allows them to
be redistributed. Each folder has the family's `OFL.txt`, copied from
<https://github.com/google/fonts>.

## Updating a font

1. Download the family's `woff2` files and their `unicode-range` values from
   Google Fonts (`https://fonts.googleapis.com/css2?family=…`, asked for with a
   current browser's user agent).
2. Replace the files in the family's folder, and its `OFL.txt` if it changed.
3. Bring the paths, weights and ranges in `index.ts` in line with them.
4. Leave `fallback.css` alone unless text that falls back to the system font
   should change size.

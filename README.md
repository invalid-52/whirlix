# WHIRLIX

**Less thinking. More living.**

WHIRLIX is a local-first interactive decision studio. Spin a weighted wheel when the choice can be random, run a head-to-head tournament when preference matters, or compare alternatives against explicit criteria.

## Workspaces

| Workspace | What you can do |
| --- | --- |
| Spin Studio | Edit up to 64 choices, import CSV or text, compare equal and weighted odds, draw unique batches, exclude previous winners, and undo edits. |
| Decision Duel | Seed a bracket, choose between pairs, undo a matchup, resume a tournament, and export the final bracket. |
| Decision Matrix | Rank alternatives with weighted criteria, normalize raw costs and benefits, compare sensitivity settings, and export scores. |
| Group Picker | Import a roster, draw names without replacement, or shuffle participants into count-balanced teams. |
| Quick Playground and Choice Cards | Flip a coin, roll dice, answer yes or no, sample integers, shuffle a list, make a quick pick, or draw a card. |
| Collections | Discover a template, save a collection, or exchange configurations as JSON. |
| Journal and Analytics | Add notes to recorded decisions, restore wheel draws, and compare expected and observed outcomes for a configuration. |
| Personalization and Presentation | Preview themes and wheel treatments, adjust motion and sound, present fullscreen, or export a result card as PNG or SVG. |

## Development

The app uses React, JavaScript, Vite, CSS custom properties, SVG and the browser Web Crypto API. Use Node.js 24 LTS and npm.

```sh
npm ci
npm run dev
```

## Verification

```sh
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The static checker scans source for disallowed rendering and debugging patterns. Node tests cover the decision engines, geometry, imports, exports and storage migration. Playwright exercises the production build under `/whirlix/`, including offline reloads and seven viewport widths. Set `WHIRLIX_BROWSER=chrome` to run against installed Chrome.

## Privacy and persistence

Choices, collections, completed decisions and preferences live in this browser’s local storage. A shared configuration link encodes the choice list in its URL fragment. Anyone with that link can read the shared choices. Journal notes and decision history are excluded. Journal exports can include notes. Clearing browser data removes local records.

## Static hosting

Run `npm run build` and publish the contents of `dist/` to a static host. On Netlify or Vercel use the same build command and output directory. For GitHub Pages, publish that directory as a Pages artifact. Paths are relative to the application directory. Serve directories with their trailing slash and enable HTTPS for offline support. After its first successful installation, the service worker caches the shell, artwork, styles and workspace modules.

## License

The independently authored WHIRLIX code and project artwork use the [MIT License](LICENSE). Bundled runtime libraries retain their [third-party notices](public/THIRD-PARTY-NOTICES.txt).

**Crafted by RHLIVERSE**

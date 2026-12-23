# Contributing to Orkosi for desktop

Thank you for looking. A problem you report, a wrong word you point at and a pull request are all welcome.

## Report a problem or ask for something

- [Open an issue](https://github.com/Orkosi/orkosi-desktop/issues/new/choose). For a problem, say the version (the
  app's menu, About), your system and processor, what you did, what you saw and what you expected. A picture helps.
- A problem of safety is not an issue: [SECURITY.md](SECURITY.md) says where it goes.
- A question about Orkosi itself (your account, your products, a charge): [orkosi.com/support](https://orkosi.com/support).

## Run it from the code

```sh
git clone https://github.com/Orkosi/orkosi-desktop && cd orkosi-desktop
npm install
npm run dev        # the app with the interface served by Vite
```

Node.js 22 or later. The app opens without an Orkosi account: any folder works in the Build place.
[AGENTS.md](AGENTS.md) has the layout of the code and the rules it keeps.

## Before a pull request

```sh
npm run lint && npx prettier --check . && npm test
npm run build:ui && npm run test:e2e      # the real app against a stand-in of Orkosi and a stand-in coding tool
npm run contrast                          # when a colour or a screen changed: every screen in both looks
```

- One change per pull request, with the test that fails without it. Say what you ran and what you did not.
- The tests spend nobody's subscription: they use the stand-in coding tool under `test/e2e/`. A test that would
  start a real coding tool or reach a real Orkosi is not merged.
- Words on screen are plain: no jargon, no internal identifier, no emoji. Colours come from the tokens in
  `src/renderer/src/styles.css`, icons from the pixel icons of `glyphs.json`: no icon package.
- The app never asks for, stores or forwards a sign-in of a coding tool, and does not use one on its own: a change
  that would is not merged.
- A change that takes from another project names it, with its licence, in [NOTICE.md](NOTICE.md).

## What you agree to

Your contribution is published under the [MIT License](LICENSE) of this repository. The name Orkosi, its logo, its
mascot and its pixel icons stay Orkosi's ([TRADEMARK.md](TRADEMARK.md)). Everyone here keeps the
[code of conduct](CODE_OF_CONDUCT.md).

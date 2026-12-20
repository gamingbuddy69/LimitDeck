# macOS release build

Build on macOS 13 or later with Xcode Command Line Tools installed. From the
repository root, install the locked build dependencies with `npm ci`, then
run:

```sh
npm run build:mac
```

The script compiles the Cocoa and WebKit host as arm64 and x86_64, targets
macOS 13, and assembles `dist/LimitDeck.app` plus `dist/LimitDeck-Mac.zip`.
It fetches the official Node.js 22.24.0 arm64 and x64 macOS archives and checks
their SHA-256 digests against fixed values published by Node.js. The original
Node executables are kept intact (including their upstream signatures); a
small dispatcher starts the executable matching the current Mac architecture.
The app bundle itself receives an ad-hoc signature for local distribution.

The bundle includes the root-level production `.mjs` files, `public/`,
`licenses/`, `macOS/iPhone.js`, and the `generated/` and `mobile/` directories. The build
does not use a Developer ID identity or notarization service.

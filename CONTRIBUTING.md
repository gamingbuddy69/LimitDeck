# Contributing to LimitDeck

Start with a small, reproducible issue. Include the OS, app version and provider. Replace all real usage data with examples and omit account names, tokens and pairing links.

1. Fork the project and create a topic branch.
2. Use Node.js 22.13 or newer. Run `npm ci`, then `npm test`.
3. Run `npm start` for the local browser dashboard. For sample data without provider checks, use `node server.mjs --preview` on a trusted development machine. Preview listens on port 3000 on all interfaces.
4. Add tests with synthetic data. Check both connected and unavailable states. For UI changes, check pet and expanded layouts, keyboard controls and reduced motion.
5. Submit a focused pull request with test results and any untested platforms. Keep generated bundles, credentials, local usage snapshots and signed builds out of Git.

## Code map

| Path | Responsibility |
| --- | --- |
| `discovery.mjs`, `usage.mjs` | Provider adapters, normalized limits, local session counts and caching |
| `server.mjs`, `pairing.mjs`, `phone.mjs` | Dashboard API, opt-in encrypted sharing and optional iCloud export |
| `public/`, `mobile/` | Desktop pet, isolated page reader, phone viewer and Scriptable clients |
| `macOS/`, `windows/`, `ios/` | Native hosts and phone extension |
| `scripts/` | Bundling and packaging |

The desktop backlog prioritizes accuracy and privacy. Leave missing readings unavailable, distinguish used from remaining percentages and never pass raw page text to the desktop bridge. See [SECURITY.md](SECURITY.md) for private reporting.

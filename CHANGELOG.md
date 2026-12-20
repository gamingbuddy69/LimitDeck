# Changelog

## Unreleased

- Added Gemini CLI, GitHub Copilot, Cursor and DeepSeek API. **Connect all** finds and connects every signed-in AI tool; tools that are not installed stay hidden.
- Start on Windows.cmd now opens the tray widget instead of the browser.
- Fixed the macOS build: `lipo -verify_arch` now gets the helper path before the architecture list.
- Added a **Cat name** setting. The cat accepts any name up to 32 characters, emoji included.
- Added five cat animations: sneeze and play bow join the tap tricks; the cat yawns and watches a butterfly at rest; it looks worried when the first plan has 15% or less left.

## 1.4.1

- Fixed macOS packaging by combining the Intel and Apple silicon Node runtimes in a universal executable. The build verifies the signed bundle before packaging.
- Added a GitHub Actions workflow that builds desktop downloads from a tagged commit, checks the archives and prepares a release with checksums.

## 1.4.0

- Added the Windows tray app with a current-user installer, a portable build, optional startup at sign-in and explicit Quit.
- Added account-free local Wi-Fi pairing for Windows and macOS, a read-only phone dashboard, a Scriptable widget and an iOS 17 WidgetKit project.
- Added **Connect** for ChatGPT via Codex alongside Claude and OpenCode Go. Usage-page readers resume on launch and mark older readings as cached.
- Added pairing revocation, local privacy controls, build scripts and automated tests.

The desktop packages are experimental. The Windows installer is unsigned. The Mac app has an ad-hoc signature and has not been notarized. The iOS project needs developer signing for installation. Apple controls Home Screen placement and refresh timing.

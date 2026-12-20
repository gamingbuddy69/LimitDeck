# LimitDeck for iOS

Native iOS 17+ companion and small, medium, and large WidgetKit extension. It has no third-party dependencies and does not sign into or match any provider accounts. The app scans the desktop QR code, fetches the encrypted snapshot over the same local Wi-Fi, and shares only the last decrypted snapshot with its widget.

## Build

Requirements: macOS with Xcode 15 or newer and [XcodeGen](https://github.com/yonaskolb/XcodeGen).

1. Set the development team and unique bundle identifiers in `project.yml`.
2. Replace `group.com.limitdeck.shared` in both entitlement files and `LimitDeckApp/SharedSnapshot.swift` with an App Group registered for your team.
3. From this directory, run `xcodegen generate`, open `LimitDeck.xcodeproj`, select the `LimitDeckApp` scheme and a connected iPhone, then build and run. Sign both targets with the same team and enable the App Group entitlement for both.
4. In the app, scan the QR shown by the desktop app. Add the LimitDeck widget from the iOS widget gallery.

The `LimitDeckApp` scheme is the runnable app; Xcode builds and embeds `LimitDeckWidget`. Signing needs an Apple development team and the matching App Group capability. The repository does not include provisioning profiles or signing credentials.

## Privacy and refresh

The scanned 32-byte key and private IPv4 host are saved in a file protected with iOS file protection inside the shared App Group container. The widget shares the pairing file and cached summary with the app. The app and widget each send a GET to `http://<private-ip>:4732/snapshot` with no fragment, account credentials, or redirect following. They decrypt the nonce + ciphertext + tag with AES-256-GCM and validate the snapshot format. Requests time out after six seconds. The widget attempts a refresh when iOS requests its timeline and asks for another timeline in about 15 minutes; iOS controls the actual cadence. The last successful snapshot remains available and is marked stale after ten minutes. Use **Unpair** to delete the stored key and snapshot.

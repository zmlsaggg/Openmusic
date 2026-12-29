# Mobile builds

OpenMusic uses Tauri 2 for Android and iOS builds. The web frontend remains shared with desktop.

## Android APK

The **Mobile builds** GitHub Actions workflow builds a universal release APK on pull requests, pushes to `main`, version tags and manual dispatches.

Local commands (Node.js 22+, Rust, Android Studio command-line tools, Android SDK/NDK and Java 17):

```bash
npm install
npm run mobile:android:init
npm run mobile:android:build
```

The APK is generated under:

`apps/web/src-tauri/gen/android/app/build/outputs/apk/`

The workflow uploads it as the `OpenMusic-Android-APK` artifact. This is a test/distribution APK; configure a dedicated Android release keystore before publishing through Google Play.

## iOS IPA

iOS builds require macOS with Xcode and Apple code-signing assets. GitHub Actions runs on `macos-latest`, but intentionally skips IPA export until all signing secrets are configured:

- `IOS_CERTIFICATE_P12_BASE64`: base64-encoded Apple Distribution `.p12` certificate for App Store Connect export.
- `IOS_CERTIFICATE_PASSWORD`: password for that `.p12`.
- `IOS_PROVISIONING_PROFILE_BASE64`: base64-encoded provisioning profile matching `dev.zmlsaggg.openmusic`.
- `APPLE_DEVELOPMENT_TEAM`: 10-character Apple Developer Team ID.

After adding the secrets in **Settings → Secrets and variables → Actions**, run the workflow or push a version tag. The signed IPA is uploaded as `OpenMusic-iOS-IPA`.

Local commands (macOS with Xcode and valid signing setup):

```bash
npm install
npm run mobile:ios:init
npm run mobile:ios:build
```

The IPA is generated under:

`apps/web/src-tauri/gen/apple/build/arm64/`

Apple Developer membership, a valid signing certificate and a matching provisioning profile are required for a device-installable or App Store/TestFlight IPA. A macOS runner alone cannot produce a distributable signed IPA without those credentials.

## Release artifacts

The mobile workflow stores APK/IPA files as GitHub Actions artifacts (14-day retention). The existing Windows release workflow is unchanged.

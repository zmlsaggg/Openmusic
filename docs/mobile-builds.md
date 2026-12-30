# Android build

OpenMusic uses Tauri 2. The same React frontend is shared by desktop and Android.

## Build APK locally

Requirements: Node.js 22+, Rust, Java 17, Android Studio command-line tools, Android SDK and NDK.

```bash
npm install
npm run mobile:android:init
npm run mobile:android:build
```

The APK is generated under:

`apps/web/src-tauri/gen/android/app/build/outputs/apk/`

## GitHub Actions

The **Mobile builds** workflow creates a universal release APK on pull requests, pushes to `main`, version tags and manual dispatches. The `OpenMusic-Android-APK` artifact is retained for 14 days.

A successful Mobile builds run on `main` also triggers **Auto release**, which bumps the patch version and starts the Windows + Android release. If no compatible APK is available, the Windows installer is published without the Android asset instead of failing the release.

The generated APK is suitable for testing and direct installation. Before publishing through Google Play, configure a dedicated Android release keystore and build/sign with that key.

## iOS

iOS packaging is intentionally disabled for now. It will be reintroduced separately after the Android build pipeline is stable.

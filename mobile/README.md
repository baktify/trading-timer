# Trading Timer (Expo / Android)

## Run (dev)
```bash
cd mobile
npm install
npx expo start
```
Scan QR with Expo Go (same network). If LAN is restricted: `npx expo start --tunnel`.

## Build APK locally (Linux)
Requirements: JDK 17, Android SDK (`ANDROID_HOME`/`ANDROID_SDK_ROOT` set), USB debugging optional.

```bash
cd mobile
npm install
npx expo prebuild --platform android
cd android
./gradlew assembleDebug
```

APK output:
`mobile/android/app/build/outputs/apk/debug/app-debug.apk`

Install on phone (enable "Install unknown apps") by copying the APK or:
```bash
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

For a release APK: configure signing and run `./gradlew assembleRelease`.

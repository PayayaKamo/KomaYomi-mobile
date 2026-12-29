## KomaYomi Mobile __VERSION__

**Android 用户**可下载下方的通用 APK，常见 64 位 ARM 手机也可选择体积更小的 arm64-v8a 版。请优先覆盖安装，卸载会清除本机的笔记和阅读进度。

**鸿蒙 NEXT** 首次提供原生阅读器预览版。HAP 未签名，需配置开发签名后在设备上运行。仅支持打开含图片的打包工程，笔记只读。

### What's new

- Resume each project at its last page and panel with your comparison layout, languages and masks.
- Write multiple notes on a page or panel. Search by text, tag or category, and tap a pin to find a note on the matching translation.
- Import projects with Chinese filenames and spaces. Page order and panel crops now follow the desktop project's settings more closely.
- Try the native HarmonyOS NEXT reader for packaged projects, with a local library, multilingual comparison, zoom and read-only notes.

[Full changelog](https://github.com/PayayaKamo/KomaYomi-mobile/blob/v__VERSION__/CHANGELOG.md)

### Android downloads

Choose **one APK** for Android 7.0 or later. Install it over the existing app to keep your notes and reading history. If Android reports a signature mismatch, keep the installed app until you have saved any local work. Uninstalling deletes local data.

| Download | Size | Recommended for |
| --- | --- | --- |
| [Universal APK](https://github.com/PayayaKamo/KomaYomi-mobile/releases/download/v__VERSION__/KomaYomi-mobile-__VERSION__-android-universal.apk) | __SIZE_UNIVERSAL__ | All three supported architectures, including phones where you are unsure of the CPU |
| [arm64-v8a APK](https://github.com/PayayaKamo/KomaYomi-mobile/releases/download/v__VERSION__/KomaYomi-mobile-__VERSION__-android-arm64-v8a.apk) | __SIZE_ARM64__ | Modern 64-bit ARM phones and tablets |
| [armeabi-v7a APK](https://github.com/PayayaKamo/KomaYomi-mobile/releases/download/v__VERSION__/KomaYomi-mobile-__VERSION__-android-armeabi-v7a.apk) | __SIZE_ARMV7__ | Older 32-bit ARM devices |
| [x86_64 APK](https://github.com/PayayaKamo/KomaYomi-mobile/releases/download/v__VERSION__/KomaYomi-mobile-__VERSION__-android-x86_64.apk) | __SIZE_X86_64__ | x86_64 Android emulators |
| [Android App Bundle](https://github.com/PayayaKamo/KomaYomi-mobile/releases/download/v__VERSION__/KomaYomi-mobile-__VERSION__-android.aab) | __SIZE_AAB__ | Developer testing with bundletool |

The APKs and AAB use the project's debug key for testing. Store distribution requires a separate signing key. Android cannot install the AAB directly.

### HarmonyOS NEXT preview

The **unsigned HAP** is a developer preview for API 12 and later with a Simplified Chinese interface. Use DevEco Studio to configure signing before installation. Open a packaged `.mnproj` with embedded images. Reference folders, editing and export are unavailable in this preview. [Setup and limitations](https://github.com/PayayaKamo/KomaYomi-mobile/blob/v__VERSION__/harmony/README.md)

The iOS source is included. Building and signing it requires Xcode on macOS.

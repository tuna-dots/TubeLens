# TubeLens

Translate creator-provided YouTube captions, comments and live chat. Translate titles and descriptions on demand. Choose your own ChatGPT account or an OpenAI API key. Translation is optional. Your plan limits or API charges apply. A donation does not unlock features or buy usage.

| Platform | Installation and limits | Privacy |
| --- | --- | --- |
| Android 11+ · ARM64 | [Community APK](TubeLens/INSTALL.md) · [Build from source](TubeLens/README.md) | [Android](TubeLens/PRIVACY.md#english) |
| Chrome · Windows x64 | [Browser extension and local helper](TubeLens-PC/README.md#english) · manual extension installation | [Desktop](TubeLens-PC/PRIVACY.md#english) |
| Safari | [Xcode development sources](TubeLens-Apple/README.md) · iOS, iPadOS and macOS builds unverified | [Safari](TubeLens-Apple/PRIVACY.md#english) |

The Android player includes optional ad filtering and background playback. [YouTube says ad blocking violates its terms](https://support.google.com/youtube/answer/14129599?hl=en) and playback may be restricted. Desktop and Safari provide translation only. TubeLens is an independent project with no affiliation to YouTube, Google or OpenAI.

## Download and verify

Choose a matching platform and version in [Releases](https://github.com/tuna-dots/TubeLens/releases). Check the SHA-256 digest against the file published with that release. For Android also verify the signing certificate against a trusted copy. Other desktop browsers, Windows ARM64, macOS and Linux are experimental. Safari is provided as development source only. Updates are installed manually.

For Windows, Linux and macOS helper packages, use Python 3.12+ on Windows with the .NET Framework C# compiler. Run `python make_installer.py TubeLens-PC-0.1.1.zip packages --download` with the desktop source ZIP. This fetches pinned Node.js archives and verifies their digests. Use a populated offline cache to omit `--download`.

## 한국어

튜브렌즈는 제작자가 올린 자막과 댓글, 실시간 채팅을 번역합니다. 제목과 설명은 버튼을 눌러 번역합니다. 번역에는 본인 ChatGPT 계정 또는 OpenAI API 키가 필요하며 사용량 한도나 별도 요금이 적용됩니다. 모든 기능은 후원 여부와 관계없이 무료입니다.

[Android 설치](TubeLens/INSTALL.md) · [PC 설치](TubeLens-PC/README.md#한국어) · [Safari 개발 소스](TubeLens-Apple/README.md) · [개인정보 안내](PRIVACY.md)

## Security and license

Use [private reporting](SECURITY.md) for vulnerabilities. Never include keys, authentication codes, cookies or personal information in public issues.

TubeLens is [GPL-3.0-only](LICENSE). See [third-party notices](TubeLens/THIRD_PARTY_NOTICES.md) and [source and relinking instructions](TubeLens/REDISTRIBUTION.md). Desktop setup packages include Node.js licensing in `runtime/LICENSE`.


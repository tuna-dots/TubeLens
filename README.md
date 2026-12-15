# <img src="artwork/TubeLens.svg" alt="" width="36" align="absmiddle"> TubeLens

Translate YouTube captions (including optional auto-generated captions), comments and live chat. Translate titles and descriptions on demand. [Get TubeLens](https://tuna-dots.github.io/TubeLens/) · [All releases](https://github.com/tuna-dots/TubeLens/releases)

On Android, choose from 17 app languages or follow your system language in **Settings → Playback → App language**. The translation target has its own setting.

## Pick a translation service

On Android ARM64, open **Settings → Translation connection → Switch to on-device translation**, allow local translation and install Qwen3 0.6B (343 MB) or 1.7B (977 MB). No account or API key is required for local translation. Models run on the CPU. Speed and accuracy vary, and each item is limited to 360 UTF-16 code units. YouTube still needs an internet connection.

On desktop, choose **Ollama** to translate on your own computer. TubeLens can suggest a model based on your hardware and download it through a running [Ollama installation](https://ollama.com/download). [Local setup](TubeLens-PC/README.md#english)

For cloud translation, sign in with ChatGPT or choose an API service and enter your own key. The API options are **OpenAI, Anthropic Claude, Google Gemini Developer API, xAI Grok, OpenRouter, DeepSeek, Qwen, Kimi, GLM, MiniMax and Groq**. For another OpenAI-compatible Chat Completions service, specify its HTTPS base URL and use a dedicated key. Select an available text model and a target language. You can try the Translate button on a single title before enabling automatic translation.

In cloud mode, selected text goes to your chosen service. OpenRouter can forward it to a provider hosting the selected model. Check the model price and data policy before enabling automatic translation, especially for busy live chats. ChatGPT plan limits or separate API charges may apply. Sponsorship is optional and does not buy usage.

| Platform | Installation and limits | Privacy |
| --- | --- | --- |
| Android 11+ · ARM64 | [TubeLens APK](TubeLens/INSTALL.md) · [Build from source](TubeLens/README.md) | [Android](TubeLens/PRIVACY.md#english) |
| Chrome · Windows x64 | [Browser extension and local helper](TubeLens-PC/README.md#english) · manual extension installation | [Desktop](TubeLens-PC/PRIVACY.md#english) |
| Safari | [Xcode development sources](TubeLens-Apple/README.md) · iOS, iPadOS and macOS builds unverified | [Safari](TubeLens-Apple/PRIVACY.md#english) |

The Android player includes optional ad filtering and background playback. [YouTube says ad blocking violates its terms](https://support.google.com/youtube/answer/14129599?hl=en) and playback may be restricted. Desktop and Safari provide translation only. TubeLens is an independent project with no affiliation to YouTube, Google or OpenAI.

## Download and verify

Choose a matching platform and version in [Releases](https://github.com/tuna-dots/TubeLens/releases). Check the SHA-256 digest against the file published with that release. For Android also verify the signing certificate against a trusted copy. Other desktop browsers, Windows ARM64, macOS and Linux are experimental. Safari is provided as development source only. Automatic updates are optional on Android and supported desktop installations. Versions before Android 0.1.21 or Desktop 0.1.3 require a manual upgrade. Android may require confirmation and desktop browsers may require a restart. See the platform guides for setup.

For Windows, Linux and macOS helper packages, use Python 3.12+ on Windows with the .NET Framework C# compiler. Run `python make_installer.py TubeLens-PC-0.1.22.zip packages --download` with the desktop source ZIP. This fetches pinned Node.js archives and verifies their digests. Use a populated offline cache to omit `--download`.

## 한국어

튜브렌즈는 자막과 댓글, 실시간 채팅을 번역합니다. 원문 자막 우선순위는 출력 언어와 따로 설정할 수 있습니다. 자동 생성 자막은 허용한 경우에만 사용하며, 출력 언어와 같은 자막은 번역하지 않습니다. 제목과 설명은 버튼을 눌러 번역합니다.

Android에서는 **설정 → 재생 → 앱 표시 언어**에서 17개 언어 중 하나를 고르거나 시스템 언어를 따를 수 있습니다. 번역 대상 언어는 별도로 설정합니다.

PC에서는 **Ollama**를 선택하면 컴퓨터 사양에 맞는 모델을 추천받고 설치할 수 있습니다. 번역은 PC에서 처리하며, 새 모델 다운로드에는 인터넷 연결이 필요합니다. [PC 설정 안내](TubeLens-PC/README.md#한국어)

클라우드 번역을 사용하려면 본인 ChatGPT 계정으로 로그인하거나 OpenAI, Anthropic Claude, Google Gemini, xAI Grok, OpenRouter, DeepSeek, Qwen, Kimi, GLM, MiniMax, Groq 또는 신뢰하는 OpenAI 호환 HTTPS 서비스를 선택하고 해당 서비스의 API 키를 입력하세요. 선택한 서비스에 번역할 문구가 전송되며 OpenRouter는 모델 제공사에도 문구를 전달할 수 있습니다. 사용량 한도나 별도 API 요금이 적용될 수 있습니다. 모든 기능은 후원 여부와 관계없이 무료입니다.

자동 업데이트는 Android와 지원되는 PC 설치에서 선택할 수 있습니다. Android 0.1.21 또는 PC 0.1.3보다 이전 버전은 한 번 직접 업데이트해야 합니다. 기기 설정에 따라 설치 확인이나 브라우저 재시작이 필요할 수 있습니다.

[Android 설치](TubeLens/INSTALL.md) · [PC 설치](TubeLens-PC/README.md#한국어) · [Safari 개발 소스](TubeLens-Apple/README.md) · [개인정보 안내](PRIVACY.md)

## Security and license

Use [private reporting](SECURITY.md) for vulnerabilities. Never include keys, authentication codes, cookies or personal information in public issues.

TubeLens is [GPL-3.0-only](LICENSE). See [third-party notices](TubeLens/THIRD_PARTY_NOTICES.md) and [source and relinking instructions](TubeLens/REDISTRIBUTION.md). Desktop setup packages include Node.js licensing in `runtime/LICENSE`.


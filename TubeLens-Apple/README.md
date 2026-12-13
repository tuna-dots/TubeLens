# TubeLens for Safari · 0.1.3-dev (빌드 4)

개발용 소스입니다. 설치 가능한 IPA나 서명된 앱은 포함하지 않습니다.

## 대상

- iPhone과 iPad는 iOS 또는 iPadOS 18 이상을 대상으로 합니다. Mac은 macOS 14 이상과 Safari 18 이상이 필요합니다. 시청 페이지의 자막 요청을 읽는 기능이 Safari 18의 [메인 월드 콘텐츠 스크립트](https://github.com/mdn/browser-compat-data/blob/main/webextensions/manifest/content_scripts.json)에 의존합니다.
- Safari에서 www.youtube.com과 m.youtube.com에만 적용됩니다. YouTube 앱과 다른 브라우저에는 적용되지 않습니다.
- 제목·설명은 버튼으로 번역합니다. 자막과 화면에 보이는 댓글·실시간 채팅은 항목별로 자동 번역할 수 있습니다. 처음에는 자동 번역이 꺼져 있습니다. 원본 자막 언어가 번역 대상 언어와 같으면 원본 자막을 표시합니다. 자막 외 문구는 원문 병기를 선택할 수 있습니다. 앱과 Safari 메뉴는 기기 언어에 맞춰 17개 언어로 표시됩니다.
- 원본 자막 언어의 우선순위는 번역 대상 언어와 별도로 지정합니다. 기본값은 한국어, 일본어, 영어 순이며 그 외 언어는 YouTube의 자막 순서를 따릅니다. 제작자 자막을 우선 사용하고, **자동 생성 자막 허용**을 켜면 제작자 자막이 없을 때 YouTube의 자동 생성 자막을 사용합니다. YouTube의 자동 번역 자막은 제외합니다. iOS의 시스템 전체화면, AirPlay, 화면 속 화면에서는 웹 자막이 표시되지 않을 수 있습니다.
- 광고 필터, 미니 플레이어, 잠금·백그라운드 재생 제어는 이 Safari판에 포함하지 않습니다.

## Xcode에서 열기

1. Mac에 Xcode 16 이상과 iOS 시뮬레이터 런타임을 준비하고 TubeLens.xcodeproj를 엽니다. 외부 패키지나 Node.js는 앱 실행에 필요하지 않습니다.
2. 프로젝트의 Build Settings에서 TL_BASE_ID를 본인의 고유한 역도메인 ID로 바꾸고 호스트 앱 및 확장 타깃에 같은 서명 팀을 설정합니다. 번들 ID 두 개와 Keychain Sharing 그룹이 같은 접두사를 쓰는지 확인합니다. 키체인 그룹은 앱 및 확장 양쪽에서 AppIdentifierPrefix, TL_BASE_ID, .shared를 결합합니다. Mac 호스트의 네트워크 서버 권한은 로그인 중 로컬 콜백에만 사용합니다.
3. TubeLens-iOS 또는 TubeLens-macOS 스킴에서 대상 기기를 선택해 실행합니다. ChatGPT 계정을 연결하거나 API 공급자를 선택한 뒤 본인의 키를 저장합니다. 키가 필요하면 입력란 아래 **API 키 발급 페이지**에서 선택한 공급자의 공식 페이지를 엽니다. 개인 API 키는 기기당 하나를 저장하며 OpenAI API, Anthropic Claude, Google Gemini Developer API, xAI Grok, OpenRouter를 지원합니다. 각 공급자의 API 사용량과 요금이 적용됩니다. OpenRouter는 선택한 모델의 호스팅 공급자에게 원문을 전달합니다.
4. Safari 설정의 확장 프로그램에서 TubeLens를 켜고 YouTube 사이트 접근을 허용합니다. 일반 탭에서 영상을 열고 확장 메뉴의 TubeLens에서 사용할 공급자를 선택한 뒤 전송에 동의하고 모델과 번역 대상 언어를 고릅니다. 개인 API를 사용하려면 앱에 저장한 키의 공급자와 일치해야 합니다. 자막을 번역하려면 자동 번역과 자막을 켭니다.
5. Safari 메뉴에서 공급자를 바꾸거나 동의를 철회하면 자동 번역, 동의, 모델 선택을 초기화합니다. 이전 버전의 API 키는 OpenAI API에 연결되며 Safari에서 전송에 다시 동의해야 합니다. 키 교체·삭제와 ChatGPT 연결 해제는 TubeLens 앱에서 합니다. 이미 전송한 요청은 처리될 수 있습니다. [개인정보](PRIVACY.md)

앱의 업데이트 확인은 배포 저장소가 설정된 빌드에서만 작동합니다. 버튼을 누르면 해당 GitHub 저장소의 정식 Apple 릴리스를 조회하고, 새 버전이 있으면 릴리스 페이지를 열 수 있습니다.

## 검증

Windows에서 로컬 Node 모의 검사를 수행했습니다. 이번 변경의 Apple SDK 컴파일, 실제 Safari의 확장 주입, 네이티브 메시지 전달, 키체인 서명과 기기 동작, ChatGPT 로그인 및 API 호출은 검증 전입니다.

- Mac에서 `python3 Tests/check-mac.py`를 실행하면 공급자별 모의 모델·번역 응답과 가짜 키 요청 구성 검사, 두 스킴의 서명 없는 빌드를 시도합니다. API를 호출하거나 기기에 설치하지 않습니다.
- `node --test Tests/web.test.cjs`는 발신자, 공급자 전환, 전송 동의 및 설정을 검사합니다. 테스트 환경에 Playwright와 WebKit을 준비한 후 TL_WEBKIT=1을 지정하면 가로 320·390·820·1440픽셀의 웹 모의 검사를 추가합니다.
- 실제 기기 검사는 로그인 취소·재시도·권한 철회, 사용자가 허용한 짧은 자막 번역, 연결 해제 후 새 요청 차단 순서로 진행합니다. 외부 서비스 이용과 사용량 발생은 소유자가 결정합니다.

## English

This source build targets Safari 18 or later on iOS/iPadOS 18+ and macOS 14+. It works on the YouTube website in Safari, with manual title and description translation and optional automatic translation of captions, visible comments and live chat. It does not modify the YouTube app or provide the Android playback controls or ad filter.

Open TubeLens.xcodeproj in Xcode 16+, set a unique TL_BASE_ID and select one signing team for the app and extension with the same shared Keychain access group. Run TubeLens-iOS or TubeLens-macOS. Connect a ChatGPT account or save one personal key for the OpenAI API, Anthropic Claude, Google Gemini Developer API, xAI Grok or OpenRouter. Select **Get API key** below the key field to open the selected provider's official key page. Each provider sets its own usage limits and charges. OpenRouter routes text to an upstream model provider.

Enable TubeLens in Safari and allow access to YouTube. Open the extension menu to choose the provider, consent to send text, and select a model and language. Match your personal API selection to the provider of the saved key. A provider switch clears consent, the model and automatic translation. Existing API keys migrate as OpenAI keys, and Safari asks for fresh consent. Use the app to disconnect ChatGPT or replace or delete your API key. [Privacy](PRIVACY.md)

Set source caption language priorities independently from the translation language. With no custom order, TubeLens tries Korean, Japanese and English first. After the preferred languages, it follows YouTube’s track order. TubeLens prefers creator captions. Enable **Allow auto-generated captions** to use YouTube’s auto-generated captions when creator captions are unavailable. YouTube’s auto-translated tracks are excluded. If the selected caption language matches the translation language, TubeLens displays the original captions.

The app checks for updates on request once a public release repository is configured. It can open the latest stable Apple release page on GitHub.

This is an unsigned project. Windows WebKit fixtures do not establish Apple SDK build success or real Safari compatibility. On a Mac, run `python3 Tests/check-mac.py` before signing. The project uses Apple system frameworks and TubeLens source under [GPL-3.0-only](LICENSE).

[Apple Safari web extensions](https://developer.apple.com/documentation/safariservices/safari-web-extensions) · [Native messaging](https://developer.apple.com/documentation/safariservices/messaging-between-the-app-and-javascript-in-a-safari-web-extension) · [OpenAI open-source sign-in](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)

[Anthropic Messages API](https://platform.claude.com/docs/en/api/messages/create) · [Gemini Developer API](https://ai.google.dev/api/generate-content) · [xAI Chat Completions](https://docs.grok.com/developers/rest-api-reference/inference/chat-completions) · [OpenRouter API](https://openrouter.ai/docs/api/reference/overview)

# 튜브렌즈 Android 개인정보 처리 안내 · Privacy notice

[한국어](#한국어) · [English](#english)

## 한국어

**계정 보호** — 이 앱의 번역 기능은 동일한 인증 정보에 대해 보호 상태를 공유합니다. 최근 오류 한 건을 7일간 표시합니다. 기기에 오류 시각·분류, 모델, 인증 방식, 임의의 요청 ID, 재시도 횟수와 중단 상태를 기록합니다. 원문·음성·키·토큰은 보호 기록에 보관하지 않습니다. 이미 거절된 요청은 기기별 비밀값으로 만든 지문으로 최대 30일간 재전송을 방지합니다. 설정에서 진단 기록을 지워도 중단 상태와 재전송 방지는 유지됩니다. 다른 기기와 동기화하지 않습니다.

시행일 **2026-12-20**

API 번역과 연결 시험의 요청 횟수 및 제공자가 응답에 포함한 토큰 수를 앱 세션의 메모리에 집계합니다. 이 통계에는 API 키와 번역 원문을 저장하지 않습니다. 시험은 선택한 서비스에 예문을 보내며 비용이 발생할 수 있습니다.

### YouTube 이용

화면을 끄고 재생목록이나 믹스를 들을 때 자동 재생과 광고 차단이 켜져 있으면 다음 한 곡의 페이지와 미디어 데이터를 재생 전에 YouTube에서 불러올 수 있습니다. 해당 곡을 듣기 전에 재생을 종료해도 데이터 사용량이 발생할 수 있습니다. 데이터 사용량을 줄이려면 자동 재생을 끄세요.

쇼츠 댓글에 GIF 미지원 안내가 있으면 같은 댓글 목록의 페이지 정보와 클라이언트 버전으로 YouTube에 이미지 정보를 추가 요청합니다. 이 조회에는 로그인 쿠키나 인증 헤더를 포함하지 않습니다. 일치하는 이미지는 YouTube 이미지 서버에서 불러옵니다. GIF 데이터는 번역 서비스로 전송하지 않습니다.

튜브렌즈는 내장 브라우저로 YouTube에 직접 접속합니다. Google과 YouTube는 페이지 열기, 검색, 재생 및 로그인 과정에서 검색어, 재생한 영상, 쿠키, IP 주소, 브라우저 정보 등을 받을 수 있습니다. 댓글·답글이나 실시간 채팅 메시지를 게시하면 본문은 YouTube로 전송됩니다. 계정 정보와 인증 코드는 Google 로그인 화면에 입력하세요. YouTube의 로그인 상태 및 시청·검색 기록은 Google 계정 설정과 YouTube 정책을 따릅니다. [Google 개인정보처리방침](https://policies.google.com/privacy?hl=ko)

이전 영상 버튼을 위해 재생 창의 YouTube 세션 저장소에 최근 영상 주소를 최대 30개 보관합니다. 주소에는 영상 ID와 해당하는 경우 재생목록 ID 및 순서만 포함됩니다. 이 목록은 번역 서비스에 보내지 않습니다.

### 기기 내 번역

기기 내 번역은 선택 사항입니다. 설치를 누르면 Hugging Face와 해당 CDN에 모델 파일을 요청합니다. 이때 IP 주소와 요청한 모델 등 일반 접속 정보가 전달됩니다. 모델은 파일 크기와 SHA-256을 검사한 후 앱 전용 공간에 저장됩니다. 연결을 해제해도 모델은 남으며 모델 삭제로 제거할 수 있습니다.

기기 내 텍스트 번역은 원문을 기기에서 처리하며 실패해도 같은 원문을 클라우드 번역 서비스로 보내지 않습니다. TL 음성 번역을 별도로 시작하면 인식 단계에 영상 소리를 선택한 음성 인식 API로 보냅니다. YouTube 시청과 앱 업데이트 등은 계속 인터넷을 사용합니다. 모드를 바꾸면 기존 로그인·키와 모델 선택은 유지되고 자동 번역이 꺼집니다.

### 클라우드 번역에 사용하는 데이터

- 전송에 동의하고 **번역**을 누르면 선택한 영상 제목 또는 설명을 연결한 번역 서비스로 보냅니다. 자동 번역은 처음에 꺼져 있습니다. 자동 생성 자막은 별도로 허용한 경우에만 번역 대상에 포함합니다. 출력 언어와 같은 자막은 전송하지 않습니다. 자동 번역을 켠 항목에서는 자막의 현재 구간과 앞으로 최대 약 1분, 화면에 보이는 댓글·답글 또는 실시간 채팅 메시지를 보낼 수 있습니다. **스크롤하기 전에 아래 댓글 최대 6개 미리 번역**을 켜면 열린 댓글창의 화면 바로 아래에서 이미 불러온 댓글도 최대 6개까지 보낼 수 있습니다. 이 옵션은 기본값이 꺼짐이며, 숨겨진 답글이나 닫힌 댓글창은 제외합니다. 화면에 일부만 보이는 긴 댓글은 이미 불러온 본문 전체를 보낼 수 있습니다.
- 자동 채팅 번역을 켜고 **음성 번역에 맞춰 영상 지연**과 **지연된 영상에 채팅 동기화**를 모두 사용하면, 열린 채팅창에서 재생 시점까지 앱이 잠시 숨긴 메시지도 표시 전에 번역할 수 있습니다. 화면에 보이는 메시지를 우선 처리하고, 한 번에 숨긴 메시지를 최대 4개 추가합니다. 클라우드 번역을 선택한 경우 그 메시지 본문을 연결한 서비스에 표시 전에 보낼 수 있습니다.
- 요청에는 선택한 모델, 대상 언어, 번역 지침, 원문 및 인증 정보가 포함됩니다. 자막 언어와 추론 설정도 적용되는 경우 함께 보냅니다. 텍스트 번역 요청은 YouTube 로그인 정보, 쿠키, 시청 기록, 영상과 음성 파일을 제외합니다. 원문 안의 닉네임, 링크, 사용자 멘션 및 타임스탬프는 포함될 수 있습니다.
- 흔한 이메일 주소, 전화번호, API 키 패턴이 감지된 댓글·채팅 메시지는 자동 번역에서 제외됩니다. 다른 형식의 연락처나 그 밖의 개인정보는 원문에 포함되어 전송될 수 있습니다. 민감한 정보나 아동의 개인정보가 들어간 문구는 번역하지 말고, 그런 내용이 나타날 수 있는 영상에서는 자동 번역을 끄세요.
- 요청은 기기에서 연결한 서비스의 API에 직접 보냅니다. OpenAI에 보내는 번역 요청에는 응답 저장 옵션을 `store: false`로 지정합니다. OpenRouter는 번역할 텍스트를 선택한 모델을 운영하는 제공업체에 전달합니다. 요청을 받은 서비스는 접속 IP 등 통신에 수반되는 정보도 받을 수 있습니다. 처리와 보존에는 각 서비스의 정책과 계정 설정이 적용됩니다. 원문과 번역문은 앱이 실행되는 동안 메모리에 캐시됩니다.
- 번역 프롬프트는 기기에 저장됩니다. 클라우드 번역을 선택하면 저장한 지침도 번역 요청과 함께 해당 서비스로 전송됩니다. 연결을 바꿔도 유지되므로 비밀 정보나 개인정보를 입력하지 마세요. 설정에서 지침을 삭제할 수 있습니다.
- 댓글·답글·실시간 채팅 초안은 번역 창에서 언어를 고르고 **번역**을 눌렀을 때만 번역을 요청합니다. 클라우드 모드에서는 현재 초안과 번역에 필요한 설정을 동의한 서비스로 보냅니다. 기기 내 모드에서는 이 기기에서 처리합니다. TubeLens는 사용자를 대신해 게시하지 않습니다.

### TL 음성 번역

- 재생 중 TL을 누르고 확인 화면에서 동의하면, 앱이 해당 영상에서 재생되는 소리를 짧은 클립으로 나누어 텍스트 인식을 위해 선택한 음성 인식 API로 직접 보냅니다. 앱은 재생 중인 영상의 소리를 사용하며 마이크 녹음은 사용하지 않습니다. 확인 화면에 인식 모델과 인식문을 번역할 서비스가 표시됩니다.
- 음성 인식에는 기기에 저장한 OpenAI, Google Gemini, xAI, Groq, DeepSeek, OpenRouter, Qwen(싱가포르), Z.ai, MiniMax 중 선택한 서비스의 API 키가 필요합니다. ChatGPT나 다른 서비스에 연결했거나 기기 내 번역을 선택했어도 음성 인식 비용은 선택한 API 키의 계정에 청구될 수 있습니다. 인식문은 설정에 따라 선택한 번역 서비스로 보내거나 기기에서 번역합니다. 클라우드에서 번역할 때에는 해당 서비스의 사용량 또는 요금도 적용될 수 있습니다. [OpenAI API 요금](https://developers.openai.com/api/docs/pricing)
- 앱은 음성 클립과 인식문을 재생 중 메모리에서 처리하며 파일로 보관하지 않습니다. OpenAI Responses API를 이용할 때에는 응답 저장 옵션을 `store: false`로 지정합니다. 제공자의 처리와 보존에는 해당 서비스 및 계정 설정이 적용됩니다. [OpenAI API 데이터 관리](https://developers.openai.com/api/docs/guides/your-data)
- 앱을 벗어나도 영상이 계속 재생되면 전송이 이어질 수 있습니다. TL을 다시 눌러 중지하거나 영상을 닫으면 새 전송을 멈춥니다. 이 기기에서 음성 인식을 다시 시작하지 않으려면 **저장된 API 키 삭제**에서 음성 인식에 사용하는 API 키를 삭제하세요. 이미 서비스에 도달한 요청은 처리될 수 있습니다.

### ChatGPT 연결 및 개인 API 키

- ChatGPT 연결은 YouTube 로그인과 별개입니다. 외부 브라우저의 OpenAI 로그인·동의 화면에서 연결을 승인하면 기기의 임시 콜백으로 결과를 받습니다. 앱은 설치별 무작위 식별자와 인증 정보를 보내고, 계정 식별자, 제공된 이메일 주소, 등록 클라이언트 ID, 인증 토큰과 권한 정보를 받습니다. OpenAI에 모델 목록을 요청하고 필요하면 토큰을 갱신합니다. 번역은 ChatGPT 플랜의 사용량이나 크레딧에 반영될 수 있습니다.
- OpenAI API, Anthropic Claude, Google Gemini Developer API, xAI Grok, OpenRouter 또는 호환 API를 선택하면 해당 업체의 전송·과금 안내를 확인한 뒤 본인 API 키를 입력합니다. 선택한 업체의 모델 조회와 번역 요청을 인증할 때 사용합니다. 연결을 변경하면 자동 번역을 끕니다. 저장된 키는 연결별로 분리합니다. 이전에 연결한 ChatGPT 계정의 토큰은 **계정 관리**에서 로그아웃할 때까지 저장될 수 있습니다. [OpenAI 개인정보 처리방침](https://openai.com/ko-KR/policies/kr-privacy-policy/) · [Anthropic 개인정보 처리방침](https://www.anthropic.com/legal/privacy) · [Gemini API 약관과 데이터 처리](https://ai.google.dev/gemini-api/terms) · [xAI 개인정보 처리방침](https://x.ai/legal/privacy-policy) · [OpenRouter 개인정보 처리방침](https://openrouter.ai/privacy)
- ChatGPT 계정 정보와 토큰, 개인 API 키는 Android Keystore로 보호하는 앱 전용 암호화 저장소에 보관합니다. 앱 환경설정과 YouTube 사이트 데이터는 기기에 별도로 보관됩니다.

### 동의 철회 및 데이터 삭제

- 자동 번역만 중지하려면 설정에서 **자동 번역 끄기**를 선택하세요. 현재 클라우드 텍스트 번역 연결에서 수동과 자동 번역의 새 전송을 모두 중지하려면 **개인정보 안내 → 동의 철회**를 선택하세요. 개인 API 키를 사용하는 중이면 철회 시 저장한 키도 지웁니다. 이미 보낸 요청은 처리될 수 있습니다.
- ChatGPT 연결까지 해제하려면 **계정 관리**에서 연결한 계정을 각각 로그아웃하세요. 앱은 로컬 토큰을 먼저 지우고 갱신 토큰의 원격 폐기를 요청합니다. 원격 폐기를 확인할 수 없으면 ChatGPT 사용량 설정에서 앱 연결을 확인하세요. API 키 삭제는 기기의 복사본을 지웁니다. 키 자체를 폐기하려면 발급한 제공업체에서 삭제하세요. [ChatGPT 사용량 설정](https://chatgpt.com/settings/usage) · [OpenAI API 키 관리](https://platform.openai.com/api-keys)
- 로그아웃 후에도 재연결에 쓰이는 등록 정보와 계정 표시 정보가 남을 수 있습니다. 앱 설정과 내장 브라우저 사이트 데이터까지 지우려면 Android의 앱 정보에서 **저장공간 → 데이터 삭제**를 선택하거나 앱을 제거하세요. 외부 브라우저 로그인과 서비스에 이미 전달된 데이터는 각 브라우저나 서비스에서 관리합니다.

### 업데이트와 문의

앱을 열 때 GitHub 공개 릴리스에서 버전과 다국어 변경 내역을 확인합니다. 이 기능은 기본으로 켜져 있으며 앱 정보에서 끌 수 있습니다. 앱 기기 언어에 맞춰 표시하며 번역 모델을 호출하지 않습니다. 실행 시 확인을 꺼도 직접 확인하거나 자동 업데이트를 켠 경우에는 업데이트를 확인합니다. ‘지금 업데이트’는 자동 업데이트 설정과 별도로 최신 APK를 앱 전용 캐시에 받고 검증해 설치를 요청합니다. 종량제 연결은 다운로드 전에 확인합니다. 자동 업데이트는 기본적으로 꺼져 있습니다. 공식 Android ARM64 배포판에서 켜면 데이터 제한이 없는 Wi-Fi에서 GitHub의 공개 APK를 다운로드하고 앱 전용 캐시에 저장합니다. GitHub에는 IP 주소 등 일반 접속 정보가 전달됩니다. 요청에는 계정 정보, API 키, 시청 내역이 포함되지 않습니다. 설치를 완료하거나 자동 업데이트를 끄면 앱이 저장한 업데이트 파일을 삭제합니다.

개인정보 처리 및 열람·정정·삭제 문의는 **anonsteamer139@gmail.com**로 보내세요. [보안 제보 안내](SECURITY.md)

## English

**Account protection** — Translation features within this app share protection for the same credential. The app displays the most recent error for seven days. Local records include the time, error category, model, authentication method, random request ID, retry count and hold status. Protection records exclude source text, audio, keys and tokens. Locally keyed fingerprints prevent resending rejected inputs for up to 30 days. Clearing diagnostic history in settings preserves holds and duplicate protection. No cross-device sync.

Effective date **2026-12-20**

TubeLens counts API translation and sample requests and records token counts supplied by the provider in memory for the app session. These counters contain no API keys or source text. A connection test sends a sample to your selected provider and may incur charges.

### Using YouTube

When you listen to a playlist or Mix with the screen off and both autoplay and ad blocking enabled, TubeLens may load the next track’s page and media from YouTube before playback. This can use data even if you stop before the next track starts. Turn off autoplay to avoid this preloading.

When YouTube marks a GIF as unsupported in Shorts comments, TubeLens requests image details from YouTube using the comment page identifier and client version. This lookup omits login cookies and authentication headers. TubeLens loads matching images from YouTube’s image server. It does not send GIF data to the translation provider.

TubeLens connects directly to YouTube in its embedded browser. Google and YouTube can receive data such as searches, videos played, cookies, IP addresses and browser details. YouTube receives the comments, replies, and live chat messages you post. Enter your Google credentials on the Google sign-in page. Google account settings and YouTube policies govern your YouTube session and viewing and search history. [Google Privacy Policy](https://policies.google.com/privacy)

For the previous-video button, the player keeps up to 30 recent watch links in YouTube session storage for that player window. Each link includes the video ID and, where applicable, the playlist ID and position. TubeLens does not send this list to translation services.

### On-device translation

On-device translation is optional. When you install a model, Hugging Face and its CDN receive a request for that model and connection information such as your IP address. TubeLens checks the file size and SHA-256 before installation in private app storage. Disconnecting keeps the file. Use Delete to remove it.

On-device text translation processes the original text on your device. If it fails, the text stays on your device. If you separately start TL speech translation, its recognition step sends video audio to the selected speech recognition API. YouTube playback and app updates still use the internet. Switching modes keeps saved credentials and model choices and disables automatic translation.

### Data used for cloud translation

- After you consent, selecting **Translate** sends the chosen title or description to the connected translation service. Automatic translation starts off. Auto-generated captions are eligible only if you allow them. Captions in the target language are not sent. When you enable translation for a category, TubeLens can send captions from the current position and up to about one minute ahead, visible comments and replies, or visible live chat messages. If you enable **Pretranslate up to 6 comments below the screen**, it can also send up to 6 already-loaded comments just below the visible area of the open comments pane. The option is off by default and skips hidden replies and closed panels. For a visible collapsed comment, the full text already loaded by YouTube may be sent.
- With automatic chat translation on, **Delay video for speech translation** and **Sync chat with delayed video** together allow TubeLens to pretranslate messages it temporarily holds in the open chat panel until playback catches up. TubeLens prioritizes visible messages and adds up to four held messages to a batch. In cloud mode, it may send the text of those messages to your connected service before you see them.
- Requests contain the selected model, target language, translation instructions, source text and credentials for the connected service. Caption language and reasoning settings can be included when applicable. Text translation requests exclude YouTube sign-in details, cookies, watch history and video or audio files. Names, links, mentions and timestamps in the text itself can be included.
- Automatic translation skips comment and chat messages when it detects common email address, phone number or API key patterns. Other contact formats and personal information in the source text can still be sent. Avoid translating sensitive information or children's personal information. Turn off automatic translation where that material could appear.
- Requests go directly from your device to the connected API. OpenAI translation requests specify `store: false` for response storage. OpenRouter forwards text to an upstream provider that serves the selected model. Services that receive requests can also receive connection data such as your IP address. Their policies and your account settings govern processing and retention. TubeLens caches source text and translations in memory while running.
- The translation prompt is stored on this device. Cloud translations send it with the text to your selected provider. It stays in effect when you change providers. Keep secrets and personal details out of the prompt. You can clear it in Settings.
- For a comment, reply, or live chat draft, translation starts only when you choose a language and select **Translate** in the draft dialog. In cloud mode, TubeLens sends the current draft and translation settings to the service you consented to use. In on-device mode, it processes the draft on your device. TubeLens does not post on your behalf.

### TL speech translation

- When you tap TL during playback and approve the prompt, TubeLens sends short audio clips from the current video directly to the selected speech recognition API for transcription. TubeLens uses the video's playback audio and does not record the microphone. The prompt shows the transcription model and where recognized text will be translated.
- Transcription requires a key saved on your device for OpenAI, Google Gemini, xAI, Groq, DeepSeek, OpenRouter, Qwen (Singapore), Z.ai or MiniMax. The account associated with that key may be billed for transcription even if you are connected to ChatGPT or another service or use on-device translation. TubeLens sends the transcript to your chosen translation service or translates it on your device, depending on your settings. A cloud translation service may also count the requests toward usage or charges. [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)
- TubeLens processes audio clips and transcripts in memory during playback and does not keep them as files. TubeLens sets `store: false` when it calls the OpenAI Responses API. Providers' data handling and retention depend on the service and your account settings. [OpenAI API data controls](https://developers.openai.com/api/docs/guides/your-data)
- If video playback continues after you leave the app, audio transmission can continue. Tap TL again or close the video to stop new sends. To prevent future speech recognition on this device, remove the API key used for transcription using **Delete saved API key**. A service may still process requests it has already received.

### ChatGPT connection and personal API keys

- ChatGPT connects separately from YouTube. You approve the connection on OpenAI's sign-in and authorization page in an external browser, which returns the result through a temporary callback on your device. TubeLens sends a random installation identifier and authentication data. It receives an account identifier, an email address when supplied, a registration client ID, authentication tokens and granted permissions. It requests the model list and refreshes tokens as needed. Translations may count toward your ChatGPT plan usage or credits.
- Choose OpenAI API, Anthropic Claude, Google Gemini Developer API, xAI Grok, OpenRouter or a compatible API. Review the provider’s data transfer and billing notice and enter your own API key. TubeLens keeps saved keys separate by connection and disables automatic translation on a switch. Tokens for existing ChatGPT connections can stay stored until you sign out of each account under **Manage accounts**. [OpenAI Privacy Policy](https://openai.com/policies/privacy-policy/) · [Anthropic Privacy Policy](https://www.anthropic.com/legal/privacy) · [Gemini API Terms and data handling](https://ai.google.dev/gemini-api/terms) · [xAI Privacy Policy](https://x.ai/legal/privacy-policy) · [OpenRouter Privacy Policy](https://openrouter.ai/privacy)
- TubeLens uses Android Keystore to protect encrypted, app-private storage for ChatGPT account data, tokens and the personal API key. Settings and YouTube site data are stored separately on the device.

### Withdraw consent and remove data

- In settings, turn off automatic translation to stop automatic sends. To stop new manual and automatic text translation requests for the active cloud connection, select **Privacy notice → Withdraw consent**. Withdrawing while using a personal API key also deletes the saved key. Requests already sent can still complete.
- To disconnect ChatGPT, sign out of each linked account under **Manage accounts**. TubeLens clears the local tokens before requesting revocation of the refresh token. If revocation cannot be confirmed, check the app connection in ChatGPT usage settings. Deleting an API key in TubeLens clears the copy on your device. Revoke the key with its issuing provider to invalidate it. [ChatGPT usage settings](https://chatgpt.com/settings/usage) · [OpenAI API keys](https://platform.openai.com/api-keys)
- Registration and account display information can remain after sign-out to support reconnection. To erase it along with app preferences and embedded browser site data, use Android's app settings to clear TubeLens storage or uninstall TubeLens. Manage external browser sessions and data already sent to services in the relevant browser or service.

### Updates and contact

TubeLens checks public GitHub releases for versions and multilingual release notes on opening by default. You can turn this off in About. The app selects the language locally without contacting a translation model. Manual checks and separately enabled automatic updates can still contact GitHub. Update now downloads the latest available APK to private cache, verifies it and requests installation independently of the automatic update setting. It asks before downloading over a metered connection. Automatic updates are off by default. When enabled on the official Android ARM64 build, TubeLens downloads the public APK from GitHub over unmetered Wi-Fi and stores it in its private cache. GitHub receives ordinary connection information such as your IP address. The requests include no account information, API keys or watch history. TubeLens deletes its cached update when installation finishes or automatic updates are turned off.

For privacy inquiries, including requests to access, correct or delete personal data, contact **anonsteamer139@gmail.com**. [Security reporting](SECURITY.md)

## 호환 API · Compatible APIs

DeepSeek, Qwen(싱가포르), Kimi, GLM, MiniMax, Groq 또는 직접 입력한 HTTPS 서비스로 연결할 수 있습니다. 선택한 서버에 인증용 키와 모델 조회 또는 번역에 필요한 데이터를 보냅니다. 예문 테스트도 사용량에 포함될 수 있습니다. 신뢰하는 서버와 전용 키를 사용하세요. URL에 비밀 정보를 넣지 마세요. 연결을 전환해도 기존 키는 남습니다. **저장된 API 키 삭제**에서 비활성 연결을 선택하면 다시 동의하거나 서버에 요청하지 않고 키를 지울 수 있습니다.

You can connect to DeepSeek, Qwen (Singapore), Kimi, GLM, MiniMax, Groq or a custom HTTPS endpoint. That service receives the authentication key and the model listing or translation request, including any test sentence you choose to send. Tests can incur API charges. Only use a trusted server and a dedicated key. Keep credentials out of the URL. Switching preserves saved keys. Use **Delete saved API key** to remove an inactive key without renewing consent or making a network request.

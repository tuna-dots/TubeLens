# TubeLens Desktop 개인정보 처리 안내 · Privacy notice

[한국어](#한국어) · [English](#english)

## 한국어

**계정 보호** — 이 PC의 같은 사용자로 실행하는 도우미와 음성 비교판은 동일한 제공업체·인증 정보에 대해 보호 상태를 공유합니다. 최근 7일간 오류 기록을 인증 정보별로 최대 40건 유지합니다. 기기에 오류 시각·분류, 모델, 인증 방식, 임의의 요청 ID, 재시도 횟수와 중단 상태를 기록합니다. 원문·음성·키·토큰은 보호 기록에 보관하지 않습니다. 이미 거절된 요청은 기기별 비밀값으로 만든 지문으로 최대 30일간 재전송을 방지합니다. 설정에서 진단 기록을 지워도 중단 상태와 재전송 방지는 유지됩니다. 다른 기기와 동기화하지 않습니다.

동영상 지연을 켜고 TL 음성 인식을 사용하면 영상과 소리를 브라우저 메모리에 잠시 보관합니다. 지연용 영상은 외부에 전송하거나 파일로 저장하지 않습니다. 채팅 동기화에는 재생 시점과 메시지 도착 시점을 사용합니다. 선택한 음성 인식 및 번역 서비스에는 아래와 같이 데이터가 전송될 수 있습니다.

**선택형 음성 인식** — 플레이어에서 TL을 누르고 해당 영상에 동의하면 영상의 오디오 트랙을 짧게 나눠 처리합니다. 마이크나 다른 탭의 소리는 입력으로 쓰지 않습니다. 로컬 Whisper를 선택하면 음성은 이 PC에서 처리하며 클라우드 음성 인식을 선택하면 오디오 조각이 OpenAI, Google Gemini, xAI, Groq, DeepSeek, OpenRouter, Qwen(싱가포르), Z.ai, MiniMax 중 선택한 서비스로 전송됩니다. 인식 결과는 별도로 선택한 자막 번역 제공자에게 보냅니다. 두 과정에서 각각 사용량이 발생할 수 있습니다. 원본 소리와 받아쓰기는 파일로 남기지 않습니다. 현재 영상의 번역 자막과 채팅 일부는 되감기와 반복 재생을 위해 메모리에만 보관하며, TL을 껐다 켜도 재사용할 수 있습니다. 다른 영상으로 이동하거나 페이지를 새로고침하면 초기화됩니다. 중지해도 이미 제출한 요청은 회수할 수 없습니다. 다른 탭을 보는 동안에도 승인한 영상의 처리가 계속되며 API 요금이 발생할 수 있습니다. TL을 다시 누르면 중지합니다. 승인 정보는 현재 탭의 해당 영상과 번역 설정에 한해 메모리에 보관하며 새로고침하면 초기화됩니다.

시행일 **2026-12-18** · TubeLens Desktop 0.1.46

API 번역과 연결 시험의 요청 횟수 및 제공자가 응답에 포함한 토큰 수를 브라우저의 로컬 저장소에 집계합니다. 이 통계에는 API 키와 번역 원문을 저장하지 않습니다. 시험은 선택한 서비스에 예문을 보내며 비용이 발생할 수 있습니다.

### YouTube 이용과 번역

- 브라우저가 YouTube 로그인, 페이지 로드와 재생을 처리합니다. Google과 YouTube는 검색, 재생, 댓글 작성 등 서비스 이용에 수반되는 정보를 받을 수 있습니다. 확장은 지원되는 YouTube 영상 페이지와 채팅에서 번역에 필요한 콘텐츠를 읽습니다. [Google 개인정보처리방침](https://policies.google.com/privacy?hl=ko)
- 전송에 동의하고 영상 제목이나 설명 옆의 **번역**을 누르면 해당 문구를 보냅니다. 자동 번역은 처음에 꺼져 있습니다. 자동 생성 자막은 별도로 허용한 경우에만 번역 대상에 포함합니다. 출력 언어와 같은 자막은 전송하지 않습니다. 자동 번역을 켠 항목에서는 자막의 현재 구간과 앞으로 최대 약 60초, 화면에 보이는 댓글·답글 또는 실시간 채팅 메시지를 보낼 수 있습니다. 영상 지연과 채팅 동기화를 함께 켜면 이미 수신해 표시를 기다리는 채팅도 미리 전송할 수 있습니다. 표시 전 나가더라도 이미 보낸 요청은 사용량에 포함될 수 있습니다. **스크롤하기 전에 아래 댓글 최대 6개 미리 번역**을 켜면 열린 댓글창의 화면 바로 아래에서 이미 불러온 댓글도 최대 6개까지 보낼 수 있습니다. 이 옵션은 기본값이 꺼짐이며, 화면에 일부만 보이는 긴 댓글은 해당 댓글에 이미 불러온 본문 전체를 나누어 보낼 수 있습니다. 숨겨진 답글이나 닫힌 댓글창은 제외합니다.
- 번역 프롬프트는 기기에 저장됩니다. 클라우드 번역을 선택하면 저장한 지침도 번역 요청과 함께 해당 서비스로 전송됩니다. 연결을 바꿔도 유지되므로 비밀 정보나 개인정보를 입력하지 마세요. 설정에서 지침을 삭제할 수 있습니다.
- 초안 번역은 댓글·답글·실시간 채팅 입력란의 **번역** 창에서 언어를 고르고 **번역**을 눌렀을 때만 요청합니다. 현재 초안과 번역에 필요한 설정을 연결 프로그램에 전달합니다. 클라우드 모드에서는 동의한 서비스로 전송되고, Ollama 모드에서는 이 기기에서 처리됩니다. TubeLens는 사용자를 대신해 게시하지 않습니다.
- 흔한 이메일 주소, 전화번호, API 키 패턴이 감지된 댓글·채팅 메시지는 자동 번역에서 제외됩니다. 다른 형식의 연락처, 이름, 링크나 그 밖의 개인정보는 원문에 포함되어 전송될 수 있습니다. 민감한 정보나 아동의 개인정보가 들어간 문구는 번역하지 말고, 그런 내용이 나타날 수 있는 영상에서는 자동 번역을 끄세요.
- 확장은 텍스트, 번역 지침, 대상 언어와 선택한 모델을 로컬 연결 프로그램에 전달합니다. YouTube 쿠키, 로그인 정보, 자막 요청 헤더, 시청 기록과 영상·음성은 텍스트 번역 요청에서 제외합니다.
- ChatGPT나 개인 API 키로 클라우드 번역을 선택하면 연결 프로그램이 동의한 서비스의 HTTPS 주소로 요청을 보냅니다. 모델 조회와 번역은 ChatGPT 접근 토큰 또는 선택한 공급자의 API 키로 인증합니다. OpenAI 번역은 `store: false`로 요청합니다. 서비스는 IP 주소 등 접속 정보를 받을 수 있으며 처리와 보존에는 해당 정책과 계정 설정이 적용됩니다. OpenRouter를 선택하면 OpenRouter가 선택한 모델을 호스팅하는 서비스에 번역 텍스트를 전달합니다. [OpenAI](https://openai.com/ko-KR/policies/kr-privacy-policy/) · [Anthropic](https://www.anthropic.com/legal/privacy) · [Gemini API](https://ai.google.dev/gemini-api/terms) · [xAI](https://x.ai/legal/privacy-policy) · [OpenRouter](https://openrouter.ai/privacy)

### Ollama 로컬 번역

- Ollama를 선택하면 연결 프로그램이 RAM과 가용 RAM, 감지 가능한 VRAM, 모델 저장 위치의 여유 공간, 프로세서 코어 수, 운영체제와 통합 메모리 여부를 확인합니다. 설치된 로컬 모델 목록도 조회합니다. 이 정보는 기기 내에서 모델을 표시하고 추천하는 데 사용하며 기기 식별자는 수집하지 않습니다.
- 로컬 번역 전용 동의에 체크하면 연결 프로그램이 이 기기의 Ollama 루프백 주소 `127.0.0.1:11434`에 번역 요청을 보냅니다. TubeLens는 번역에 로컬 실행을 지정하는 `:local`을 사용하며 Ollama 클라우드 모델로 전환하지 않습니다. 이 기능은 `:local`을 지원하는 Ollama 버전이 필요합니다. [Ollama 로컬 FAQ](https://docs.ollama.com/faq)
- 모델 설치를 요청하면 Ollama가 인터넷에서 모델 파일을 내려받습니다. 다운로드 서버에는 선택한 모델과 IP 주소 등 일반 접속 정보가 전달될 수 있습니다. 모델 다운로드 요청에는 번역 원문과 번역문이 포함되지 않습니다.

### 연결 및 로컬 저장소

- ChatGPT 연결은 OpenAI 로그인·동의 화면과 기기 내 임시 콜백을 사용합니다. 연결 프로그램은 OpenAI에 OS 사용자별 무작위 등록 식별자와 인증 정보를 보내고 ID 토큰을 검증합니다. 번역은 ChatGPT 플랜 사용량이나 크레딧에 반영될 수 있습니다.
- Windows에서 확장은 해당 브라우저 프로필의 무작위 UUID를 로컬 확장 저장소(`storage.local`)에 보관합니다. 연결 프로그램은 ChatGPT 갱신 토큰, OpenAI가 허용한 권한 범위와 계정 확인용 메타데이터를 현재 Windows 사용자의 DPAPI로 암호화해 `~/.tubelens-desktop/<호스트 폴더>/session-<uuid>.dpapi`에 저장합니다. 접근 토큰은 연결 프로그램의 메모리에 보관합니다. 비밀번호는 OpenAI 로그인 화면에서만 입력합니다.
- 연결 프로그램은 개인 API 키를 선택한 공급자에만 인증 헤더로 보냅니다. Windows에서는 같은 Windows 사용자의 DPAPI로 키를 보호해 `~/.tubelens-desktop/<호스트 폴더>/api-keys/` 아래에 해당 브라우저 프로필의 암호화된 파일을 저장합니다. API 키와 ChatGPT 토큰은 브라우저 확장 저장소에 저장하지 않습니다.
- Windows에서는 같은 브라우저 프로필에서 전송 동의가 유효할 때 모델 목록을 조회하거나 번역을 요청하면 저장된 연결을 복원합니다. macOS와 Linux에서는 토큰과 키를 연결 프로그램의 메모리에만 보관하므로 연결 프로그램이 종료되면 다시 연결해야 합니다.
- 브라우저는 확장 저장소에 언어, 모델, 번역 옵션과 동의를 보관합니다. 원문과 번역문은 페이지 메모리에서 일시적으로 처리합니다. `~/.tubelens-desktop/`의 `chatgpt-client.json`과 `chatgpt-host.json`에 발급 클라이언트 ID와 무작위 호스트 ID, 재연결 계정을 확인할 SHA-256 해시가 남습니다. 같은 OS 사용자에서 TubeLens 브라우저 연결 프로그램들이 이 등록 정보를 공유합니다.

### 동의 철회와 데이터 삭제

- 로컬 번역으로 전환하면 이전 클라우드 연결과 동의, 모델 선택을 보관합니다. 해당 클라우드 서비스를 다시 선택하면 보관한 연결을 복원합니다. macOS와 Linux에서 인증 정보는 연결 프로그램이 실행 중일 때만 유지됩니다. 다른 클라우드로 전환해도 연결별로 보관합니다. 연결을 지우려면 해당 서비스에서 로그아웃하거나 키를 삭제하세요. 번역 방식을 바꿀 때마다 자동 번역은 꺼집니다.
- **연결 해제 및 동의 철회**를 선택하면 추가 전송을 중지하고 자동 번역과 모델 선택을 초기화합니다. Windows에서는 해당 프로필에 저장된 ChatGPT 연결도 삭제합니다. 갱신 토큰을 가져올 수 있으면 OpenAI에 원격 폐기를 요청합니다. 원격 폐기를 확인할 수 없으면 ChatGPT 설정에서 TubeLens 연결을 확인하세요. 이미 보낸 요청은 처리될 수 있습니다. [ChatGPT 사용량 설정](https://chatgpt.com/settings/usage)
- **API 키 삭제**는 기기의 복사본을 지우고 동의를 철회합니다. 키 자체를 폐기하려면 발급한 공급자의 계정에서 삭제하세요. TubeLens를 제거하려면 연결했던 클라우드 서비스를 선택해 연결을 해제한 뒤 확장과 연결 프로그램을 제거하세요. Windows에서 확장만 제거하면 암호화된 인증 정보 파일이 남을 수 있습니다. 공유 호스트의 마지막 등록을 제거하면 남은 인증 정보 파일이 삭제됩니다. 두 ChatGPT 등록 파일은 연결 해제나 제거 후에도 남으므로, 같은 OS 사용자에서 더 이상 TubeLens를 사용하지 않을 때 직접 삭제할 수 있습니다. [설치 및 제거](PC.md?v=0.1.46#제거)
- TubeLens에서 로컬 번역 동의를 철회하거나 TubeLens를 제거해도 Ollama에 설치된 모델은 남습니다.

### 업데이트와 문의

릴리스 저장소가 설정된 빌드는 수동으로 또는 사용자가 허용한 경우 브라우저 시작 시 24시간에 최대 한 번 GitHub 공개 릴리스를 확인합니다. 자동 설치는 기본적으로 꺼져 있습니다. 사용자가 수동 또는 자동 설치를 선택하면 지원되는 설치의 연결 프로그램이 GitHub에서 공개 업데이트 파일과 검증 자료를 내려받습니다. GitHub에는 IP 주소 등 일반 접속 정보가 전달됩니다. 업데이트 확인과 다운로드에 시청 내역, 번역 텍스트, 로그인 정보 또는 API 키를 첨부하지 않습니다. 업데이트 선택과 확인 시각 및 상태는 브라우저의 로컬 저장소에 보관합니다.

개인정보 열람·정정·삭제나 보안 문제를 문의하려면 **anonsteamer139@gmail.com**로 비공개로 보내 주세요. 보안 제보에는 TubeLens 버전, OS·브라우저, 문제를 발견한 조건과 영향을 적고, 토큰·키·쿠키·개인정보는 가려 주세요.

## English

**Account protection** — The helper and local voice lab share protection for the same provider and credential under this OS user. Each protected identity retains up to 40 error events from the last seven days. Local records include the time, error category, model, authentication method, random request ID, retry count and hold status. Protection records exclude source text, audio, keys and tokens. Locally keyed fingerprints prevent resending rejected inputs for up to 30 days. Clearing diagnostic history in settings preserves holds and duplicate protection. No cross-device sync.

With video delay enabled, TL speech recognition temporarily buffers audio and video in browser memory. TubeLens does not upload the buffered video or save it as a file. Chat synchronization uses playback and message arrival times. The selected speech and translation providers may still receive data as described below.

**Optional speech recognition** — Press TL and confirm for the current video to process short audio chunks from its media track. The extension does not access the microphone or other tabs. Local Whisper processes audio on this PC. Cloud recognition sends audio chunks to the selected provider (OpenAI, Google Gemini, xAI, Groq, DeepSeek, OpenRouter, Qwen (Singapore), Z.ai or MiniMax). The assigned caption provider receives the transcript. Both stages can incur usage charges. TubeLens does not save audio or transcripts to disk. A bounded cache of translated captions and chat stays in memory for seeking and replay. It can survive toggling TL and resets on video change or page reload. Stopping cannot recall a submitted request. Processing and any associated API charges continue for the selected video when you switch tabs. Press TL again to stop. Confirmation is remembered in memory for this document, video and translation route only. Reloading the page clears it.

Effective date **2026-12-18** · TubeLens Desktop 0.1.46

TubeLens counts API translation and sample requests and records token counts supplied by the provider in local browser storage. These counters contain no API keys or source text. A connection test sends a sample to your selected provider and may incur charges.

### Using YouTube and translation

- Your browser handles YouTube sign-in, page loads and playback. Google and YouTube can receive information from searches, playback, comments and other use of their services. The extension reads content for translation on supported video and chat pages. [Google Privacy Policy](https://policies.google.com/privacy)
- After you consent, choosing **Translate** beside a video title or description sends that text. Automatic translation starts off. Auto-generated captions are eligible only if you allow them. Captions in the target language are not sent. When you enable translation for a category, TubeLens can send captions from the current position and up to about 60 seconds ahead, visible comments and replies, or visible live chat messages. Messages waiting for synchronized display during delayed playback may also be sent ahead of time for automatic chat translation. Requests can count toward usage even if you leave before seeing the messages. If you enable **Pretranslate up to 6 comments below the screen**, it can also send up to 6 already-loaded comments just below the visible area of the open comments pane. The option is off by default and skips hidden replies and closed panels. For a visible collapsed comment, the full loaded text may be sent in parts.
- The translation prompt is stored on this device. Cloud translations send it with the text to your selected provider. It stays in effect when you change providers. Keep secrets and personal details out of the prompt. You can clear it in Settings.
- Draft translation runs only when you choose a language and select **Translate** in the comment, reply, or live chat draft dialog. TubeLens passes the current draft and translation settings to the local helper. In cloud mode, the helper sends the request to the service you consented to use. In Ollama mode, it is processed on this computer. TubeLens does not post on your behalf.
- Automatic translation skips comment and chat messages when it detects common email address, phone number or API key patterns. Other contact formats, names, links and personal information in the source text can still be sent. Avoid translating sensitive information or children's personal information. Turn off automatic translation where that material could appear.
- The extension passes text, translation instructions, the target language and the selected model to the local helper. Text translation requests exclude YouTube cookies, sign-in details, caption request headers, watch history and video or audio.
- If you choose cloud translation with ChatGPT or a personal API key, the helper sends requests over HTTPS to the service you consented to use. The helper authenticates model listing and translation requests with a ChatGPT access token or the selected provider’s API key. OpenAI translation requests specify `store: false`. Services can receive connection data such as your IP address. Each service’s policies and your account settings govern processing and retention. If you select OpenRouter, it sends translation text to a service that hosts the selected model. [OpenAI](https://openai.com/policies/row-privacy-policy/) · [Anthropic](https://www.anthropic.com/legal/privacy) · [Gemini API](https://ai.google.dev/gemini-api/terms) · [xAI](https://x.ai/legal/privacy-policy) · [OpenRouter](https://openrouter.ai/privacy)

### Local translation with Ollama

- When you choose **On this computer · Ollama**, the helper checks total and available RAM, detectable VRAM, free space at the model storage location, processor core count, operating system and unified memory availability. It also lists locally installed models. This information stays on the device and helps TubeLens list and recommend models. The helper does not collect device identifiers in this check.
- After you consent to local translation, the helper sends translation requests to Ollama on this device at the loopback address `127.0.0.1:11434`. TubeLens uses the `:local` suffix to require local execution and does not fall back to Ollama cloud models. This requires an Ollama version that supports `:local`. [Ollama local FAQ](https://docs.ollama.com/faq)
- When you request a model installation, Ollama downloads the model files from the internet. The download server can receive the selected model and ordinary connection information such as your IP address. Model download requests exclude translation source text and output.

### Connections and local storage

- ChatGPT sign-in uses OpenAI's sign-in and authorization page and a temporary callback on the device. The helper sends a random registration identifier for the OS user and authentication data to OpenAI and validates the ID token. Translations may count toward your ChatGPT plan usage or credits.
- On Windows, the extension keeps a random UUID for the browser profile in local extension storage (`storage.local`). The helper encrypts the ChatGPT refresh token, granted scope and account binding metadata using Windows Data Protection API (DPAPI) for the current Windows user. It saves them in `~/.tubelens-desktop/<host folder>/session-<uuid>.dpapi`. The helper keeps access tokens in memory. You enter your password only on OpenAI’s sign-in page.
- The helper sends personal API keys in an authentication header only to the selected provider. On Windows, it protects the key with DPAPI for the current user and saves the browser profile’s encrypted file under `~/.tubelens-desktop/<host folder>/api-keys/`. Browser extension storage holds neither API keys nor ChatGPT tokens.
- On Windows, when consent is in effect, the helper restores the saved connection for the same profile when you request the model list or an authorized translation. On macOS and Linux, the helper keeps tokens and keys in memory. Connect again after the helper exits.
- The browser's extension storage holds your language, model, translation settings and consent. The page temporarily handles source text and translations in memory. The files `chatgpt-client.json` and `chatgpt-host.json` in `~/.tubelens-desktop/` retain the issued client ID, random host ID and a SHA-256 hash to verify the account when you reconnect. TubeLens browser helpers under the same OS user share this registration data.

### Withdraw consent and remove data

- Switching to local translation keeps the previous cloud connection, consent and model selection. Select that cloud service again to restore the connection. On macOS and Linux, credentials are available while the helper is still running. Switching cloud services also keeps separate connections. To remove one, select that service and sign out or delete its key. Automatic translation turns off each time you switch services.
- Select **Disconnect and withdraw consent** to stop new sends and reset automatic translation and model selection. On Windows, this also deletes the saved ChatGPT connection for that profile. If the helper can obtain a refresh token, it requests revocation from OpenAI. If revocation cannot be confirmed, check the TubeLens connection in ChatGPT settings. Requests already sent can still complete. [ChatGPT usage settings](https://chatgpt.com/settings/usage)
- Select **Delete API key** to clear the local copy and withdraw consent. Revoke the key with its issuer to invalidate it. To uninstall TubeLens, select the cloud service you connected to and disconnect before removing the extension and helper. Removing only the extension on Windows can leave encrypted credential files behind. Removing the last registration for a shared host deletes any remaining credential files. The two ChatGPT registration files survive disconnection and uninstallation. You can delete them when that OS user no longer uses TubeLens. [Install and uninstall](PC.md?v=0.1.46#uninstall)
- Withdrawing local translation consent or uninstalling TubeLens leaves the installed models in Ollama.

### Updates and contact

Builds with a configured release repository check public GitHub releases on request or, with user permission, at browser startup at most once every 24 hours. Automatic installation is off by default. If you choose manual or automatic installation, the helper on supported installations downloads public update files and verification material from GitHub. GitHub receives ordinary connection information such as your IP address. Update checks and downloads exclude viewing history, translation text, login information and API keys. Update preferences, check times and status are stored locally in the browser.

To ask about access, correction or deletion of personal data, or to report a security issue privately, contact **anonsteamer139@gmail.com**. For security reports, include the TubeLens version, OS, browser, conditions and impact. Redact tokens, keys, cookies and personal information.

## 호환 API · Compatible APIs

DeepSeek, Qwen(싱가포르), Kimi, GLM, MiniMax, Groq 또는 직접 입력한 HTTPS 서비스로 연결할 수 있습니다. 선택한 서버에 인증용 키와 모델 조회 또는 번역에 필요한 데이터를 보냅니다. 예문 테스트도 사용량에 포함될 수 있습니다. 신뢰하는 서버와 전용 키를 사용하세요. URL에 비밀 정보를 넣지 마세요. 연결을 전환해도 기존 키가 남으므로 지우려면 해당 연결에서 키를 삭제하세요.

You can connect to DeepSeek, Qwen (Singapore), Kimi, GLM, MiniMax, Groq or a custom HTTPS endpoint. That service receives the authentication key and the model listing or translation request, including any test sentence you choose to send. Tests can incur API charges. Only use a trusted server and a dedicated key. Keep credentials out of the URL. Switching preserves saved connections. Select the relevant connection to delete its key.

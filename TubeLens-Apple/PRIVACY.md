# TubeLens for Safari 개인정보 처리 안내 · Privacy notice

[한국어](#한국어) · [English](#english)

## 한국어

시행일 **2026-12-14**

### YouTube 이용과 번역

- Safari가 YouTube 로그인, 페이지 로드와 재생을 처리합니다. Google과 YouTube는 검색, 재생, 댓글 작성 등 서비스 이용에 수반되는 정보를 받을 수 있습니다. TubeLens는 허용된 YouTube 페이지와 채팅에서 번역에 필요한 콘텐츠를 읽습니다. [Google 개인정보처리방침](https://policies.google.com/privacy?hl=ko)
- Safari 확장에서 전송에 동의하고 **번역**을 누르면 선택한 제목 또는 설명을 보냅니다. 자동 번역은 처음에 꺼져 있습니다. 켠 항목에서는 자막의 현재 구간과 앞으로 최대 약 35초, 화면에 보이는 댓글·답글 또는 실시간 채팅 본문을 보낼 수 있습니다. **자동 생성 자막 허용**을 켜면 전송하는 자막에 YouTube의 자동 생성 자막이 포함될 수 있습니다.
- 흔한 이메일 주소, 전화번호, API 키 패턴이 감지된 댓글·채팅 메시지는 자동 번역에서 제외됩니다. 다른 형식의 연락처, 이름, 링크나 그 밖의 개인정보는 원문에 포함되어 전송될 수 있습니다. 민감한 정보나 아동의 개인정보가 들어간 문구는 번역하지 말고, 그런 내용이 나타날 수 있는 영상에서는 자동 번역을 끄세요.
- 확장의 네이티브 코드는 선택한 텍스트, 모델, 대상 언어와 번역 지침을 Safari에서 동의한 공급자에게 전송합니다. 해당 공급자는 IP 주소 등 일반 접속 정보도 받을 수 있습니다. YouTube 로그인 정보, 쿠키, 시청 기록, 영상·음성은 번역 요청에서 제외합니다. ChatGPT와 OpenAI API 경로에서는 응답 저장 옵션을 `store: false`로 지정합니다. [OpenAI 개인정보 처리방침](https://openai.com/ko-KR/policies/kr-privacy-policy/) · [Anthropic 개인정보 처리방침](https://www.anthropic.com/legal/privacy) · [Gemini API 약관](https://ai.google.dev/gemini-api/terms) · [xAI 개인정보 처리방침](https://x.ai/legal/privacy-policy)
- OpenRouter를 선택하면 OpenRouter가 선택한 모델의 호스팅 공급자에게 원문을 전달합니다. OpenRouter 설정과 해당 공급자의 약관 및 보존 정책이 적용됩니다. [OpenRouter 개인정보 처리방침](https://openrouter.ai/privacy) · [OpenRouter 공급자 라우팅](https://openrouter.ai/docs/guides/routing/provider-selection)

### 연결 및 기기 내 보관

- ChatGPT는 OpenAI 로그인·동의 화면과 기기 내 임시 콜백으로 연결합니다. 앱은 기기별 무작위 식별자, 등록 클라이언트 ID 및 인증 정보를 사용하고 ID 토큰에서 계정 식별자를 확인합니다. 확장은 모델 조회와 번역에 접근 토큰을 사용하고 필요한 경우 갱신합니다. 번역은 ChatGPT 플랜 사용량이나 크레딧에 반영될 수 있습니다.
- TubeLens 앱에서 OpenAI API, Anthropic Claude, Google Gemini Developer API, xAI Grok, OpenRouter 중 한 공급자를 고르고 전송·과금 안내를 읽은 뒤 개인 키 하나를 저장할 수 있습니다. 앱과 확장의 네이티브 코드가 공유하는 기기 전용 키체인에 ChatGPT 계정 식별자·토큰과 공급자에 연결된 API 키를 별개 항목으로 보관합니다. 기기가 잠금 해제되어 있을 때 접근할 수 있습니다. 확장은 일치하는 공급자에 모델 목록을 요청하거나 번역을 요청할 때 해당 키를 인증 헤더로 사용합니다.
- TubeLens 앱에는 재연결에 쓰이는 등록 클라이언트 ID, 무작위 호스트 ID 및 계정 확인용 해시가 남습니다. Safari 확장은 언어, 번역 옵션, 공급자, 모델, 동의와 연결 구분용 무작위 ID를 저장합니다. 원문과 번역 결과는 페이지 메모리에서 일시적으로 처리합니다. 같은 기기의 다른 Safari 프로필에서도 공유 키체인의 연결에 각각 동의해 사용할 수 있습니다.

### 동의 철회와 삭제

- Safari 확장 메뉴에서 **Safari 전송 동의 철회**를 선택하면 해당 Safari 프로필의 새 번역 전송을 중지합니다. 공급자를 바꾸거나 키를 교체하면 다시 동의해야 합니다. Safari에서 공급자를 바꾸면 모델 선택과 자동 번역도 초기화됩니다. 이미 보낸 요청은 처리될 수 있습니다.
- TubeLens 앱에서 ChatGPT 연결을 해제하면 공유 키체인에서 계정과 토큰을 지우고 OpenAI에 갱신 토큰의 원격 폐기를 요청합니다. 원격 폐기를 확인할 수 없으면 ChatGPT 설정에서 TubeLens 연결을 확인하세요. 같은 기기에서 이 연결을 사용 중인 다른 Safari 프로필도 다시 연결해야 합니다. [ChatGPT 사용량 설정](https://chatgpt.com/settings/usage)
- TubeLens 앱에서 **API 키 삭제**를 선택하면 공유 키체인의 복사본을 지웁니다. 키 자체를 폐기하려면 발급한 공급자의 콘솔을 이용하세요.

### 업데이트와 문의

릴리스 저장소가 설정된 빌드에서 **업데이트 확인**을 누르면 GitHub 공개 릴리스를 확인합니다. GitHub에는 IP 주소 등 일반 접속 정보가 전달됩니다. 확인 요청의 대상은 공개 릴리스 목록이며, 설치는 사용자가 직접 합니다.

개인정보 열람·정정·삭제나 보안 문제를 문의하려면 **anonsteamer139@gmail.com**로 비공개로 보내 주세요. 보안 제보에는 TubeLens 버전, OS·Safari 버전, 문제를 발견한 조건과 영향을 적고, 토큰·키·쿠키·개인정보는 가려 주세요.

## English

Effective date **2026-12-14**

### Using YouTube and translation

- Safari handles YouTube sign-in, page loads and playback. Google and YouTube can receive information from searches, playback, comments and other use of their services. TubeLens reads content for translation on permitted YouTube and chat pages. [Google Privacy Policy](https://policies.google.com/privacy)
- After you consent in the Safari extension, choosing **Translate** sends the selected title or description. Automatic translation starts off. When you enable it for a category, TubeLens can send captions from the current position and up to about 35 seconds ahead, visible comments and replies, or live chat message text. If you enable **Allow auto-generated captions**, the caption text sent can include YouTube’s auto-generated captions.
- Automatic translation skips comment and chat messages when it detects common email address, phone number or API key patterns. Other contact formats, names, links and personal information in the source text can still be sent. Avoid translating sensitive information or children's personal information. Turn off automatic translation where that material could appear.
- The extension's native code sends the selected text, model, target language and translation instructions to the provider you consented to in Safari. That provider can receive normal connection information such as your IP address. Requests exclude YouTube sign-in details, cookies, watch history, video and audio. ChatGPT and OpenAI API translation requests set `store: false`. [OpenAI Privacy Policy](https://openai.com/policies/row-privacy-policy/) · [Anthropic Privacy Policy](https://www.anthropic.com/legal/privacy) · [Gemini API Terms](https://ai.google.dev/gemini-api/terms) · [xAI Privacy Policy](https://x.ai/legal/privacy-policy)
- When you choose OpenRouter, it sends the text to a hosting provider for the selected model. Your OpenRouter settings and the upstream provider's terms and retention policies apply. [OpenRouter Privacy Policy](https://openrouter.ai/privacy) · [OpenRouter provider routing](https://openrouter.ai/docs/guides/routing/provider-selection)

### Connections and local storage

- ChatGPT sign-in uses OpenAI's sign-in and authorization page and a temporary callback on your device. The app uses a random device identifier, registration client ID and authentication data and verifies the account identifier in the ID token. The extension uses an access token to list models and translate, refreshing it as needed. Translations may count toward your ChatGPT plan usage or credits.
- In the TubeLens app, choose OpenAI API, Anthropic Claude, Google Gemini Developer API, xAI Grok or OpenRouter, review the transfer and billing notice and save one personal API key. The app and native extension share a device-only Keychain. It stores the ChatGPT account identifier and tokens separately from the provider-bound API key. They can be read while the device is unlocked. The extension sends the API key in an authentication header when requesting models or translations from its corresponding provider.
- The app retains a registration client ID, random host ID and account verification hash for reconnection. The Safari extension stores your language, translation settings, provider, model, consent and random identifiers for the connection and consent. Source text and translations are processed temporarily in page memory. Other Safari profiles on the same device can consent and use the connection in the shared Keychain.

### Withdraw consent and remove data

- Select **Withdraw Safari consent** in the Safari extension menu to stop new translation requests from that profile. Switching providers or replacing the key requires new consent. Switching providers in Safari also clears the selected model and turns off automatic translation. Requests already sent can still complete.
- Disconnect ChatGPT in the TubeLens app to remove the account and tokens from the shared Keychain and request refresh token revocation from OpenAI. If revocation cannot be confirmed, check the TubeLens connection in ChatGPT settings. Other Safari profiles on the same device using the connection will also need to reconnect. [ChatGPT usage settings](https://chatgpt.com/settings/usage)
- Select **Delete API key** in the TubeLens app to remove the Keychain copy. Revoke the key in the issuing provider's console to invalidate it.

### Updates and contact

When a release repository is configured, selecting **Check for updates** checks public GitHub releases. GitHub receives normal connection information such as your IP address. The request is for the public release list. Installation is manual.

To ask about access, correction or deletion of personal data, or to report a security issue privately, contact **anonsteamer139@gmail.com**. For security reports, include the TubeLens version, OS and Safari versions, conditions and impact. Redact tokens, keys, cookies and personal information.

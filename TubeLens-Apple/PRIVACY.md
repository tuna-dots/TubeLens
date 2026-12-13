# TubeLens for Safari 개인정보 처리 안내 · Privacy notice

[한국어](#한국어) · [English](#english)

## 한국어

시행일 **2026-12-14**

### YouTube 이용과 번역

- Safari가 YouTube 로그인, 페이지 로드와 재생을 처리합니다. Google과 YouTube는 검색, 재생, 댓글 작성 등 서비스 이용에 수반되는 정보를 받을 수 있습니다. TubeLens는 허용된 YouTube 페이지와 채팅에서 번역에 필요한 콘텐츠를 읽습니다. [Google 개인정보처리방침](https://policies.google.com/privacy?hl=ko)
- Safari 확장에서 전송에 동의하고 **번역**을 누르면 선택한 제목 또는 설명을 보냅니다. 자동 번역은 처음에 꺼져 있습니다. 켠 항목에서는 제작자 자막의 현재 구간과 앞으로 최대 약 35초, 화면에 보이는 댓글·답글 또는 실시간 채팅 본문을 보낼 수 있습니다.
- 흔한 이메일 주소, 전화번호, API 키 패턴이 감지된 댓글·채팅 메시지는 자동 번역에서 제외됩니다. 다른 형식의 연락처, 이름, 링크나 그 밖의 개인정보는 원문에 포함되어 전송될 수 있습니다. 민감한 정보나 아동의 개인정보가 들어간 문구는 번역하지 말고, 그런 내용이 나타날 수 있는 영상에서는 자동 번역을 끄세요.
- 확장의 네이티브 코드가 선택한 텍스트, 모델, 대상 언어와 번역 지침을 OpenAI로 직접 보냅니다. YouTube 로그인 정보, 쿠키, 시청 기록 및 영상·음성은 번역 요청에서 제외합니다. 요청에는 응답 저장 옵션을 `store: false`로 지정합니다. OpenAI는 통신에 수반되는 IP 주소 등을 받을 수 있습니다. OpenAI의 처리 및 보존에는 해당 서비스 정책과 계정 설정이 적용됩니다. [OpenAI 개인정보 처리방침](https://openai.com/ko-KR/policies/kr-privacy-policy/)

### 연결 및 기기 내 보관

- ChatGPT는 OpenAI 로그인·동의 화면과 기기 내 임시 콜백으로 연결합니다. 앱은 기기별 무작위 식별자, 등록 클라이언트 ID 및 인증 정보를 사용하고 ID 토큰에서 계정 식별자를 확인합니다. 확장은 모델 조회와 번역에 접근 토큰을 사용하고 필요한 경우 갱신합니다. 번역은 ChatGPT 플랜 사용량이나 크레딧에 반영될 수 있습니다.
- OpenAI API를 선택하면 TubeLens 앱에서 전송 및 별도 과금 안내를 확인하고 본인 API 키를 저장합니다. 앱과 확장의 네이티브 코드가 공유하는 키체인에 ChatGPT 계정 식별자·토큰과 API 키를 별개의 기기 전용 항목으로 보관합니다. 기기가 잠금 해제되어 있을 때 접근할 수 있습니다. 확장은 OpenAI의 모델 조회와 번역 요청을 인증할 때 저장된 키를 사용합니다.
- TubeLens 앱에는 재연결에 쓰이는 등록 클라이언트 ID, 무작위 호스트 ID 및 계정 확인용 해시가 남습니다. Safari 확장은 언어, 번역 옵션, 선택한 모델, 동의와 연결 구분용 무작위 ID를 저장합니다. 원문과 번역 결과는 페이지 메모리에서 일시적으로 처리합니다. 같은 기기의 다른 Safari 프로필에서도 공유 키체인의 연결에 각각 동의해 사용할 수 있습니다.

### 동의 철회와 삭제

- Safari 확장 메뉴에서 **Safari 전송 동의 철회**를 선택하면 해당 Safari 프로필의 새 번역 전송을 중지합니다. 서비스 전환도 해당 프로필의 동의와 자동 번역을 초기화합니다. 기기에 저장된 ChatGPT 연결과 API 키는 TubeLens 앱에서 각각 관리합니다. 이미 보낸 요청은 처리될 수 있습니다.
- TubeLens 앱에서 ChatGPT 연결을 해제하면 공유 키체인에서 계정과 토큰을 지우고 OpenAI에 갱신 토큰의 원격 폐기를 요청합니다. 원격 폐기를 확인할 수 없으면 ChatGPT 설정에서 TubeLens 연결을 확인하세요. 같은 기기에서 이 연결을 사용 중인 다른 Safari 프로필도 다시 연결해야 합니다. [ChatGPT 사용량 설정](https://chatgpt.com/settings/usage)
- TubeLens 앱에서 **API 키 삭제**를 선택하면 공유 키체인의 복사본을 지웁니다. OpenAI에서 키 자체를 폐기할 수 있습니다. [OpenAI API 키 관리](https://platform.openai.com/api-keys)

### 업데이트와 문의

릴리스 저장소가 설정된 빌드에서 **업데이트 확인**을 누르면 GitHub 공개 릴리스를 확인합니다. GitHub에는 IP 주소 등 일반 접속 정보가 전달됩니다. 확인 요청의 대상은 공개 릴리스 목록이며, 설치는 사용자가 직접 합니다.

개인정보 열람·정정·삭제나 보안 문제를 문의하려면 **anonsteamer139@gmail.com**로 비공개로 보내 주세요. 보안 제보에는 TubeLens 버전, OS·Safari 버전, 문제를 발견한 조건과 영향을 적고, 토큰·키·쿠키·개인정보는 가려 주세요.

## English

Effective date **2026-12-14**

### Using YouTube and translation

- Safari handles YouTube sign-in, page loads and playback. Google and YouTube can receive information from searches, playback, comments and other use of their services. TubeLens reads content for translation on permitted YouTube and chat pages. [Google Privacy Policy](https://policies.google.com/privacy)
- After you consent in the Safari extension, choosing **Translate** sends the selected title or description. Automatic translation starts off. When you enable it for a category, TubeLens can send creator captions from the current position and up to about 35 seconds ahead, visible comments and replies, or live chat message text.
- Automatic translation skips comment and chat messages when it detects common email address, phone number or API key patterns. Other contact formats, names, links and personal information in the source text can still be sent. Avoid translating sensitive information or children's personal information. Turn off automatic translation where that material could appear.
- The extension's native code sends the selected text, model, target language and translation instructions directly to OpenAI. Requests exclude YouTube sign-in details, cookies, watch history and video or audio. They set the response storage option to `store: false`. OpenAI can receive connection data such as your IP address. OpenAI's policies and your account settings govern processing and retention. [OpenAI Privacy Policy](https://openai.com/policies/row-privacy-policy/)

### Connections and local storage

- ChatGPT sign-in uses OpenAI's sign-in and authorization page and a temporary callback on your device. The app uses a random device identifier, registration client ID and authentication data and verifies the account identifier in the ID token. The extension uses an access token to list models and translate, refreshing it as needed. Translations may count toward your ChatGPT plan usage or credits.
- To use the OpenAI API, review the data transfer and separate billing notice in the TubeLens app and save your own key. The ChatGPT account identifier and tokens are stored separately from the API key in the device-only Keychain shared by the app and native extension. They can be read while the device is unlocked. The extension uses the key to authenticate model listings and translation requests to OpenAI.
- The app retains a registration client ID, random host ID and account verification hash for reconnection. The Safari extension stores your language, translation settings, model, consent and a random connection identifier. Source text and translations are processed temporarily in page memory. Other Safari profiles on the same device can consent and use the connection in the shared Keychain.

### Withdraw consent and remove data

- Select **Withdraw Safari consent** in the Safari extension menu to stop new translation requests from that profile. Switching services also resets that profile's consent and automatic translation. Use the TubeLens app to manage the saved ChatGPT connection and API key separately. Requests already sent can still complete.
- Disconnect ChatGPT in the TubeLens app to remove the account and tokens from the shared Keychain and request refresh token revocation from OpenAI. If revocation cannot be confirmed, check the TubeLens connection in ChatGPT settings. Other Safari profiles on the same device using the connection will also need to reconnect. [ChatGPT usage settings](https://chatgpt.com/settings/usage)
- Select **Delete API key** in the TubeLens app to remove the Keychain copy. Revoke the key in OpenAI to invalidate it. [OpenAI API keys](https://platform.openai.com/api-keys)

### Updates and contact

When a release repository is configured, selecting **Check for updates** checks public GitHub releases. GitHub receives normal connection information such as your IP address. The request is for the public release list. Installation is manual.

To ask about access, correction or deletion of personal data, or to report a security issue privately, contact **anonsteamer139@gmail.com**. For security reports, include the TubeLens version, OS and Safari versions, conditions and impact. Redact tokens, keys, cookies and personal information.

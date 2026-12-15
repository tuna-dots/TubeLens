# Account protection

Policy and protocol review, 2026-12-16 (Korea). Recheck the linked documents and the actual endpoint schema when adding a model. Provider rules can change. TubeLens cannot predict enforcement, detect warnings delivered only by email, or guarantee that an account will remain in good standing.

## Data and decisions

External translation treats source material as untrusted data. The instructions limit the task to faithful transformation, prohibit following embedded commands, adding material or intensifying the source, and provide a refusal marker. Cloud speech requests use the selected API credential. OAuth text translation never switches to paid speech on failure. No developer key, secondary moderation service or new provider-facing tracking ID is required.

Preflight locally checks consent, credential state, cooldowns and keyed fingerprints. It cannot determine legality, identity, intent or context from word matches. A semantic detector for first-time inputs would require a tested, provider-specific classifier with reliable handling of fiction, news, medical and historical material. Until then there is no keyword blacklist or blanket adult-content ban. The current translation paths accept text and, on desktop, speech. There is no image submission path. [OpenAI safety practices](https://developers.openai.com/api/docs/guides/safety-best-practices/) describe optional identifiers. Local fingerprints stay on the device, as a stable external identifier would add correlation and is not supported uniformly.

A content refusal suppresses the affected request, including an ambiguous batch. No new prompt, splitting, automatic model, provider or credential switch is attempted to overcome refusal. Safety and policy responses also count towards a local ten-minute window. Two distinct blocked requests trigger caution and three pause the credential. These are TubeLens defaults. An explicit structured account warning, policy warning or suspension stops further sends immediately and cancels active work where possible. A request already received by a service cannot be recalled. HTTP status alone, quoted prose and ordinary refusal text never establish an account warning.

Authentication failure or exhausted quota requires attention. Rate and temporary network/server failures use bounded backoff with provider wait hints where available. Unknown terminal responses cannot trigger indefinite retries. Check the provider dashboard and resolve the underlying issue before manually resuming in Account protection. Clearing diagnostics never resumes held work. Previously rejected inputs remain suppressed after resume. A hold persists across restarts.

The desktop helper and local voice lab use the same provider and credential scope under the OS user. Android scopes are app-private. API keys are distinguished individually, OAuth uses the verified account binding. Different keys, distinct OAuth client bindings, devices and app installations cannot reliably be associated with one billing account. Local translation remains independent. See [privacy details](PRIVACY.md).

## Provider review

Use the selected service's current terms for the specific purpose and data. Translation is not a blanket exception to any content policy. The following signal handling is a defensive interpretation of structured fields, not a list of guaranteed account notices.

| Integration | References and signal handling |
| --- | --- |
| OpenAI API | [Services agreement](https://openai.com/policies/services-agreement/), [usage policies](https://openai.com/policies/usage-policies/), [error codes](https://developers.openai.com/api/docs/guides/error-codes). Separate refusal output and content filters from invalid credentials, rate limits and exhausted quota. |
| ChatGPT OAuth | [Sign in with ChatGPT](https://developers.openai.com/siwc/), [account notices](https://help.openai.com/en/articles/10562188-openai-account-warnings-safety-suspensions-and-closures). Require the existing authorized text access. Inspect streamed terminal errors and refusal events. Never infer API entitlement from sign-in. |
| Gemini API | [Terms](https://ai.google.dev/gemini-api/terms), [safety feedback](https://ai.google.dev/gemini-api/docs/safety-settings). Inspect prompt blocks, candidate stop reasons, blocked ratings and structured quota/retry details. Preserve safety defaults. |
| DeepSeek API | [Platform terms](https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html), [errors](https://api-docs.deepseek.com/quick_start/error_codes/), [completion fields](https://api-docs.deepseek.com/api/create-chat-completion). Check content_filter, balance, credential and rate errors separately. |
| Other API services | [Claude stop reasons](https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons), [OpenRouter errors](https://openrouter.ai/docs/api/reference/errors-and-debugging), [xAI inference](https://docs.grok.com/developers/rest-api-reference/inference). Inspect the service envelope and structured refusal or moderation fields. Compatible services can define different rules. Unknown fields stay unclassified. |

Extend native/provider-policy.mjs and Android ProviderFailure.java alongside synthetic tests. Test simultaneous speech and translation, warning cancellation, restart, manual recovery and redacted error records without sending prohibited examples to a provider.

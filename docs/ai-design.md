# Assistant and semantic AI design

DayPilot combines two conversational processing modes with one shared calendar command and persistence layer. Local semantic retrieval is available to both modes and to the calendar search interface.

## Processing modes

### Basic assistant

`RuleBasedAssistantEngine` classifies supported English requests, extracts relative and absolute dates with Chrono Node, and produces validated calendar commands. It handles creation, movement, renaming, deletion, search, schedule summaries, conflicts and availability. Missing information and multiple matches produce clarification or a selectable list. Basic mode can work with no AI credentials, using the browser's local calendar and timezone.

The implementation deliberately limits the language surface. Ambiguous numeric dates require an unambiguous month name or ISO date. Bare ambiguous times require clarification. Timed events default to a one-hour duration when a duration is omitted. Calendar dates and overlap arithmetic are determined by the domain service.

### OpenRouter AI assistant

`OpenRouterAssistantEngine` handles optional conversational planning through OpenRouter's chat completions API. The client retrieves the public model catalog and verifies the selected free model identifier, text modality, advertised pricing and tool capabilities. The request uses zero price ceilings for prompt, completion, request and image costs. No paid fallback model is configured.

Models advertising tools receive function definitions generated from model-facing Zod schemas. Models without tools receive JSON command instructions, with structured response formatting when supported. Each returned decision is validated before use. A model can search, request missing information, return a grounded read answer or propose a mutation.

AI mode sends the current prompt, bounded recent conversation, browser timezone and relevant event summaries when needed. Summary records include IDs, titles, dates, categories and bounded tags. Details remain local until supplied by the user or required by the validated update. Partial updates are merged with the current local event, preserving fields omitted by the model. The engine limits tool rounds, supports cancellation and uses a per-request timeout.

Free-provider congestion and account quotas can interrupt a conversation. The settings panel reports the available daily allowance when supplied by OpenRouter, and the client distinguishes upstream overload from shared minute limits. Basic mode remains available as a user-selected alternative. On 19 December 2026, Flint 1.1 (free) and Nemotron 3.5 Super VL (free) completed a fictional semantic-search and tag-edit workflow. Free capacity varies, and NVIDIA's free endpoint has restrictions on submitted personal and confidential information. Review the relevant model and provider terms. [Flint model](https://openrouter.ai/recursive/flint-v1.1:free), [Nemotron model terms](https://openrouter.ai/nvidia/nemotron-3.5-super-vl:free).

### Future local conversational LLM

A generative browser LLM is an evaluation milestone. A future engine would use the same `AssistantEngine` and `CalendarCommandSession` contract, with public model weights downloaded on demand and inference running locally. Candidate model download size, memory consumption, CPU/WASM and WebGPU support, structured tool quality and licensing need measurement. No specific local generative model or minimum hardware specification has been selected.

| Design              | Basic                                           | OpenRouter AI                                       | Future local LLM                                  |
| ------------------- | ----------------------------------------------- | --------------------------------------------------- | ------------------------------------------------- |
| Interpretation      | English grammar and date rules                  | Model-selected tools and natural-language reasoning | Planned local model                               |
| Initial cost        | Small lazy JavaScript chunk                     | Network request and provider capacity               | Expected model/runtime download and device memory |
| Calendar guarantees | Shared validated service                        | Shared validated service                            | Intended same service                             |
| Privacy             | On-device processing                            | Explicitly enabled external inference               | Intended on-device processing                     |
| Failure behaviour   | Clarification, unsupported request, local error | Error with optional Basic mode selection            | To be evaluated                                   |

## Command safety

```mermaid
sequenceDiagram
    actor User
    participant UI as Chat UI
    participant Engine as Assistant engine
    participant Model as Optional language model
    participant Session as Local command session
    participant Service as CalendarService
    participant Store as Browser storage

    User->>UI: Calendar request
    UI->>Engine: Typed assistant input
    opt AI mode
        Engine->>Model: Prompt and bounded context
        Model-->>Engine: Proposed tool arguments or clarification
    end
    Engine->>Session: Validated command proposal
    alt Read command
        Session->>Service: Query actual events
        Service-->>Session: Local results
        Session-->>UI: Result cards
    else Mutation
        Session->>Service: Resolve event and overlaps
        Session-->>UI: Preview and conflicts
        User->>UI: Confirm or cancel
        opt Explicit confirmation
            UI->>Session: Confirm action
            Session->>Service: Recheck target and execute
            Service->>Store: Persist validated events
            Service-->>UI: Actual result
        end
    end
```

The registry contains `create_event`, `update_event`, `delete_event`, `get_events`, `search_events`, `check_conflicts` and `find_free_slots`. Model-facing `search_similar_events` maps to the shared search command with semantic retrieval enabled. Model-facing `update_event` accepts partial changes and tag additions or removals; the merged event passes the full calendar schema before preview.

Reads use the same data, time-zone semantics and overlap calculations as manual editing. An unknown model tool, invented target ID or invalid schema is rejected. For several matching update targets, the model can supply the requested partial update alongside the lookup. The local command session builds a preview for each valid candidate and the user confirms the intended event with its individual button. The selected snapshot and conflicts are rechecked before execution; changed previews require renewed confirmation. If a lookup omits the update details, the engine retains the original request through event selection. Ambiguous deletions still require target selection and an explicit deletion preview. Mutation previews are local, and every create, update or delete needs the user's confirmation. Stale snapshots and changed conflict lists require a new review. Undo checks the current event before reversing a mutation.

This separates uncertain language interpretation from deterministic scheduling and persistence. Model prose may still be inaccurate, so event cards display actual local results and mutations remain subject to service validation.

## Semantic search

The semantic model is the ONNX conversion [Xenova/all-MiniLM-L6-v2](https://huggingface.co/Xenova/all-MiniLM-L6-v2), pinned to revision [751bff37182d3f1213fa05d7196b954e230abad9](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9). The model card lists Apache-2.0. Transformers.js 3.8.1 and ONNX Runtime Web execute q8 feature extraction in a dedicated single-threaded WASM worker. Mean pooling and L2 normalisation produce 384-dimensional embeddings.

Each event is represented by title, description, category and tags. The worker embeds the query and missing or stale candidate vectors. Candidate category and date-range filters use the shared calendar rules. Cosine similarity ranks valid vectors; the application returns at most ten matches with similarity of at least 0.2. This threshold is a retrieval heuristic and may need calibration on broader datasets.

IndexedDB keys embeddings by event ID, model/version string and SHA-256 content fingerprint. Date-only changes preserve the vector while changing filters. Edits to embedded fields invalidate vectors. Deleted events are pruned from the cache. Cache reconciliation checks current IDs, and in-flight inference validates the calendar snapshot before publishing results.

The worker is created on demand. Public weights and tokenizer/configuration files are cached in app-owned Cache Storage, while the matching WASM runtime is served beside the static site. First use downloads roughly 24 MB of model assets plus the approximately 21.6 MB uncompressed WASM binary and JavaScript runtime. Keyword search remains available during model loading. Disable or clear the semantic model in settings. Cancellation terminates the shared worker and outstanding semantic requests return to keyword results.

### Model and device requirements

- The local embedding model's Apache-2.0 licence is independent of DayPilot's MIT licence. Transformers.js and ONNX Runtime retain their upstream licences. Remote OpenRouter models and their providers have model-specific terms.
- Modern browsers must support Web Workers, WebAssembly and Web Crypto in an HTTPS or localhost context. Local storage must be available for persistent calendar use. IndexedDB or Cache Storage failures can limit caching.
- The configured CPU/WASM path works without WebGPU where the browser supports the runtime. No measured minimum RAM, CPU or GPU specification is claimed. Device performance, download size and browser resource limits affect model availability.
- No generative LLM runs in the browser at present. Future model selection needs separate evaluation of licences, download sizes and hardware compatibility.

## Privacy and trust boundaries

Calendar storage, embeddings and Basic assistant processing are browser-local. The only external requests needed for local semantic search download public model assets. Event text never enters those download requests.

OpenRouter AI mode requires deliberate user enablement. Prompts and relevant event context are sent to the configured external provider. The user's API key is held in page memory and sent as the API authorization header. It is excluded from calendar storage, exports and compiled assets. Reloading the page or removing the key clears the session credential. Imported event text and model responses are untrusted inputs; neither is a source of executable code or confirmation.

Users can inspect provider terms and the [OpenRouter privacy policy](https://openrouter.ai/privacy) before enabling AI mode. Provider data use and retention vary. The optional remote mode is unsuitable for information that must remain exclusively on the device.

## Evaluation

The optional Node.js evaluation computes embeddings using the same pinned model and synthetic fixture. It reports Recall@K without the UI's threshold. The standard test suite mocks model inference, including remote responses and semantic worker initialization. See [testing.md](testing.md) for methodology and measured results.

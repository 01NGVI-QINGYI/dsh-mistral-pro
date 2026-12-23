# dsh-mistral-pro

Connects Mistral subscriptions (Vibe Pro / Team) to DeepSeek Harness. Provides the `mistral-pro` model route, multi-account failover, and a usage popover in the composer toolbar.

![version](https://img.shields.io/badge/version-0.1.14-555?style=flat-square) ![DSH](https://img.shields.io/badge/DSH-%3E%3D0.2.1--rc.5%20%C2%B7%200.3.x-4c84f4?style=flat-square) ![license](https://img.shields.io/badge/license-MIT-2ea44f?style=flat-square) ![EN · 中 · 日](https://img.shields.io/badge/EN%20%C2%B7%20%E4%B8%AD%20%C2%B7%20%E6%97%A5-555?style=flat-square)

[中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

---

![Mistral Pro usage panel](docs/images/usage-en.png)

> **At a glance**
> - **Use your plan allowance directly**: Paste one Mistral API key to call models; monthly plan quota is used first before pay-as-you-go billing.
> - **Automatic multi-account failover**: Add multiple accounts in priority order; if one hits rate limits or runs out of quota (before streaming starts), it rolls over to the next.
> - **Live quota popover**: Adds a `● Mistral` pill in the composer toolbar showing remaining quota and reset countdowns.

## Installation

Requires DSH `>= 0.2.1-rc.5` and Node `^22.19.0 || >=24.0.0`.

> **DSH 0.3.x compatibility**: `@deepseek-ai/dsh-llm` dropped the `assertUsableApiKey` export in 0.3.0. This version carries an equivalent implementation (`lib/api-key.js`), so one build runs on both the 0.2.x and 0.3.x lines.


Installing from a packed tarball is recommended:

```sh
npm pack
dsh plugin --profile desktop add /absolute/path/to/dsh-mistral-pro-0.1.10.tgz
```

For local development, you can link the working directory directly:

```sh
dsh plugin --profile desktop add /absolute/path/to/dsh-mistral-pro
```

Linking a directory creates a symlink. Because pnpm does not resolve `peerDependencies` for symlinked targets, the repo includes a `node_modules/@deepseek-ai/*` symlink directory pointing to the active profile's shared dependencies (excluded when packing the tarball).

Once installed, enable `dsh-mistral-pro` on the **Plugins** page and reload.

## Adding Accounts

Open **Settings → Mistral Pro → Accounts**:

1. Click **Add account** and enter a display name (used only for display and ordering).
2. Set **Credential reference** to an environment variable name, such as `MISTRAL_API_KEY`.
3. Paste your API key into the password field and click **Set key**. Keys are stored in the DSH credential store and are never sent back to the browser.
4. Click **Test** to run a check against `/v1/models`.

You can generate an API key under [Code › Vibe CLI](https://chat.mistral.ai/code/extensions). The same key works across Free, subscription plans, and pay-as-you-go; requests consume your monthly plan allowance first before falling back to pay-as-you-go billing.

Accounts are tried in list order (use ↑ / ↓ to adjust). The first enabled account acts as the primary. When a failover succeeds, the working account is promoted in memory for the rest of the process lifetime without modifying your saved config.

## Models

**Settings → Mistral Pro → Models** combines the built-in catalog with models returned by `/v1/models`. Uncheck **Visible** to hide a model from the picker. Context window, max output tokens, and **Default effort** (`reasoning_effort`) can be overridden per model.

Built-in catalog (2026-11, 19 models total, 11 visible by default). With a key, the live `/v1/models` listing wins and aliases collapse into one entry:

| Model | Context | Reasoning |
| --- | --- | --- |
| `mistral-large-4` | 1M | low / medium / high |
| `mistral-small-2603` | 256K | none / low / medium / high |
| `mistral-medium-3-5` | 128K | none / low / medium / high |
| `zai-glm-5-3` | 1M | low / high / max |
| `zai-glm-5-3-flash` | 1M | low / high / max |
| `deepseek-v4-1-flash-1017` | 1M | none / low / high / max |
| `ministral-3-{14b,8b,3b}-25-12` | 256K | — |
| `codestral-25-08` / `codestral-latest` | 256K | — |

`mistral-large-2512`, `devstral-2512`, and `mistral-medium-2508` are hidden by default and can be enabled in the model table.

## Usage Popover

The plugin adds a `● Mistral` button to the composer toolbar next to the OpenCode Go pill. Clicking it opens a usage panel showing:

- usage percentage, used / total quota, and reset countdown for each window;
- prepaid credit balance and current-month API spend;
- manual refresh and last-updated timestamp.

The toolbar button displays the first recognized quota window, prioritizing labels matching `Vibe`, `monthly`, or `plan`. Background tabs pause polling and refresh immediately when brought back into focus.

> **Default: API key alone is enough.** The usage popover reads monthly Vibe and API budgets (percentage used, total amount, reset time) directly from `api.mistral.ai/v1/billing/budget` with your saved key.
>
> **When do you need a cookie?** Only if your key lacks billing permissions (the endpoint returns 403) — in that case, add an admin-site cookie as a fallback:

1. Sign in to [Mistral Admin](https://admin.mistral.ai/organization/usage).
2. Open DevTools → Network, select any request to `admin.mistral.ai`, and copy the full `Cookie` request header. It must include `ory_session_*` (if `csrftoken` is present, the plugin sends `X-CSRFTOKEN` automatically).
3. Paste the header under **Settings → Mistral Pro → Advanced** and click **Set cookie**.

The cookie path queries `GET /subscription`, `GET /api/billing/v2/usage?month=&year=`, and `GET /api/billing/credits` independently, so a failure on one endpoint won't block the others. If the session expires and redirects to the login page, the panel prompts you to update the cookie.

## Request Flow & Failover

The `llm` service passes session messages to the adapter, which formats them into OpenAI-compatible payloads, POSTs to `https://api.mistral.ai/v1/chat/completions`, and parses the SSE response into DSH `StreamChunk`s. Assistant reasoning history is replayed back as `thinking` chunks as required by Mistral's API.

Account failover only triggers before the stream emits content:

- On 401 / 403, 429, quota exhaustion, or a missing/invalid key, the adapter switches to the next account and places the failed one on a 300-second in-memory cooldown.
- Once text, reasoning, or a tool call has been emitted, errors are surfaced directly without switching accounts so partial responses from different accounts are never mixed.

## Settings

- **Accounts**: header chips show connection state and account count; each account row carries an enable switch, key entry (save & enable), connectivity test, and reordering; adding an account is a full-width dashed button.
- **Models**: the card header shows the model count; search and an **Only visible** switch sit side by side; each row expands context window, max output, and default reasoning effort.
- **Advanced**: a collapsed panel for failover, cooldown, timeouts, catalog refresh, output cap, proxy, button display mode, refresh interval, and an optional cookie fallback.

![Mistral Pro settings page](docs/images/settings-en.png)

All settings take effect immediately without restarting the plugin.

## Diagnostic Routes

<details>
<summary>Expand same-origin read-only troubleshooting routes</summary>

| Route | Description |
| --- | --- |
| `/plugins/dsh-mistral-pro/health` | account status, registered providers, model count |
| `/plugins/dsh-mistral-pro/meta` | active usage / advanced / accounts configuration |
| `/plugins/dsh-mistral-pro/models` | model catalog, visibility, limits, reasoning options |
| `/plugins/dsh-mistral-pro/usage?account=&force=1` | aggregated usage snapshot |
| `/plugins/dsh-mistral-pro/test?account=` | run a `/v1/models` check against a specific account |
| `/plugins/dsh-mistral-pro/refresh` | force a live model catalog refresh |
| `/plugins/dsh-mistral-pro/settings` | settings namespace and revision |

</details>

## Data & Privacy

- Chat requests are sent only to the configured Mistral API endpoint.
- Model catalog refreshes send only the API key and `User-Agent`.
- Usage queries are sent only to `admin.mistral.ai` (configurable) using the cookie you provide.
- API keys and cookies are stored in the host credential store; the browser only sees whether a credential is set.

## Known Limitations

- The `/v1/billing/budget` and admin usage endpoints are undocumented. The plugin reads them by field name, so upstream schema changes may hide individual windows.
- Mistral's public API does not provide a session cache-routing header comparable to `x-opencode-session`.
- Failover account promotion is kept in memory only and resets to the configured order when the process restarts.
- Image inputs require DSH's `attachments` service and fall back to placeholder text if unavailable.
- Proxy support requires `undici` to be resolvable in the host environment; otherwise proxied requests fail with an explicit error.

## Development

```sh
node --test test/      # 20 test cases
node --check index.js  # same for client.js and lib/*.js
```

Tests run against a local mock HTTP server simulating Mistral SSE streams and the admin endpoints, with no external network calls.

## Contributors

- [Martin Piñeiro](https://github.com/martin-p21): streaming hardening and partner-model fixes for 0.1.3 → 0.1.8.

## License

MIT · by 01NGVI-QINGYI

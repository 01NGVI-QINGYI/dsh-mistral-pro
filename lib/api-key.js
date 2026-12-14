/**
 * API-key validation that used to come from `@deepseek-ai/dsh-llm`.
 *
 * DSH 0.3.0 dropped `assertUsableApiKey` from the published `@deepseek-ai/dsh-llm`
 * surface. A static import of it therefore fails while the module graph is being
 * linked, before any plugin code runs:
 *
 *   SyntaxError: The requested module '@deepseek-ai/dsh-llm' does not provide an
 *   export named 'assertUsableApiKey'
 *
 * Keeping the helper here makes the plugin load on both lines. The semantics are
 * the 0.2.x behaviour verbatim, so a key that was accepted (or rejected) before
 * is accepted (or rejected) with the same message now: surrounding whitespace is
 * trimmed, a blank value is reported as INVALID_CREDENTIAL, and characters no
 * HTTP header can carry are rejected before the key reaches a request.
 */
import { LlmError } from '@deepseek-ai/dsh-llm'

/** Every character an HTTP header value can carry: visible ASCII without space. */
const LEGAL_API_KEY = /^[\x21-\x7E]+$/

const INVALID_CREDENTIAL_CODE = 'INVALID_CREDENTIAL'

/**
 * Judge one supplied API key after trimming surrounding whitespace.
 * @param raw - value resolved from the credential store or the environment.
 * @returns `{ ok: true, value }` with the trimmed key, or `{ ok: false, reason }`.
 */
export function normalizeApiKey(raw) {
  const value = raw.trim()
  if (value.length === 0) return { ok: false, reason: 'empty' }
  if (!LEGAL_API_KEY.test(value)) return { ok: false, reason: 'illegalCharacters' }
  return { ok: true, value }
}

/**
 * Return the usable key, or throw the LlmError this plugin has always raised.
 * @param raw - value resolved from the credential store or the environment.
 * @param pkg - package name quoted in the diagnostic.
 * @param ref - credential reference the value came from.
 * @returns the trimmed key.
 * @throws LlmError INVALID_CREDENTIAL when the value is blank or not header-safe.
 */
export function assertUsableApiKey(raw, pkg, ref) {
  const checked = normalizeApiKey(raw)
  if (checked.ok) return checked.value
  throw new LlmError(
    checked.reason === 'empty'
      ? `${pkg}: the API key resolved from ${ref} is blank; set ${ref} to the raw key (the web Models page writes it) or export it in the launching environment`
      : `${pkg}: the API key resolved from ${ref} contains characters no HTTP header can carry; set ${ref} to the raw key alone (the web Models page writes it)`,
    INVALID_CREDENTIAL_CODE,
  )
}

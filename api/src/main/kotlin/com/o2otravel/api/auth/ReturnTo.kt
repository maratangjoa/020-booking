package com.o2otravel.api.auth

import java.net.URI

private const val FALLBACK = "/"
private const val MAX_LENGTH = 512
private val UNSAFE_CHARS = Regex("""[\u0000-\u001F\u007F\\]""")
// Never bounce back into the login machinery itself.
private val RESERVED_PREFIXES = listOf("/api/", "/oauth2/", "/login/")

/**
 * The post-login destination, limited to a path on our own site (open-redirect guard).
 * Mirrors web/src/lib/safeRedirect.ts: browsers strip control characters and read '\' as '/'.
 */
fun safeReturnTo(raw: String?): String {
    if (raw.isNullOrEmpty() || raw.length > MAX_LENGTH || !raw.startsWith("/") || UNSAFE_CHARS.containsMatchIn(raw)) return FALLBACK
    val uri = runCatching { URI(raw) }.getOrNull() ?: return FALLBACK
    if (uri.scheme != null || uri.rawAuthority != null) return FALLBACK
    val path = uri.normalize().rawPath ?: return FALLBACK
    if (path.startsWith("//") || RESERVED_PREFIXES.any { path.startsWith(it) }) return FALLBACK
    return raw
}

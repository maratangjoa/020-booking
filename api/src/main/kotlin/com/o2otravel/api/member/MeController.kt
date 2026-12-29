package com.o2otravel.api.member

import com.o2otravel.api.ApiResponse
import com.o2otravel.api.auth.CustomerUser
import com.o2otravel.api.auth.RequestInfo
import com.o2otravel.api.auth.toActor
import jakarta.servlet.http.HttpServletRequest
import jakarta.validation.Valid
import jakarta.validation.constraints.AssertTrue
import java.util.UUID
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** Profile fields come from the verified ID token and are only masked for display, never stored (docs/09 A2-15). */
data class MeResponse(
    val userId: UUID,
    val displayName: String,
    val emailMasked: String?,
    val provider: String?,
    val onboardingRequired: Boolean,
    val marketingEmail: Boolean,
    val marketingSms: Boolean,
)

data class ConsentRequest(
    // 개인정보보호법 제22조의2: under 14 needs a guardian's consent, which sign-up does not offer yet.
    @field:AssertTrue(message = "만 14세 이상만 가입할 수 있어요.") val ageOver14: Boolean,
    @field:AssertTrue(message = "이용약관 동의는 필수예요.") val terms: Boolean,
    @field:AssertTrue(message = "개인정보 수집·이용 동의는 필수예요.") val privacy: Boolean,
    val marketingEmail: Boolean = false,
    val marketingSms: Boolean = false,
)

data class MarketingRequest(val email: Boolean, val sms: Boolean)

@RestController
@RequestMapping("/api/me")
class MeController(private val consents: ConsentRepository) {

    @GetMapping
    fun me(@AuthenticationPrincipal(errorOnInvalidType = true) user: CustomerUser): ApiResponse<MeResponse> =
        ApiResponse.ok(user.toResponse(consents.status(user.toActor())))

    @PostMapping("/consents")
    fun consent(
        @AuthenticationPrincipal(errorOnInvalidType = true) user: CustomerUser,
        @Valid @RequestBody body: ConsentRequest,
        request: HttpServletRequest,
    ): ApiResponse<MeResponse> {
        val actor = user.toActor()
        val decision = ConsentDecision(body.ageOver14, body.terms, body.privacy, body.marketingEmail, body.marketingSms)
        consents.record(actor, decision, RequestInfo.of(request).clientIp)
        return ApiResponse.ok(user.toResponse(consents.status(actor)))
    }

    @PutMapping("/marketing")
    fun marketing(
        @AuthenticationPrincipal(errorOnInvalidType = true) user: CustomerUser,
        @RequestBody body: MarketingRequest,
        request: HttpServletRequest,
    ): ApiResponse<MeResponse> {
        val actor = user.toActor()
        consents.recordMarketing(actor, body.email, body.sms, RequestInfo.of(request).clientIp)
        return ApiResponse.ok(user.toResponse(consents.status(actor)))
    }
}

private fun CustomerUser.toResponse(consent: ConsentStatus) = MeResponse(
    userId = identity.userId,
    displayName = fullName ?: givenName ?: DEFAULT_NAME,
    emailMasked = email?.let(::maskEmail),
    // Set by Keycloak's identity-provider session-note mapper; absent when the realm has no mapper.
    provider = getClaimAsString("identity_provider"),
    onboardingRequired = consent.onboardingRequired,
    marketingEmail = consent.marketingEmail,
    marketingSms = consent.marketingSms,
)

private const val DEFAULT_NAME = "회원"

/** `hong.gildong@example.com` → `ho********@example.com`: enough to recognise, not enough to reuse. */
fun maskEmail(email: String): String {
    val at = email.lastIndexOf('@')
    if (at <= 0) return "***"
    val local = email.substring(0, at)
    val visible = local.take(if (local.length > 2) 2 else 1)
    return visible + "*".repeat(local.length - visible.length) + email.substring(at)
}

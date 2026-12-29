package com.o2otravel.api.auth

import java.io.Serializable
import java.util.UUID
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser
import org.springframework.security.oauth2.core.oidc.user.OidcUser

enum class UserType { CUSTOMER, PARTNER, PLATFORM }

/** Who the login is in our own database: the source of truth for roles (docs/09 A2-14). */
data class AppIdentity(val userId: UUID, val userType: UserType, val tenantId: UUID?) : Serializable {
    companion object {
        private const val serialVersionUID = 1L
    }
}

/** The authenticated principal kept in the server-side session; the browser never sees it or the tokens. */
class CustomerUser(val identity: AppIdentity, oidc: OidcUser) :
    DefaultOidcUser(oidc.authorities, oidc.idToken, oidc.userInfo, "sub") {
    companion object {
        private const val serialVersionUID = 1L
    }
}

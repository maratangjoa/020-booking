package com.o2otravel.api.auth

import org.slf4j.LoggerFactory
import org.springframework.dao.DataAccessException
import org.springframework.transaction.TransactionException
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserRequest
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService
import org.springframework.security.oauth2.client.userinfo.OAuth2UserService
import org.springframework.security.oauth2.core.OAuth2AuthenticationException
import org.springframework.security.oauth2.core.OAuth2Error
import org.springframework.security.oauth2.core.oidc.user.OidcUser
import org.springframework.stereotype.Component
import org.springframework.web.context.request.RequestContextHolder
import org.springframework.web.context.request.ServletRequestAttributes

const val ACCOUNT_UNAVAILABLE = "account_unavailable"
const val LOGIN_UNAVAILABLE = "login_unavailable"

/** After Spring has verified the ID token, ties the Keycloak subject to our own app_user (docs/09 A4). */
@Component
class CustomerOidcUserService(private val identities: IdentityRepository) : OAuth2UserService<OidcUserRequest, OidcUser> {
    private val delegate = OidcUserService()

    override fun loadUser(userRequest: OidcUserRequest): OidcUser {
        val oidc = delegate.loadUser(userRequest)
        // Realm-prefixed so a later staff realm can never collide with a customer subject (A2-12).
        val subject = "${userRequest.clientRegistration.registrationId}:${oidc.subject}"
        val request = (RequestContextHolder.currentRequestAttributes() as ServletRequestAttributes).request
        val identity = try {
            identities.resolveCustomer(subject, RequestInfo.of(request))
        } catch (e: AccountUnavailableException) {
            // Already audited with the precise reason; the browser only learns that the account cannot sign in.
            throw OAuth2AuthenticationException(OAuth2Error(ACCOUNT_UNAVAILABLE), e)
        } catch (e: DataAccessException) {
            throw unavailable(e)
        } catch (e: TransactionException) {
            throw unavailable(e)
        }
        return CustomerUser(identity, oidc)
    }

    /** Not an AuthenticationException, so without this the callback ends as a raw 401 instead of our failure page. */
    private fun unavailable(e: Exception): OAuth2AuthenticationException {
        log.error("login could not reach the database", e)
        return OAuth2AuthenticationException(OAuth2Error(LOGIN_UNAVAILABLE), e)
    }

    private companion object {
        val log = LoggerFactory.getLogger(CustomerOidcUserService::class.java)
    }
}

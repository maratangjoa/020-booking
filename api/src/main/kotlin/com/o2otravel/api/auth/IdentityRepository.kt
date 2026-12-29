package com.o2otravel.api.auth

import com.o2otravel.api.db.ActorTransactions
import jakarta.servlet.http.HttpServletRequest
import java.net.InetAddress
import java.util.UUID
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository

/** Request facts the audit log needs. */
data class RequestInfo(val clientIp: String, val userAgent: String?, val requestId: String?) {
    companion object {
        private const val MAX_USER_AGENT = 512
        private const val MAX_REQUEST_ID = 64

        fun of(request: HttpServletRequest) = RequestInfo(
            clientIp = clientIp(request.remoteAddr),
            userAgent = request.getHeader("User-Agent")?.take(MAX_USER_AGENT),
            requestId = request.getHeader("X-Request-Id")?.take(MAX_REQUEST_ID),
        )
    }
}

/** Recorded when the address is not an IP literal, so the audit row is still written (inet column). */
const val UNKNOWN_IP = "0.0.0.0"
private val IPV4 = Regex("""^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$""")
private val IPV6_CHARS = Regex("""^[0-9A-Fa-f:.]{2,45}$""")

/**
 * remoteAddr is already resolved by Tomcat's RemoteIpValve, which takes X-Forwarded-For from internal proxies without
 * checking it is an address. Only literals pass; a string with ':' is parsed as IPv6 and never triggers a DNS lookup.
 */
fun clientIp(remoteAddr: String?): String {
    val ip = remoteAddr?.trim().orEmpty()
    if (IPV4.matches(ip)) return ip
    if (':' in ip && IPV6_CHARS.matches(ip)) return runCatching { InetAddress.getByName(ip).hostAddress }.getOrDefault(UNKNOWN_IP)
    return UNKNOWN_IP
}

/** Why a login was refused. The code goes to the audit log, never to the browser. */
class AccountUnavailableException(val reason: String) : RuntimeException("account unavailable: $reason")

/**
 * Maps a Keycloak subject to our app_user, as o2o_auth_api (docs/09 A2-12..14).
 * That role sees only identity columns and may create only ACTIVE CUSTOMER rows.
 */
@Repository
class IdentityRepository(private val actors: ActorTransactions, private val jdbc: JdbcClient) {

    /** Finds or registers the customer for [subject]; throws [AccountUnavailableException] for any other account. */
    fun resolveCustomer(subject: String, info: RequestInfo): AppIdentity {
        // One transaction: a new account, its login time and its LOGIN_SUCCESS row commit together or not at all.
        val outcome = actors.runAsAuthResolver {
            val row = findOrCreate(subject)
            val refusal = refusalOf(row)
            if (refusal == null) {
                jdbc.sql("update app.app_user set last_login_at = now() where id = :id").param("id", row.id).update()
                insertEvent(row.id, subject, "LOGIN_SUCCESS", null, info)
            }
            row to refusal
        }
        val (row, refusal) = outcome
        if (refusal != null) {
            // Its own transaction, so the refusal is on record even though the login fails.
            recordFailure(subject, refusal, info, row.id)
            throw AccountUnavailableException(refusal)
        }
        return AppIdentity(row.id, row.userType, row.tenantId)
    }

    private fun refusalOf(row: Row): String? = when {
        row.userType != UserType.CUSTOMER -> "NOT_CUSTOMER"
        row.status != STATUS_ACTIVE -> "STATUS_${row.status}"
        else -> null
    }

    fun recordFailure(subject: String?, reason: String, info: RequestInfo, userId: UUID? = null) {
        actors.runAsAuthResolver { insertEvent(userId, subject, "LOGIN_FAILURE", reason, info) }
    }

    fun recordLogout(identity: AppIdentity, subject: String, info: RequestInfo) {
        actors.runAsAuthResolver { insertEvent(identity.userId, subject, "LOGOUT", null, info) }
    }

    private fun findOrCreate(subject: String): Row {
        find(subject)?.let { return it }
        // A concurrent first login for the same subject loses the race quietly and reads the winner's row.
        jdbc.sql(
            "insert into app.app_user (id, idp_subject, user_type) values (:id, :s, 'CUSTOMER') on conflict (idp_subject) do nothing",
        ).param("id", UUID.randomUUID()).param("s", subject).update()
        return checkNotNull(find(subject)) { "app_user row missing right after insert" }
    }

    private fun find(subject: String): Row? = jdbc.sql(
        "select id, user_type, tenant_id, status from app.app_user where idp_subject = :s",
    ).param("s", subject).query { rs, _ ->
        Row(
            id = rs.getObject("id", UUID::class.java),
            userType = UserType.valueOf(rs.getString("user_type")),
            tenantId = rs.getObject("tenant_id", UUID::class.java),
            status = rs.getString("status"),
        )
    }.optional().orElse(null)

    private fun insertEvent(userId: UUID?, subject: String?, type: String, reason: String?, info: RequestInfo) {
        jdbc.sql(
            """insert into audit.auth_event_log (user_id, idp_subject, event_type, client_ip, user_agent, failure_reason, request_id)
               values (:u, :s, :t, cast(:ip as inet), :ua, :r, :rid)""",
        )
            .param("u", userId).param("s", subject).param("t", type).param("ip", info.clientIp)
            .param("ua", info.userAgent).param("r", reason).param("rid", info.requestId)
            .update()
    }

    private data class Row(val id: UUID, val userType: UserType, val tenantId: UUID?, val status: String)

    private companion object {
        const val STATUS_ACTIVE = "ACTIVE"
    }
}

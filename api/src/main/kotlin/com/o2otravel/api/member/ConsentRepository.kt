package com.o2otravel.api.member

import com.o2otravel.api.db.Actor
import com.o2otravel.api.db.ActorTransactions
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository

/** One decision per consent type, as submitted from the web sign-up screen. */
data class ConsentDecision(
    val ageOver14: Boolean,
    val terms: Boolean,
    val privacy: Boolean,
    val marketingEmail: Boolean,
    val marketingSms: Boolean,
)

/** What the web needs on every page load: whether sign-up must finish, and the current marketing choices. */
data class ConsentStatus(val onboardingRequired: Boolean, val marketingEmail: Boolean, val marketingSms: Boolean)

/**
 * Consent evidence (docs/09 A2-16). app.consent_record is append-only: a withdrawal is a new row with agreed=false.
 * Runs as the customer role, so RLS limits every read and write to the signed-in user's own rows.
 */
@Repository
class ConsentRepository(
    private val actors: ActorTransactions,
    private val jdbc: JdbcClient,
    @Value("\${o2o.consent.terms-version}") private val termsVersion: String,
    @Value("\${o2o.consent.privacy-version}") private val privacyVersion: String,
    @Value("\${o2o.consent.marketing-version}") private val marketingVersion: String,
) {

    private val requiredVersions = mapOf("AGE_OVER_14" to termsVersion, "TERMS" to termsVersion, "PRIVACY_REQUIRED" to privacyVersion)

    /** True until the latest decision for every required type agrees to its current document version. */
    fun onboardingRequired(actor: Actor): Boolean = status(actor).onboardingRequired

    fun status(actor: Actor): ConsentStatus = actors.run(actor) {
        val latest = latestDecisions(actor)
        ConsentStatus(
            onboardingRequired = requiredVersions.any { (type, version) -> latest[type] != (version to true) },
            // A marketing consent counts only for the current document version (re-consent after a change).
            marketingEmail = latest["MARKETING_EMAIL"] == (marketingVersion to true),
            marketingSms = latest["MARKETING_SMS"] == (marketingVersion to true),
        )
    }

    /** Appends only the decisions that differ from the latest one on record, so a resubmit adds no rows. */
    fun record(actor: Actor, decision: ConsentDecision, clientIp: String) = appendChanged(
        actor, clientIp,
        listOf(
            Triple("AGE_OVER_14", termsVersion, decision.ageOver14),
            Triple("TERMS", termsVersion, decision.terms),
            Triple("PRIVACY_REQUIRED", privacyVersion, decision.privacy),
        ) + marketing(decision.marketingEmail, decision.marketingSms),
    )

    /** Settings-page change of the optional consents only; the required ones are left as they are. */
    fun recordMarketing(actor: Actor, email: Boolean, sms: Boolean, clientIp: String) =
        appendChanged(actor, clientIp, marketing(email, sms))

    private fun marketing(email: Boolean, sms: Boolean) = listOf(
        Triple("MARKETING_EMAIL", marketingVersion, email),
        Triple("MARKETING_SMS", marketingVersion, sms),
    )

    private fun appendChanged(actor: Actor, clientIp: String, decisions: List<Triple<String, String, Boolean>>) = actors.run(actor) {
        val latest = latestDecisions(actor)
        decisions.filter { (type, version, agreed) -> latest[type] != (version to agreed) }.forEach { (type, version, agreed) ->
            jdbc.sql(
                """insert into app.consent_record (user_id, consent_type, document_version, agreed, client_ip, channel)
                   values (:u, :t, :v, :a, cast(:ip as inet), 'WEB')""",
            ).param("u", actor.userId).param("t", type).param("v", version).param("a", agreed).param("ip", clientIp).update()
        }
    }

    /** Latest (document_version, agreed) per consent type; must run inside an actor transaction. */
    private fun latestDecisions(actor: Actor): Map<String, Pair<String, Boolean>> = jdbc.sql(
        """select distinct on (consent_type) consent_type, document_version, agreed
           from app.consent_record where user_id = :u
           order by consent_type, decided_at desc, id""",
    ).param("u", actor.userId).query { rs, _ -> rs.getString(1) to (rs.getString(2) to rs.getBoolean(3)) }.list().toMap()
}

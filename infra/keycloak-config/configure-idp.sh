#!/usr/bin/env bash
# Applies the customer realm's social login settings through the admin API (docs/12).
# Idempotent: run by the keycloak-config service on every `compose up`, so a changed infra/.env takes effect.
# A provider with credentials in the environment points at the real company; without them, at the local mock-social realm.
set -euo pipefail

KC=/opt/keycloak/bin/kcadm.sh
CFG=$(mktemp)
REALM=customer
MOCK=http://localhost:8180/realms/mock-social
SAFE='^[A-Za-z0-9._~-]{8,200}$'
kc() { "$KC" "$@" --config "$CFG"; }

# Values go into JSON and the admin API: refuse anything but plain token characters.
need() {
  [[ "${!1:-}" =~ $SAFE ]] || { echo "configure-idp: $1 is missing or has unexpected characters" >&2; exit 1; }
}

need KC_CLI_PASSWORD   # read by kcadm itself, so the admin password never shows in the process list
# Every input is checked before the first change, so a bad .env leaves the realm exactly as it was.
need MOCK_SOCIAL_SECRET
REAL_KAKAO=false
if [[ -n "${KAKAO_CLIENT_ID:-}${KAKAO_CLIENT_SECRET:-}" ]]; then
  need KAKAO_CLIENT_ID
  need KAKAO_CLIENT_SECRET
  REAL_KAKAO=true
fi
for _ in $(seq 60); do
  if "$KC" config credentials --config "$CFG" --server "$KC_URL" --realm master --user "$KC_ADMIN_USER" >/dev/null 2>&1 \
    && kc get "realms/$REALM" --fields realm >/dev/null 2>&1; then
    break
  fi
  sleep 2
done
kc get "realms/$REALM" --fields realm >/dev/null   # still down after 2 minutes: fail loudly

# Social accounts are separate members (docs/12 A3): the same email at Google and Kakao must not collide.
kc update "realms/$REALM" -s duplicateEmailsAllowed=true
# We never need a name or email from the provider; required ones would stop Kakao users at a Keycloak form.
kc update users/profile -r "$REALM" -f /config/customer-user-profile.json

mock_idp() { # alias, display name, order, scope
  cat <<JSON
{"alias":"$1","displayName":"$2","providerId":"oidc","enabled":true,"trustEmail":false,"storeToken":false,"linkOnly":false,
 "firstBrokerLoginFlowAlias":"first broker login","config":{
 "issuer":"$MOCK","authorizationUrl":"$MOCK/protocol/openid-connect/auth","tokenUrl":"$MOCK/protocol/openid-connect/token",
 "userInfoUrl":"$MOCK/protocol/openid-connect/userinfo","jwksUrl":"$MOCK/protocol/openid-connect/certs",
 "logoutUrl":"$MOCK/protocol/openid-connect/logout","useJwksUrl":"true","validateSignature":"true",
 "clientId":"customer-broker","clientSecret":"$MOCK_SOCIAL_SECRET","clientAuthMethod":"client_secret_post",
 "defaultScope":"$4","pkceEnabled":"true","pkceMethod":"S256","syncMode":"IMPORT","guiOrder":"$3"}}
JSON
}

# Endpoints from https://kauth.kakao.com/.well-known/openid-configuration (checked 2026-12-30).
kakao_idp() {
  cat <<JSON
{"alias":"kakao","displayName":"Kakao","providerId":"oidc","enabled":true,"trustEmail":false,"storeToken":false,"linkOnly":false,
 "firstBrokerLoginFlowAlias":"first broker login","config":{
 "issuer":"https://kauth.kakao.com","authorizationUrl":"https://kauth.kakao.com/oauth/authorize",
 "tokenUrl":"https://kauth.kakao.com/oauth/token","userInfoUrl":"https://kapi.kakao.com/v1/oidc/userinfo",
 "jwksUrl":"https://kauth.kakao.com/.well-known/jwks.json","useJwksUrl":"true","validateSignature":"true",
 "clientId":"$KAKAO_CLIENT_ID","clientSecret":"$KAKAO_CLIENT_SECRET","clientAuthMethod":"client_secret_post",
 "defaultScope":"openid","pkceEnabled":"true","pkceMethod":"S256","syncMode":"IMPORT","guiOrder":"2"}}
JSON
}

put_idp() { # alias, representation
  if kc get "identity-provider/instances/$1" -r "$REALM" --fields alias >/dev/null 2>&1; then
    kc update "identity-provider/instances/$1" -r "$REALM" -f - <<<"$2"
  else
    kc create identity-provider/instances -r "$REALM" -f - <<<"$2"
  fi
  # Username from the provider's subject, never its email or nickname: unique per provider and stable.
  # Rewritten on every run so an older template never lingers.
  local mid
  # CSV keeps the column order we ask for, so the match never depends on JSON key order.
  mid=$(kc get "identity-provider/instances/$1/mappers" -r "$REALM" --fields id,name --format csv --noquotes \
    | grep ',username-per-provider$' | cut -d, -f1 || true)
  local mapper='{"name":"username-per-provider","identityProviderAlias":"'"$1"'","identityProviderMapper":"oidc-username-idp-mapper",
 "config":{"syncMode":"INHERIT","template":"${ALIAS}.${CLAIM.sub}","target":"LOCAL"}'
  if [[ -n "$mid" ]]; then
    kc update "identity-provider/instances/$1/mappers/$mid" -r "$REALM" -f - <<<"$mapper,\"id\":\"$mid\"}"
  else
    kc create "identity-provider/instances/$1/mappers" -r "$REALM" -f - <<<"$mapper}"
  fi
  echo "configure-idp: $1 -> $3"
}

if $REAL_KAKAO; then
  put_idp kakao "$(kakao_idp)" "kakao (real)"
else
  # The mock asks for the same scope as real Kakao, so local runs see the same claims (no email, no name).
  put_idp kakao "$(mock_idp kakao Kakao 2 openid)" "mock-social"
fi
# shortcut: Google and Naver stay on the mock until their apps are registered (docs/12 B5).
put_idp google "$(mock_idp google Google 1 'openid email profile')" "mock-social"
put_idp naver "$(mock_idp naver Naver 3 'openid email profile')" "mock-social"

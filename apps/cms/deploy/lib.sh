#!/usr/bin/env bash
# Shared helpers for the deploy scripts. Expects the current directory to be apps/cms.

# Reads KEY from .env without executing it (values such as connection strings may contain `&`).
# A missing key yields an empty string; `|| true` keeps grep's "no match" from aborting callers
# that run with `set -e -o pipefail`.
env_value() {
  local key="$1"
  { grep -E "^${key}=" .env || true; } | tail -n 1 | cut -d= -f2- | sed -e 's/^["'\'']//' -e 's/["'\'']$//'
}

require_env_file() {
  if [[ ! -f .env ]]; then
    echo "Missing $(pwd)/.env - run: cp .env.example .env  and fill in the values." >&2
    exit 1
  fi
}

validate_env() {
  local database_url payload_secret server_url
  database_url="$(env_value DATABASE_URL)"
  payload_secret="$(env_value PAYLOAD_SECRET)"
  server_url="$(env_value SERVER_URL)"

  local has_error=false

  if [[ ! "$database_url" =~ ^mongodb(\+srv)?:// ]] || [[ "$database_url" == *CHANGE_ME* ]]; then
    echo "DATABASE_URL must be set to your MongoDB connection string." >&2
    has_error=true
  fi

  if [[ ${#payload_secret} -lt 32 ]] || [[ "$payload_secret" == *CHANGE_ME* ]]; then
    echo "PAYLOAD_SECRET must be at least 32 characters. Generate one with: openssl rand -hex 32" >&2
    has_error=true
  fi

  if [[ ! "$server_url" =~ ^https?://[^/]+$ ]] || [[ "$server_url" == *CHANGE_ME* ]]; then
    echo "SERVER_URL must be the public origin without a trailing slash, e.g. https://cms.example.com" >&2
    has_error=true
  fi

  local s3_bucket s3_region s3_endpoint s3_access_key_id s3_secret_access_key
  s3_bucket="$(env_value S3_BUCKET)"
  s3_region="$(env_value S3_REGION)"
  s3_endpoint="$(env_value S3_ENDPOINT)"
  s3_access_key_id="$(env_value S3_ACCESS_KEY_ID)"
  s3_secret_access_key="$(env_value S3_SECRET_ACCESS_KEY)"

  if [[ -n "$s3_bucket" && -z "$s3_region" && -z "$s3_endpoint" ]]; then
    echo "S3_REGION must be set when S3_BUCKET is set (the bucket's region, e.g. ap-southeast-1)." >&2
    has_error=true
  fi

  if [[ -n "$s3_access_key_id" && -z "$s3_secret_access_key" ]] || [[ -z "$s3_access_key_id" && -n "$s3_secret_access_key" ]]; then
    echo "Set both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, or neither (to use the EC2 IAM role)." >&2
    has_error=true
  fi

  # WEBSITE_* for the personal website, VIGOR_WEBSITE_* for the Vigor website
  local prefix website_url website_revalidate_secret
  for prefix in "" VIGOR_; do
    website_url="$(env_value "${prefix}WEBSITE_URL")"
    website_revalidate_secret="$(env_value "${prefix}WEBSITE_REVALIDATE_SECRET")"

    if [[ -n "$website_url" && -z "$website_revalidate_secret" ]] || [[ -z "$website_url" && -n "$website_revalidate_secret" ]]; then
      echo "Set both ${prefix}WEBSITE_URL and ${prefix}WEBSITE_REVALIDATE_SECRET, or neither." >&2
      has_error=true
    fi

    if [[ -n "$website_url" && ! "$website_url" =~ ^https?://[^/]+$ ]]; then
      echo "${prefix}WEBSITE_URL must be the website's origin without a trailing slash, e.g. https://www.example.com" >&2
      has_error=true
    fi
  done

  local apple_maps_key apple_maps_set=0
  for apple_maps_key in APPLE_MAPS_TEAM_ID APPLE_MAPS_KEY_ID APPLE_MAPS_PRIVATE_KEY; do
    if [[ -n "$(env_value "$apple_maps_key")" ]]; then
      apple_maps_set=$((apple_maps_set + 1))
    fi
  done

  if [[ "$apple_maps_set" -gt 0 && "$apple_maps_set" -lt 3 ]]; then
    echo "Set all of APPLE_MAPS_TEAM_ID, APPLE_MAPS_KEY_ID and APPLE_MAPS_PRIVATE_KEY, or none." >&2
    has_error=true
  fi

  local smtp_host smtp_port smtp_username smtp_password smtp_security email_from_address
  smtp_host="$(env_value SMTP_HOST)"
  smtp_port="$(env_value SMTP_PORT)"
  smtp_username="$(env_value SMTP_USERNAME)"
  smtp_password="$(env_value SMTP_PASSWORD)"
  smtp_security="$(env_value SMTP_SECURITY)"
  email_from_address="$(env_value EMAIL_FROM_ADDRESS)"

  if [[ -n "$smtp_host" ]]; then
    if [[ ! "$email_from_address" =~ ^[^@[:space:]]+@[^@[:space:]]+$ ]]; then
      echo "EMAIL_FROM_ADDRESS must be a sender address on a domain you verified in Amazon SES, e.g. cms@example.com" >&2
      has_error=true
    fi

    if [[ -n "$smtp_username" && -z "$smtp_password" ]] || [[ -z "$smtp_username" && -n "$smtp_password" ]]; then
      echo "Set both SMTP_USERNAME and SMTP_PASSWORD (the SES SMTP credentials), or neither." >&2
      has_error=true
    fi

    if [[ -n "$smtp_port" && ! "$smtp_port" =~ ^[0-9]+$ ]]; then
      echo "SMTP_PORT must be a port number, e.g. 587." >&2
      has_error=true
    fi

    if [[ -n "$smtp_security" && ! "$smtp_security" =~ ^(starttls|tls|none)$ ]]; then
      echo "SMTP_SECURITY must be starttls (port 587), tls (port 465) or none." >&2
      has_error=true
    fi
  fi

  if [[ -n "$(env_value SENDGRID_API_KEY)" ]]; then
    echo "Note: SENDGRID_API_KEY is no longer used; emails go over SMTP (SMTP_HOST). See README: \"Email (Amazon SES)\"." >&2
  fi

  if [[ "$has_error" == true ]]; then
    exit 1
  fi
}

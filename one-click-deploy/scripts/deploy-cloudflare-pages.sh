#!/usr/bin/env bash
set -euo pipefail
usage(){ cat <<'EOF'
Usage: deploy-cloudflare-pages.sh [PATH] [options]
  --name NAME       Pages project name (defaults to folder name)
  --output-dir DIR  static output directory inside PATH
  --branch BRANCH   branch (default main)
  --preview         use preview branch
  --install         install Wrangler with npm
  --no-verify       skip URL check
  --dry-run         check locally without uploading
  --domain DOMAIN   display custom-domain guidance only
EOF
}
path="$(pwd)"; path_set=0; name=""; output_dir=""; branch=main; install=0; verify=1; dry_run=0; domain=""
while (($#)); do case "$1" in
 -h|--help) usage; exit 0;;
 --name) [[ $# -ge 2 ]] || { echo 'Missing --name value' >&2; exit 2; }; name="$2"; shift 2;;
 --output-dir) [[ $# -ge 2 ]] || { echo 'Missing --output-dir value' >&2; exit 2; }; output_dir="$2"; shift 2;;
 --branch) [[ $# -ge 2 ]] || { echo 'Missing --branch value' >&2; exit 2; }; branch="$2"; shift 2;;
 --preview) branch=preview; shift;; --install) install=1; shift;; --no-install) install=0; shift;; --no-verify) verify=0; shift;; --dry-run) dry_run=1; shift;;
 --domain) [[ $# -ge 2 ]] || { echo 'Missing --domain value' >&2; exit 2; }; domain="$2"; shift 2;;
 --provider) [[ $# -ge 2 && "$2" == cf-pages ]] || { echo "Only provider 'cf-pages' is supported" >&2; exit 2; }; shift 2;;
 --*) echo "Unknown option: $1" >&2; usage >&2; exit 2;;
 *) (( path_set == 0 )) || { echo 'Only one PATH may be supplied' >&2; exit 2; }; path="$1"; path_set=1; shift;;
esac; done
path="$(cd "$path" 2>/dev/null && pwd)" || { echo 'Path does not exist' >&2; exit 1; }; [[ -d "$path" ]] || { echo "Not a directory: $path" >&2; exit 1; }
name="${name:-$(basename "$path")}"; name="$(printf '%s' "$name" | tr '[:upper:]_' '[:lower:]-' | sed 's/[^a-z0-9-]/-/g;s/^-*//;s/-*$//;s/--*/-/g')"
[[ "$name" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?$ ]] && [[ ${#name} -le 63 ]] || { echo "Invalid Cloudflare project name: $name" >&2; exit 2; }
if [[ -z "$output_dir" && -f "$path/wrangler.toml" ]]; then output_dir="$(awk -F'=' '/pages_build_output_dir/{gsub(/[" ]/,"",$2);print $2;exit}' "$path/wrangler.toml" || true)"; fi
if [[ -z "$output_dir" ]]; then for config in wrangler.json wrangler.jsonc; do
  if [[ -f "$path/$config" ]] && command -v node >/dev/null 2>&1; then
    output_dir="$(node -e 'const fs=require("fs");const p=process.argv[1];try{const d=JSON.parse(fs.readFileSync(p,"utf8"));process.stdout.write(d.pages_build_output_dir||"")}catch{}' "$path/$config")"
    [[ -n "$output_dir" ]] && break
  fi
done; fi
if [[ -z "$output_dir" ]]; then for d in dist build public; do [[ -d "$path/$d" ]] && { output_dir="$d"; break; }; done; fi
output_dir="${output_dir:-.}"
case "$output_dir" in /*) resolved="$output_dir";; *) resolved="$path/$output_dir";; esac
resolved="$(cd "$resolved" 2>/dev/null && pwd)" || { echo "Output directory not found: $output_dir" >&2; exit 1; }
case "$resolved" in "$path"|"$path"/*) ;; *) echo 'Output directory must stay inside PATH' >&2; exit 2;; esac
[[ -f "$resolved/index.html" ]] || { echo "No index.html in $resolved; build the project first or pass --output-dir" >&2; exit 1; }
if find "$resolved" -type f \( -name '.env' -o -name '.env.*' -o -name '*.pem' -o -name '*.key' -o -name '*.p12' -o -name '*.pfx' -o -name '*.crt' -o -name '*.der' -o -name 'credentials.json' -o -name 'service-account.json' \) -print -quit | grep -q .; then echo "Refusing to upload possible secret file in $resolved" >&2; exit 1; fi
files=$(find "$resolved" -type f | wc -l | tr -d ' '); too_large=$(find "$resolved" -type f -size +25M -print -quit); [[ -z "$too_large" ]] || { echo "Asset exceeds 25 MiB: $too_large" >&2; exit 1; }
[[ -z "$domain" ]] || { domain="${domain#https://}"; domain="${domain#http://}"; domain="${domain%/}"; [[ "$domain" =~ ^[A-Za-z0-9]([-A-Za-z0-9]*[A-Za-z0-9])?(\.[A-Za-z0-9]([-A-Za-z0-9]*[A-Za-z0-9])?)+$ ]] || { echo "Invalid domain hostname: $domain" >&2; exit 2; }; }
echo "Provider: cf-pages"; echo "Project: $name"; echo "Output: $resolved ($files files)"; echo "Branch: $branch"; [[ -n "$domain" ]] && echo "Custom domain guidance: bind $domain in Cloudflare Pages; DNS is not changed by this script."
(( dry_run )) && { echo 'Dry run only; nothing uploaded.'; exit 0; }
if ! command -v wrangler >/dev/null 2>&1; then if ((install)); then command -v npm >/dev/null || { echo 'npm is required' >&2; exit 1; }; npm install --global wrangler; else echo 'Wrangler is missing. Run with --install or: npm install --global wrangler' >&2; exit 1; fi; fi
wrangler --version
if [[ -n "${CLOUDFLARE_API_TOKEN:-}" && -n "${CLOUDFLARE_ACCOUNT_ID:-}" ]]; then wrangler whoami >/dev/null 2>&1 || { echo 'Cloudflare environment credentials failed. Check token and account ID.' >&2; exit 3; }
elif ! wrangler whoami >/dev/null 2>&1; then echo "Cloudflare authorization required. Run 'wrangler login' or configure CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID." >&2; exit 3; fi
list_file="$(mktemp)"; trap 'rm -f "$list_file"' EXIT
wrangler pages project list >"$list_file" 2>/dev/null || { echo 'Unable to list Cloudflare Pages projects; check authorization and network.' >&2; exit 1; }
if ! grep -Fxq "$name" "$list_file"; then wrangler pages project create "$name" --production-branch="$branch" || { echo 'Could not create Pages project; check permissions.' >&2; exit 1; }; fi
output="$(wrangler pages deploy "$resolved" --project-name="$name" --branch="$branch" 2>&1)" || { printf '%s\n' "$output" >&2; exit 1; }; printf '%s\n' "$output"
url="$(printf '%s\n' "$output" | grep -Eo 'https://[^[:space:]]+\.pages\.dev[^[:space:]]*' | tail -1 | sed 's/[).,]$//' || true)"; stable_url="https://$name.pages.dev"
if (( ! verify )); then echo "Public URL (unverified): ${url:-$stable_url}"; exit 0; fi
if [[ -n "$url" ]] && command -v curl >/dev/null 2>&1 && curl --fail --silent --show-error --location --head --max-time 20 "$url" >/dev/null; then echo "Public URL (verified): $url"
elif [[ "$branch" != preview ]] && curl --fail --silent --show-error --location --head --max-time 20 "$stable_url" >/dev/null; then echo 'Deployment URL failed verification; using stable Pages URL.'; echo "Public URL (verified): $stable_url"
else echo 'Deployment completed, but no suitable Pages URL passed HTTPS verification.' >&2; echo "Deployment URL: ${url:-not returned}" >&2; (( branch == preview )) && echo 'Preview deployments do not fall back to the production URL.' >&2; exit 1; fi

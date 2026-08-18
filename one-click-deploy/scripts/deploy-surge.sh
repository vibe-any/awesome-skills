#!/usr/bin/env bash
set -euo pipefail

usage() { cat <<'EOF'
Usage: deploy-surge.sh [PATH] [options]

Publish a static directory or an existing frontend build with Surge.

Options:
  --domain DOMAIN  Target Surge domain
  --preview        Create a preview deployment
  --install        Allow installing Surge CLI with npm
  --dry-run        Validate and print the plan without uploading
  --no-verify      Skip public URL verification
EOF
}

path="$(pwd)"; path_set=0; domain=""; preview=0; allow_install=0; verify=1; dry_run=0; output_dir=""
while (($#)); do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    --domain) [[ $# -ge 2 ]] || { echo "Missing value for --domain" >&2; exit 2; }; domain="$2"; shift 2 ;;
    --output-dir) [[ $# -ge 2 ]] || { echo "Missing value for --output-dir" >&2; exit 2; }; output_dir="$2"; shift 2 ;;
    --preview) preview=1; shift ;;
    --install) allow_install=1; shift ;;
    --no-install) allow_install=0; shift ;;
    --no-verify) verify=0; shift ;;
    --dry-run) dry_run=1; shift ;;
    --provider) [[ $# -ge 2 && "$2" == surge ]] || { echo "Only provider 'surge' is supported" >&2; exit 2; }; shift 2 ;;
    --*) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
    *) (( path_set == 0 )) || { echo "Only one PATH may be supplied" >&2; exit 2; }; path="$1"; path_set=1; shift ;;
  esac
done

path="$(cd "$path" 2>/dev/null && pwd)" || { echo "Path does not exist" >&2; exit 1; }
[[ -d "$path" ]] || { echo "Path is not a directory: $path" >&2; exit 1; }

publish_dir="$path"; project_type="static"
if [[ -n "$output_dir" ]]; then
  case "$output_dir" in /*) publish_dir="$output_dir" ;; *) publish_dir="$path/$output_dir" ;; esac
  project_type="explicit output directory"
elif [[ -f "$path/package.json" ]]; then
  if [[ -d "$path/dist" ]]; then publish_dir="$path/dist"; project_type="frontend build (dist)"
  elif [[ -d "$path/build" ]]; then publish_dir="$path/build"; project_type="frontend build (build)"
  elif [[ -f "$path/index.html" ]]; then project_type="frontend source with index.html"
  else echo "package.json found but no usable build output. Run the project build first." >&2; exit 1; fi
elif [[ -f "$path/index.html" ]]; then project_type="static HTML"
else echo "No index.html, dist/, or build/ found in $path" >&2; exit 1; fi

[[ -f "$publish_dir/index.html" ]] || { echo "No index.html in $publish_dir; choose the correct build output with --output-dir or build the project first." >&2; exit 1; }
if find "$publish_dir" -type f \( -name '.env' -o -name '.env.*' -o -name '*.pem' -o -name '*.key' -o -name '*.p12' -o -name '*.pfx' -o -name '*.crt' -o -name '*.der' -o -name 'credentials.json' -o -name 'service-account.json' \) -print -quit | grep -q .; then
  echo "Refusing to publish possible secret file in $publish_dir" >&2; exit 1
fi

if [[ -n "$domain" ]]; then
  domain="${domain#https://}"; domain="${domain#http://}"; domain="${domain%/}"
  [[ "$domain" =~ ^[A-Za-z0-9]([-A-Za-z0-9]*[A-Za-z0-9])?(\.[A-Za-z0-9]([-A-Za-z0-9]*[A-Za-z0-9])?)+$ ]] || { echo "Invalid domain hostname: $domain" >&2; exit 2; }
fi

echo "Provider: surge"; echo "Project type: $project_type"; echo "Publish directory: $publish_dir"; [[ -n "$domain" ]] && echo "Target domain: $domain" || echo "Target domain: Surge default or existing CNAME"
(( dry_run )) && { echo 'Dry run only; nothing uploaded.'; exit 0; }

if ! command -v surge >/dev/null 2>&1; then
  (( allow_install )) || { echo "Surge CLI is not installed. Run with --install or: npm install --global surge" >&2; exit 1; }
  command -v npm >/dev/null 2>&1 || { echo "npm is required to install Surge CLI" >&2; exit 1; }
  echo "Installing Surge CLI with npm (without sudo)…"; npm install --global surge
fi
surge --version
if ! surge whoami >/dev/null 2>&1; then echo "Surge login is required. Run 'surge login' in your terminal, then retry." >&2; exit 3; fi

echo "Provider: surge"; echo "Project type: $project_type"; echo "Publish directory: $publish_dir"
[[ -n "$domain" ]] && echo "Target domain: $domain" || echo "Target domain: Surge default or existing CNAME"
args=(publish "$publish_dir"); [[ -n "$domain" ]] && args+=("$domain"); (( preview )) && args+=(--preview)
output="$(surge "${args[@]}" 2>&1)" || { printf '%s\n' "$output" >&2; exit 1; }; printf '%s\n' "$output"
(( ! verify )) && exit 0
url=""; [[ -n "$domain" ]] && url="https://$domain"
if [[ -z "$url" && -f "$publish_dir/CNAME" ]]; then cname="$(tr -d '[:space:]' < "$publish_dir/CNAME")"; [[ -n "$cname" ]] && url="https://$cname"; fi
[[ -n "$url" ]] || url="$(printf '%s\n' "$output" | grep -Eo 'https?://[^[:space:]]+' | tail -1 | sed 's/[).,]$//' || true)"
if [[ -n "$url" ]] && command -v curl >/dev/null 2>&1 && curl --fail --silent --show-error --location --head --max-time 15 "$url" >/dev/null; then
  echo "Public URL (verified): $url"
elif [[ -n "$url" ]]; then
  echo "Deployment completed, but the URL failed HTTPS verification: $url" >&2; exit 1
else
  echo "Deployment completed, but no public URL was returned." >&2; exit 1
fi

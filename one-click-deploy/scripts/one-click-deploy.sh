#!/usr/bin/env bash
set -euo pipefail

usage() { cat <<'EOF'
Usage: one-click-deploy.sh [PATH] [options]

Deploy a static directory using a supported provider. The script resolves
provider scripts relative to its own installation directory.

Options:
  --provider surge|cf-pages  Deployment provider (default: surge)
  --help                     Show this help

Provider-specific options are documented by:
  one-click-deploy.sh --provider surge --help
  one-click-deploy.sh --provider cf-pages --help
EOF
}

provider=surge
args=()
show_help=0
while (($#)); do
  case "$1" in
    -h|--help) show_help=1; shift ;;
    --provider)
      [[ $# -ge 2 ]] || { echo 'Missing --provider value' >&2; exit 2; }
      provider="$2"; shift 2 ;;
    *) args+=("$1"); shift ;;
  esac
done

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
case "$provider" in
  surge)
    (( show_help )) && exec "$script_dir/deploy-surge.sh" --help
    exec "$script_dir/deploy-surge.sh" "${args[@]}" ;;
  cf-pages)
    (( show_help )) && exec "$script_dir/deploy-cloudflare-pages.sh" --help
    exec "$script_dir/deploy-cloudflare-pages.sh" "${args[@]}" ;;
  *) echo "Unsupported provider: $provider (use surge or cf-pages)" >&2; exit 2 ;;
esac

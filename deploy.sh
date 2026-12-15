#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$APP_DIR"

echo "1/4 Checking for git updates..."
if git remote get-url origin >/dev/null 2>&1; then
  git pull --ff-only
else
  echo "No git remote configured yet; skipping git pull."
fi

echo "2/4 Installing API dependencies..."
npm ci --prefix api

echo "3/4 Checking dependencies for high vulnerabilities..."
npm audit --prefix api --audit-level=high

echo "4/4 Restarting quote-wall service..."
sudo systemctl restart quote-wall
sudo systemctl status quote-wall --no-pager

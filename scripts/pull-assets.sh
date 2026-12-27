#!/usr/bin/env bash
# Fetches the game art and audio from the DVC remote. Used by developers, CI and agent setup.
# With GDRIVE_CREDENTIALS_DATA (a service account's JSON key) set, it needs no browser sign-in.
set -euo pipefail
cd "$(dirname "$0")/.."

python3.12 -m venv .venv-dvc
.venv-dvc/bin/pip install --quiet --disable-pip-version-check --require-hashes -r requirements-dvc.txt
# The service account has its own remote, so using it leaves the checkout's personal sign-in alone.
remote=gdrive_storage
if [ -n "${GDRIVE_CREDENTIALS_DATA:-}" ]; then
	remote=gdrive_readonly
fi
.venv-dvc/bin/dvc pull -j 4 -r "$remote"

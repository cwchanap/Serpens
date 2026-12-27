#!/usr/bin/env bash
# Fetches the game art and audio from the DVC remote. Used by developers, CI and agent setup.
# With GDRIVE_CREDENTIALS_DATA (a service account's JSON key) set, it needs no browser sign-in.
set -euo pipefail
cd "$(dirname "$0")/.."

python3.12 -m venv .venv-dvc
.venv-dvc/bin/pip install --quiet --disable-pip-version-check --require-hashes -r requirements-dvc.txt
if [ -n "${GDRIVE_CREDENTIALS_DATA:-}" ]; then
	.venv-dvc/bin/dvc remote modify --local gdrive_storage gdrive_use_service_account true
fi
.venv-dvc/bin/dvc pull -j 4

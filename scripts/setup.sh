#!/bin/sh
# Fetches and builds Pokemon Showdown and the damage calculator at pinned commits.
set -eu
cd "$(dirname "$0")/.."
fetch() { # name url commit
  dir="vendor/$1"
  [ -d "$dir/.git" ] || { mkdir -p "$dir"; git -C "$dir" init -q; git -C "$dir" remote add origin "$2"; }
  git -C "$dir" fetch -q --depth 1 origin "$3"
  git -C "$dir" checkout -q "$3"
}
fetch pokemon-showdown https://github.com/smogon/pokemon-showdown.git 3d8b6ce765e3545403a6f0e69b916681716b59ee
fetch damage-calc https://github.com/smogon/damage-calc.git ea00d90f1eef3c0d9a5d0e32d9f422404a5b6626
(cd vendor/pokemon-showdown && npm install --no-audit --no-fund && node build)
(cd vendor/damage-calc && npm install --no-audit --no-fund && npm run build)

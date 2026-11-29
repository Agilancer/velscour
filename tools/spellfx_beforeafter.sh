#!/bin/bash
# tools/spellfx_beforeafter.sh <family> <AT frames> "<class:Skill,...>": real casts of a family's skills shot twice,
# with the plain looks (SPELLFX=0) and with the spell effects, then contact sheets (tools/spellfx_sheets.py).
# Needs the server on :8123. Output: tools/tests/out/p2c_<family>_<before|after>/sheet_*.png (git-ignored).
# e.g. tools/spellfx_beforeafter.sh melee 3,7,14 "barbarian:Frenzy,paladin:Smite,monk:Fist of Fury"
cd "$(dirname "$0")/.."
export NODE_PATH=${NODE_PATH:-/opt/node22/lib/node_modules}
fam=$1; at=$2; list=$3; root=${OUT_ROOT:-tools/tests/out}
for mode in before after; do
  d=$root/p2c_${fam}_$mode; rm -rf "$d"
  SPELLFX=$([ $mode = before ] && echo 0 || echo 1) AT=$at OUT_DIR=$d timeout 1500 node tools/tests/spellfx.js skills "$list" 2>&1 | grep -v 404 | grep -c '"ok":true' | sed "s/^/$fam $mode ok: /"
  python3 tools/spellfx_sheets.py "$d/spellfx" "$d/sheet" 6 > /dev/null
done

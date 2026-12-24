#!/bin/bash
# The whole suite in four parts of about equal length, to run side by side on a small machine.
# usage: tools/tests.sh 1|2|3|4   (part 4 takes every file the others do not name, so no new one is ever left out)
cd "$(dirname "$0")/.." || exit 1
one='contact mind player calm save acts flow audio'
two='playflow anim nav lifecycle body keeping look keylight'
three='apart berth'
case $1 in
  1) pick=$one;; 2) pick=$two;;
  3) pick=$three;;
  4) pick=$(for f in tests/*.test.ts; do f=${f#tests/}; f=${f%.test.ts}; [[ " $one $two $three " == *" $f "* ]] || echo "$f"; done);;
  *) echo 'tests: 1|2|3|4'; exit 2;;
esac
exec npx vitest run --maxWorkers=1 $(for f in $pick; do echo "tests/$f.test.ts"; done) "${@:2}"

#!/bin/bash
# Run a heavy command (headless browser or Blender) through a shared gate so parallel jobs don't exhaust the machine.
# usage: tools/gate.sh browser|blender <command...>
kind=$1; shift
case $kind in browser) slots=3;; blender) slots=1;; *) echo "gate: browser|blender"; exit 2;; esac
while :; do
  for i in $(seq $slots); do
    exec 9>"/tmp/rats-$kind-$i.lock"
    if flock -n 9; then "$@"; exit $?; fi
  done
  sleep 1
done

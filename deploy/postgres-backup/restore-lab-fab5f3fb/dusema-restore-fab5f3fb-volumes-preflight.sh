#!/bin/sh
set -eu
if [ "$#" -ne 0 ]; then
  exit 64
fi
exec /usr/bin/env -i /usr/bin/python3 -I -S /var/lib/dusema-restore-fab5f3fb/safe_restore_stream.py volumes preflight

#!/bin/sh
set -eu

PATH=/usr/sbin:/usr/bin:/sbin:/bin
FLAG=/etc/itemized-kindle.disabled

rm -f "$FLAG"

if ! /usr/local/bin/itemized-kindle-render.sh; then
    umask 022
    : > "$FLAG"
    chmod 644 "$FLAG"
    exit 1
fi

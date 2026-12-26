#!/bin/sh
set -eu

PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 022

: > /etc/itemized-kindle.disabled
chmod 644 /etc/itemized-kindle.disabled

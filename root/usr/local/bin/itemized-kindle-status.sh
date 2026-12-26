#!/bin/sh
set -u

PATH=/usr/sbin:/usr/bin:/sbin:/bin

PAGE=/srv/itemized-kindle/index.html
CRONTAB=/etc/crontabs/root

exists=0
updated=''
cronjob=0
crond=0
nginx=0

if [ -f "$PAGE" ]; then
    exists=1
    updated="$(date -r "$PAGE" '+%Y-%m-%d %H:%M:%S' 2>/dev/null || true)"
fi

if grep -Eq '^[[:space:]]*\* \* \* \* \* .*itemized-kindle-render\.sh' "$CRONTAB" 2>/dev/null; then
    cronjob=1
fi

if pgrep crond >/dev/null 2>&1; then
    crond=1
fi

if netstat -lnt 2>/dev/null | grep -q '[:.]8081[[:space:]]'; then
    nginx=1
fi

printf 'exists=%s\nupdated=%s\ncronjob=%s\ncrond=%s\nnginx=%s\n' \
    "$exists" "$updated" "$cronjob" "$crond" "$nginx"

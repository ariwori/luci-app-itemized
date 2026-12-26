#!/bin/sh
set -eu

ROUTER="${1:-root@192.168.50.2}"
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"

tar -C "$ROOT/htdocs" -cf - luci-static | ssh "$ROUTER" 'tar -xf - -C /www'
tar -C "$ROOT/root" -cf - usr | ssh "$ROUTER" 'tar -xf - -C /'
ssh "$ROUTER" '
set -eu
chown root:root \
    /www/luci-static/resources/view/itemized.js \
    /usr/share/luci/menu.d/luci-app-itemized.json \
    /usr/share/rpcd/acl.d/luci-app-itemized.json \
    /usr/local/bin/itemized-kindle-status.sh \
    /usr/local/bin/itemized-kindle-locations.sh \
    /usr/local/bin/itemized-kindle-pair-start.sh \
    /usr/local/bin/itemized-kindle-pair-poll.sh \
    /usr/local/bin/itemized-kindle-board-enable.sh \
    /usr/local/bin/itemized-kindle-board-disable.sh \
    /usr/local/lib/itemized-kindle/luci-api.sh
chmod 644 \
    /www/luci-static/resources/view/itemized.js \
    /usr/share/luci/menu.d/luci-app-itemized.json \
    /usr/share/rpcd/acl.d/luci-app-itemized.json \
    /usr/local/lib/itemized-kindle/luci-api.sh
chmod 755 \
    /usr/local/bin/itemized-kindle-status.sh \
    /usr/local/bin/itemized-kindle-locations.sh \
    /usr/local/bin/itemized-kindle-pair-start.sh \
    /usr/local/bin/itemized-kindle-pair-poll.sh \
    /usr/local/bin/itemized-kindle-board-enable.sh \
    /usr/local/bin/itemized-kindle-board-disable.sh
rm -f /tmp/luci-indexcache*
/etc/init.d/rpcd reload
'

echo "Installed. Refresh LuCI; if the Itemized menu is missing, log out and back in."

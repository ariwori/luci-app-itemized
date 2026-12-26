#!/bin/sh
set -eu

ROUTER="${1:-root@192.168.50.2}"
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"

tar -C "$ROOT/htdocs" -cf - luci-static | ssh "$ROUTER" 'tar -x -o -f - -C /www'
tar -C "$ROOT/root" -cf - usr | ssh "$ROUTER" 'tar -x -o -f - -C /'
ssh "$ROUTER" 'chown root:root /www/luci-static/resources/view/itemized.js /usr/share/luci/menu.d/luci-app-itemized.json /usr/share/rpcd/acl.d/luci-app-itemized.json; chmod 644 /www/luci-static/resources/view/itemized.js /usr/share/luci/menu.d/luci-app-itemized.json /usr/share/rpcd/acl.d/luci-app-itemized.json; rm -f /tmp/luci-indexcache*; /etc/init.d/rpcd reload'

echo "Installed. Refresh LuCI; if the Itemized menu is missing, log out and back in."

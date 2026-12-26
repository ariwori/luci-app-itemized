# luci-app-itemized

给 ImmortalWrt / OpenWrt 的 LuCI 添加一个 **Itemized 服务管理页**，并集成 Kindle 冰箱看板的启停、状态、刷新、显示位置、API 地址和 Token 配对。

![Itemized 服务管理](screenshots/itemized-service.png)

## 功能

- 查看 Itemized 运行状态和进程 PID
- 查看开机自启状态
- 启动、停止、重启服务
- 启用、禁用开机自启
- 显示服务环境变量中的 `BASE_URL`，可一键打开 Itemized Web 界面
- 查看冰箱看板页面是否生成、自动刷新、Nginx 8081 监听状态和最近生成时间
- 查看 Itemized API 数据源是否正常、Token 是否已配置
- 在页面中通过浏览器配对获取 Personal API Token
- 配置 Itemized API 地址（Base URL）和 HTTPS 自签证书选项
- 立即重新生成冰箱看板
- 启用/停用冰箱看板：停用后停止生成，8081 返回带自动重试的停用页
- 选择冰箱看板显示的根位置；看板显示该位置及其所有子位置，标题自动生成
- 状态每 10 秒自动刷新

## 前提

- 路由器上已经部署 Itemized，并有可用的 `/etc/init.d/itemized`
- 已部署 Kindle 冰箱看板生成器：
  - `/usr/local/bin/itemized-kindle-render.sh`
  - `/usr/local/lib/itemized-kindle/data.jq` 和 `render.jq`
  - `/srv/itemized-kindle/index.html`
  - `/srv/itemized-kindle/disabled.html`
  - Nginx 8081 的 `/etc/nginx/conf.d/itemized-kindle.conf`
  - `/etc/config/itemized_kindle`（由看板安装脚本创建）
- 已配置 Itemized API Token：`/etc/itemized-kindle/api-token`（权限 `600`）
- 已安装 LuCI，使用 JS 视图（在 ImmortalWrt 25.12.2 / LuCI 上测试）

Token 可以在 Itemized 的 **Settings → API Tokens** 创建后写入文件，也可以安装本插件后直接在 **服务 → Itemized** 的“API Token”行通过配对获取。

Kindle 端的全屏显示、防休眠和退出由 Kindle 图书馆中的“冰箱看板”启动条目控制，本插件只管理看板页面、数据和 Token。

## 安装

推荐使用仓库里的安装脚本：

```sh
./install.sh root@192.168.50.2
```

然后刷新 LuCI，菜单应该会出现在 **服务 → Itemized**。如果菜单没有出现，退出 LuCI 后重新登录一次。

也可以手动复制文件：

```sh
tar -C htdocs -cf - luci-static | ssh root@192.168.50.2 'tar -xf - -C /www'
tar -C root -cf - usr | ssh root@192.168.50.2 'tar -xf - -C /'
ssh root@192.168.50.2 '
chown root:root /www/luci-static/resources/view/itemized.js /usr/share/luci/menu.d/luci-app-itemized.json /usr/share/rpcd/acl.d/luci-app-itemized.json /usr/local/lib/itemized-kindle/luci-api.sh /usr/local/bin/itemized-kindle-status.sh /usr/local/bin/itemized-kindle-locations.sh /usr/local/bin/itemized-kindle-pair-start.sh /usr/local/bin/itemized-kindle-pair-poll.sh /usr/local/bin/itemized-kindle-board-enable.sh /usr/local/bin/itemized-kindle-board-disable.sh
chmod 644 /www/luci-static/resources/view/itemized.js /usr/share/luci/menu.d/luci-app-itemized.json /usr/share/rpcd/acl.d/luci-app-itemized.json /usr/local/lib/itemized-kindle/luci-api.sh
chmod 755 /usr/local/bin/itemized-kindle-status.sh /usr/local/bin/itemized-kindle-locations.sh /usr/local/bin/itemized-kindle-pair-start.sh /usr/local/bin/itemized-kindle-pair-poll.sh /usr/local/bin/itemized-kindle-board-enable.sh /usr/local/bin/itemized-kindle-board-disable.sh
rm -f /tmp/luci-indexcache*
/etc/init.d/rpcd reload
'
```

如果通过浏览器访问的是 HTTPS 版本的 LuCI，`fs.exec` 仍由后端执行，无需额外配置。

### 通过 OpenWrt SDK 构建

把本仓库放到 OpenWrt/ImmortalWrt 的 `package/` 目录下，例如：

```sh
cd openwrt/package
git clone https://github.com/ariwori/luci-app-itemized.git
cd ..
make menuconfig   # 选中 LuCI -> Applications -> luci-app-itemized
make package/luci-app-itemized/compile V=s
```

## 获取 Token

1. 确认“Itemized API 地址”正确并已点击“保存并刷新”。
2. 点击“API Token”行的 **获取 Token**（已配置时会显示“重新获取 Token”）。
3. 打开页面给出的 Itemized 配对链接，登录 Itemized 并批准配对。
4. 保持当前 LuCI 页面打开；配对成功后，Token 会由路由器写入 `/etc/itemized-kindle/api-token`，权限为 `600`，浏览器拿不到明文。

实现方式：

- `itemized-kindle-pair-start.sh` 调用 Itemized 的 `POST /api/auth/pairing`
- LuCI 页面每 2 秒调用 `itemized-kindle-pair-poll.sh`，由它调用 `POST /api/auth/pairing/poll`
- 批准后仅在服务端保存 Token，页面只看到“已批准 / 已配置”状态

重新获取 Token 会替换路由器上的 Token 文件，但不会自动吊销 Itemized 里旧的 Token；需要时可在 Itemized 的 API Tokens 中手动吊销。配对页面使用 Itemized 的 `BASE_URL`（当 API 地址是本机回环地址时）或配置的 API 地址生成。

## 看板启停

“冰箱看板”区域新增“看板状态”和“看板操作”：

- **停用看板**：创建 `/etc/itemized-kindle.disabled`。渲染脚本立即停止生成，8081 返回 HTTP 503 和停用页；停用页每 60 秒自动重试。
- **启用看板**：删除标记并立即重新生成。只有生成成功才会保持启用；API 或 Token 失败时会恢复停用标记并报错。
- 看板停用时，“立即刷新”不可用；保存 API 地址、Token 配对等设置仍然可用。
- 控制的是路由器端看板。Kindle 设备上已经打开的全屏应用不会远程退出，会在下一次 60 秒刷新时显示停用页；Kindle 的睡眠/退出仍需在设备上操作。

停用时的 Kindle 页面：

![看板已停用](screenshots/board-disabled.png)

启用/停用脚本是：

- `/usr/local/bin/itemized-kindle-board-enable.sh`
- `/usr/local/bin/itemized-kindle-board-disable.sh`

它们依赖看板生成器支持 `/etc/itemized-kindle.disabled` 标记、Nginx 配置和 `disabled.html`。

## 冰箱看板配置

配置保存在 `/etc/config/itemized_kindle`：

```text
config board 'board'
	option location '13'
	option api_url 'http://127.0.0.1:8080'
	option api_insecure '0'
```

- `location`：Itemized 的 `locations.id`，看板显示该位置及其所有子位置。
- `api_url`：Itemized API 的 Base URL，默认 `http://127.0.0.1:8080`；也可以填写 Itemized 的访问地址，例如 `https://192.168.50.2:9443`。
- `api_insecure`：为 `1` 时 curl 跳过 HTTPS 证书校验，仅用于自签证书。

看板根位置和普通子位置归入“冷藏”；所选根位置自身或子树中任意位置 `is_freezer=1` 时，其位置及以下归入“冷冻”。页面标题由所选位置的父位置名和位置名拼接生成。

位置列表和 API 状态均通过 Itemized API 查询，插件不再直接访问 Itemized 数据库。看板启用时，保存设置会立即调用 `/usr/local/bin/itemized-kindle-render.sh` 重新生成看板；停用时只保存设置。

## 工作方式

- 服务状态通过 ubus `service list` 查询
- 服务操作通过 `/etc/init.d/itemized` 执行
- API 状态通过带 Token 的 `GET /api/locations` 验证
- 位置列表通过 `GET /api/locations` 获取
- Token 通过 `/api/auth/pairing` 浏览器配对流程获取
- 看板生成通过 `/usr/local/bin/itemized-kindle-render.sh` 调用 Itemized API 完成
- 看板启停通过 `/etc/itemized-kindle.disabled` 标记控制
- API 地址、HTTPS 选项和显示位置通过 UCI `itemized_kindle` 管理

API Token 文件只被 root 运行的脚本读取，LuCI 页面不会显示 Token 明文。ACL 仅授予上述需要的服务操作、脚本执行和 `itemized_kindle` UCI 读写权限。

Itemized 服务本身仍由 `/etc/init.d/itemized` 管理；本应用不修改 Itemized 的数据库、二进制文件或 `/etc/config/itemized`。

## 许可

MIT

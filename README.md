# luci-app-itemized

给 ImmortalWrt / OpenWrt 的 LuCI 添加一个 **Itemized 服务管理页**，并集成 Kindle 冰箱看板的状态、刷新和显示位置设置。

![Itemized 服务管理](screenshots/itemized-service.png)

## 功能

- 查看 Itemized 运行状态和进程 PID
- 查看开机自启状态
- 启动、停止、重启服务
- 启用、禁用开机自启
- 显示服务环境变量中的 `BASE_URL`，可一键打开 Itemized Web 界面
- 查看冰箱看板页面是否生成、自动刷新、Nginx 8081 监听状态和最近生成时间
- 立即重新生成冰箱看板
- 选择冰箱看板显示的根位置；看板显示该位置及其所有子位置，标题自动生成
- 状态每 10 秒自动刷新

## 前提

- 路由器上已经部署 Itemized，并有可用的 `/etc/init.d/itemized`
- 已部署 Kindle 冰箱看板生成器：
  - `/usr/local/bin/itemized-kindle-render.sh`
  - `/usr/local/lib/itemized-kindle/render.jq`
  - `/srv/itemized-kindle/index.html`
  - Nginx 8081 的 `/etc/nginx/conf.d/itemized-kindle.conf`
  - `/etc/config/itemized_kindle`（由看板安装脚本创建）
- 已安装 LuCI，使用 JS 视图（在 ImmortalWrt 25.12.2 / LuCI 上测试）

Kindle 端的全屏显示、防休眠和退出由 Kindle 图书馆中的“冰箱看板”启动条目控制，本插件只管理生成出来的看板页面及其显示位置。

## 安装

### 直接复制文件

在本仓库根目录执行（把 `root@192.168.50.2` 换成你的路由器地址）：

```sh
tar -C htdocs -cf - luci-static | ssh root@192.168.50.2 'tar -xf - -C /www'
tar -C root -cf - usr | ssh root@192.168.50.2 'tar -xf - -C /'
ssh root@192.168.50.2 '
chown root:root /www/luci-static/resources/view/itemized.js /usr/share/luci/menu.d/luci-app-itemized.json /usr/share/rpcd/acl.d/luci-app-itemized.json /usr/local/bin/itemized-kindle-status.sh /usr/local/bin/itemized-kindle-locations.sh
chmod 644 /www/luci-static/resources/view/itemized.js /usr/share/luci/menu.d/luci-app-itemized.json /usr/share/rpcd/acl.d/luci-app-itemized.json
chmod 755 /usr/local/bin/itemized-kindle-status.sh /usr/local/bin/itemized-kindle-locations.sh
rm -f /tmp/luci-indexcache*
/etc/init.d/rpcd reload
'
```

也可以直接运行仓库里的安装脚本：

```sh
./install.sh root@192.168.50.2
```

然后刷新 LuCI，菜单应该会出现在 **服务 → Itemized**。

如果菜单没有出现，请退出 LuCI 后重新登录一次。新 ACL 需要重新登录才会进入当前会话。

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

## 冰箱看板配置

看板根位置保存在 `/etc/config/itemized_kindle`：

```text
config board 'board'
	option location '13'
```

- `location` 是 Itemized 的 `locations.id`。
- 看板显示该位置及其所有子位置。
- 根位置和普通子位置归入“冷藏”；自身或上级位置 `is_freezer=1` 的归入“冷冻”。
- 页面标题由所选位置的父位置名和位置名拼接生成。
- 位置列表由本插件安装的 `itemized-kindle-locations.sh` 只读查询 Itemized 数据库得到。
- 选择位置并保存后会立即调用 `/usr/local/bin/itemized-kindle-render.sh` 重新生成页面。

## 工作方式

- 页面通过 ubus 查询 `service list` 获取 Itemized 的运行状态
- 通过 `/etc/init.d/itemized` 执行服务操作
- 通过 `itemized-kindle-status.sh` 读取看板页面、cron 和 Nginx 监听状态
- 通过 `itemized-kindle-locations.sh` 读取 Itemized 位置树
- 通过 `itemized-kindle-render.sh` 手动重新生成看板
- 通过 UCI 读写 `itemized_kindle` 的显示位置
- ACL 文件声明了对上述操作的最小权限

Itemized 服务本身仍由 `/etc/init.d/itemized` 管理；本应用不修改 Itemized 的数据库、二进制文件或 `/etc/config/itemized`。

## 许可

MIT

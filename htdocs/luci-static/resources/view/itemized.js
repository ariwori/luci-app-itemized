'use strict';
'require view';
'require fs';
'require rpc';
'require ui';
'require poll';

const SERVICE_NAME = 'itemized';
const INIT_SCRIPT = '/etc/init.d/itemized';
const ROOT_CA_CERT_PATH = '/etc/nginx/certs/itemized-ca.crt';
const ROOT_CA_CERT_NAME = 'itemized-ca.crt';

const callServiceList = rpc.declare({
	object: 'service',
	method: 'list',
	params: [ 'name' ],
	expect: { itemized: { instances: { itemized: {} } } }
});

function getServiceInfo() {
	return callServiceList(SERVICE_NAME).then(function(res) {
		var inst = res && res.instances && res.instances[SERVICE_NAME];

		if (!inst)
			return { running: false, pid: null, env: {} };

		return {
			running: !!inst.running,
			pid: inst.pid || null,
			env: inst.env || {}
		};
	}).catch(function() {
		return { running: false, pid: null, env: {} };
	});
}

function getAutostart() {
	return fs.exec(INIT_SCRIPT, [ 'enabled' ]).then(function(res) {
		return !!(res && res.code === 0);
	}).catch(function() {
		return false;
	});
}

function getRootCertificate() {
	return fs.read(ROOT_CA_CERT_PATH).then(function(pem) {
		if (!pem || !String(pem).trim())
			return { available: false, pem: null };

		return { available: true, pem: String(pem) };
	}).catch(function() {
		return { available: false, pem: null };
	});
}

function setBadge(el, text, kind) {
	if (!el)
		return;

	el.textContent = text;
	el.style.fontWeight = '600';

	if (kind === 'ok')
		el.style.color = 'var(--success-color-high, #2e7d32)';
	else if (kind === 'off')
		el.style.color = 'var(--text-color-medium, #777)';
	else
		el.style.color = 'var(--error-color-high, #c62828)';
}

return view.extend({
	load: function() {
		return Promise.all([ getServiceInfo(), getAutostart(), getRootCertificate() ]);
	},

	render: function(data) {
		var self = this;
		var state = (data && data[0]) || { running: false, pid: null, env: {} };
		var autostart = !!(data && data[1]);
		var rootCert = (data && data[2]) || { available: false, pem: null };

		this.nodes = {
			status: E('span', { 'id': 'itemized-service-status' }),
			pid: E('span', { 'id': 'itemized-service-pid' }),
			autostart: E('span', { 'id': 'itemized-service-autostart' }),
			url: E('a', { 'id': 'itemized-service-url', 'target': '_blank', 'rel': 'noopener noreferrer' }),
			rootCertStatus: E('span', { 'id': 'itemized-root-cert-status' })
		};

		this.baseUrl = '';
		this.rootCert = rootCert;
		this.updateStatus(state, autostart);
		setBadge(this.nodes.rootCertStatus, rootCert.available ? '可用' : '不可用',
			rootCert.available ? 'ok' : 'error');

		function actionButton(label, method, arg, style) {
			return E('button', {
				'class': 'cbi-button cbi-button-' + (style || 'action'),
				'click': ui.createHandlerFn(self, method, arg)
			}, [ label ]);
		}

		var links = E('div', { 'class': 'cbi-section-node' }, [
			E('div', { 'class': 'cbi-value' }, [
				E('label', { 'class': 'cbi-value-title' }, [ '服务控制' ]),
				E('div', { 'class': 'cbi-value-field' }, [
					actionButton('启动', 'handleAction', 'start', 'apply'), ' ',
					actionButton('停止', 'handleAction', 'stop', 'negative'), ' ',
					actionButton('重启', 'handleAction', 'restart', 'action'), ' ',
					actionButton('刷新状态', 'handleRefresh', null, 'neutral')
				])
			]),
			E('div', { 'class': 'cbi-value' }, [
				E('label', { 'class': 'cbi-value-title' }, [ '开机启动' ]),
				E('div', { 'class': 'cbi-value-field' }, [
					actionButton('启用', 'handleAutostart', 'enable', 'apply'), ' ',
					actionButton('禁用', 'handleAutostart', 'disable', 'negative')
				])
			])
		]);

		var rootCertDownload = actionButton('下载根证书', 'handleDownloadCertificate', null, 'apply');
		rootCertDownload.disabled = !rootCert.available;
		rootCertDownload.title = rootCert.available ? '' : '根证书不可用';

		var page = E('div', { 'class': 'cbi-map' }, [
			E('h2', {}, [ 'Itemized 服务管理' ]),
			E('div', { 'class': 'cbi-map-descr' }, [
				'管理 Itemized 系统服务的运行状态与开机自启。'
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, [ '服务状态' ]),
				E('table', { 'class': 'table' }, [
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td', 'style': 'width: 180px' }, [ '运行状态' ]),
						E('td', { 'class': 'td' }, [ this.nodes.status ])
					]),
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td' }, [ '进程 PID' ]),
						E('td', { 'class': 'td' }, [ this.nodes.pid ])
					]),
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td' }, [ '开机自启' ]),
						E('td', { 'class': 'td' }, [ this.nodes.autostart ])
					]),
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td' }, [ '访问地址' ]),
						E('td', { 'class': 'td' }, [ this.nodes.url ])
					]),
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td' }, [ '服务脚本' ]),
						E('td', { 'class': 'td' }, [ INIT_SCRIPT ])
					])
				])
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, [ '服务操作' ]),
				links
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, [ 'HTTPS 根证书' ]),
				E('div', { 'class': 'cbi-section-descr' }, [
					'下载 Itemized 本地 HTTPS 根证书，便于手机、平板或电脑信任此路由器提供的 HTTPS 地址。该文件是公开的根证书，不包含私钥。'
				]),
				E('table', { 'class': 'table' }, [
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td', 'style': 'width: 180px' }, [ '证书文件' ]),
						E('td', { 'class': 'td' }, [ ROOT_CA_CERT_PATH ])
					]),
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td' }, [ '状态' ]),
						E('td', { 'class': 'td' }, [ this.nodes.rootCertStatus ])
					]),
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td' }, [ '下载' ]),
						E('td', { 'class': 'td' }, [ rootCertDownload ])
					])
				]),
				E('details', { 'style': 'margin-top: 12px' }, [
					E('summary', {}, [ '设备安装提示' ]),
					E('ul', {}, [
						E('li', {}, [
							'iPhone / iPad：下载后打开“设置 → 已下载描述文件”安装，再到“设置 → 通用 → 关于本机 → 证书信任设置”开启完全信任。'
						]),
						E('li', {}, [
							'Android：打开“设置 → 安全 → 加密与凭据 → 安装证书 → CA 证书”，选择 itemized-ca.crt。不同厂商的菜单名称可能略有不同。'
						]),
						E('li', {}, [
							'Windows：双击 itemized-ca.crt，选择“安装证书”，导入“受信任的根证书颁发机构”；macOS 可导入“系统”钥匙串并设为始终信任。'
						]),
						E('li', {}, [
							'请只在可信的个人设备上安装，安装后重新打开浏览器或相关应用。'
						])
					])
				])
			])
		]);

		if (!this.pollFn) {
			this.pollFn = L.bind(this.refreshStatus, this);
			poll.add(this.pollFn, 10);
		}

		return page;
	},

	updateStatus: function(state, autostart) {
		if (!this.nodes)
			return;

		setBadge(this.nodes.status, state.running ? '运行中' : '已停止', state.running ? 'ok' : 'error');
		this.nodes.pid.textContent = (state.running && state.pid) ? String(state.pid) : '—';
		setBadge(this.nodes.autostart, autostart ? '已启用' : '已禁用', autostart ? 'ok' : 'off');

		if (state.env && state.env.BASE_URL)
			this.baseUrl = state.env.BASE_URL;

		if (this.baseUrl) {
			this.nodes.url.href = this.baseUrl;
			this.nodes.url.textContent = this.baseUrl;
		}
		else {
			this.nodes.url.removeAttribute('href');
			this.nodes.url.textContent = '—';
		}
	},

	refreshStatus: function() {
		return Promise.all([ getServiceInfo(), getAutostart() ]).then(L.bind(function(res) {
			this.updateStatus(res[0], res[1]);
		}, this));
	},

	handleRefresh: function() {
		return this.refreshStatus();
	},

	runInitAction: function(action, successMessage) {
		return fs.exec(INIT_SCRIPT, [ action ]).then(L.bind(function(res) {
			if (!res || res.code !== 0) {
				var detail = res && (res.stderr || res.stdout) ? String(res.stderr || res.stdout).trim() : '';
				ui.addNotification(null, E('div', {}, [
					E('p', {}, [ '操作失败（退出码 %d）'.format(res ? (res.code || 0) : -1) ]),
					detail ? E('pre', { 'style': 'white-space: pre-wrap' }, [ detail ]) : ''
				]), 'error');
				return;
			}

			ui.addNotification(null, E('p', {}, [ successMessage ]), 'info');

			return new Promise(function(resolve) {
				window.setTimeout(resolve, 1500);
			}).then(L.bind(this.refreshStatus, this));
		}, this)).catch(function(err) {
			ui.addNotification(null, E('p', {}, [
				'操作失败：%s'.format(err && err.message ? err.message : String(err))
			]), 'error');
		});
	},

	handleAction: function(action) {
		var labels = { start: '启动', stop: '停止', restart: '重启' };
		return this.runInitAction(action, 'Itemized 服务已' + (labels[action] || action) + '。');
	},

	handleAutostart: function(action) {
		return this.runInitAction(action,
			action === 'enable' ? '已启用 Itemized 开机自启。' : '已禁用 Itemized 开机自启。');
	},

	handleDownloadCertificate: function() {
		if (!this.rootCert || !this.rootCert.available) {
			ui.addNotification(null, E('p', {}, [
				'根证书不可用，请确认 %s 存在。'.format(ROOT_CA_CERT_PATH)
			]), 'error');
			return;
		}

		var url = URL.createObjectURL(new Blob([ this.rootCert.pem ], {
			type: 'application/x-x509-ca-cert'
		}));
		var link = E('a', {
			'href': url,
			'download': ROOT_CA_CERT_NAME,
			'style': 'display:none'
		});

		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);

		window.setTimeout(function() {
			URL.revokeObjectURL(url);
		}, 60000);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});

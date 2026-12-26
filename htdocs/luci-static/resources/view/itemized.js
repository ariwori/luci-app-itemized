'use strict';
'require view';
'require fs';
'require rpc';
'require ui';
'require poll';

const SERVICE_NAME = 'itemized';
const INIT_SCRIPT = '/etc/init.d/itemized';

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
		return Promise.all([ getServiceInfo(), getAutostart() ]);
	},

	render: function(data) {
		var self = this;
		var state = (data && data[0]) || { running: false, pid: null, env: {} };
		var autostart = !!(data && data[1]);

		this.nodes = {
			status: E('span', { 'id': 'itemized-service-status' }),
			pid: E('span', { 'id': 'itemized-service-pid' }),
			autostart: E('span', { 'id': 'itemized-service-autostart' }),
			url: E('a', { 'id': 'itemized-service-url', 'target': '_blank', 'rel': 'noopener noreferrer' })
		};

		this.baseUrl = '';
		this.updateStatus(state, autostart);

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

		var page = E('div', { 'class': 'cbi-map' }, [
			E('h2', {}, [ 'Itemized 服务管理' ]),
			E('div', { 'class': 'cbi-map-descr' }, [
				'仅管理 Itemized 系统服务的运行状态与开机自启，不涉及库存、分类、价格等业务内容。'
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

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});

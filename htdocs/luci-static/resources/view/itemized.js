'use strict';
'require view';
'require fs';
'require rpc';
'require ui';
'require poll';
'require uci';

const SERVICE_NAME = 'itemized';
const INIT_SCRIPT = '/etc/init.d/itemized';
const BOARD_STATUS_SCRIPT = '/usr/local/bin/itemized-kindle-status.sh';
const BOARD_LOCATIONS_SCRIPT = '/usr/local/bin/itemized-kindle-locations.sh';
const BOARD_RENDER_SCRIPT = '/usr/local/bin/itemized-kindle-render.sh';
const BOARD_CONFIG = 'itemized_kindle';
const BOARD_SECTION = 'board';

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

function emptyBoardStatus() {
	return {
		error: true,
		exists: false,
		updated: '',
		cronjob: false,
		crond: false,
		nginx: false
	};
}

function getBoardStatus() {
	return fs.exec(BOARD_STATUS_SCRIPT).then(function(res) {
		var status = emptyBoardStatus();

		if (!res || res.code !== 0)
			return status;

		status.error = false;

		String(res.stdout || '').split('\n').forEach(function(line) {
			var pos = line.indexOf('=');

			if (pos < 1)
				return;

			var key = line.substring(0, pos);
			var val = line.substring(pos + 1);

			if (key === 'exists')
				status.exists = (val === '1');
			else if (key === 'updated')
				status.updated = val;
			else if (key === 'cronjob')
				status.cronjob = (val === '1');
			else if (key === 'crond')
				status.crond = (val === '1');
			else if (key === 'nginx')
				status.nginx = (val === '1');
		});

		return status;
	}).catch(function() {
		return emptyBoardStatus();
	});
}

function getBoardLocations() {
	return fs.exec(BOARD_LOCATIONS_SCRIPT).then(function(res) {
		if (!res || res.code !== 0)
			return [];

		try {
			var list = JSON.parse(res.stdout || '[]');
			return Array.isArray(list) ? list : [];
		}
		catch (e) {
			return [];
		}
	}).catch(function() {
		return [];
	});
}

function getBoardLocation() {
	return uci.load(BOARD_CONFIG).then(function() {
		return uci.get(BOARD_CONFIG, BOARD_SECTION, 'location') || '';
	}).catch(function() {
		return '';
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
		return Promise.all([
			getServiceInfo(),
			getAutostart(),
			getBoardStatus(),
			getBoardLocations(),
			getBoardLocation()
		]);
	},

	render: function(data) {
		var self = this;
		var state = (data && data[0]) || { running: false, pid: null, env: {} };
		var autostart = !!(data && data[1]);
		var boardStatus = (data && data[2]) || emptyBoardStatus();
		var boardLocations = (data && data[3]) || [];
		var configuredLocation = (data && data[4]) || '';

		this.nodes = {
			status: E('span', { 'id': 'itemized-service-status' }),
			pid: E('span', { 'id': 'itemized-service-pid' }),
			autostart: E('span', { 'id': 'itemized-service-autostart' }),
			url: E('a', { 'id': 'itemized-service-url', 'target': '_blank', 'rel': 'noopener noreferrer' }),
			boardUrl: E('a', { 'id': 'itemized-kindle-url', 'target': '_blank', 'rel': 'noopener noreferrer' }),
			boardPage: E('span', { 'id': 'itemized-kindle-page' }),
			boardAutorefresh: E('span', { 'id': 'itemized-kindle-autorefresh' }),
			boardNginx: E('span', { 'id': 'itemized-kindle-nginx' }),
			boardUpdated: E('span', { 'id': 'itemized-kindle-updated' })
		};

		var locationOptions = boardLocations.map(function(loc) {
			var label = String(loc.path || loc.name || loc.id);

			if (loc.is_freezer)
				label += '（冷冻）';

			return E('option', { 'value': String(loc.id) }, [ label ]);
		});

		if (locationOptions.length === 0)
			locationOptions.push(E('option', { 'value': '' }, [ '无法读取位置列表' ]));

		this.nodes.boardLocation = E('select', {
			'id': 'itemized-kindle-location',
			'class': 'cbi-input-select',
			'style': 'min-width: 300px'
		}, locationOptions);

		var selectedLocation = String(configuredLocation || '');
		var hasSelectedLocation = boardLocations.some(function(loc) {
			return String(loc.id) === selectedLocation;
		});

		if (!hasSelectedLocation)
			selectedLocation = boardLocations.length ? String(boardLocations[0].id) : '';

		this.nodes.boardLocation.value = selectedLocation;
		if (!boardLocations.length)
			this.nodes.boardLocation.disabled = true;

		var boardHost = window.location.hostname || '192.168.50.2';
		if (boardHost.indexOf(':') !== -1 && boardHost.charAt(0) !== '[')
			boardHost = '[' + boardHost + ']';

		this.boardUrl = 'http://' + boardHost + ':8081/';
		this.nodes.boardUrl.href = this.boardUrl;
		this.nodes.boardUrl.textContent = this.boardUrl;

		this.baseUrl = '';
		this.updateStatus(state, autostart);

		function actionButton(label, method, arg, style) {
			return E('button', {
				'class': 'cbi-button cbi-button-' + (style || 'action'),
				'click': ui.createHandlerFn(self, method, arg)
			}, [ label ]);
		}

		var boardRefreshButton = actionButton('立即刷新', 'handleBoardRender', null, 'action');
		boardRefreshButton.id = 'itemized-kindle-refresh';

		var boardSaveButton = actionButton('保存并刷新', 'handleBoardSave', null, 'apply');
		boardSaveButton.id = 'itemized-kindle-save';

		if (!boardLocations.length)
			boardSaveButton.disabled = true;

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

		function valueRow(label, content) {
			return E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td', 'style': 'width: 180px' }, [ label ]),
				E('td', { 'class': 'td' }, [ content ])
			]);
		}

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
				E('h3', {}, [ '冰箱看板' ]),
				E('table', { 'class': 'table' }, [
					valueRow('访问地址', this.nodes.boardUrl),
					valueRow('页面状态', this.nodes.boardPage),
					valueRow('自动刷新', this.nodes.boardAutorefresh),
					valueRow('Nginx 8081', this.nodes.boardNginx),
					valueRow('最近生成', this.nodes.boardUpdated),
					valueRow('看板操作', boardRefreshButton)
				]),
				E('div', { 'class': 'cbi-value-description', 'style': 'margin-top: 8px' }, [
					'页面每 60 秒自动刷新；Kindle 端的全屏和防休眠由 Kindle 图书馆中的“冰箱看板”条目控制。'
				])
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, [ '看板设置' ]),
				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title', 'for': 'itemized-kindle-location' }, [ '显示位置' ]),
					E('div', { 'class': 'cbi-value-field' }, [
						this.nodes.boardLocation,
						' ',
						boardSaveButton,
						E('div', { 'class': 'cbi-value-description' }, [
							'显示所选位置及其所有子位置；冷藏/冷冻分区由位置标记决定，标题按位置自动生成。'
						])
					])
				])
			])
		]);

		this.updateBoardStatus(boardStatus);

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

	updateBoardStatus: function(status) {
		if (!this.nodes)
			return;

		status = status || emptyBoardStatus();

		if (status.error) {
			setBadge(this.nodes.boardPage, '读取失败', 'error');
			setBadge(this.nodes.boardAutorefresh, '—', 'off');
			setBadge(this.nodes.boardNginx, '—', 'off');
			this.nodes.boardUpdated.textContent = '—';
			return;
		}

		setBadge(this.nodes.boardPage, status.exists ? '已生成' : '未生成', status.exists ? 'ok' : 'off');

		if (status.cronjob && status.crond)
			setBadge(this.nodes.boardAutorefresh, '已启用（每分钟）', 'ok');
		else if (status.cronjob && !status.crond)
			setBadge(this.nodes.boardAutorefresh, '异常：cron 未运行', 'error');
		else
			setBadge(this.nodes.boardAutorefresh, '未启用', 'off');

		setBadge(this.nodes.boardNginx, status.nginx ? '监听中' : '未监听', status.nginx ? 'ok' : 'error');
		this.nodes.boardUpdated.textContent = status.updated || '—';
	},

	refreshStatus: function() {
		return Promise.all([ getServiceInfo(), getAutostart(), getBoardStatus() ]).then(L.bind(function(res) {
			this.updateStatus(res[0], res[1]);
			this.updateBoardStatus(res[2]);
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

	renderBoard: function(successMessage) {
		return fs.exec(BOARD_RENDER_SCRIPT).then(L.bind(function(res) {
			if (!res || res.code !== 0) {
				var detail = res && (res.stderr || res.stdout) ? String(res.stderr || res.stdout).trim() : '';
				ui.addNotification(null, E('div', {}, [
					E('p', {}, [ '看板刷新失败（退出码 %d）'.format(res ? (res.code || 0) : -1) ]),
					detail ? E('pre', { 'style': 'white-space: pre-wrap' }, [ detail ]) : ''
				]), 'error');
				return;
			}

			ui.addNotification(null, E('p', {}, [ successMessage ]), 'info');

			return new Promise(function(resolve) {
				window.setTimeout(resolve, 500);
			}).then(L.bind(this.refreshStatus, this));
		}, this)).catch(function(err) {
			ui.addNotification(null, E('p', {}, [
				'看板刷新失败：%s'.format(err && err.message ? err.message : String(err))
			]), 'error');
		});
	},

	handleBoardRender: function() {
		return this.renderBoard('冰箱看板已重新生成。');
	},

	handleBoardSave: function() {
		var location = this.nodes && this.nodes.boardLocation ? this.nodes.boardLocation.value : '';

		if (!location) {
			ui.addNotification(null, E('p', {}, [ '请选择显示位置。' ]), 'error');
			return;
		}

		return uci.load(BOARD_CONFIG).then(function() {
			if (!uci.get(BOARD_CONFIG, BOARD_SECTION))
				uci.add(BOARD_CONFIG, 'board', BOARD_SECTION);

			uci.set(BOARD_CONFIG, BOARD_SECTION, 'location', location);
			return uci.save();
		}).then(function() {
			return uci.apply();
		}).then(L.bind(function() {
			return this.renderBoard('显示位置已保存，冰箱看板已重新生成。');
		}, this)).catch(function(err) {
			ui.addNotification(null, E('p', {}, [
				'保存显示位置失败：%s'.format(err && err.message ? err.message : String(err))
			]), 'error');
		});
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});

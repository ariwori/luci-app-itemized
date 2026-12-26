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
const BOARD_PAIR_START_SCRIPT = '/usr/local/bin/itemized-kindle-pair-start.sh';
const BOARD_PAIR_POLL_SCRIPT = '/usr/local/bin/itemized-kindle-pair-poll.sh';
const BOARD_ENABLE_SCRIPT = '/usr/local/bin/itemized-kindle-board-enable.sh';
const BOARD_DISABLE_SCRIPT = '/usr/local/bin/itemized-kindle-board-disable.sh';
const BOARD_CONFIG = 'itemized_kindle';
const BOARD_SECTION = 'board';
const DEFAULT_API_URL = 'http://127.0.0.1:8080';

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

function parseKeyValues(text) {
	var values = {};

	String(text || '').split('\n').forEach(function(line) {
		var pos = line.indexOf('=');

		if (pos < 1)
			return;

		values[line.substring(0, pos)] = line.substring(pos + 1);
	});

	return values;
}

function emptyBoardStatus() {
	return {
		error: true,
		exists: false,
		updated: '',
		cronjob: false,
		crond: false,
		nginx: false,
		api: false,
		token: false,
		enabled: true
	};
}

function getBoardStatus() {
	return fs.exec(BOARD_STATUS_SCRIPT).then(function(res) {
		var status = emptyBoardStatus();

		if (!res || res.code !== 0)
			return status;

		var values = parseKeyValues(res.stdout);
		status.error = false;
		status.exists = (values.exists === '1');
		status.updated = values.updated || '';
		status.cronjob = (values.cronjob === '1');
		status.crond = (values.crond === '1');
		status.nginx = (values.nginx === '1');
		status.api = (values.api === '1');
		status.token = (values.token === '1');
		status.enabled = (values.enabled !== '0');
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

function normalizeApiUrl(value) {
	return String(value || '').trim().replace(/\/+$/, '');
}

function getBoardApiUrl() {
	return uci.load(BOARD_CONFIG).then(function() {
		return normalizeApiUrl(uci.get(BOARD_CONFIG, BOARD_SECTION, 'api_url')) || DEFAULT_API_URL;
	}).catch(function() {
		return DEFAULT_API_URL;
	});
}

function getBoardApiInsecure() {
	return uci.load(BOARD_CONFIG).then(function() {
		return String(uci.get(BOARD_CONFIG, BOARD_SECTION, 'api_insecure') || '') === '1';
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
		return Promise.all([
			getServiceInfo(),
			getAutostart(),
			getBoardStatus(),
			getBoardLocations(),
			getBoardLocation(),
			getBoardApiUrl(),
			getBoardApiInsecure()
		]);
	},

	render: function(data) {
		var self = this;
		var state = (data && data[0]) || { running: false, pid: null, env: {} };
		var autostart = !!(data && data[1]);
		var boardStatus = (data && data[2]) || emptyBoardStatus();
		var boardLocations = (data && data[3]) || [];
		var configuredLocation = (data && data[4]) || '';
		var apiUrl = (data && data[5]) || DEFAULT_API_URL;
		var apiInsecure = !!(data && data[6]);

		this.savedApiUrl = apiUrl;
		this.savedApiInsecure = apiInsecure;
		this.pairing = false;
		this.pairPollFn = null;
		this.boardSaving = false;
		this.boardToggling = false;

		this.nodes = {
			status: E('span', { 'id': 'itemized-service-status' }),
			pid: E('span', { 'id': 'itemized-service-pid' }),
			autostart: E('span', { 'id': 'itemized-service-autostart' }),
			url: E('a', { 'id': 'itemized-service-url', 'target': '_blank', 'rel': 'noopener noreferrer' }),
			boardUrl: E('a', { 'id': 'itemized-kindle-url', 'target': '_blank', 'rel': 'noopener noreferrer' }),
			boardApi: E('span', { 'id': 'itemized-kindle-api' }),
			boardToken: E('span', { 'id': 'itemized-kindle-token' }),
			boardEnabled: E('span', { 'id': 'itemized-kindle-enabled' }),
			boardPage: E('span', { 'id': 'itemized-kindle-page' }),
			boardAutorefresh: E('span', { 'id': 'itemized-kindle-autorefresh' }),
			boardNginx: E('span', { 'id': 'itemized-kindle-nginx' }),
			boardUpdated: E('span', { 'id': 'itemized-kindle-updated' }),
			boardApiUrl: E('input', {
				'id': 'itemized-kindle-api-url',
				'class': 'cbi-input-text',
				'type': 'text',
				'placeholder': DEFAULT_API_URL,
				'value': apiUrl,
				'style': 'min-width: 320px'
			}),
			boardApiInsecure: E('input', {
				'id': 'itemized-kindle-api-insecure',
				'class': 'cbi-input-checkbox',
				'type': 'checkbox'
			}),
			boardPair: E('div', {
				'id': 'itemized-kindle-pair',
				'style': 'margin-top: 8px; display: none'
			})
		};

		if (apiInsecure)
			this.nodes.boardApiInsecure.checked = true;

		this.nodes.boardLocation = E('select', {
			'id': 'itemized-kindle-location',
			'class': 'cbi-input-select',
			'style': 'min-width: 300px'
		}, []);

		this.updateBoardLocationOptions(boardLocations, configuredLocation);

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
		this.nodes.boardRefreshButton = boardRefreshButton;

		this.nodes.boardEnableButton = actionButton('启用看板', 'handleBoardEnable', null, 'apply');
		this.nodes.boardEnableButton.id = 'itemized-kindle-enable';

		this.nodes.boardDisableButton = actionButton('停用看板', 'handleBoardDisable', null, 'negative');
		this.nodes.boardDisableButton.id = 'itemized-kindle-disable';

		var boardSaveButton = actionButton('保存并刷新', 'handleBoardSave', null, 'apply');
		boardSaveButton.id = 'itemized-kindle-save';
		this.nodes.boardSaveButton = boardSaveButton;

		this.nodes.boardPairButton = actionButton(
			boardStatus.token ? '重新获取 Token' : '获取 Token',
			'handlePairStart', null, 'action');
		this.nodes.boardPairButton.id = 'itemized-kindle-pair-button';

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
					valueRow('数据源', this.nodes.boardApi),
					valueRow('看板状态', this.nodes.boardEnabled),
					valueRow('页面状态', this.nodes.boardPage),
					valueRow('自动刷新', this.nodes.boardAutorefresh),
					valueRow('Nginx 8081', this.nodes.boardNginx),
					valueRow('最近生成', this.nodes.boardUpdated),
					valueRow('看板操作', E('div', {}, [
						boardRefreshButton,
						' ',
						this.nodes.boardEnableButton,
						' ',
						this.nodes.boardDisableButton
					]))
				]),
				E('div', { 'class': 'cbi-value-description', 'style': 'margin-top: 8px' }, [
					'页面每 60 秒自动刷新；Kindle 端的全屏和防休眠由 Kindle 图书馆中的“冰箱看板”条目控制。',
					E('br'),
					'停用看板会停止生成并在 8081 返回停用页，Kindle 会在下次刷新时看到；启用后会立即重新生成。'
				])
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, [ '看板设置' ]),
				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title', 'for': 'itemized-kindle-location' }, [ '显示位置' ]),
					E('div', { 'class': 'cbi-value-field' }, [
						this.nodes.boardLocation,
						E('div', { 'class': 'cbi-value-description' }, [
							'显示所选位置及其所有子位置；冷藏/冷冻分区由位置标记决定，标题按位置自动生成。'
						])
					])
				]),
				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title', 'for': 'itemized-kindle-api-url' }, [ 'Itemized API 地址' ]),
					E('div', { 'class': 'cbi-value-field' }, [
						this.nodes.boardApiUrl,
						E('div', { 'class': 'cbi-value-description' }, [
							'Base URL，默认本机 http://127.0.0.1:8080；也可以填写 Itemized 的访问地址，例如 https://192.168.50.2:9443。'
						])
					])
				]),
				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title' }, [ 'HTTPS 证书' ]),
					E('div', { 'class': 'cbi-value-field' }, [
						E('label', { 'style': 'display: inline-flex; align-items: center; gap: 6px' }, [
							this.nodes.boardApiInsecure,
							'忽略证书校验（仅用于自签证书）'
						])
					])
				]),
				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title' }, [ '保存设置' ]),
					E('div', { 'class': 'cbi-value-field' }, [
						boardSaveButton,
						E('div', { 'class': 'cbi-value-description' }, [
							'保存显示位置和 API 地址，然后立即重新生成看板。'
						])
					])
				]),
				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title' }, [ 'API Token' ]),
					E('div', { 'class': 'cbi-value-field' }, [
						this.nodes.boardToken,
						' ',
						this.nodes.boardPairButton,
						E('div', { 'class': 'cbi-value-description' }, [
							'通过 Itemized 浏览器配对获取 Token；批准后由路由器写入仅 root 可读的文件，浏览器拿不到明文。',
							E('br'),
							'配对使用当前保存的 API 地址，请保持本页打开；重新获取会替换本地 Token，旧 Token 如需清理可在 Itemized 的 API Tokens 中吊销。'
						]),
						this.nodes.boardPair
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

	updateBoardLocationOptions: function(locations, configuredLocation) {
		if (!this.nodes || !this.nodes.boardLocation)
			return;

		var select = this.nodes.boardLocation;
		var list = Array.isArray(locations) ? locations : [];

		this.boardLocations = list;
		select.textContent = '';

		list.forEach(function(loc) {
			var label = String(loc.path || loc.name || loc.id);

			if (loc.is_freezer)
				label += '（冷冻）';

			select.appendChild(E('option', { 'value': String(loc.id) }, [ label ]));
		});

		if (!list.length) {
			select.appendChild(E('option', { 'value': '' }, [ '无法读取位置列表' ]));
			select.value = '';
			select.disabled = true;
			return;
		}

		select.disabled = false;

		var selected = String(configuredLocation || '');
		var hasSelected = list.some(function(loc) {
			return String(loc.id) === selected;
		});

		if (!hasSelected) {
			var fallback = list.find(function(loc) {
				return String(loc.path || '') === '客厅 > 冰箱';
			});

			selected = fallback ? String(fallback.id) : String(list[0].id);
		}

		select.value = selected;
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
		this.latestBoardStatus = status;

		if (status.error) {
			setBadge(this.nodes.boardApi, '读取失败', 'error');
			setBadge(this.nodes.boardToken, '—', 'off');
			setBadge(this.nodes.boardEnabled, '读取失败', 'error');
			setBadge(this.nodes.boardPage, '读取失败', 'error');
			setBadge(this.nodes.boardAutorefresh, '—', 'off');
			setBadge(this.nodes.boardNginx, '—', 'off');
			this.nodes.boardUpdated.textContent = '—';
			this.nodes.boardRefreshButton.disabled = true;
			this.nodes.boardEnableButton.disabled = true;
			this.nodes.boardDisableButton.disabled = true;
			return;
		}

		var boardEnabled = (status.enabled !== false);

		if (status.api)
			setBadge(this.nodes.boardApi, 'API 正常', 'ok');
		else if (status.token)
			setBadge(this.nodes.boardApi, 'API 连接失败', 'error');
		else
			setBadge(this.nodes.boardApi, 'Token 未配置', 'off');

		setBadge(this.nodes.boardToken, status.token ? '已配置' : '未配置', status.token ? 'ok' : 'off');
		setBadge(this.nodes.boardEnabled, boardEnabled ? '已启用' : '已停用', boardEnabled ? 'ok' : 'off');

		if (!boardEnabled) {
			setBadge(this.nodes.boardPage, '已停用', 'off');
			setBadge(this.nodes.boardAutorefresh, '已停止', 'off');
			setBadge(this.nodes.boardNginx, status.nginx ? '监听中（停用页）' : '未监听', status.nginx ? 'off' : 'error');
		}
		else {
			setBadge(this.nodes.boardPage, status.exists ? '已生成' : '未生成', status.exists ? 'ok' : 'off');

			if (status.cronjob && status.crond)
				setBadge(this.nodes.boardAutorefresh, '已启用（每分钟）', 'ok');
			else if (status.cronjob && !status.crond)
				setBadge(this.nodes.boardAutorefresh, '异常：cron 未运行', 'error');
			else
				setBadge(this.nodes.boardAutorefresh, '未启用', 'off');

			setBadge(this.nodes.boardNginx, status.nginx ? '监听中' : '未监听', status.nginx ? 'ok' : 'error');
		}

		this.nodes.boardUpdated.textContent = status.updated || '—';

		if (this.nodes.boardPairButton && !this.pairing)
			this.nodes.boardPairButton.textContent = status.token ? '重新获取 Token' : '获取 Token';

		var busy = this.boardToggling || this.boardSaving;
		this.nodes.boardRefreshButton.disabled = busy || !boardEnabled;
		this.nodes.boardEnableButton.disabled = busy || boardEnabled;
		this.nodes.boardDisableButton.disabled = busy || !boardEnabled;
	},

	refreshStatus: function() {
		return Promise.all([ getServiceInfo(), getAutostart(), getBoardStatus() ]).then(L.bind(function(res) {
			this.updateStatus(res[0], res[1]);
			this.updateBoardStatus(res[2]);
		}, this));
	},

	reloadBoardContext: function(fallbackLocation) {
		return Promise.all([ getBoardLocations(), getBoardLocation(), getBoardStatus() ]).then(L.bind(function(res) {
			this.updateBoardLocationOptions(res[0], res[1] || fallbackLocation || '');
			this.updateBoardStatus(res[2]);
		}, this));
	},

	setPairStatus: function(text) {
		if (this.nodes && this.nodes.boardPairStatus)
			this.nodes.boardPairStatus.textContent = text;
	},

	finishPairing: function(text) {
		this.pairing = false;
		this.stopPairPoll();

		if (this.nodes && this.nodes.boardPairButton)
			this.nodes.boardPairButton.disabled = false;

		if (this.latestBoardStatus && this.latestBoardStatus.token) {
			if (this.nodes && this.nodes.boardPairButton)
				this.nodes.boardPairButton.textContent = '重新获取 Token';
		}
		else if (this.nodes && this.nodes.boardPairButton) {
			this.nodes.boardPairButton.textContent = '获取 Token';
		}

		if (text)
			this.setPairStatus(text);
	},

	stopPairPoll: function() {
		if (this.pairPollFn) {
			poll.remove(this.pairPollFn);
			this.pairPollFn = null;
		}
	},

	startPairPoll: function(interval) {
		this.stopPairPoll();
		this.pairPollFn = L.bind(this.handlePairPoll, this);
		poll.add(this.pairPollFn, Math.max(2, parseInt(interval, 10) || 2));
	},

	pairBaseUrl: function(apiUrl) {
		var api = normalizeApiUrl(apiUrl);
		var serviceBase = normalizeApiUrl(this.baseUrl);
		var loopback = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:|\/|$)/i;

		if (api && !loopback.test(api))
			return api;

		if (serviceBase)
			return serviceBase;

		return api;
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
		if (this.latestBoardStatus && this.latestBoardStatus.enabled === false) {
			ui.addNotification(null, E('p', {}, [ '看板当前已停用；请先启用看板。' ]), 'info');
			return;
		}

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

	runBoardControl: function(script, successMessage) {
		if (this.boardToggling)
			return;

		this.boardToggling = true;
		this.updateBoardStatus(this.latestBoardStatus || emptyBoardStatus());

		return fs.exec(script).then(L.bind(function(res) {
			if (!res || res.code !== 0) {
				var detail = res && (res.stderr || res.stdout) ? String(res.stderr || res.stdout).trim() : '';
				ui.addNotification(null, E('div', {}, [
					E('p', {}, [ '看板操作失败（退出码 %d）'.format(res ? (res.code || 0) : -1) ]),
					detail ? E('pre', { 'style': 'white-space: pre-wrap' }, [ detail ]) : ''
				]), 'error');
				return;
			}

			ui.addNotification(null, E('p', {}, [ successMessage ]), 'info');
		}, this)).catch(function(err) {
			ui.addNotification(null, E('p', {}, [
				'看板操作失败：%s'.format(err && err.message ? err.message : String(err))
			]), 'error');
		}).then(L.bind(function() {
			this.boardToggling = false;
			return this.refreshStatus().then(L.bind(function() {
				// ui.createHandlerFn() re-enables the clicked button after this
				// promise settles, so re-apply the correct enabled/disabled state
				// on the next task.
				window.setTimeout(L.bind(function() {
					if (this.latestBoardStatus)
						this.updateBoardStatus(this.latestBoardStatus);
				}, this), 50);
			}, this));
		}, this));
	},

	handleBoardEnable: function() {
		return this.runBoardControl(BOARD_ENABLE_SCRIPT, '看板已启用，冰箱看板已重新生成。');
	},

	handleBoardDisable: function() {
		return this.runBoardControl(BOARD_DISABLE_SCRIPT, '看板已停用；Kindle 将在下次刷新时显示停用页。');
	},

	handleBoardSave: function() {
		if (this.boardSaving || this.boardToggling)
			return;

		var apiUrl = normalizeApiUrl(this.nodes.boardApiUrl.value) || DEFAULT_API_URL;
		var apiInsecure = !!this.nodes.boardApiInsecure.checked;
		var hasLocations = !!(this.boardLocations && this.boardLocations.length);
		var location = this.nodes.boardLocation ? this.nodes.boardLocation.value : '';

		if (!/^https?:\/\/\S+$/i.test(apiUrl)) {
			ui.addNotification(null, E('p', {}, [ 'API 地址必须以 http:// 或 https:// 开头。' ]), 'error');
			return;
		}

		if (hasLocations && !location) {
			ui.addNotification(null, E('p', {}, [ '请选择显示位置。' ]), 'error');
			return;
		}

		this.boardSaving = true;
		var saveButton = this.nodes.boardSaveButton;
		if (saveButton) {
			saveButton.disabled = true;
			saveButton.textContent = '保存中…';
		}

		return uci.load(BOARD_CONFIG).then(function() {
			if (!uci.get(BOARD_CONFIG, BOARD_SECTION))
				uci.add(BOARD_CONFIG, 'board', BOARD_SECTION);

			if (hasLocations)
				uci.set(BOARD_CONFIG, BOARD_SECTION, 'location', location);

			uci.set(BOARD_CONFIG, BOARD_SECTION, 'api_url', apiUrl);
			uci.set(BOARD_CONFIG, BOARD_SECTION, 'api_insecure', apiInsecure ? '1' : '0');
			return uci.save();
		}).then(function() {
			return uci.apply();
		}).then(L.bind(function() {
			this.savedApiUrl = apiUrl;
			this.savedApiInsecure = apiInsecure;
			this.nodes.boardApiUrl.value = apiUrl;

			return this.reloadBoardContext(location).then(L.bind(function() {
				if (!this.latestBoardStatus || this.latestBoardStatus.enabled === false) {
					ui.addNotification(null, E('p', {}, [
						'看板设置已保存；看板当前已停用。'
					]), 'info');
					return;
				}

				if (!this.latestBoardStatus || !this.latestBoardStatus.token) {
					ui.addNotification(null, E('p', {}, [
						'看板设置已保存；请先获取 Itemized API Token，再生成看板。'
					]), 'info');
					return;
				}

				return this.renderBoard('看板设置已保存，冰箱看板已重新生成。');
			}, this));
		}, this)).catch(function(err) {
			ui.addNotification(null, E('p', {}, [
				'保存看板设置失败：%s'.format(err && err.message ? err.message : String(err))
			]), 'error');
		}).then(L.bind(function() {
			this.boardSaving = false;
			if (saveButton) {
				saveButton.disabled = false;
				saveButton.textContent = '保存并刷新';
			}
		}, this));
	},

	handlePairStart: function() {
		if (this.pairing || this.boardSaving || this.boardToggling)
			return;

		var apiUrl = normalizeApiUrl(this.nodes.boardApiUrl.value) || DEFAULT_API_URL;
		var apiInsecure = !!this.nodes.boardApiInsecure.checked;

		if (apiUrl !== this.savedApiUrl || apiInsecure !== this.savedApiInsecure) {
			ui.addNotification(null, E('p', {}, [
				'API 地址设置已修改，请先点击“保存并刷新”再获取 Token。'
			]), 'error');
			return;
		}

		this.nodes.boardPairButton.disabled = true;
		this.nodes.boardPair.textContent = '';
		this.nodes.boardPair.style.display = 'block';
		this.nodes.boardPair.appendChild(E('div', {}, [ '正在向 Itemized 请求配对…' ]));

		return fs.exec(BOARD_PAIR_START_SCRIPT).then(L.bind(function(res) {
			if (!res || res.code !== 0) {
				var detail = res && (res.stderr || res.stdout) ? String(res.stderr || res.stdout).trim() : '';
				throw new Error(detail || '无法发起 Itemized 配对');
			}

			var values = parseKeyValues(res.stdout);
			var code = values.user_code || '';
			var path = values.verification_path || '';
			var expires = parseInt(values.expires_in, 10);

			if (!code || !path)
				throw new Error('Itemized 未返回配对地址');

			var base = this.pairBaseUrl(this.savedApiUrl);
			var link = '';

			if (/^https?:\/\//i.test(path))
				link = path;
			else if (base)
				link = base + (path.charAt(0) === '/' ? path : '/' + path);

			var box = this.nodes.boardPair;
			box.textContent = '';
			box.appendChild(E('div', {}, [ '在 Itemized 中登录并批准配对：' ]));

			if (link)
				box.appendChild(E('div', { 'style': 'margin: 4px 0' }, [
					E('a', { 'href': link, 'target': '_blank', 'rel': 'noopener noreferrer' }, [ link ])
				]));
			else
				box.appendChild(E('div', { 'style': 'margin: 4px 0' }, [
					E('code', {}, [ path ])
				]));

			if (code)
				box.appendChild(E('div', {}, [ '配对码：', E('code', {}, [ code ]) ]));

			this.nodes.boardPairStatus = E('span', {}, [ '等待批准…请保持本页打开。' ]);
			box.appendChild(E('div', { 'style': 'margin-top: 6px' }, [ this.nodes.boardPairStatus ]));

			this.pairing = true;
			this.pairingExpiresAt = Date.now() + ((isNaN(expires) ? 300 : expires) + 75) * 1000;
			this.nodes.boardPairButton.textContent = '等待批准…';
			this.startPairPoll(values.interval);
		}, this)).catch(L.bind(function(err) {
			this.finishPairing();
			var box = this.nodes.boardPair;
			box.textContent = '';
			box.appendChild(E('div', {}, [
				'获取 Token 失败：%s'.format(err && err.message ? err.message : String(err))
			]));
		}, this));
	},

	handlePairPoll: function() {
		if (!this.pairing)
			return;

		if (Date.now() > this.pairingExpiresAt) {
			this.finishPairing('配对已过期，请重新获取 Token。');
			return;
		}

		return fs.exec(BOARD_PAIR_POLL_SCRIPT).then(L.bind(function(res) {
			if (!this.pairing)
				return;

			var values = parseKeyValues(res && res.stdout);
			var status = values.status || 'error';

			if (status === 'pending' || status === 'approving') {
				this.setPairStatus('等待批准…请保持本页打开。');
				return;
			}

			if (status === 'approved') {
				this.setPairStatus('已批准，Token 已保存。');
				this.finishPairing();
				this.nodes.boardPairButton.textContent = '重新获取 Token';

				return this.reloadBoardContext().then(L.bind(function() {
					if (!this.latestBoardStatus || this.latestBoardStatus.enabled === false) {
						ui.addNotification(null, E('p', {}, [
							'Itemized API Token 已保存；看板当前已停用。'
						]), 'info');
						return;
					}

					return this.renderBoard('Itemized API Token 已保存，冰箱看板已重新生成。');
				}, this));
			}

			var messages = {
				denied: '配对已被拒绝，可以重新获取 Token。',
				expired: '配对已过期，请重新获取 Token。',
				missing: '配对请求已不存在，请重新获取 Token。'
			};

			if (status === 'error')
				messages.error = values.message || '配对检查失败，请重试。';

			this.finishPairing(messages[status] || messages.error || '配对失败。');
		}, this)).catch(L.bind(function(err) {
			if (this.pairing)
				this.finishPairing('配对检查失败：%s'.format(err && err.message ? err.message : String(err)));
		}, this));
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});

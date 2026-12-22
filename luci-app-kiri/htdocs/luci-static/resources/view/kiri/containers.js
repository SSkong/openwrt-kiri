'use strict';
'require view';
'require ui';
'require kiri.api as api';
'require kiri.ui as kui';

function lines(id) {
	var v = document.getElementById(id);
	if (!v) return [];
	return (v.value || '').split('\n').map(function(s) { return s.trim(); })
		.filter(function(s) { return s.length > 0; });
}

function val(id) {
	var v = document.getElementById(id);
	return v ? v.value : '';
}

function checked(id) {
	var v = document.getElementById(id);
	return !!(v && v.checked);
}

function detailUrl(id) {
	// Detail is a mode of this page (?id=), not a registered page: LuCI
	// only serves URLs registered in menu.d; an entry would show as a tab.
	return L.url('admin/services/kiri/containers') + '?id=' + encodeURIComponent(id);
}

function queryId() {
	try {
		return new URLSearchParams(window.location.search).get('id') || '';
	} catch (e) {
		return '';
	}
}

return view.extend({
	load: function() {
		return Promise.all([ api.containers(true), api.networks(), api.settingsGet() ]);
	},

	render: function(data) {
		kui.install();
		var self = this;
		var did = queryId();
		if (did) return renderDetail(did);
		var containers = (data && data[0]) || [];
		var networks = (data && data[1]) || [];
		var settings = (data && data[2]) || {};
		var wrap = E('div', { class: 'cbi-map' }, [
			E('h2', {}, _('Container')),
			E('div', { class: 'cbi-map-descr' }, _('Start, stop, view logs and stats; the create form sends only backend-validated parameters.'))
		]);

		function act(id, op, force, volumes) {
			if (op === 'remove' && !kui.confirm(_('Remove this container? Unsaved data will be lost.'))) return;
			api.action(id, op, '10', force, volumes).then(function() {
				kui.notify(_('Done: ') + op);
				kui.reloadSoon();
			}).catch(function(e) { kui.notify(_(e.message), 'error'); });
		}

		function actionButtons(c) {
			var out = [];
			if (c.state === 'running') {
				out.push(kui.button(_('Stop'), 'cbi-button-reset', function() { act(c.id, 'stop'); }));
				out.push(kui.button(_('Restart'), 'cbi-button-action', function() { act(c.id, 'restart'); }));
				out.push(kui.button(c.state === 'paused' ? _('Resume') : _('Pause'), 'cbi-button-neutral',
					function() { act(c.id, c.state === 'paused' ? 'unpause' : 'pause'); }));
			} else if (c.state === 'paused') {
				out.push(kui.button(_('Resume'), 'cbi-button-action', function() { act(c.id, 'unpause'); }));
				out.push(kui.button(_('Stop'), 'cbi-button-reset', function() { act(c.id, 'stop'); }));
			} else {
				out.push(kui.button(_('Start'), 'cbi-button-positive', function() { act(c.id, 'start'); }));
			}
			out.push(kui.button(_('Details'), 'cbi-button-neutral', function() {
				window.location.href = detailUrl(c.id);
			}));
			out.push(kui.button(_('Remove'), 'cbi-button-negative', function() {
				act(c.id, 'remove', true, false);
			}));
			return out;
		}

		var toolbar = kui.toolbar([
			kui.button(_('Create Container'), 'cbi-button-positive', function() {
				try {
					showCreate();
				} catch (e) {
					console.error('kiri showCreate failed:', e);
					kui.notify('Create failed: ' + (e && e.message ? e.message : e), 'error');
				}
			}),
			kui.button(_('Refresh'), 'cbi-button-action', function() { window.location.reload(); }),
			E('div', { class: 'spacer' }),
			E('span', { class: 'kiri-muted' }, _('Total ') + containers.length + _(' containers'))
		]);
		wrap.appendChild(toolbar);

		if (!containers.length) {
			wrap.appendChild(E('div', { class: 'kiri-muted' }, _('No containers yet. Click "Create Container" to pull an image and run it.')));
		} else {
			var rows = containers.map(function(c) {
				var ports = (c.ports || []).map(function(p) {
					return (p.PublicPort ? p.PublicPort + '→' : '') + p.PrivatePort + '/' + (p.Type || 'tcp');
				}).join(', ');
				return [
					E('div', {}, [
						E('a', { href: detailUrl(c.id) }, c.name),
						E('div', { class: 'kiri-help kiri-mono' }, kui.shortId(c.id))
					]),
					E('span', { class: 'kiri-mono' }, c.image),
					kui.badge(c.state),
					E('span', { class: 'kiri-mono' }, ports || '-'),
					E('div', { style: 'display:flex;flex-wrap:wrap;gap:4px' }, actionButtons(c))
				];
			});
			wrap.appendChild(kui.table([ _('Name'), _('Kiri Image'), _('Status'), _('Ports'), _('Actions') ], rows));
		}

		function showCreate() {
			var netOptions = [ E('option', { value: '' }, _('Default network (kiri0)')) ];
			networks.forEach(function(n) {
				if (n.Name === 'host' || n.Name === 'none') return;
				netOptions.push(E('option', { value: n.Name }, n.Name));
			});

			// Paste a full `docker run ...` command; parse it into the form
			// below (image/name/ports/env/volumes/restart/network/start).
			function parseDockerRun(text) {
				var spec = { start: false };
				// Backslash continuations first, then any remaining line
				// break is whitespace (pasted commands often wrap flags
				// across lines).  Tokenize with quote support.
				var raw = text.replace(/\\\s*\n\s*/g, ' ').replace(/\n/g, ' ').replace(/\t/g, ' ');
				var re = /"([^"]*)"|'([^']*)'|(\S+)/g, m;
				var tokens = [];
				while ((m = re.exec(raw)) !== null)
					tokens.push(m[1] !== undefined ? m[1] : (m[2] !== undefined ? m[2] : m[3]));
				var i = 0;
				while (i < tokens.length && tokens[i] !== 'run') i++;
				i++;
				while (i < tokens.length) {
					var t = tokens[i];
					// A lone '-' (line-wrap artifact: "- -name", "- e")
					// merges with the following token: "- -name" -> "--name",
					// "- e" -> "-e".
					if (t === '-' && i + 1 < tokens.length) {
						tokens[i] = tokens[i] + tokens[i + 1];
						tokens.splice(i + 1, 1);
						continue;
					}
					if (t === '-d' || t === '--detach') { spec.start = true; i++; continue; }
					if (t === '--name' || t === '-name') { spec.name = tokens[++i]; i++; continue; }
					if (t.indexOf('--name=') === 0) { spec.name = t.slice(7); i++; continue; }
					if (t === '-p' || t === '--publish') { (spec.ports = spec.ports || []).push(tokens[++i]); i++; continue; }
					if (t.indexOf('-p') === 0 && t.length > 2) { (spec.ports = spec.ports || []).push(t.slice(2)); i++; continue; }
					if (t.indexOf('--publish=') === 0) { (spec.ports = spec.ports || []).push(t.slice(11)); i++; continue; }
					if (t === '-e' || t === '--env') { (spec.env = spec.env || []).push(tokens[++i]); i++; continue; }
					if (t.indexOf('-e') === 0 && t.length > 2) { (spec.env = spec.env || []).push(t.slice(2)); i++; continue; }
					if (t.indexOf('--env=') === 0) { (spec.env = spec.env || []).push(t.slice(6)); i++; continue; }
					if (t === '-v' || t === '--volume') { (spec.vols = spec.vols || []).push(tokens[++i]); i++; continue; }
					if (t.indexOf('-v') === 0 && t.length > 2) { (spec.vols = spec.vols || []).push(t.slice(2)); i++; continue; }
					if (t.indexOf('--volume=') === 0) { (spec.vols = spec.vols || []).push(t.slice(10)); i++; continue; }
					if (t.indexOf('--restart=') === 0) { spec.restart = t.slice(10); i++; continue; }
					if (t === '--restart' || t === '-restart') { spec.restart = tokens[++i]; i++; continue; }
					if (t === '--network' || t === '--net' || t === '-network' || t === '-net') { spec.network = tokens[++i]; i++; continue; }
					if (t.indexOf('--network=') === 0 || t.indexOf('--net=') === 0 || t.indexOf('-network=') === 0 || t.indexOf('-net=') === 0) {
						spec.network = t.split('=')[1]; i++; continue;
					}
					if (t === '-m' || t === '--memory' || t === '-memory') { spec.memory = tokens[++i]; i++; continue; }
					if (t.indexOf('--memory=') === 0 || t.indexOf('-memory=') === 0) { spec.memory = t.slice(t.indexOf('=') + 1); i++; continue; }
					if (t.indexOf('-') === 0) { i++; continue; }  // unknown flag
					spec.image = t; i++; break;  // first non-flag token is the image
				}
				return spec;
			}

			var runBox = E('div', { class: 'kiri-card', style: 'margin-bottom:14px' }, [
				E('div', {}, [
					E('label', {}, _('docker run command (auto-parse)')),
					E('div', {}, E('textarea', {
						id: 'kiri-c-run', placeholder: 'docker run -d --name postgres -p 5432:5432 -e POSTGRES_PASSWORD=secret -v /data:/var/lib/postgresql/data postgres:latest',
						style: 'min-height:64px;font-family:"Cascadia Code",Consolas,monospace;font-size:12px'
					})),
					E('div', { style: 'display:flex;gap:8px;margin-top:8px' }, [
						E('button', {
							class: 'btn cbi-button cbi-button-action',
							click: function() {
								try {
								var ta = document.getElementById('kiri-c-run');
								if (!ta) { kui.notify(_('Parse failed: paste box missing'), 'error'); return; }
								var spec = parseDockerRun(ta.value || '');
								if (!spec || !spec.image) {
									kui.notify(_('Parse failed: no image found in command'), 'warning');
								console.error('kiri parseDockerRun ->', JSON.stringify(spec));
								return;
								}
								var img = document.getElementById('kiri-c-image');
								if (img) img.value = spec.image;
								var nm = document.getElementById('kiri-c-name');
								if (nm) nm.value = spec.name || '';
								var pt = document.getElementById('kiri-c-ports');
								if (pt) pt.value = (spec.ports || []).join('\n');
								var ev = document.getElementById('kiri-c-env');
								if (ev) ev.value = (spec.env || []).join('\n');
								var vl = document.getElementById('kiri-c-vols');
								if (vl) vl.value = (spec.vols || []).join('\n');
								var restartSel = document.getElementById('kiri-c-restart');
								if (spec.restart && restartSel.querySelector('option[value="'+spec.restart+'"]'))
									restartSel.value = spec.restart;
								var netSel = document.getElementById('kiri-c-net');
								if (spec.network) {
									for (var o = 0; o < netSel.options.length; o++)
										if (netSel.options[o].value === spec.network) { netSel.value = spec.network; break; }
								}
								var mem = document.getElementById('kiri-c-mem');
								if (spec.memory) mem.value = spec.memory.replace(/\s*$/, '');
								var startBox = document.getElementById('kiri-c-start');
								if (startBox) startBox.checked = !!spec.start;
								kui.notify(_('Parsed: image, name, ports, env, volumes...'));
								} catch (e) {
									console.error('kiri parse click failed:', e);
									kui.notify('Parse failed: ' + (e && e.message ? e.message : e), 'error');
								}
							}
						}, _('Parse')),
						E('span', { class: 'kiri-help', style: 'align-self:center' },
							_('Paste docker run; Parse fills image/name/ports/env/volumes/restart.'))
					])
				])
			]);

			var form = E('div', { class: 'kiri-form' }, [
				E('label', {}, _('Kiri Image')), E('div', {}, [
					kui.input('kiri-c-image', 'nginx:alpine', 'nginx:alpine'),
					E('div', { class: 'kiri-help' }, _('Registry image name, e.g. alpine:3.20, ghcr.io/owner/app:tag'))
				]),
				E('label', {}, _('Name')), E('div', {}, kui.input('kiri-c-name', '', _('Optional; auto-generated when empty'))),
				E('label', {}, _('Command')), E('div', {}, [
					kui.textarea('kiri-c-cmd', '', 'nginx -g "daemon off;"'),
					E('div', { class: 'kiri-help' }, _('One command argument per line (no shell; space-separated args on one line also work).'))
				]),
				E('label', {}, _('Environment')), E('div', {}, [
					kui.textarea('kiri-c-env', '', 'FOO=bar\nTZ=Asia/Shanghai'),
					E('div', { class: 'kiri-help' }, _('One KEY=VALUE per line'))
				]),
				E('label', {}, _('Ports')), E('div', {}, [
					kui.textarea('kiri-c-ports', '', '8080:80\n53:53/udp'),
					E('div', { class: 'kiri-help' }, _('[ip:]host:container[/tcp|udp]; empty ip uses the binding scope below'))
				]),
				E('label', {}, _('Binding Scope')), E('div', {}, [
					E('select', { id: 'kiri-c-bind' }, [
						E('option', { value: 'lan' }, _('LAN only (default, safe)')),
						E('option', { value: 'loopback' }, _('Loopback only (127.0.0.1)')),
						E('option', { value: 'all' }, _('All interfaces (includes WAN; careful)'))
					]),
					E('div', { class: 'kiri-help' }, _('Defaults to the LAN address so published ports stay off the WAN; "all interfaces" exposes them to anyone — confirm first.'))
				]),
				E('label', {}, _('Mounts')), E('div', {}, [
					kui.textarea('kiri-c-vols', '', '/mnt/data:/data\nappdata:/var/lib/app:rw'),
					E('div', { class: 'kiri-help' }, _('Host path or named volume:container path[:ro|rw]; host path must exist'))
				]),
				E('label', {}, _('Network')), E('div', {}, E('select', { id: 'kiri-c-net' }, netOptions)),
				E('label', {}, _('Restart policy')), E('div', {}, E('select', { id: 'kiri-c-restart' }, [
					E('option', { value: 'unless-stopped' }, 'unless-stopped'),
					E('option', { value: 'always' }, 'always'),
					E('option', { value: 'on-failure' }, 'on-failure'),
					E('option', { value: 'no' }, 'no')
				])),
				E('label', {}, _('Memory limit')), E('div', {}, kui.input('kiri-c-mem', settings.default_memory || '', _('e.g. 256m'))),
				E('label', {}, _('CPU limit')), E('div', {}, kui.input('kiri-c-cpus', settings.default_cpus || '', _('e.g. 0.5'))),
				E('label', {}, _('PIDs limit')), E('div', {}, kui.input('kiri-c-pids', settings.default_pids || '', _('e.g. 128'))),
				E('label', {}, _('Log limit')), E('div', {}, [
					kui.input('kiri-c-logsize', settings.log_max_size || '10m', '10m'),
					E('div', { class: 'kiri-help' }, _('Max size per file; 3 files kept by default'))
				]),
				E('label', {}, _('Log file count')), E('div', {}, kui.input('kiri-c-logfile', settings.log_max_file || '3', '3')),
				E('label', {}, _('Advanced')), E('div', { style: 'display:flex;flex-direction:column;gap:6px' }, [
					kui.checkbox('kiri-c-ro', false, _('Read-only rootfs')),
					kui.checkbox('kiri-c-auto', false, _('Remove on exit')),
					settings.allow_privileged === '1'
						? kui.checkbox('kiri-c-priv', false, _('privileged (same as router root; careful)'))
						: E('div', { class: 'kiri-help' }, _('privileged is disabled in settings'))
				]),
				E('label', {}, _('Start immediately')), E('div', {}, kui.checkbox('kiri-c-start', true, _('Start after create')))
			]);

			var foot = E('div', { style: 'display:flex;justify-content:flex-end;gap:8px;margin-top:12px' }, [
				kui.button(_('Cancel'), 'cbi-button-neutral', function() { kui.closeModal(); }),
				kui.button(_('Create'), 'cbi-button-positive', function() {
					var spec = {
						image: val('kiri-c-image'),
						name: val('kiri-c-name'),
						cmd: val('kiri-c-cmd'),
						env: lines('kiri-c-env'),
						ports: lines('kiri-c-ports'),
						bind_mode: val('kiri-c-bind') || 'lan',
						volumes: lines('kiri-c-vols'),
						network: val('kiri-c-net'),
						restart: val('kiri-c-restart'),
						memory: val('kiri-c-mem'),
						cpus: val('kiri-c-cpus'),
						pids: val('kiri-c-pids'),
						log_max_size: val('kiri-c-logsize'),
						log_max_file: val('kiri-c-logfile'),
						read_only: checked('kiri-c-ro'),
						auto_remove: checked('kiri-c-auto'),
						privileged: checked('kiri-c-priv')
					};
					if (!spec.image) { kui.notify(_('Image name must not be empty'), 'warning'); return; }
					api.create(JSON.stringify(spec), checked('kiri-c-start')).then(function() {
						kui.closeModal();
						kui.notify(_('Container created'));
						kui.reloadSoon();
					}).catch(function(e) { kui.notify(_(e.message), 'error'); });
				})
			]);

			if (typeof kui.modal === 'function') {
				kui.modal(_('Create Container'), [ runBox, form, foot ]);
			} else {
				// Fallback: native modal if LuCI ui.showModal is missing.
				var ov = E('div', {
					class: 'kiri-modal-ov',
					style: 'position:fixed;inset:0;background:rgba(15,30,51,.55);z-index:9999;display:flex;align-items:center;justify-content:center'
				});
				var box = E('div', {
					class: 'kiri-card',
					style: 'width:min(680px,92vw);max-height:88vh;overflow:auto;padding:20px'
				}, [ E('h3', {}, _('Create Container')), runBox, form, foot ]);
				ov.appendChild(box);
				ov.addEventListener('click', function(ev) {
					if (ev.target === ov) document.body.removeChild(ov);
				});
				document.body.appendChild(ov);
			}
		}

		return wrap;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});

// ---- detail mode (?id=): this page switches to the detail view instead of a
// registered separate page (LuCI serves only URLs in menu.d; an entry would
// show as an unwanted sidebar tab).
function renderDetail(id) {
	var wrap = E('div', { class: 'cbi-map' }, [
		E('h2', {}, _('Container details')),
		E('div', { class: 'cbi-map-descr' }, id)
	]);
	var logBox = E('pre', { class: 'kiri-log' }, '');
	var statBox = E('div', { class: 'kiri-grid' });

	function statCards(s) {
		statBox.innerHTML = '';
		if (!s) {
			statBox.appendChild(kui.card(_('Stats'), '-', _('Not available for a stopped container')));
			return;
		}
		statBox.appendChild(kui.card('CPU', s.cpu_pct ? s.cpu_pct.toFixed(1) + '%' : '-', ''));
		statBox.appendChild(kui.card(_('Memory'),
			s.mem_usage ? kui.bytes(s.mem_usage) : '-',
			s.mem_limit ? kui.bytes(s.mem_limit) : '-'));
		statBox.appendChild(kui.card('PIDs', s.pids || '-', ''));
		statBox.appendChild(kui.card(_('Network'),
			s.net_rx || s.net_tx ? kui.bytes(s.net_rx) + ' / ' + kui.bytes(s.net_tx) : '-',
			'RX / TX'));
	}

	function doAction(op) {
		if (op === 'remove' && !kui.confirm(_('Remove this container?'))) return;
		api.action(id, op, '10', true, false).then(function() {
			kui.notify(_('Done: ') + op);
			if (op === 'remove') window.location.href = L.url('admin/services/kiri/containers');
		}).catch(function(e) { kui.notify(_(e.message), 'error'); });
	}

	function showLimits() {
		var form = E('div', { class: 'kiri-form' }, [
			E('label', {}, _('Memory limit')),
			E('div', {}, E('input', { id: 'kiri-lim-mem', type: 'text', placeholder: '256m', value: '' })),
			E('label', {}, _('CPU limit')),
			E('div', {}, E('input', { id: 'kiri-lim-cpus', type: 'text', placeholder: '0.5', value: '' })),
			E('label', {}, _('PIDs limit')),
			E('div', {}, E('input', { id: 'kiri-lim-pids', type: 'text', placeholder: '128', value: '' }))
		]);
		var foot = E('div', { style: 'display:flex;justify-content:flex-end;gap:8px;margin-top:12px' }, [
			kui.button(_('Cancel'), 'cbi-button-neutral', function() { kui.closeModal(); }),
			kui.button(_('Apply'), 'cbi-button-positive', function() {
				api.update(id,
					document.getElementById('kiri-lim-mem').value.trim(),
					document.getElementById('kiri-lim-cpus').value.trim(),
					document.getElementById('kiri-lim-pids').value.trim()
				).then(function() {
					kui.closeModal();
					kui.notify(_('Limits updated'));
					window.setTimeout(function() { window.location.reload(); }, 800);
				}).catch(function(e) { kui.notify(_(e.message), 'error'); });
			})
		]);
		kui.modal(_('Adjust limits'), [ form, foot ]);
	}

	function showRename() {
		var form = E('div', { class: 'kiri-form' }, [
			E('label', {}, _('Container name')),
			E('div', {}, E('input', { id: 'kiri-rename-name', type: 'text', placeholder: '' }))
		]);
		var foot = E('div', { style: 'display:flex;justify-content:flex-end;gap:8px;margin-top:12px' }, [
			kui.button(_('Cancel'), 'cbi-button-neutral', function() { kui.closeModal(); }),
			kui.button(_('Apply'), 'cbi-button-positive', function() {
				var name = document.getElementById('kiri-rename-name').value.trim();
				if (!name) { kui.notify(_('Name must not be empty'), 'error'); return; }
				api.rename(id, name).then(function() {
					kui.closeModal();
					kui.notify(_('Renamed'));
					window.setTimeout(function() { window.location.reload(); }, 600);
				}).catch(function(e) { kui.notify(_(e.message), 'error'); });
			})
		]);
		kui.modal(_('Rename container'), [ form, foot ]);
	}

	function showFiles(path) {
		var out = E('pre', { class: 'kiri-log' }, _('Reading...'));
		var list = E('div', { class: 'kiri-card' });
		api.compose.archive.list(id, path).then(function(r) {
			if (r.error) { list.appendChild(kui.errBox(_(r.error))); }
			else {
				var rows = (r.entries || []).map(function(e) {
					return [
						e.dir ? E('span', { class: 'kiri-badge running' }, 'dir') : kui.bytes(e.size),
						kui.date(e.mtime || ''),
						E('a', {
							href: '#',
							click: function(ev) { ev.preventDefault(); showFiles(r.path === '/' ? '/' + e.name : r.path + '/' + e.name); }
						}, e.name)
					];
				});
				if (rows.length) {
					list.appendChild(kui.table([ _('Type'), _('Modified'), _('Name') ], rows));
				} else {
					list.appendChild(E('div', { class: 'kiri-muted' }, _('Empty directory')));
				}
				out.textContent = 'path: ' + r.path;
			}
		}).catch(function(e) { list.appendChild(kui.errBox(_(e.message))); });
		function parentPath(p) {
			var i = p.lastIndexOf('/');
			return i <= 0 ? '/' : p.substring(0, i);
		}
		var nav = E('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:10px' }, [
			kui.button(_('Up (parent)'), 'cbi-button-neutral', function() {
				var p = parentPath(path);
				showFiles(p === path ? '/' : p);
			}),
			E('span', { class: 'kiri-mono' }, path)
		]);
		kui.modal(_('Files'), [ nav, out, list ]);
	}

	Promise.all([
		api.container(id),
		api.logs(id, 300),
		api.stats(id).catch(function() { return null; })
	]).then(function(r) {
		if (!r[0] || r[0].error) {
			wrap.appendChild(kui.errBox((r[0] && r[0].error) || _('Container does not exist')));
			return;
		}
		var cData = r[0], st = cData.state || {}, cfg = cData.config || {}, hc = cData.host_config || {};
		logBox.textContent = (r[1] && r[1].text) || '';
		statCards(r[2]);

		wrap.appendChild(E('div', { class: 'kiri-grid' }, [
			kui.card(_('Status'), kui.badge(st.Status || '-'), st.Running ? _('Running') : _('Not running')),
			kui.card(_('Kiri Image'), cfg.Image || '-', (cfg.Cmd || []).join(' ')),
			kui.card(_('Created'), kui.date(cData.created), ''),
			kui.card(_('Restart policy'), (hc.RestartPolicy && hc.RestartPolicy.Name) || '-', '')
		]));

		wrap.appendChild(statBox);

		wrap.appendChild(E('h3', {}, [
			E('span', { style: 'display:inline-flex;align-items:center;gap:8px' }, [
				E('span', { style: 'width:8px;height:8px;border-radius:50%;background:#16a34a;display:inline-block' }),
				_('Logs (live)')
			]),
			_('Tail 300 lines; refreshes while running.')
		]));
		wrap.appendChild(logBox);

		var env = (cfg.Env || []).map(function(e) { return E('div', { class: 'kiri-mono' }, e); });
		if (env.length) {
			wrap.appendChild(E('h3', {}, _('Environment')));
			wrap.appendChild(E('div', { class: 'kiri-card' }, env));
		}

		var pb = hc.PortBindings || {};
		var ports = [];
		Object.keys(pb).forEach(function(k) {
			(pb[k] || []).forEach(function(b) {
				ports.push(k + ' → ' + (b.HostIp || '0.0.0.0') + ':' + (b.HostPort || ''));
			});
		});
		if (ports.length) {
			wrap.appendChild(E('h3', {}, _('Port mappings')));
			wrap.appendChild(E('div', { class: 'kiri-card' },
				ports.map(function(p) { return E('div', { class: 'kiri-mono' }, p); })));
		}

		if (cData.mounts && cData.mounts.length) {
			wrap.appendChild(E('h3', {}, _('Mounts')));
			wrap.appendChild(kui.table([ _('Type'), _('Source'), _('Target'), _('RW') ],
				cData.mounts.map(function(m) {
					return [ m.type || '-', m.source || m.name || '-', m.destination || '-', m.rw ? 'rw' : 'ro' ];
				})));
		}

		wrap.appendChild(E('div', { style: 'display:flex;flex-wrap:wrap;gap:8px;margin:14px 0' }, [
			kui.button(_('Files'), 'cbi-button-neutral', function() { showFiles('/'); }),
			kui.button(_('Adjust limits'), 'cbi-button-neutral', function() { showLimits(); }),
			kui.button(_('Rename'), 'cbi-button-neutral', function() { showRename(); })
		]));

		var timer = window.setInterval(function() {
			if (st.Status !== 'running') return;
			Promise.all([ api.logs(id, 300), api.stats(id) ]).then(function(r) {
				if (r[0] && r[0].text != null) logBox.textContent = r[0].text;
				if (r[1]) statCards(r[1]);
			}).catch(function() {});
		}, 2000);
		window.addEventListener('beforeunload', function() { window.clearInterval(timer); });
	}).catch(function(e) {
		wrap.appendChild(kui.errBox(_(e.message)));
	});

	return wrap;
}

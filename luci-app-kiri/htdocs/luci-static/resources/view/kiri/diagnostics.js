'use strict';
'require view';
'require ui';
'require kiri.api as api';
'require kiri.ui as kui';

return view.extend({
	load: function() {
		return Promise.all([ api.doctor(), api.status(), api.auditList(200) ])
			.then(function(r) { return { doctor: r[0], status: r[1], audit: r[2] }; })
			.catch(function(e) { return { error: e.message }; });
	},

	render: function(data) {
		kui.install();
		var wrap = E('div', { class: 'cbi-map' }, [
			E('h2', {}, _('Diagnostics')),
			E('div', { class: 'cbi-map-descr' }, _('Checks kernel capabilities, data disk, cgroup, seccomp and fw4 rules. All should pass before release.'))
		]);

		if (!data || data.error) {
			wrap.appendChild(kui.errBox((data && data.error) || _('Cannot read diagnostics')));
			return wrap;
		}

		var d = data.doctor || {};
		var checks = d.checks || [];
		var all = d.all_ok;

		wrap.appendChild(E('div', { class: all ? 'kiri-ok' : 'kiri-warn' },
			all ? _('All checks passed.') : _('Some checks failed; follow the advice below.')));

		var rows = checks.map(function(c) {
			return [
				c.ok ? E('span', { class: 'kiri-badge running' }, _('Passed'))
				     : E('span', { class: 'kiri-badge exited' }, _('Failed')),
				E('strong', {}, c.label || c.id),
				E('span', { class: 'kiri-mono' }, c.detail || '-')
			];
		});
		wrap.appendChild(kui.table([ _('Result'), _('Check'), _('Detail') ], rows));

		var st = data.status || {};
		var eng = st.engine || {};
		var warns = eng.warnings || [];
		if (warns.length) {
			var box = E('div', { class: 'kiri-warn' }, [ E('strong', {}, _('Engine warning')) ]);
			warns.forEach(function(w) { box.appendChild(E('div', {}, '' + w)); });
			wrap.appendChild(box);
		}

		wrap.appendChild(E('h3', {}, _('Audit log (last 200 write operations)')));
		wrap.appendChild(E('pre', { class: 'kiri-log' },
			(data.audit && data.audit.text) || _('No entries yet. Write operations are logged to syslog (kiri-luci).')));

		wrap.appendChild(kui.toolbar([
			kui.button(_('Re-check'), 'cbi-button-action', function() { window.location.reload(); }),
			kui.button(_('Restart Engine'), 'cbi-button-reset', function() {
				if (!kui.confirm(_('Restart the Kiri engine? All running containers will stop.'))) return;
				api.service('restart').then(function() {
					kui.notify(_('Engine restart triggered'));
					window.setTimeout(function() { window.location.reload(); }, 2500);
				}).catch(function(e) { kui.notify(_(e.message), 'error'); });
			}),
			kui.button(_('View service logs'), 'cbi-button-neutral', function() {
				window.location.href = L.url('admin/status/logs');
			})
		]));

		wrap.appendChild(E('h3', {}, _('Engine info')));
		wrap.appendChild(kui.table([ _('Item'), _('Value') ], [
			[ _('API socket'), st.socket || '-'],
			[ _('Data root'), st.data_root || '-'],
			[ _('Version'), (eng.version && eng.version.Version) || '-'],
			[ _('API version'), (eng.version && eng.version.ApiVersion) || '-'],
			[ _('Kernel'), (eng.info && eng.info.KernelVersion) || '-']
		]));

		return wrap;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});

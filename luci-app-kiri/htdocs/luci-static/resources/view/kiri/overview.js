'use strict';
'require view';
'require ui';
'require kiri.api as api';
'require kiri.ui as kui';

return view.extend({
	load: function() {
		return api.status();
	},

	render: function(data) {
		kui.install();
		var self = this;
		var wrap = E('div', { class: 'cbi-map' }, [
			E('h2', {}, _('Kiri Overview')),
			E('div', { class: 'cbi-map-descr' },
				_('Lightweight Docker Engine API compatible runtime: no dockerd/containerd/runc; containers run directly on the host kernel.'))
		]);

		if (!data || !data.engine) {
			wrap.appendChild(kui.errBox(_('Cannot read engine status')));
			return wrap;
		}

		var eng = data.engine || {};
		var counts = data.counts || {};
		var info = eng.info || {};
		var ver = eng.version || {};

		if (!eng.ok) {
			wrap.appendChild(E('div', { class: 'kiri-err' }, [
				E('strong', {}, _('Engine is not running') + '：'),
				E('span', {}, eng.error || _('Cannot connect to API socket')),
				E('div', { class: 'kiri-help' }, _('Check the data disk, kernel capabilities and service logs; run preflight on the Diagnostics page.')),
				E('div', { class: 'kiri-help' }, _('If you disabled the engine in Settings, re-enable it there.'))
			]));
		}

		wrap.appendChild(E('div', { class: 'kiri-grid' }, [
			kui.card(_('Running containers'), counts.running || 0, _('Total ') + (counts.containers || 0) + _(' ')),
			kui.card(_('Kiri Image'), counts.images || 0, _('Local images')),
			kui.card(_('Network'), counts.networks || 0, _('includes default kiri0')),
			kui.card(_('Volumes'), counts.volumes || 0, _('Named volume')),
			kui.card(_('Engine'), eng.ok ? _('Online') : _('Offline'),
				(ver.Version || info.ServerVersion || '-') + ' / API ' + (ver.ApiVersion || '-'))
		]));

		var warns = [];
		(eng.warnings || []).forEach(function(w) { warns.push(w); });
		if (info.Warnings) info.Warnings.forEach(function(w) { warns.push(w); });
		if (warns.length) {
			var box = E('div', { class: 'kiri-warn' }, [ E('strong', {}, _('Engine warning')) ]);
			warns.forEach(function(w) { box.appendChild(E('div', {}, '' + w)); });
			wrap.appendChild(box);
		}

		if (data.df) {
			var df = data.df;
			var layer = df.LayersSize || 0;
			var imgs = 0;
			(df.Images || []).forEach(function(im) { imgs += im.Size || 0; });
			var vols = 0;
			(df.Volumes || []).forEach(function(v) {
				if (v.UsageData) vols += v.UsageData.Size || 0;
			});
			wrap.appendChild(E('div', { class: 'kiri-grid' }, [
				kui.card(_('Image layers'), kui.bytes(layer), _('blobs + layers')),
				kui.card(_('Total image size'), kui.bytes(imgs), _('includes shared layers counted twice')),
				kui.card(_('Volume usage'), kui.bytes(vols), _('UsageData.Size')),
				kui.card(_('Data root'), data.data_root || info.DockerRootDir || '-', data.socket || '')
			]));
		}

		var actions = kui.toolbar([
			kui.button(_('Refresh'), 'cbi-button-action', function() { window.location.reload(); }),
			kui.button(_('Container'), 'cbi-button-neutral', function() {
				window.location.href = L.url('admin/services/kiri/containers');
			}),
			kui.button(_('Kiri Image'), 'cbi-button-neutral', function() {
				window.location.href = L.url('admin/services/kiri/images');
			}),
			kui.button(_('Diagnostics'), 'cbi-button-neutral', function() {
				window.location.href = L.url('admin/services/kiri/diagnostics');
			})
		]);
		wrap.appendChild(actions);

		var rows = [];
		(info.SecurityOptions || []).forEach(function(s) { rows.push([ _('Security Options'), s ]); });
		rows.push([ _('Kernel version'), info.KernelVersion || ver.KernelVersion || '-' ]);
		rows.push([ _('CPU / memory'), (info.NCPU || '-') + ' / ' + kui.bytes(info.MemTotal || 0) ]);
		rows.push([ _('Storage Driver'), info.Driver || '-' ]);
		rows.push([ _('Containers'), (counts.containers || 0) + ' (' + _('running') + ': ' + (counts.running || 0) + ', ' + _('paused') + ': ' + (counts.paused || 0) + ', ' + _('stopped') + ': ' + (counts.stopped || 0) + ')' ]);
		rows.push([ _('API socket'), data.socket || '-' ]);
		wrap.appendChild(E('h3', {}, _('Engine info')));
		wrap.appendChild(kui.table([ _('Item'), _('Value') ], rows));

		return wrap;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});

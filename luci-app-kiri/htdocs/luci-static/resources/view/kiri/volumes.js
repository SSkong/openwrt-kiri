'use strict';
'require view';
'require ui';
'require kiri.api as api';
'require kiri.ui as kui';

return view.extend({
	load: function() {
		return api.volumes();
	},

	render: function(volumes) {
		kui.install();
		var wrap = E('div', { class: 'cbi-map' }, [
			E('h2', {}, _('Volumes')),
			E('div', { class: 'cbi-map-descr' }, _('Named volumes are managed by Kiri; removing a container does not remove the volume.'))
		]);

		wrap.appendChild(kui.toolbar([
			E('input', { id: 'kiri-v-name', type: 'text', placeholder: 'appdata', style: 'width:220px' }),
			kui.button(_('Create Volume'), 'cbi-button-positive', function() {
				var name = document.getElementById('kiri-v-name').value.trim();
				if (!name) { kui.notify(_('Volume name must not be empty'), 'warning'); return; }
				api.volumeCreate(name).then(function() {
					kui.notify(_('Volume created')); kui.reloadSoon();
				}).catch(function(e) { kui.notify(_(e.message), 'error'); });
			}),
			E('div', { class: 'spacer' }),
			kui.button(_('Prune unused volumes'), 'cbi-button-reset', function() {
				if (!kui.confirm(_('Remove all volumes not used by containers?'))) return;
				api.volumePrune().then(function() { kui.notify(_('Pruned')); kui.reloadSoon(); })
					.catch(function(e) { kui.notify(_(e.message), 'error'); });
			}),
			kui.button(_('Refresh'), 'cbi-button-action', function() { window.location.reload(); })
		]));

		if (!volumes || !volumes.length) {
			wrap.appendChild(E('div', { class: 'kiri-muted' }, _('No volumes yet.')));
			return wrap;
		}

		var rows = volumes.map(function(v) {
			var usage = v.UsageData || {};
			return [
				E('span', { class: 'kiri-mono' }, v.Name || '-'),
				v.Driver || 'local',
				E('span', { class: 'kiri-mono' }, v.Mountpoint || '-'),
				usage.RefCount != null ? usage.RefCount : '-',
				usage.Size != null ? kui.bytes(usage.Size) : '-',
				kui.button(_('Remove'), 'cbi-button-negative', function() {
					if (!kui.confirm(_('Remove volume ') + v.Name + _('? This cannot be undone.'))) return;
					api.volumeRemove(v.Name, true).then(function() {
						kui.notify(_('Deleted')); kui.reloadSoon();
					}).catch(function(e) { kui.notify(_(e.message), 'error'); });
				})
			];
		});
		wrap.appendChild(kui.table([ _('Name'), _('Driver'), _('Mountpoint'), _('Ref'), _('Size'), _('Actions') ], rows));

		return wrap;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});

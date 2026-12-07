'use strict';
'require view';
'require ui';
'require kiri.api as api';
'require kiri.ui as kui';

return view.extend({
	load: function() {
		return api.networks();
	},

	render: function(networks) {
		kui.install();
		var wrap = E('div', { class: 'cbi-map' }, [
			E('h2', {}, _('Network')),
			E('div', { class: 'cbi-map-descr' }, _('One bridge and embedded DNS per network; default kiri0 uses 172.17.0.0/16.'))
		]);

		function create() {
			var form = E('div', { class: 'kiri-form' }, [
				E('label', {}, _('Name')), E('div', {}, kui.input('kiri-n-name', '', 'appnet')),
				E('label', {}, _('Subnet')), E('div', {}, [
					kui.input('kiri-n-subnet', '', '172.20.0.0/24'),
					E('div', { class: 'kiri-help' }, _('Leave empty for automatic selection; avoid LAN/WAN/VPN subnets'))
				]),
				E('label', {}, _('Gateway')), E('div', {}, kui.input('kiri-n-gw', '', '172.20.0.1')),
				E('label', {}, _('Isolated')), E('div', {}, kui.checkbox('kiri-n-internal', false,
					_('internal (containers can reach only their own network)'))),
				E('label', {}, _('IPv6')), E('div', {}, kui.checkbox('kiri-n-ipv6', false, _('Enable IPv6')))
			]);
			var foot = E('div', { style: 'display:flex;justify-content:flex-end;gap:8px;margin-top:12px' }, [
				kui.button(_('Cancel'), 'cbi-button-neutral', function() { kui.closeModal(); }),
				kui.button(_('Create'), 'cbi-button-positive', function() {
					var name = document.getElementById('kiri-n-name').value.trim();
					if (!name) { kui.notify(_('Name must not be empty'), 'warning'); return; }
					api.networkCreate(
						name,
						document.getElementById('kiri-n-subnet').value.trim(),
						document.getElementById('kiri-n-gw').value.trim(),
						document.getElementById('kiri-n-internal').checked,
						document.getElementById('kiri-n-ipv6').checked
					).then(function() {
						kui.closeModal(); kui.notify(_('Network created')); kui.reloadSoon();
					}).catch(function(e) { kui.notify(_(e.message), 'error'); });
				})
			]);
			kui.modal(_('Create Network'), [ form, foot ]);
		}

		wrap.appendChild(kui.toolbar([
			kui.button(_('Create Network'), 'cbi-button-positive', create),
			kui.button(_('Refresh'), 'cbi-button-action', function() { window.location.reload(); })
		]));

		if (!networks || !networks.length) {
			wrap.appendChild(E('div', { class: 'kiri-muted' }, _('No networks.')));
			return wrap;
		}

		var rows = networks.map(function(n) {
			var ipam = (n.IPAM && n.IPAM.Config && n.IPAM.Config[0]) ? n.IPAM.Config[0] : {};
			var count = n.Containers ? Object.keys(n.Containers).length : 0;
			return [
				E('div', {}, [
					E('strong', {}, n.Name || '-'),
					E('div', { class: 'kiri-help kiri-mono' }, kui.shortId(n.Id))
				]),
				n.Driver || '-',
				ipam.Subnet || '-',
				ipam.Gateway || '-',
				count,
				(n.Name === 'kiri0')
					? E('span', { class: 'kiri-muted' }, _('Default network'))
					: kui.button(_('Remove'), 'cbi-button-negative', function() {
						if (!kui.confirm(_('Remove network ') + n.Name + '？')) return;
						api.networkRemove(n.Id).then(function() {
							kui.notify(_('Deleted')); kui.reloadSoon();
						}).catch(function(e) { kui.notify(_(e.message), 'error'); });
					})
			];
		});
		wrap.appendChild(kui.table([ _('Name'), _('Driver'), _('Subnet'), _('Gateway'), _('Container'), _('Actions') ], rows));

		return wrap;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});

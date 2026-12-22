'use strict';
'require view';
'require ui';
'require kiri.api as api';
'require kiri.ui as kui';

function text(id) {
	var e = document.getElementById(id);
	return e ? e.value.trim() : '';
}

return view.extend({
	load: function() {
		return api.settingsGet();
	},

	render: function(s) {
		kui.install();
		s = s || {};
		var wrap = E('div', { class: 'cbi-map' }, [
			E('h2', {}, _('Kiri Settings')),
			E('div', { class: 'cbi-map-descr' }, _('Data root, socket, registry mirrors and default resource limits. Restart the engine after saving.'))
		]);

		// Engine on/off toggle: flips UCI enabled and starts/stops the
		// daemon.  Disabling stops all running containers (the daemon
		// stops them itself on SIGTERM).
		var engineState = (s.enabled === '1' || s.enabled === true);
		var engineBox = E('div', { class: 'kiri-card', style: 'margin-bottom:14px' }, [
			E('div', {}, [
				E('label', { style: 'display:flex;align-items:center;gap:8px;font-size:15px' }, [
					E('input', {
						id: 'kiri-s-enabled', type: 'checkbox',
						checked: engineState ? 'checked' : null
					}),
					_('Engine enabled')
				]),
				E('div', { class: 'kiri-help' },
					_('Disabling stops the engine and all running containers; enable starts it again.'))
			])
		]);
		wrap.appendChild(engineBox);
		// Resolve the checkbox after it is in the DOM (getElementById is
		// more robust than querySelector on detached trees) and keep a
		// direct reference — never rely on `this` inside the handler.
		var enabledBox = document.getElementById('kiri-s-enabled');
		if (enabledBox) {
			enabledBox.addEventListener('change', function() {
				var on = enabledBox.checked;
				api.setEnabled(on ? '1' : '0').then(function() {
					kui.notify(on ? _('Engine started') : _('Engine stopped'));
				window.setTimeout(function() { window.location.reload(); }, 800);
			}).catch(function(e) { kui.notify(_(e.message), 'error'); });
			});
		}

		var form = E('div', { class: 'kiri-form' }, [
			E('label', {}, _('Data root')), E('div', {}, [
				kui.input('kiri-s-root', s.data_root || '/mnt/kiri'),
				E('div', { class: 'kiri-help' }, _('Must be a real mount (ext4/xfs/f2fs/btrfs); never the OpenWrt overlay.'))
			]),
			E('label', {}, _('API socket')), E('div', {}, [
				kui.input('kiri-s-socket', s.socket || '/var/run/kiri/docker.sock'),
				E('div', { class: 'kiri-help' }, _('Unix socket only; never switch to TCP.'))
			]),
			E('label', {}, _('Default bridge subnet')), E('div', {}, [
				kui.input('kiri-s-subnet', s.bridge_subnet || ''),
				E('div', { class: 'kiri-help' }, _('Leave empty for auto selection; affects only new default networks.'))
			]),
			E('label', {}, _('Container address pool')), E('div', {}, [
				kui.input('kiri-s-pool', s.address_pool || ''),
				E('div', { class: 'kiri-help' }, _('Subnet range new networks take their subnets from (private range, e.g. 172.16.0.0/12). Existing networks keep their addresses.'))
			]),
			E('label', {}, _('Registry mirrors')), E('div', {}, [
				kui.textarea('kiri-s-mirrors', (s.registry_mirror || []).join('\n'), 'https://mirror.example.com/'),
				E('div', { class: 'kiri-help' }, _('One registry-mirror per line, tried in order; verify public mirrors yourself.'))
			]),
			E('label', {}, _('Private registry')), E('div', {}, [
				kui.textarea('kiri-s-insecure', (s.insecure_registry || []).join('\n'), 'registry.lan:5000'),
				E('div', { class: 'kiri-help' }, _('One insecure-registry per line; trusted LAN only.'))
			]),
			E('label', {}, _('HTTP proxy')), E('div', {}, kui.input('kiri-s-http', s.http_proxy || '', 'http://proxy:3128')),
			E('label', {}, _('HTTPS proxy')), E('div', {}, kui.input('kiri-s-https', s.https_proxy || '', 'http://proxy:3128')),
			E('label', {}, _('NO_PROXY')), E('div', {}, kui.input('kiri-s-noproxy', s.no_proxy || '', '127.0.0.1,192.168.0.0/16')),
			E('label', {}, _('Log max size per file')), E('div', {}, kui.input('kiri-s-logsize', s.log_max_size || '10m', '10m')),
			E('label', {}, _('Log file count')), E('div', {}, kui.input('kiri-s-logfile', s.log_max_file || '3', '3')),
			E('label', {}, _('Default memory limit')), E('div', {}, kui.input('kiri-s-mem', s.default_memory || '', '256m')),
			E('label', {}, _('Default CPU limit')), E('div', {}, kui.input('kiri-s-cpus', s.default_cpus || '', '0.5')),
			E('label', {}, _('Default PIDs limit')), E('div', {}, kui.input('kiri-s-pids', s.default_pids || '', '128')),
			E('label', {}, _('Advanced options')), E('div', {}, kui.checkbox('kiri-s-priv',
				s.allow_privileged === '1', _('Allow privileged / host options in the create form')))
		]);

		function save() {
			var spec = {
				data_root: text('kiri-s-root'),
				socket: text('kiri-s-socket'),
				bridge_subnet: text('kiri-s-subnet'),
				address_pool: text('kiri-s-pool'),
				registry_mirror: text('kiri-s-mirrors').split('\n').map(function(x) { return x.trim(); }).filter(function(x) { return x; }),
				insecure_registry: text('kiri-s-insecure').split('\n').map(function(x) { return x.trim(); }).filter(function(x) { return x; }),
				http_proxy: text('kiri-s-http'),
				https_proxy: text('kiri-s-https'),
				no_proxy: text('kiri-s-noproxy'),
				log_max_size: text('kiri-s-logsize'),
				log_max_file: text('kiri-s-logfile'),
				default_memory: text('kiri-s-mem'),
				default_cpus: text('kiri-s-cpus'),
				default_pids: text('kiri-s-pids'),
				allow_privileged: document.getElementById('kiri-s-priv').checked
			};
			api.settingsSet(spec).then(function() {
				kui.notify(_('Saved. Restart the engine to apply data root/socket/daemon.json.'));
			}).catch(function(e) { kui.notify(_(e.message), 'error'); });
		}

		wrap.appendChild(form);
		wrap.appendChild(kui.toolbar([
			kui.button(_('Save'), 'cbi-button-positive', save),
			kui.button(_('Restart Engine'), 'cbi-button-reset', function() {
				if (!kui.confirm(_('Restart the Kiri engine? All running containers will stop.'))) return;
				api.service('restart').then(function() {
					kui.notify(_('Engine restart triggered'));
					window.setTimeout(function() { window.location.reload(); }, 2500);
				}).catch(function(e) { kui.notify(_(e.message), 'error'); });
			})
		]));

		return wrap;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});

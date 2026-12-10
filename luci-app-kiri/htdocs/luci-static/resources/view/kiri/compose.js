'use strict';
'require view';
'require ui';
'require kiri.api as api';
'require kiri.ui as kui';

return view.extend({
	load: function() {
		return api.compose.projects();
	},

	render: function(projects) {
		kui.install();
		var wrap = E('div', { class: 'cbi-map' }, [
			E('h2', {}, _('Compose')),
			E('div', { class: 'kiri-help' },
				_('Services: list services.  Up: start all containers.  Down: stop all.  Restart: stop then start.  Pull: re-download images.  Edit: modify compose file online.'))
		]);

		wrap.appendChild(kui.toolbar([
			kui.button(_('New Project'), 'cbi-button-positive', function() { showNewProject(); }),
			kui.button(_('Refresh'), 'cbi-button-action', function() { window.location.reload(); })
		]));

		if (!projects || !projects.length) {
			wrap.appendChild(E('div', { class: 'kiri-muted' },
				_('No compose projects yet. Click "New Project" to create one under a scan directory (/opt, /root, /srv).')));
			return wrap;
		}

		var rows = projects.map(function(p) {
			return [
				E('div', {}, [
					E('strong', {}, p.dir),
					E('div', { class: 'kiri-help kiri-mono' }, p.file)
				]),
				kui.toolbar([
					kui.button(_('Services'), 'cbi-button-neutral', function() { showDetail(p.dir); }),
					kui.button(_('Start All'), 'cbi-button-positive', function() { act(p.dir, 'up'); }),
					kui.button(_('Stop All'), 'cbi-button-reset', function() { act(p.dir, 'down'); }),
					kui.button(_('Restart'), 'cbi-button-action', function() { act(p.dir, 'restart'); }),
					kui.button(_('Pull'), 'cbi-button-neutral', function() { act(p.dir, 'pull'); }),
					kui.button(_('Edit'), 'cbi-button-neutral', function() { editFile(p.dir); })
				])
			];
		});
		wrap.appendChild(kui.table([ _('Project'), _('Actions') ], rows));

		function showNewProject() {
			var form = E('div', { class: 'kiri-form' }, [
				E('label', {}, _('Project name (under /opt, /root, /srv)')),
				E('div', {}, E('input', { id: 'kiri-new-proj', type: 'text', placeholder: 'myproject' }))
			]);
			var foot = E('div', { style: 'display:flex;justify-content:flex-end;gap:8px;margin-top:12px' }, [
				kui.button(_('Cancel'), 'cbi-button-neutral', function() { kui.closeModal(); }),
				kui.button(_('Create'), 'cbi-button-positive', function() {
					var name = document.getElementById('kiri-new-proj').value.trim();
					if (!name) { kui.notify(_('Name must not be empty'), 'error'); return; }
					api.compose.edit.create(name).then(function() {
						kui.closeModal();
						kui.notify(_('Created: ') + name);
						window.location.reload();
					}).catch(function(e) { kui.notify(_(e.message), 'error'); });
				})
			]);
			kui.modal(_('New Project'), [ form, foot ]);
		}

		function editFile(dir) {
			api.compose.edit.read(dir).then(function(r) {
				if (r.error) { kui.notify(_(r.error), 'error'); return; }
				var form = E('div', { class: 'kiri-form' }, [
					E('label', {}, _('compose.yaml')),
					E('div', {}, E('textarea', {
						id: 'kiri-compose-text', style: 'min-height:320px;font-family:"Cascadia Code",Consolas,monospace;font-size:12px;width:100%'
					}, r.text || ''))
				]);
				var foot = E('div', { style: 'display:flex;justify-content:flex-end;gap:8px;margin-top:12px' }, [
					kui.button(_('Cancel'), 'cbi-button-neutral', function() { kui.closeModal(); }),
					kui.button(_('Save'), 'cbi-button-positive', function() {
						api.compose.edit.save(dir, document.getElementById('kiri-compose-text').value).then(function() {
							kui.closeModal();
							kui.notify(_('Saved'));
						}).catch(function(e) { kui.notify(_(e.message), 'error'); });
					})
				]);
				kui.modal(_('Edit: ') + dir, [ form, foot ]);
			}).catch(function(e) { kui.notify(_(e.message), 'error'); });
		}

		// events timeline (bounded docker events poll)
		var evBox = E('div', { class: 'kiri-card' });
		api.events(0).then(function(r) {
			if (r && r.entries && r.entries.length) {
				evBox.appendChild(E('div', {}, [
					E('div', { class: 'k', style: 'margin-bottom:6px' }, _('Recent events')),
					E('div', { class: 'kiri-mono', style: 'font-size:12px;line-height:1.8' },
						r.entries.map(function(e) { return E('div', {}, e); }))
				]));
			} else {
				evBox.appendChild(E('div', { class: 'kiri-muted' }, _('No recent events.')));
			}
		}).catch(function() {
			evBox.appendChild(E('div', { class: 'kiri-muted' }, _('Events unavailable.')));
		});
		wrap.appendChild(evBox);

		function act(dir, op) {
			var run = api.compose[op](dir);
			run.then(function(r) {
				kui.notify(_('Done: ') + op);
				showDetail(dir, r.out || '');
			}).catch(function(e) { kui.notify(_(e.message), 'error'); });
		}

		function showDetail(dir, prefill) {
			var out = E('pre', { class: 'kiri-log' }, prefill || _('Running...'));
			var svcBox = E('div', { class: 'kiri-card' });
			api.compose.services(dir).then(function(r) {
				var lines = (r && r.out ? r.out : '').split('\n').filter(function(l) { return l.trim() !== ''; });
				svcBox.innerHTML = '';
				if (lines.length) {
					svcBox.appendChild(E('div', {}, [
						E('div', { class: 'k', style: 'margin-bottom:6px' }, _('Services')),
						E('div', { class: 'kiri-mono' }, lines.join('\n'))
					]));
				} else {
					svcBox.appendChild(E('div', { class: 'kiri-muted' }, _('No services listed (bad compose file or compose CLI missing).')));
				}
			}).catch(function(e) {
				svcBox.innerHTML = '';
				svcBox.appendChild(kui.errBox(_(e.message)));
			});
			kui.modal(_('Project: ') + dir, [ svcBox, E('h3', {}, _('Output')), out ]);
		}

		return wrap;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});

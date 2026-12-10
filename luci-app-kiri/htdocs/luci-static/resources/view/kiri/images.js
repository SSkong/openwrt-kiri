'use strict';
'require view';
'require ui';
'require kiri.api as api';
'require kiri.ui as kui';

return view.extend({
	load: function() {
		return api.images();
	},

	render: function(images) {
		kui.install();
		var wrap = E('div', { class: 'cbi-map' }, [
			E('h2', {}, _('Kiri Image')),
			E('div', { class: 'cbi-map-descr' }, _('Pull images from a registry; do not build images on a router.'))
		]);

		function pull() {
			var image = document.getElementById('kiri-pull-image').value.trim();
			var tag = document.getElementById('kiri-pull-tag').value.trim() || 'latest';
			if (!image) { kui.notify(_('Enter an image name'), 'warning'); return; }
			var out = E('pre', { class: 'kiri-log' }, _('Pulling, please wait…'));
			kui.modal(_('Pull Image'), [ out ]);
			api.pull(image, tag).then(function(r) {
				out.textContent = (r && r.log) || _('Done');
				kui.notify(_('Image ready: ') + ((r && r.image) || image));
				window.setTimeout(function() { window.location.reload(); }, 800);
			}).catch(function(e) {
				out.textContent = _(e.message);
				kui.notify(_(e.message), 'error');
			});
		}

		wrap.appendChild(kui.toolbar([
			E('input', { id: 'kiri-pull-image', type: 'text', placeholder: 'nginx', style: 'width:220px' }),
			E('input', { id: 'kiri-pull-tag', type: 'text', placeholder: 'latest', style: 'width:120px' }),
			kui.button(_('Pull'), 'cbi-button-positive', pull),
			E('div', { class: 'spacer' }),
			kui.button(_('Prune unused images'), 'cbi-button-reset', function() {
				if (!kui.confirm(_('Remove all images not used by containers?'))) return;
				api.imagePrune().then(function() { kui.notify(_('Pruned')); kui.reloadSoon(); })
					.catch(function(e) { kui.notify(_(e.message), 'error'); });
			}),
			kui.button(_('Refresh'), 'cbi-button-action', function() { window.location.reload(); })
		]));

		if (!images || !images.length) {
			wrap.appendChild(E('div', { class: 'kiri-muted' }, _('No local images yet.')));
			return wrap;
		}

		var rows = images.map(function(im) {
			return [
				E('div', {}, [
					E('span', { class: 'kiri-mono' }, im.name),
					E('div', { class: 'kiri-help kiri-mono' }, kui.shortId(im.id))
				]),
				kui.bytes(im.size),
				kui.date(im.created),
				(im.tags || []).join(', ') || '-',
				kui.button(_('Remove'), 'cbi-button-negative', function() {
					if (!kui.confirm(_('Remove image ') + im.name + '？')) return;
					api.imageRemove(im.id, true).then(function() {
						kui.notify(_('Deleted')); kui.reloadSoon();
					}).catch(function(e) { kui.notify(_(e.message), 'error'); });
				})
			];
		});
		wrap.appendChild(kui.table([ _('Kiri Image'), _('Size'), _('Created'), _('Tags'), _('Actions') ], rows));

		return wrap;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});

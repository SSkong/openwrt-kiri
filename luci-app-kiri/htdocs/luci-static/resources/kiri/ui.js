'use strict';
'require baseclass';

var installed = false;

function install() {
	if (installed) return;
	installed = true;
	var css = [
		':root{--kiri-primary:#2563eb;--kiri-primary-dark:#1e40af;--kiri-primary-light:#dbeafe;--kiri-accent:#0ea5e9;--kiri-bg:#f6f9fd;--kiri-card:#fff;--kiri-text:#1e293b;--kiri-muted:#64748b;--kiri-border:#e2e8f0;--kiri-border-strong:#cbd5e1}',
		'body .cbi-map{max-width:1100px;margin:0 auto;padding:18px 20px 40px;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:var(--kiri-text)}',
		'.cbi-map h2{font-size:20px;font-weight:700;color:#0f1e33;margin:0 0 4px;display:flex;align-items:center;gap:10px}',
		'.cbi-map h2::before{content:"";width:4px;height:22px;border-radius:2px;background:linear-gradient(180deg,#2563eb,#0ea5e9);display:inline-block}',
		'.cbi-map-descr{font-size:13px;color:var(--kiri-muted);margin:0 0 16px;padding-left:14px;line-height:1.6}',
		'.kiri-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin:16px 0}',
		'.kiri-card{background:var(--kiri-card);border:1px solid var(--kiri-border);border-radius:14px;padding:16px 18px;box-shadow:0 1px 2px rgba(15,30,51,.04),0 4px 12px rgba(15,30,51,.04);transition:box-shadow .2s,transform .2s}',
		'.kiri-card:hover{box-shadow:0 2px 4px rgba(15,30,51,.06),0 8px 20px rgba(15,30,51,.07);transform:translateY(-1px)}',
		'.kiri-card .k{font-size:12px;color:var(--kiri-muted);margin-bottom:6px;font-weight:500;letter-spacing:.02em}',
		'.kiri-card .v{font-size:26px;font-weight:800;color:#0f1e33;line-height:1.15;background:linear-gradient(90deg,#0f1e33,#2563eb);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}',
		'.kiri-card .s{font-size:12px;color:var(--kiri-muted);margin-top:6px}',
		'.kiri-toolbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:14px 0;padding:10px 12px;background:var(--kiri-card);border:1px solid var(--kiri-border);border-radius:12px}',
		'.kiri-toolbar .spacer{flex:1}',
		'.kiri-table{width:100%;border-collapse:separate;border-spacing:0;font-size:13px;border:1px solid var(--kiri-border);border-radius:12px;overflow:hidden}',
		'.kiri-table th{text-align:left;padding:10px 12px;background:linear-gradient(180deg,#eef4fb,#e6eef9);color:#0f1e33;font-weight:700;border-bottom:2px solid #d6e2f0;white-space:nowrap}',
		'.kiri-table td{padding:9px 12px;border-bottom:1px solid #eef2f7;vertical-align:middle}',
		'.kiri-table tr:last-child td{border-bottom:none}',
		'.kiri-table tbody tr{transition:background .15s}',
		'.kiri-table tbody tr:hover td{background:#f4f9ff}',
		'.kiri-badge{display:inline-block;padding:2px 10px;border-radius:999px;font-size:11.5px;font-weight:700;letter-spacing:.02em}',
		'.kiri-badge.running{background:#dcfce7;color:#15803d}',
		'.kiri-badge.exited,.kiri-badge.dead{background:#fee2e2;color:#b91c1c}',
		'.kiri-badge.paused,.kiri-badge.created,.kiri-badge.restarting{background:#fef3c7;color:#b45309}',
		'.kiri-badge.unknown{background:#e2e8f0;color:#475569}',
		'.kiri-form{display:grid;grid-template-columns:150px minmax(0,1fr);gap:10px 14px;align-items:start}',
		'.kiri-form label{font-size:13px;font-weight:600;color:#334155;padding-top:6px}',
		'.kiri-form input[type=text],.kiri-form input[type=number],.kiri-form select,.kiri-form textarea{width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid var(--kiri-border-strong);border-radius:8px;font-size:13px;background:#fff;transition:border-color .15s,box-shadow .15s}',
		'.kiri-form input:focus,.kiri-form select:focus,.kiri-form textarea:focus{outline:none;border-color:var(--kiri-primary);box-shadow:0 0 0 3px rgba(37,99,235,.14)}',
		'.kiri-form textarea{min-height:72px;font-family:"Cascadia Code",Consolas,monospace;font-size:12.5px;line-height:1.6}',
		'.kiri-form .full{grid-column:1 / -1}',
		'.kiri-help{font-size:11.5px;color:#94a3b8;margin-top:4px;line-height:1.5}',
		'.kiri-mono{font-family:"Cascadia Code",Consolas,monospace;font-size:12px}',
		'.kiri-muted{color:var(--kiri-muted);font-size:12px}',
		'.kiri-warn{background:#fffbeb;border:1px solid #fde68a;border-left:4px solid #f59e0b;border-radius:8px;padding:10px 14px;margin:10px 0;font-size:13px;color:#78350f}',
		'.kiri-err{background:#fef2f2;border:1px solid #fecaca;border-left:4px solid #dc2626;border-radius:8px;padding:10px 14px;margin:10px 0;font-size:13px;color:#7f1d1d}',
		'.kiri-ok{background:#f0fdf4;border:1px solid #bbf7d0;border-left:4px solid #16a34a;border-radius:8px;padding:10px 14px;margin:10px 0;font-size:13px;color:#14532d}',
		'.kiri-log{background:#0f172a;color:#e2e8f0;padding:12px 14px;border-radius:10px;font:12.5px/1.6 "Cascadia Code",Consolas,monospace;max-height:420px;overflow:auto;white-space:pre-wrap;word-break:break-word}',
		'.kiri-modal-ov{backdrop-filter:blur(3px)}',
		'.kiri-modal-ov .kiri-card{box-shadow:0 20px 60px rgba(15,30,51,.25)}',
		'button.cbi-button{padding:7px 14px;border-radius:8px;font-size:13px;font-weight:600;border:1px solid transparent;transition:filter .15s,background .15s}',
		'button.cbi-button:hover{filter:brightness(.96)}',
		'button.cbi-button-positive{background:linear-gradient(180deg,#2563eb,#1d4ed8);color:#fff;border-color:#1d4ed8}',
		'button.cbi-button-negative{background:linear-gradient(180deg,#dc2626,#b91c1c);color:#fff;border-color:#b91c1c}',
		'button.cbi-button-action{background:linear-gradient(180deg,#0ea5e9,#0284c7);color:#fff;border-color:#0284c7}',
		'button.cbi-button-reset{background:#fff;color:#334155;border-color:#cbd5e1}',
		'.kiri-table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;margin:0 0 16px}',
		'@media (max-width:720px){.cbi-map{padding:12px 14px 32px}h1,h2{font-size:17px!important}.kiri-grid{grid-template-columns:repeat(2,1fr)}.kiri-card{padding:12px 13px}.kiri-card .v{font-size:20px}.kiri-toolbar{gap:6px;margin:10px 0}button.cbi-button{padding:6px 10px;font-size:12px;flex:1 1 auto}.kiri-form{grid-template-columns:1fr}.kiri-table{font-size:12px}.kiri-table th,.kiri-table td{padding:7px 8px}.kiri-log{font-size:11.5px;max-height:50vh}}',
		'@media (max-width:480px){.kiri-grid{grid-template-columns:1fr}.kiri-card .v{font-size:22px}.kiri-table{font-size:11.5px}}'
	].join('\n');
	document.head.appendChild(E('style', {}, css));
}

function bytes(n) {
	n = +n || 0;
	if (n < 1024) return n + ' B';
	if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
	if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
	return (n / 1073741824).toFixed(2) + ' GB';
}

function date(ts) {
	if (!ts) return '-';
	// Accept unix seconds (number) or an ISO string from the engine.
	var t = (typeof ts === 'string') ? Date.parse(ts) : ts * 1000;
	if (isNaN(t)) return ts || '-';
	var d = new Date(t);
	function p(n) { return (n < 10 ? '0' : '') + n; }
	return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' +
		p(d.getHours()) + ':' + p(d.getMinutes());
}

function shortId(id) {
	return id ? id.substring(0, 12) : '-';
}

function badge(state) {
	var s = state || 'unknown';
	return E('span', { class: 'kiri-badge ' + s }, s);
}

function card(label, value, sub) {
	return E('div', { class: 'kiri-card' }, [
		E('div', { class: 'k' }, label),
		E('div', { class: 'v' }, value),
		sub ? E('div', { class: 's' }, sub) : ''
	]);
}

function toolbar(children) {
	return E('div', { class: 'kiri-toolbar' }, children);
}

function button(label, cls, onclick) {
	return E('button', {
		class: 'btn cbi-button ' + (cls || 'cbi-button-neutral'),
		click: onclick
	}, label);
}

function table(cols, rows) {
	var thead = E('tr', {}, cols.map(function(c) { return E('th', {}, c); }));
	var tbody = rows.map(function(r) {
		return E('tr', {}, r.map(function(c) {
			return E('td', {}, c == null ? '' : c);
		}));
	});
	// Scroll wrapper: wide tables (5 columns on phones) scroll sideways
	// instead of squashing every column.
	return E('div', { class: 'kiri-table-wrap' }, [
		E('table', { class: 'kiri-table' }, [
			E('thead', {}, thead), E('tbody', {}, tbody)
		])
	]);
}

function luciUi() {
	// LuCI 2 module factories get (window, document, L); `ui` is not a
	// global — resolve it from the LuCI instance, with a safe fallback.
	if (typeof L !== 'undefined' && L && L.ui) return L.ui;
	return null;
}

function notify(msg, type) {
	let u = luciUi();
	if (u && typeof u.addNotification === 'function') {
		u.addNotification(null, E('p', {}, msg), type || 'info');
	} else {
		console.log('[kiri]', msg);
	}
}

function confirm(msg) {
	return window.confirm(msg);
}

function formRow(label, input, help) {
	return [
		E('label', {}, label),
		E('div', {}, [ input, help ? E('div', { class: 'kiri-help' }, help) : '' ])
	];
}

function input(id, value, placeholder) {
	return E('input', {
		id: id, type: 'text', value: value || '',
		placeholder: placeholder || ''
	});
}

function textarea(id, value, placeholder) {
	return E('textarea', {
		id: id, placeholder: placeholder || ''
	}, value || '');
}

function checkbox(id, checked, label) {
	return E('label', { style: 'display:flex;align-items:center;gap:6px;font-size:13px' }, [
		E('input', { id: id, type: 'checkbox', checked: checked ? 'checked' : null }),
		label
	]);
}

function modal(title, content) {
	content = content || [];
	let u = luciUi();
	if (u && typeof u.showModal === 'function') {
		content.push(E('div', { style: 'display:flex;justify-content:flex-end;margin-top:12px' }, [
			E('button', { class: 'cbi-button cbi-button-neutral', click: function() { u.hideModal(); } }, _('Close'))
		]));
		u.showModal(title, content);
	} else {
		// Native fallback modal (LuCI ui unavailable).
		let ov = E('div', {
			class: 'kiri-modal-ov',
			style: 'position:fixed;inset:0;background:rgba(15,30,51,.55);z-index:9999;display:flex;align-items:center;justify-content:center'
		});
		content.push(E('div', { style: 'display:flex;justify-content:flex-end;margin-top:12px' }, [
			E('button', { class: 'cbi-button cbi-button-neutral', click: function() { document.body.removeChild(ov); } }, _('Close'))
		]));
		let box = E('div', {
			class: 'kiri-card',
			style: 'width:min(680px,92vw);max-height:88vh;overflow:auto;padding:20px'
		}, [ E('h3', {}, title), content ]);
		ov.appendChild(box);
		ov.addEventListener('click', function(ev) {
			if (ev.target === ov) document.body.removeChild(ov);
		});
		document.body.appendChild(ov);
	}
}

function closeModal() {
	let u = luciUi();
	if (u && typeof u.hideModal === 'function') u.hideModal();
	else {
		let ov = document.querySelector('.kiri-modal-ov');
		if (ov) document.body.removeChild(ov);
	}
}

function reloadSoon() {
	window.setTimeout(function() { window.location.reload(); }, 350);
}

function errBox(e) {
	return E('div', { class: 'kiri-err' }, '' + (e && e.message ? e.message : e));
}

return baseclass.extend({
	install: install, bytes: bytes, date: date, shortId: shortId,
	badge: badge, card: card, toolbar: toolbar, button: button,
	table: table, notify: notify, confirm: confirm, formRow: formRow,
	input: input, textarea: textarea, checkbox: checkbox,
	modal: modal, closeModal: closeModal, reloadSoon: reloadSoon,
	errBox: errBox
});

'use strict';
'require rpc';
'require baseclass';

// luci.kiri rpcd methods.  All container/settings mutations are flat string
// arguments; create/settings_set receive a JSON string built by the page.
const callStatus = rpc.declare({
	object: 'luci.kiri', method: 'status', expect: { '': {} }
});
const callContainers = rpc.declare({
	object: 'luci.kiri', method: 'containers', params: [ 'all' ], expect: { '': {} }
});
const callContainer = rpc.declare({
	object: 'luci.kiri', method: 'container', params: [ 'id' ], expect: { '': {} }
});
const callLogs = rpc.declare({
	object: 'luci.kiri', method: 'logs', params: [ 'id', 'tail' ], expect: { '': {} }
});
const callStats = rpc.declare({
	object: 'luci.kiri', method: 'stats', params: [ 'id' ], expect: { '': {} }
});
const callCreate = rpc.declare({
	object: 'luci.kiri', method: 'create', params: [ 'spec', 'start' ], expect: { '': {} }
});
const callAction = rpc.declare({
	object: 'luci.kiri', method: 'action',
	params: [ 'id', 'op', 'timeout', 'force', 'volumes' ], expect: { '': {} }
});
const callUpdate = rpc.declare({
	object: 'luci.kiri', method: 'update',
	params: [ 'id', 'memory', 'cpus', 'pids' ], expect: { '': {} }
});
const callRename = rpc.declare({
	object: 'luci.kiri', method: 'container_rename',
	params: [ 'id', 'name' ], expect: { '': {} }
});
const callImages = rpc.declare({
	object: 'luci.kiri', method: 'images', expect: { '': {} }
});
const callPull = rpc.declare({
	object: 'luci.kiri', method: 'image_pull', params: [ 'image', 'tag' ], expect: { '': {} }
});
const callImageRemove = rpc.declare({
	object: 'luci.kiri', method: 'image_remove', params: [ 'id', 'force' ], expect: { '': {} }
});
const callImagePrune = rpc.declare({
	object: 'luci.kiri', method: 'image_prune', expect: { '': {} }
});
const callNetworks = rpc.declare({
	object: 'luci.kiri', method: 'networks', expect: { '': {} }
});
const callNetworkCreate = rpc.declare({
	object: 'luci.kiri', method: 'network_create',
	params: [ 'name', 'subnet', 'gateway', 'internal', 'ipv6' ], expect: { '': {} }
});
const callNetworkRemove = rpc.declare({
	object: 'luci.kiri', method: 'network_remove', params: [ 'id' ], expect: { '': {} }
});
const callVolumes = rpc.declare({
	object: 'luci.kiri', method: 'volumes', expect: { '': {} }
});
const callVolumeCreate = rpc.declare({
	object: 'luci.kiri', method: 'volume_create', params: [ 'name' ], expect: { '': {} }
});
const callVolumeRemove = rpc.declare({
	object: 'luci.kiri', method: 'volume_remove', params: [ 'name', 'force' ], expect: { '': {} }
});
const callVolumePrune = rpc.declare({
	object: 'luci.kiri', method: 'volume_prune', expect: { '': {} }
});
const callDf = rpc.declare({
	object: 'luci.kiri', method: 'df', expect: { '': {} }
});
const callSettingsGet = rpc.declare({
	object: 'luci.kiri', method: 'settings_get', expect: { '': {} }
});
const callSettingsSet = rpc.declare({
	object: 'luci.kiri', method: 'settings_set', params: [ 'spec' ], expect: { '': {} }
});
const callDoctor = rpc.declare({
	object: 'luci.kiri', method: 'doctor', expect: { '': {} }
});
const callService = rpc.declare({
	object: 'luci.kiri', method: 'service', params: [ 'action' ], expect: { '': {} }
});
const callSetEnabled = rpc.declare({
	object: 'luci.kiri', method: 'set_enabled', params: [ 'enabled' ], expect: { '': {} }
});
const callAuditList = rpc.declare({
	object: 'luci.kiri', method: 'audit_list', params: [ 'lines' ], expect: { '': {} }
});
const callComposeProjects = rpc.declare({
	object: 'luci.kiri', method: 'compose_projects', expect: { '': {} }
});
const callComposeServices = rpc.declare({
	object: 'luci.kiri', method: 'compose_services', params: [ 'dir' ], expect: { '': {} }
});
const callComposeUp = rpc.declare({
	object: 'luci.kiri', method: 'compose_up', params: [ 'dir' ], expect: { '': {} }
});
const callComposeDown = rpc.declare({
	object: 'luci.kiri', method: 'compose_down', params: [ 'dir' ], expect: { '': {} }
});
const callComposeRestart = rpc.declare({
	object: 'luci.kiri', method: 'compose_restart', params: [ 'dir' ], expect: { '': {} }
});
const callComposePull = rpc.declare({
	object: 'luci.kiri', method: 'compose_pull', params: [ 'dir' ], expect: { '': {} }
});
const callArchiveList = rpc.declare({
	object: 'luci.kiri', method: 'archive_list', params: [ 'id', 'path' ], expect: { '': {} }
});
const callComposeRead = rpc.declare({
	object: 'luci.kiri', method: 'compose_read', params: [ 'dir' ], expect: { '': {} }
});
const callComposeSave = rpc.declare({
	object: 'luci.kiri', method: 'compose_save', params: [ 'dir', 'text' ], expect: { '': {} }
});
const callComposeCreate = rpc.declare({
	object: 'luci.kiri', method: 'compose_create', params: [ 'name' ], expect: { '': {} }
});
const callEventsTail = rpc.declare({
	object: 'luci.kiri', method: 'events_tail', params: [ 'since' ], expect: { '': {} }
});

function unwrap(p) {
	return p.then(function(r) {
		if (!r || r.ok !== true)
			throw new Error((r && r.error) ? r.error : _('Kiri request failed'));
		return r.data;
	});
}

function action(id, op, timeout, force, volumes) {
	return unwrap(callAction(id, op, timeout || '10',
		force ? '1' : '0', volumes ? '1' : '0'));
}

return baseclass.extend({
	status: function() { return unwrap(callStatus()); },
	containers: function(all) { return unwrap(callContainers(all ? '1' : '0')); },
	container: function(id) { return unwrap(callContainer(id)); },
	logs: function(id, tail) { return unwrap(callLogs(id, '' + (tail || 200))); },
	stats: function(id) { return unwrap(callStats(id)); },
	create: function(spec, start) { return unwrap(callCreate(spec, start ? '1' : '0')); },
	action: action,
	rename: function(id, name) { return unwrap(callRename(id, name || '')); },
	update: function(id, memory, cpus, pids) { return unwrap(callUpdate(id, memory || '', cpus || '', pids || '')); },
	images: function() { return unwrap(callImages()); },
	pull: function(image, tag) { return unwrap(callPull(image, tag || 'latest')); },
	imageRemove: function(id, force) { return unwrap(callImageRemove(id, force ? '1' : '0')); },
	imagePrune: function() { return unwrap(callImagePrune()); },
	networks: function() { return unwrap(callNetworks()); },
	networkCreate: function(name, subnet, gateway, internal, ipv6) {
		return unwrap(callNetworkCreate(name, subnet || '', gateway || '',
			internal ? '1' : '0', ipv6 ? '1' : '0'));
	},
	networkRemove: function(id) { return unwrap(callNetworkRemove(id)); },
	volumes: function() { return unwrap(callVolumes()); },
	volumeCreate: function(name) { return unwrap(callVolumeCreate(name)); },
	volumeRemove: function(name, force) { return unwrap(callVolumeRemove(name, force ? '1' : '0')); },
	volumePrune: function() { return unwrap(callVolumePrune()); },
	df: function() { return unwrap(callDf()); },
	settingsGet: function() { return unwrap(callSettingsGet()); },
	settingsSet: function(obj) { return unwrap(callSettingsSet(JSON.stringify(obj))); },
	doctor: function() { return unwrap(callDoctor()); },
	service: function(a) { return unwrap(callService(a)); },
	setEnabled: function(on) { return unwrap(callSetEnabled(on ? '1' : '0')); },
	auditList: function(lines) { return unwrap(callAuditList('' + (lines || 100))); },
	compose: {
		projects: function() { return unwrap(callComposeProjects()); },
		services: function(dir) { return unwrap(callComposeServices(dir || '')); },
		up: function(dir) { return unwrap(callComposeUp(dir || '')); },
		down: function(dir) { return unwrap(callComposeDown(dir || '')); },
		restart: function(dir) { return unwrap(callComposeRestart(dir || '')); },
		pull: function(dir) { return unwrap(callComposePull(dir || '')); },
		archive: {
			list: function(id, path) { return unwrap(callArchiveList(id || '', path || '/')); }
		},
		edit: {
			read: function(dir) { return unwrap(callComposeRead(dir || '')); },
			save: function(dir, text) { return unwrap(callComposeSave(dir || '', text || '')); },
			create: function(name) { return unwrap(callComposeCreate(name || '')); }
		}
	},
	events: function(since) { return unwrap(callEventsTail('' + (since || 0))); }
});

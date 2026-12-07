// Minimal HTTP/1.1 client over the Kiri Docker API Unix socket.
//
// ucode-mod-socket supports AF_UNIX; this module implements the small
// subset of HTTP/1.1 the Engine API needs: Content-Length, chunked
// responses, one request per connection, and Docker's 8-byte log frame.
// It is deliberately independent of any Docker/LuCI helper module.

'use strict';

import * as socket from 'socket';

const API_PREFIX = '/v1.47';
const READ_BLOCK = 32768;
const READ_TIMEOUT_MS = 30000;

function hex_to_int(hex) {
	let n = 0;
	for (let i = 0; i < length(hex); i++) {
		let c = ord(substr(hex, i, 1));
		if (c >= 48 && c <= 57) n = n * 16 + (c - 48);
		else if (c >= 97 && c <= 102) n = n * 16 + (c - 87);
		else if (c >= 65 && c <= 70) n = n * 16 + (c - 55);
		else return -1;
	}
	return n;
}

function url_encode(s) {
	const hex = '0123456789ABCDEF';
	let out = '';
	s = '' + s;
	for (let i = 0; i < length(s); i++) {
		let c = substr(s, i, 1);
		let o = ord(c);
		if ((o >= 48 && o <= 57) || (o >= 65 && o <= 90) ||
		    (o >= 97 && o <= 122) || c == '-' || c == '_' ||
		    c == '.' || c == '~')
			out += c;
		else
			out += '%' + substr(hex, (o >> 4) & 15, 1) + substr(hex, o & 15, 1);
	}
	return out;
}

function query_string(query) {
	let out = [];
	if (type(query) == 'object') {
		for (let k in query) {
			let v = query[k];
			if (v == null || v === '') continue;
			push(out, url_encode(k) + '=' + url_encode('' + v));
		}
	}
	return length(out) ? '?' + join('&', out) : '';
}

function wait_readable(sock, timeout) {
	let ready = socket.poll(timeout, [ sock, socket.POLLIN ]);
	return (ready && length(ready)) ? true : false;
}

function read_head(sock, buf) {
	while (true) {
		let sep = index(buf, '\r\n\r\n');
		if (sep != -1)
			return { head: substr(buf, 0, sep), rest: substr(buf, sep + 4) };

		if (!wait_readable(sock, READ_TIMEOUT_MS))
			return null;
		let d = sock.recv(READ_BLOCK);
		if (!d || d === '')
			return null;
		buf += d;
	}
}

function parse_head(head) {
	let lines = split(head, '\r\n');
	let code = 0;
	let m = match(lines[0] || '', /^HTTP\/[0-9.]+\s+([0-9]{3})/);
	if (m && length(m) > 1) code = int(m[1]);

	let headers = {};
	for (let i = 1; i < length(lines); i++) {
		let p = index(lines[i], ':');
		if (p > 0)
			headers[lc(trim(substr(lines[i], 0, p)))] = trim(substr(lines[i], p + 1));
	}
	return { code: code, headers: headers };
}

function parse_chunked(buf) {
	let out = '';
	let pos = 0;
	while (true) {
		let rest = substr(buf, pos);
		let eol = index(rest, '\r\n');
		if (eol == -1) return null;

		let size = trim(substr(rest, 0, eol));
		let semi = index(size, ';');
		if (semi != -1) size = substr(size, 0, semi);
		let n = hex_to_int(size);
		if (n < 0) return null;
		if (n == 0) return out;
		if (length(rest) < eol + 2 + n + 2) return null;

		out += substr(rest, eol + 2, n);
		pos += eol + 2 + n + 2;
	}
}

function read_body(sock, rest, headers, code) {
	// 204/304 have no body.  HEAD is not used by this module.
	if (code == 204 || code == 304) return '';

	let clen = headers['content-length'];
	if (clen != null) {
		let n = int(clen);
		if (n < 0) n = 0;
		let buf = rest;
		while (length(buf) < n) {
			if (!wait_readable(sock, READ_TIMEOUT_MS)) return null;
			let d = sock.recv(READ_BLOCK);
			if (!d || d === '') break;
			buf += d;
		}
		return substr(buf, 0, n);
	}

	if (lc(headers['transfer-encoding'] || '') == 'chunked') {
		let buf = rest;
		while (true) {
			let body = parse_chunked(buf);
			if (body != null) return body;
			if (!wait_readable(sock, READ_TIMEOUT_MS)) return null;
			let d = sock.recv(READ_BLOCK);
			if (!d || d === '') return null;
			buf += d;
		}
	}

	// No framing: the daemon closes the connection (we send Connection: close).
	let buf = rest;
	while (true) {
		if (!wait_readable(sock, READ_TIMEOUT_MS)) break;
		let d = sock.recv(READ_BLOCK);
		if (!d || d === '') break;
		buf += d;
	}
	return buf;
}

function response_json(headers, body, code) {
	let ct = lc(headers['content-type'] || '');
	if (body == null || body === '') return null;
	if (index(ct, 'json') != -1 || match(trim(body), /^[\[{]/)) {
		try { return json(body); } catch (e) { return null; }
	}
	return null;
}

function request(opts) {
	opts = opts || {};
	let method = opts.method || 'GET';
	let path = opts.path || '/';
	let query = query_string(opts.query || {});
	let body = opts.body;
	let headers = opts.headers || {};

	let target = socket.sockaddr(opts.socket || '/var/run/kiri/docker.sock');
	if (!target)
		return { code: 0, error: 'cannot resolve socket', headers: {}, raw_body: '', body: null };

	let sock = socket.create(target.family, socket.SOCK_STREAM);
	if (!sock)
		return { code: 0, error: 'cannot create socket', headers: {}, raw_body: '', body: null };

	if (!sock.connect(target)) {
		sock.close();
		return { code: 0, error: 'cannot connect to Kiri socket', headers: {}, raw_body: '', body: null };
	}

	if (body != null && type(body) == 'object') {
		body = sprintf('%J', body);
		headers['Content-Type'] = 'application/json';
	}
	if (body != null)
		headers['Content-Length'] = '' + length(body);

	let req = [ method + ' ' + API_PREFIX + path + query + ' HTTP/1.1',
	            'Host: luci-kiri', 'Connection: close' ];
	for (let k in headers) {
		let v = headers[k];
		if (v != null && v !== '') push(req, k + ': ' + v);
	}
	push(req, '', '');

	sock.send(join('\r\n', req));
	if (body != null && body !== '') sock.send(body);

	let buf = '';
	let head = read_head(sock, buf);
	if (head == null) {
		sock.close();
		return { code: 0, error: 'no response from Kiri', headers: {}, raw_body: '', body: null };
	}

	let parsed = parse_head(head.head);
	let raw = read_body(sock, head.rest, parsed.headers, parsed.code);
	sock.close();

	if (raw == null)
		return { code: 0, error: 'truncated response from Kiri', headers: parsed.headers, raw_body: '', body: null };

	return {
		code: parsed.code,
		headers: parsed.headers,
		raw_body: raw,
		body: response_json(parsed.headers, raw, parsed.code)
	};
}

// Docker multiplexed stream: 1 byte stream, 3 bytes pad, 4 bytes big-endian
// length, payload.  A TTY container has no header and is returned as-is.
function demux(raw) {
	if (!raw || raw === '') return '';
	let out = '';
	let pos = 0;
	let frames = 0;
	while (pos + 8 <= length(raw)) {
		let n = ord(substr(raw, pos + 4, 1)) * 16777216 +
		        ord(substr(raw, pos + 5, 1)) * 65536 +
		        ord(substr(raw, pos + 6, 1)) * 256 +
		        ord(substr(raw, pos + 7, 1));
		if (n <= 0 || pos + 8 + n > length(raw)) break;
		out += substr(raw, pos + 8, n);
		pos += 8 + n;
		frames++;
	}
	return frames ? out : raw;
}

export { request, demux, API_PREFIX };

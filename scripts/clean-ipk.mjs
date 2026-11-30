// Blanks the owner and group names ares-package writes into an .ipk (they are this computer's user name).
//   node scripts/clean-ipk.mjs file.ipk
import {readFileSync, writeFileSync} from 'node:fs';
import {gunzipSync, gzipSync} from 'node:zlib';

function blank (tar) {
	for (let at = 0; at + 512 <= tar.length && tar[at];) {
		const header = tar.subarray(at, at + 512);
		const size = parseInt(header.toString('ascii', 124, 136), 8) || 0;
		header.fill(0, 265, 329);            // uname (32) and gname (32)
		header.fill(32, 148, 156);           // the checksum counts its own field as spaces
		header.write(header.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0') + '\0 ', 148, 'ascii');
		at += 512 + Math.ceil(size / 512) * 512;
	}
	return tar;
}

const file = process.argv[2];
const ipk = readFileSync(file);
const parts = [ipk.subarray(0, 8)];          // "!<arch>\n"
for (let at = 8; at + 60 <= ipk.length;) {
	const header = Buffer.from(ipk.subarray(at, at + 60));
	const size = parseInt(header.toString('ascii', 48, 58), 10);
	let body = ipk.subarray(at + 60, at + 60 + size);
	if (/^(control|data)\.tar\.gz/.test(header.toString('ascii', 0, 16))) body = gzipSync(blank(gunzipSync(body)));
	header.write(String(body.length).padEnd(10), 48, 'ascii');
	parts.push(header, body, Buffer.from(body.length % 2 ? '\n' : ''));
	at += 60 + size + (size % 2);
}
writeFileSync(file, Buffer.concat(parts));

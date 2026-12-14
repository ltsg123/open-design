// Keep DNS and HTTPS local to this process. Exercise the socket lookup, including mixed answers.
import assert from 'node:assert/strict';
import dns from 'node:dns/promises';
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { build } from 'esbuild';

const endpoint = 'https://preview.example.com/client/share';
const url = 'https://preview.example.com/view/123';
const records = [{address:'8.8.8.8',family:4}, {address:'2606:4700:4700::1111',family:6}];
let status = 201, response = JSON.stringify({ url }), calls = 0, connected = 0, all = true;
dns.lookup = async (host, options) => {
  assert.equal(host,'preview.example.com');
  assert.equal(options.all,true);
  return records;
};
https.request = (target, options, done) => {
  calls++;
  const req = new EventEmitter();
  req.end = body => options.lookup(target.hostname, {all}, (error, result) => {
    if (error) return req.emit('error',error);
    assert.deepEqual(result, all ? records : records[0].address);
    assert.equal(target.href,endpoint);
    assert.equal(options.method,'POST');
    assert.equal(options.agent,false);
    assert.equal(options.headers.Authorization,'Bearer fixture');
    assert.deepEqual(Object.fromEntries(new URLSearchParams(body)), {title:'Preview', html:'<p>Demo</p>'});
    connected++;
    const res = Readable.from([Buffer.from(response)]);
    res.statusCode = status;
    done(res);
  });
  return req;
};
syncBuiltinESMExports();
async function load(entry) {
  const result = await build({entryPoints:[entry],bundle:true,platform:'node',format:'esm',write:false});
  return import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64'));
}
const { buildSharePreview } = await load('src/utils/sharePreview.ts');
const board = (id,hidden=false) => ({id,title:id,width:400,height:300,html:'<div>'+id+'</div>',hidden});
const snapshot = buildSharePreview({
  title:'Demo',activePageId:'p1',comments:[{text:'private-comment'}],
  artboards:[board('live-selection'),board('hidden-board',true)],
  pages:[{id:'p1',name:'First',artboards:[board('stale-copy')]},
         {id:'p2',name:'Second',artboards:[board('next-page'),board('unpublished',true)]}],
});
assert.match(snapshot,/live-selection/);
assert.match(snapshot,/next-page/);
assert.doesNotMatch(snapshot,/hidden-board|unpublished|private-comment|stale-copy/);
const { publishPreview, isPublicAddress } = await load('server/previewPublisher.ts');
const publish = (address = endpoint, token = 'fixture') => publishPreview(address,'Preview','<p>Demo</p>',token);
for (const input of ['', 'http://example.com', 'https://user:pass@example.com', 'https://127.0.0.1',
  'https://[::1]', 'https://localhost', 'https://a.local', 'https://preview.example.com?key=private', endpoint+'#fragment']) {
  await assert.rejects(publish(input), /地址/);
}
await assert.rejects(publish(endpoint,'invalid token'),/令牌/);
assert.equal(calls,0);
for (const ip of ['127.0.0.1','10.0.0.1','169.254.1.5','192.168.1.1','::1','::ffff:127.0.0.1','fe80::1','fc00::1','2001:db8::1']) {
  assert.equal(isPublicAddress(ip),false,ip);
}
records.push({address:'192.168.1.1',family:4});
await assert.rejects(publish(),/无法连接/);
assert.equal(connected,0);
records.pop();
assert.equal(await publish(),url);
all = false;
assert.equal(await publish(),url);
for (const [code, pattern] of [[301,/发布失败/],[403,/权限/],[413,/大小/],[429,/频繁/]]) {
  status = code;
  const before = calls;
  await assert.rejects(publish(),pattern);
  assert.equal(calls,before+1);
}
status = 200;
for (const invalid of ['not JSON','{}',...['javascript:void(0)','https://other.example.com/view','https://name@preview.example.com/view'].map(url=>JSON.stringify({url}))]) {
  response = invalid;
  await assert.rejects(publish(),/同源/);
}
response = 'x'.repeat(65537);
await assert.rejects(publish(),/无法连接/);
console.log('PASS publication: explicit HTTPS, DNS address restrictions, authorization, no redirects, bounded responses and safe links');

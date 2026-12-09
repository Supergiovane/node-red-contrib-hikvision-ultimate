'use strict';

// Issue #107: Trigger and Input msg options of the Picture, PTZ and XML nodes.
const test = require('node:test');
const assert = require('node:assert/strict');
const jimp = require('jimp');
const { withInputMessage } = require('../nodes/utils/inputMessage');

function load(file, config, respond) {
    let Constructor;
    const sent = [];
    const server = {
        debug: false, requests: [],
        request(caller, method, url) { server.requests.push({ caller, method, url }); return respond(caller, method, url); },
        addClient() { }, removeClient() { }
    };
    const RED = {
        util: { cloneMessage: msg => structuredClone(msg) },
        nodes: {
            registerType(type, ctor) { Constructor = ctor; },
            getNode: () => server,
            createNode(node) {
                node.handlers = {};
                node.on = (event, fn) => { node.handlers[event] = fn; };
                node.send = msg => sent.push(msg);
                node.status = () => { };
                node.warn = () => { };
            }
        },
        httpAdmin: { get() { } }, auth: { needsPermission() { } }, log: { info() { }, error() { } }
    };
    delete require.cache[require.resolve(file)];
    require(file)(RED);
    const node = {};
    Constructor.call(node, { server: 'server', topic: '', name: '', ...config });
    return { node, sent, server, input: msg => node.handlers.input(msg) };
}

const wait = (ms = 300) => new Promise(resolve => setTimeout(resolve, ms));
const frigate = () => ({ payload: { type: 'new', camera: 'yard' }, topic: 'frigate/events', camera: 'yard', _msgid: 'abc' });

test('withInputMessage keeps the input message in previousInputMessage or mixes it in', () => {
    const input = { payload: 1, topic: 'in', extra: 'x' };
    assert.deepEqual(withInputMessage('previousInputMessage', input, { payload: 2, topic: 'node' }), { payload: 2, topic: 'node', previousInputMessage: input });
    assert.deepEqual(withInputMessage('merge', input, { payload: 2, topic: 'node' }), { payload: 2, topic: 'node', extra: 'x' });
    assert.deepEqual(withInputMessage('merge', input, { payload: 2, topic: '' }), { payload: 2, topic: 'in', extra: 'x' });
    assert.deepEqual(withInputMessage('merge', undefined, { payload: 2 }), { payload: 2 });
});

test('Picture: default options keep the historical behavior', async () => {
    const jpeg = await new jimp(4, 4, 0xff0000ff).getBufferAsync(jimp.MIME_JPEG);
    const picture = load('../nodes/hikvisionUltimatePicture.js', {}, caller => { caller.sendPayload({ topic: '', payload: jpeg }); return Promise.resolve(); });
    picture.input(frigate());
    assert.equal(picture.server.requests.length, 0, 'An object payload does not take a picture by default');
    const trigger = { payload: true, camera: 'yard' };
    picture.input(trigger);
    await wait();
    const [out] = picture.sent;
    assert.equal(out[1], null);
    assert.match(out[0].payload, /^data:image\/jpg;base64,/);
    assert.equal(out[0].previousInputMessage, trigger);
    assert.equal(out[0].camera, undefined);
});

test('Picture: any message triggers and its properties are kept', async () => {
    const jpeg = await new jimp(4, 4, 0xff0000ff).getBufferAsync(jimp.MIME_JPEG);
    const picture = load('../nodes/hikvisionUltimatePicture.js', { trigger: 'any', inputMessageMode: 'merge' }, caller => { caller.sendPayload({ topic: '', payload: jpeg }); return Promise.resolve(); });
    picture.input(frigate());
    await wait();
    const out = picture.sent[0][0];
    assert.equal(out.topic, 'frigate/events');
    assert.equal(out.camera, 'yard');
    assert.equal(out._msgid, 'abc');
    assert.match(out.payload, /^data:image\/jpg;base64,/);
    assert.ok(Buffer.isBuffer(out.forEmail));
    assert.equal(out.previousInputMessage, undefined);
});

test('Picture: each response carries the message of its own request', async () => {
    const jpeg = await new jimp(4, 4, 0xff0000ff).getBufferAsync(jimp.MIME_JPEG);
    const pending = [];
    const picture = load('../nodes/hikvisionUltimatePicture.js', { trigger: 'any', inputMessageMode: 'merge' }, caller => { pending.push(caller); return Promise.resolve(); });
    picture.input({ payload: 'first', id: 1 });
    picture.input({ payload: 'second', id: 2 });
    pending.forEach(caller => caller.sendPayload({ topic: '', payload: jpeg }));
    await wait();
    assert.deepEqual(picture.sent.map(out => out[0].id).sort(), [1, 2]);
});

test('PTZ: default trigger ignores other payloads, any message moves the camera and keeps its properties', async () => {
    const accept = caller => { setImmediate(() => caller.sendPayload({ topic: '', payload: true })); return Promise.resolve(); };
    const ptz = load('../nodes/hikvisionUltimatePTZ.js', { PTZPreset: '3' }, accept);
    ptz.input({ payload: 'go' });
    assert.equal(ptz.server.requests.length, 0);
    const trigger = { payload: true };
    ptz.input(trigger);
    await wait(50);
    assert.equal(ptz.sent[0][0].payload, true);
    assert.deepEqual(ptz.sent[0][0].previousInputMessage, trigger);

    const merged = load('../nodes/hikvisionUltimatePTZ.js', { PTZPreset: '3', trigger: 'any', inputMessageMode: 'merge' }, accept);
    merged.input({ payload: 'go', camera: 'yard', topic: 'in' });
    await wait(50);
    assert.match(merged.server.requests[0].url, /presets\/3\/goto$/);
    const out = merged.sent[0][0];
    assert.equal(out.payload, true);
    assert.equal(out.camera, 'yard');
    assert.equal(out.topic, 'in');
    assert.equal(out.PTZPreset, '3');
});

test('XML: the response keeps the input message properties in merge mode', async () => {
    const respond = caller => { setImmediate(() => caller.sendPayload({ topic: '', payload: { ResponseStatus: { statusCode: 1 } } })); return Promise.resolve(); };
    const xml = load('../nodes/hikvisionUltimateXML.js', { path: '/ISAPI/System/time', method: 'GET', inputMessageMode: 'merge' }, respond);
    xml.input({ payload: 'ask', camera: 'yard', topic: 'in' });
    await wait(50);
    assert.deepEqual(xml.sent[0], { payload: { ResponseStatus: { statusCode: 1 } }, camera: 'yard', topic: 'in' });

    const legacy = load('../nodes/hikvisionUltimateXML.js', { path: '/ISAPI/System/time', method: 'GET' }, respond);
    const input = { payload: 'ask' };
    legacy.input(input);
    await wait(50);
    assert.equal(legacy.sent[0].previousInputMessage, input);
});

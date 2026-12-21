import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTsXml, assertSafeXml } from '../src/utils/parser.js';
import { AppError } from '../src/utils/AppError.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const samplePath = path.resolve(__dirname, '../../samples/application_en.ts');
const sampleXml = fs.readFileSync(samplePath, 'utf8');

test('parses the sample application_en.ts with expected counts and fields', () => {
  const result = parseTsXml(sampleXml);

  assert.equal(result.contextCount, 2);
  assert.equal(result.messageCount, 12);
  assert.equal(result.qtTsVersion, '2.1');
  assert.equal(result.sourceLanguage, 'en_US');

  const numerusCount = result.entries.filter((e) => e.isNumerus).length;
  const unfinishedCount = result.entries.filter((e) => e.sourceStatus === 'unfinished').length;
  const obsoleteCount = result.entries.filter((e) => e.sourceStatus === 'obsolete').length;

  assert.equal(numerusCount, 1);
  assert.equal(unfinishedCount, 11);
  assert.equal(obsoleteCount, 1);

  assert.equal(result.entries[0].position, 0);
  assert.equal(result.entries[0].sourceText, 'Welcome');
  assert.equal(result.entries[0].contextName, 'MainWindow');
  assert.equal(result.entries[0].sourceStatus, 'unfinished');
  assert.equal(result.entries[0].isNumerus, false);
  assert.equal(result.entries[0].keyword, null);
});

test('preserves document order across contexts', () => {
  const result = parseTsXml(sampleXml);
  const positions = result.entries.map((e) => e.position);
  assert.deepEqual(positions, [...Array(12).keys()]);
  assert.equal(result.entries[11].contextName, 'SettingsDialog');
  assert.equal(result.entries[11].sourceText, 'Legacy option');
  assert.equal(result.entries[11].sourceStatus, 'obsolete');
});

test('decodes predefined XML entities in source text', () => {
  const result = parseTsXml(sampleXml);
  const save = result.entries.find((e) => e.sourceText === '&Save');
  const warning = result.entries.find((e) => e.sourceText.includes('<b>Warning</b>'));
  assert.ok(save, 'Expected decoded &Save');
  assert.ok(warning, 'Expected decoded <b>Warning</b>');
});

test('rejects malformed XML', () => {
  assert.throws(
    () => parseTsXml('<TS version="2.1" language="en_US"><context><name>Bad</name></broken></context></TS>'),
    (err) => err instanceof AppError && err.statusCode === 400 && /well-formed/i.test(err.message)
  );
});

test('rejects wrong root element', () => {
  const xml = `<?xml version="1.0"?><html><body>nope</body></html>`;
  assert.throws(
    () => parseTsXml(xml),
    (err) => err instanceof AppError && err.statusCode === 400 && /root/i.test(err.message)
  );
});

test('rejects an empty file', () => {
  assert.throws(
    () => parseTsXml('   \n  '),
    (err) => err instanceof AppError && err.statusCode === 400 && /empty/i.test(err.message)
  );
});

test('rejects an XXE payload with ENTITY declaration', () => {
  const xxe = `<?xml version="1.0"?>
<!DOCTYPE TS [
  <!ENTITY xxe SYSTEM "file:///etc/passwd">
]>
<TS version="2.1" language="en_US">
  <context>
    <name>Main</name>
    <message><source>&xxe;</source><translation type="unfinished"/></message>
  </context>
</TS>`;
  assert.throws(
    () => parseTsXml(xxe),
    (err) => err instanceof AppError && err.statusCode === 400 && /entity|doctype/i.test(err.message)
  );
});

test('rejects DOCTYPE with SYSTEM reference', () => {
  const xml = `<?xml version="1.0"?>
<!DOCTYPE TS SYSTEM "http://evil.example/ts.dtd">
<TS version="2.1" language="en_US"><context><name>C</name><message><source>Hi</source></message></context></TS>`;
  assert.throws(
    () => parseTsXml(xml),
    (err) => err instanceof AppError && err.statusCode === 400 && /doctype|external/i.test(err.message)
  );
});

test('assertSafeXml accepts standard <!DOCTYPE TS>', () => {
  assert.doesNotThrow(() => assertSafeXml(sampleXml));
});


import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSampleStaffCsv,
  maskActivationCode,
  normalizeActivationCode,
  parseBulkPasteStaff,
  parseCsvStaff,
  parseSingleStaffEntry,
} from './staffImport.ts';

test('parseSingleStaffEntry validates email and strips formula triggers', () => {
  const ok = parseSingleStaffEntry({
    email: '  ADA@Company.COM ',
    fullName: '=HYPERLINK("bad") Ada',
    department: '+Finance',
  });
  assert.equal(ok.valid.length, 1);
  assert.equal(ok.valid[0].email, 'ada@company.com');
  assert.equal(ok.valid[0].fullName?.startsWith('='), false);
  assert.equal(ok.valid[0].department, 'Finance');

  const bad = parseSingleStaffEntry({ email: 'not-an-email' });
  assert.equal(bad.valid.length, 0);
  assert.equal(bad.invalid.length, 1);
});

test('parseBulkPasteStaff handles multi-line, comma lists, angle brackets, duplicates, and invalid lines', () => {
  const raw = [
    'ada@company.com',
    'Chinedu Bello <CHINEDU@company.com>, Operations',
    'Amina Yusuf, amina@company.com, HR',
    'one@company.com, two@company.com',
    'ADA@COMPANY.COM',
    'broken-line-here',
  ].join('\n');

  const result = parseBulkPasteStaff(raw, 'General');
  assert.equal(result.valid.length, 5);
  assert.deepEqual(
    result.valid.map((r) => r.email),
    [
      'ada@company.com',
      'chinedu@company.com',
      'amina@company.com',
      'one@company.com',
      'two@company.com',
    ]
  );
  assert.equal(result.valid[1].fullName, 'Chinedu Bello');
  assert.equal(result.valid[1].department, 'Operations');
  assert.equal(result.duplicates.length, 1);
  assert.equal(result.duplicates[0], 'ada@company.com');
  assert.equal(result.invalid.length, 1);
});

test('parseCsvStaff parses headered quoted CSV with BOM and deduplicates safely', () => {
  const csv = [
    '\uFEFF"Full Name","Work Email","Department"',
    '"Okafor, Adaeze",adaeze@company.com,Finance',
    '"Chinedu Bello",chinedu@company.com,"IT & Support"',
    '"Duplicate Ada",ADAEZE@company.com,Finance',
    '"Bad Row",missing-at-sign,Sales',
  ].join('\n');

  const result = parseCsvStaff(csv, 'General');
  assert.equal(result.valid.length, 2);
  assert.equal(result.valid[0].fullName, 'Okafor, Adaeze');
  assert.equal(result.valid[0].department, 'Finance');
  assert.equal(result.valid[1].department, 'IT & Support');
  assert.equal(result.duplicates.length, 1);
  assert.equal(result.invalid.length, 1);
});

test('activation code helpers normalize and mask codes cleanly', () => {
  assert.equal(normalizeActivationCode('  ps-ceo-7k4m-9p2x '), 'PS-CEO-7K4M-9P2X');
  assert.equal(maskActivationCode('ps-ceo-7k4m-9p2x'), 'PS-CEO-••••-9P2X');
  assert.ok(buildSampleStaffCsv().includes('name,email,department'));
});

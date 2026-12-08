import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SOLE_ADMIN_EMAIL,
  isSafeInternalRedirect,
  isSoleAdminEmail,
  normalizeRoleForSoleAdmin,
  resolveSoleAdminEmail,
} from './access.ts';

test('resolveSoleAdminEmail falls back to owner email and normalizes case/whitespace', () => {
  assert.equal(resolveSoleAdminEmail(undefined), DEFAULT_SOLE_ADMIN_EMAIL);
  assert.equal(resolveSoleAdminEmail('   '), DEFAULT_SOLE_ADMIN_EMAIL);
  assert.equal(
    resolveSoleAdminEmail('  Owner@Example.COM '),
    'owner@example.com'
  );
});

test('isSoleAdminEmail grants access only to exact verified owner email', () => {
  assert.equal(isSoleAdminEmail('favourazubuike405@gmail.com', true), true);
  assert.equal(isSoleAdminEmail('  FAVOURAZUBUIKE405@GMAIL.COM ', true), true);

  // Unverified email must always be rejected
  assert.equal(isSoleAdminEmail('favourazubuike405@gmail.com', false), false);
  assert.equal(isSoleAdminEmail('favourazubuike405@gmail.com', undefined), false);

  // Other emails and spoofing attempts must always be rejected
  assert.equal(isSoleAdminEmail('someoneelse@gmail.com', true), false);
  assert.equal(isSoleAdminEmail('favourazubuike405@gmail.com.evil.com', true), false);
  assert.equal(isSoleAdminEmail('notfavourazubuike405@gmail.com', true), false);
  assert.equal(isSoleAdminEmail('', true), false);
  assert.equal(isSoleAdminEmail(null, true), false);
});

test('normalizeRoleForSoleAdmin forces every non-owner email to learner', () => {
  assert.equal(normalizeRoleForSoleAdmin('admin', 'student@school.edu'), 'learner');
  assert.equal(normalizeRoleForSoleAdmin('trainer', 'staff@school.edu'), 'learner');
  assert.equal(normalizeRoleForSoleAdmin('owner', 'other@gmail.com'), 'learner');
  assert.equal(
    normalizeRoleForSoleAdmin('owner', 'FavourAzubuike405@gmail.com'),
    'owner'
  );
});

test('isSafeInternalRedirect allows only internal portal/admin paths and blocks open redirects', () => {
  assert.equal(isSafeInternalRedirect('/admin'), true);
  assert.equal(isSafeInternalRedirect('/admin/campaigns'), true);
  assert.equal(isSafeInternalRedirect('/platform'), true);
  assert.equal(isSafeInternalRedirect('/ceo/staff'), true);
  assert.equal(isSafeInternalRedirect('/learn/inbox'), true);

  assert.equal(isSafeInternalRedirect('https://evil.example/admin'), false);
  assert.equal(isSafeInternalRedirect('//evil.example/admin'), false);
  assert.equal(isSafeInternalRedirect('/\\evil.example'), false);
  assert.equal(isSafeInternalRedirect('javascript:alert(1)'), false);
  assert.equal(isSafeInternalRedirect(''), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, signSessionToken, verifyPassword, verifySessionToken } from './auth';

test('scrypt password hashing verifies matching password and rejects wrong password', () => {
  const hash = hashPassword('Vishwasity#Secure99');
  assert.equal(verifyPassword('Vishwasity#Secure99', hash), true);
  assert.equal(verifyPassword('WrongPassword', hash), false);
});

test('HMAC session token signs and verifies scope accurately', () => {
  const token = signSessionToken({ sub: 'user-1', email: 'test@vishwasity.edu', scope: 'admin' }, 60);
  const payload = verifySessionToken(token);
  assert.ok(payload);
  assert.equal(payload?.sub, 'user-1');
  assert.equal(payload?.scope, 'admin');

  const tampered = `${token.slice(0, -4)}xxxx`;
  assert.equal(verifySessionToken(tampered), null);
});

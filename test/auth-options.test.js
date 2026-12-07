import test from 'node:test';
import assert from 'node:assert/strict';
import {createBrowserAuthOptions} from '../src/auth-options.js';

test('browser auth config preserves sessions and uses the app-specific storage key',()=>{
  const options=createBrowserAuthOptions();
  assert.equal(options.autoRefreshToken,true);
  assert.equal(options.persistSession,true);
  assert.equal(options.detectSessionInUrl,true);
  assert.equal(options.storageKey,'bwm-media-auth-v1');
});

test('browser auth config does not opt into the deprecated custom lock path',()=>{
  const options=createBrowserAuthOptions();
  assert.equal(Object.hasOwn(options,'lock'),false);
  assert.equal(Object.hasOwn(options,'lockAcquireTimeout'),false);
});

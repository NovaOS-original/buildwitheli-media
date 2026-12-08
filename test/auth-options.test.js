import test from 'node:test';
import assert from 'node:assert/strict';
import {createBrowserAuthOptions} from '../src/auth-options.js';

test('browser auth config preserves sessions and uses the app-specific storage key',()=>{
  const options=createBrowserAuthOptions({useNavigatorLock:false});
  assert.equal(options.autoRefreshToken,true);
  assert.equal(options.persistSession,true);
  assert.equal(options.detectSessionInUrl,true);
  assert.equal(options.storageKey,'bwm-media-auth-v1');
});

test('browser auth config enables the SDK navigator lock when Web Locks are supported',()=>{
  const options=createBrowserAuthOptions({useNavigatorLock:true});
  assert.equal(typeof options.lock,'function');
  assert.equal(options.lockAcquireTimeout,-1);
});

test('browser auth config can fall back safely when Web Locks are unavailable',()=>{
  const options=createBrowserAuthOptions({useNavigatorLock:false});
  assert.equal(Object.hasOwn(options,'lock'),false);
  assert.equal(Object.hasOwn(options,'lockAcquireTimeout'),false);
});

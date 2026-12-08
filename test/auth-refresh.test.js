import test from 'node:test';
import assert from 'node:assert/strict';
import {createAuthFetch} from '../src/auth-fetch.js';

const refreshUrl='https://project.example.supabase.co/auth/v1/token?grant_type=refresh_token';
const passwordUrl='https://project.example.supabase.co/auth/v1/token?grant_type=password';

test('refresh 429 is converted to retryable 503 without exposing the original response body',async()=>{
  const fetcher=createAuthFetch(async()=>new Response(JSON.stringify({code:'over_request_rate_limit',message:'Request rate limit reached'}),{status:429,headers:{'content-type':'application/json','retry-after':'2'}}),{rateLimitCooldownMs:20,cooldownStorageKey:'bwm-test-refresh-429'});
  const response=await fetcher(refreshUrl);
  assert.equal(response.status,503);
  assert.equal(response.headers.get('retry-after'),'1');
  assert.match((await response.json()).message,/session is being retained/);
});

test('password sign-in 429 is not rewritten as a refresh failure',async()=>{
  const fetcher=createAuthFetch(async()=>new Response(JSON.stringify({code:'over_request_rate_limit'}),{status:429}),{cooldownStorageKey:'bwm-test-password-429'});
  const response=await fetcher(passwordUrl);
  assert.equal(response.status,429);
});

test('invalid refresh credentials remain fatal and are not rewritten',async()=>{
  const fetcher=createAuthFetch(async()=>new Response(JSON.stringify({code:'refresh_token_not_found'}),{status:400}),{cooldownStorageKey:'bwm-test-invalid-refresh'});
  const response=await fetcher(refreshUrl);
  assert.equal(response.status,400);
});

test('refresh timeout is converted to retryable 503',async()=>{
  const fetcher=createAuthFetch(async()=>new Response('timeout',{status:408}),{recoveryTimeoutMs:10,cooldownStorageKey:'bwm-test-timeout'});
  const response=await fetcher(refreshUrl);
  assert.equal(response.status,503);
});

test('concurrent refresh conflict is converted to retryable 503',async()=>{
  const fetcher=createAuthFetch(async()=>new Response(JSON.stringify({code:'conflict',message:'Too many concurrent token refresh requests'}),{status:409}),{recoveryTimeoutMs:10,cooldownStorageKey:'bwm-test-conflict'});
  const response=await fetcher(refreshUrl);
  assert.equal(response.status,503);
});

test('unrelated refresh conflict is not rewritten',async()=>{
  const fetcher=createAuthFetch(async()=>new Response(JSON.stringify({code:'other_conflict'}),{status:409}),{cooldownStorageKey:'bwm-test-other-conflict'});
  const response=await fetcher(refreshUrl);
  assert.equal(response.status,409);
});

test('a 429 suppresses further network refresh attempts during the shared cooldown',async()=>{
  let calls=0;
  const states=[];
  const key='bwm-test-shared-cooldown';
  const first=createAuthFetch(async()=>{calls++;return new Response('{}',{status:429});},{rateLimitCooldownMs:40,cooldownStorageKey:key,onRecoveryState:state=>states.push(state)});
  const second=createAuthFetch(async()=>{calls++;return new Response('{}',{status:200});},{rateLimitCooldownMs:40,cooldownStorageKey:key,onRecoveryState:state=>states.push(state)});

  assert.equal((await first(refreshUrl)).status,503);
  assert.equal(calls,1);
  assert.equal((await second(refreshUrl)).status,503);
  assert.equal(calls,1);
  assert.deepEqual(states,['recovering','recovering']);
});

test('the shared cooldown expires and a later refresh can reach Supabase',async()=>{
  let calls=0;
  const key='bwm-test-cooldown-expiry';
  const first=createAuthFetch(async()=>{calls++;return new Response('{}',{status:429});},{rateLimitCooldownMs:15,cooldownStorageKey:key});
  const second=createAuthFetch(async()=>{calls++;return new Response('{}',{status:200});},{rateLimitCooldownMs:15,cooldownStorageKey:key});

  assert.equal((await first(refreshUrl)).status,503);
  assert.equal((await second(refreshUrl)).status,503);
  assert.equal(calls,1);
  await new Promise(resolve=>setTimeout(resolve,25));
  assert.equal((await second(refreshUrl)).status,200);
  assert.equal(calls,2);
});

test('recovery warning clears after a successful refresh',async()=>{
  const states=[];
  let calls=0;
  const fetcher=createAuthFetch(
    async()=>new Response('{}',{status:calls++===0?408:200}),
    {recoveryTimeoutMs:20,cooldownStorageKey:'bwm-test-success-clear',onRecoveryState:state=>states.push(state)}
  );
  assert.equal((await fetcher(refreshUrl)).status,503);
  assert.equal((await fetcher(refreshUrl)).status,200);
  assert.deepEqual(states,['recovering','recovered']);
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.deepEqual(states,['recovering','recovered']);
});

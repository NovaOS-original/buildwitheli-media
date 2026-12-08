import test from 'node:test';
import assert from 'node:assert/strict';
import {createAuthFetch} from '../src/auth-fetch.js';

const refreshUrl='https://project.example.supabase.co/auth/v1/token?grant_type=refresh_token';
const passwordUrl='https://project.example.supabase.co/auth/v1/token?grant_type=password';

test('refresh 429 is converted to retryable 503 without exposing the original response body',async()=>{
  const fetcher=createAuthFetch(async()=>new Response(JSON.stringify({code:'over_request_rate_limit',message:'Request rate limit reached'}),{status:429,headers:{'content-type':'application/json','retry-after':'2'}}));
  const response=await fetcher(refreshUrl);
  assert.equal(response.status,503);
  assert.equal(response.headers.get('retry-after'),'2');
  assert.match((await response.json()).message,/session is being retained/);
});

test('password sign-in 429 is not rewritten as a refresh failure',async()=>{
  const fetcher=createAuthFetch(async()=>new Response(JSON.stringify({code:'over_request_rate_limit'}),{status:429}));
  const response=await fetcher(passwordUrl);
  assert.equal(response.status,429);
});

test('invalid refresh credentials remain fatal and are not rewritten',async()=>{
  const fetcher=createAuthFetch(async()=>new Response(JSON.stringify({code:'refresh_token_not_found'}),{status:400}));
  const response=await fetcher(refreshUrl);
  assert.equal(response.status,400);
});

test('refresh timeout is converted to retryable 503',async()=>{
  const fetcher=createAuthFetch(async()=>new Response('timeout',{status:408}));
  const response=await fetcher(refreshUrl);
  assert.equal(response.status,503);
});

test('concurrent refresh conflict is converted to retryable 503',async()=>{
  const fetcher=createAuthFetch(async()=>new Response(JSON.stringify({code:'conflict',message:'Too many concurrent token refresh requests'}),{status:409}));
  const response=await fetcher(refreshUrl);
  assert.equal(response.status,503);
});

test('unrelated refresh conflict is not rewritten',async()=>{
  const fetcher=createAuthFetch(async()=>new Response(JSON.stringify({code:'other_conflict'}),{status:409}));
  const response=await fetcher(refreshUrl);
  assert.equal(response.status,409);
});

test('stale refresh warning clears after a quiet recovery window',async()=>{
  const states=[];
  const fetcher=createAuthFetch(
    async()=>new Response(JSON.stringify({code:'over_request_rate_limit'}),{status:429}),
    {recoveryTimeoutMs:10,onRecoveryState:state=>states.push(state)}
  );
  const response=await fetcher(refreshUrl);
  assert.equal(response.status,503);
  assert.deepEqual(states,['recovering']);
  await new Promise(resolve=>setTimeout(resolve,25));
  assert.deepEqual(states,['recovering','idle']);
});

test('successful refresh clears the recovery warning and cancels its timeout',async()=>{
  const states=[];
  let calls=0;
  const fetcher=createAuthFetch(
    async()=>new Response('{}',{status:calls++===0?429:200}),
    {recoveryTimeoutMs:20,onRecoveryState:state=>states.push(state)}
  );
  assert.equal((await fetcher(refreshUrl)).status,503);
  assert.equal((await fetcher(refreshUrl)).status,200);
  assert.deepEqual(states,['recovering','recovered']);
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.deepEqual(states,['recovering','recovered']);
});

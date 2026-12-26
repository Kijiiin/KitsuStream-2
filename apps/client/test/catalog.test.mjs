import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createService,HOME} from '../../windows/local.cjs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../out/main/',import.meta.url));
const c={movie:'https://example.test/film/{tmdbId}?lang=it',tv:'https://example.test/tv/{tmdbId}/{season}/{episode}'};
test('offline links, range checks and setup state',async()=>{
  const send=createService(root,c,()=>{throw Error('Network disabled')});
  for(const [params,want] of [
    ['kind=movie&tmdbId=15&startAt=74','https://example.test/film/15?lang=it&startAt=74'],
    ['kind=tv&tmdbId=10&season=2&episode=3','https://example.test/tv/10/2/3']]){
    assert.equal((await (await send(HOME+'api/watch-url?'+params)).json()).url,want);
  }
  for(const params of ['kind=tv&tmdbId=1','kind=movie&tmdbId=-1','kind=tv&tmdbId=7&season=0&episode=1','kind=movie&tmdbId=1&startAt=0'])
    assert.equal((await send(HOME+'api/watch-url?'+params)).status,400);
  assert.equal((await (await send(HOME+'api/ready')).json()).ready,false);
  assert.equal((await send(HOME+'api/tmdb/movie/1')).status,401);
});
test('origins, language, authentication and route confinement',async()=>{
  const calls=[];
  const request=createService(root,{...c,token:'example-token'},(url,opts)=>{
    calls.push({url,opts});return Response.json({id:42});
  });
  for (const route of ['api/tmdb/account','data/anime/api/export','api/tmdb/https://example.org','api/tmdb/%2f..%2fother'])
    assert.equal((await request(HOME+route)).status,400);
  assert.equal((await request('kitsu://catalog.example/api/tmdb/movie/1')).status,400);
  assert.equal(calls.length,0);
  for (const route of ['api/tmdb/tv/42/season/1','api/tmdb/search/multi?query=it','api/tmdb/discover/movie?page=2','data/anime/api/archive?query=a','api/tmdb/movie/42/credits'])
    assert.equal((await request(HOME+route)).status,200);
  assert.equal(calls[0].url.href,'https://api.themoviedb.org/3/tv/42/season/1?language=it-IT');
  assert.equal(calls[0].opts.headers.Authorization,'Bearer example-token');
  assert.equal(calls[3].url.hostname,'animeunity.cv');
  assert.equal(calls[3].opts.headers.Authorization,undefined);
  assert.ok(calls.every(({opts})=>opts.redirect==='error'));
});
test('packaged UI for both catalogs handles deep links without a network',async()=>{
  for (const site of ['main','mobile']){
    const send=createService(fileURLToPath(new URL('../out/'+site+'/',import.meta.url)),c);
    const html=await (await send(HOME+'film/603')).text();
    const script=html.match(/src="(\/assets\/[^"]+\.js)"/)[1];
    const js=await (await send(HOME+script.slice(1))).text();
    assert.ok(js.length>100000);
    assert.equal(/vercel\.app|TMDB_READ_TOKEN|TMDB_API_KEY/i.test(js),false);
    assert.equal((await send(HOME+'providers.json')).headers.get('content-type'),'text/html');
  }
});

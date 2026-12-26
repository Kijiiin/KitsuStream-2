import {build, normalizePath} from 'vite';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync} from 'node:fs';
import {parseEnv} from 'node:util';
const root = dirname(fileURLToPath(import.meta.url));
const file = resolve(root, process.env.KITSU_CONFIG || '.env.local');
const env = {...(existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {}), ...process.env};
const fields = ['API_KEY','AUTH_DOMAIN','PROJECT_ID','STORAGE_BUCKET','MESSAGING_SENDER_ID','APP_ID'];
const firebase = Object.fromEntries(fields.map(s => 'NEXT_PUBLIC_FIREBASE_'+s).map(k=>[k,env[k]||'']));
const providers = {
  movie:env.VIDEO_MOVIE_URL_TEMPLATE || '',
  tv:env.VIDEO_TV_URL_TEMPLATE || ''
};
for (const [kind,template] of Object.entries(providers)) {
  if (!template && process.argv.includes('--check-ui')) continue;
  const u = new URL(template);
  if(u.protocol!=='https:' || u.username || u.password || /(^|\.)vercel\.app$/i.test(u.hostname)
    || !(kind==='movie'?['tmdbId']:['tmdbId','season','episode']).every(k=>template.includes('{'+k+'}')))
    throw new Error('Configurazione video non valida per '+kind);
}
if (!process.argv.includes('--check-ui') && !(firebase.NEXT_PUBLIC_FIREBASE_API_KEY && firebase.NEXT_PUBLIC_FIREBASE_APP_ID && firebase.NEXT_PUBLIC_FIREBASE_PROJECT_ID))
  throw new Error('Configurazione Firebase incompleta');
if (process.argv.includes('--embed-tmdb') || process.argv.includes('--personal')) {
  providers.token = (env.TMDB_API_KEY || env.TMDB_READ_TOKEN || '').trim();
  if (!/^[a-zA-Z0-9._-]{20,1500}$/.test(providers.token)) {
    throw Error('Per questa build configura TMDB_API_KEY o TMDB_READ_TOKEN nel file locale.');
  }
  console.warn('TMDB integrato. Chi scarica gli APK o l’installer può estrarre la credenziale.');
}
const src = p => normalizePath(resolve(root,'src',p));
for (const site of ['main','mobile']) {
  const base = normalizePath(resolve(root,'../../sites',site));
  const folder = resolve(root,'out',site);
  // Only compile the installed apps. The Next projects are read-only inputs.
  await build({
    root, configFile:false, envFile:false, publicDir:base+'/public',
    define: Object.fromEntries(Object.entries(firebase).map(([k,v])=>['process.env.'+k,JSON.stringify(v)])),
    resolve: {
      dedupe: ['react','react-dom','firebase'],
      alias: [
        {find:/^(\.\/|\.\.\/|@\/components\/)TmdbNotice$/,replacement:src('notice.jsx')},
        {find:'@',replacement:base},
        {find:'next/navigation',replacement:src('navigation.jsx')},
        {find:'next/link',replacement:src('navigation.jsx')},
        {find:'next/image',replacement:src('image.jsx')},
        {find:'next/font/google',replacement:src('fonts.js')},
        {find:'next/server',replacement:src('response.js')},
      ]
    },
    esbuild:{jsx:'automatic'},
    plugins:[{
      name:'installed-app',
      enforce:'pre',
      transform(code,id){
        if (id===base+'/lib/tmdb.ts'){
          // Keep the original data models, queries, ordering and translations.
          // Only the transport and Next's server cache are replaced.
          const start=code.indexOf('export async function tmdb<T>');
          const end=code.indexOf('async function tmdbOrNull');
          if(start<0 || end<=start) this.error('Controllare il client TMDB aggiornato');
          return code.slice(0,start)+'import { localTmdb } from "' + src('data.js') +
            '"; export const tmdb = localTmdb(TmdbError);\n'+code.slice(end);
        }
        if (id===base+'/app/layout.tsx'){
          // The document itself is index.html. Keep the two original layouts.
          const body=code.match(/<body>([\s\S]+?)<\/body>/);
          if(!body) this.error('Controllare il layout aggiornato');
          return code.slice(0,code.indexOf('export default function RootLayout')) +
            'export default function Layout({children}) { return <>'+body[1]+'</>; }';
        }
      },
      transformIndexHtml(html){return site==='mobile'?html.replace('#15122e','#14111d'):html}
    }],
    build:{outDir:resolve(folder,'ui'),target:'chrome90',chunkSizeWarningLimit:1700,
      modulePreload:false,assetsInlineLimit:0, minify:'esbuild',
      rollupOptions:{ onwarn(warn,log) {
        if(warn.code!=='MODULE_LEVEL_DIRECTIVE')log(warn);
      }}}
  });
  const licenses=resolve(folder,'licenses');
  mkdirSync(licenses,{recursive:true});
  for(const font of ['@fontsource-variable/inter','@fontsource/sora','@fontsource/instrument-serif']){
    copyFileSync(resolve(root,'node_modules',font,'LICENSE'),resolve(licenses,font.split('/')[1]+'.txt'));
  }
  writeFileSync(resolve(folder,'providers.json'), JSON.stringify(providers));
}

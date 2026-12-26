package app.kitsustream.mobile;

import android.app.Application;
import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import androidx.webkit.WebViewAssetLoader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Pattern;
import org.json.JSONObject;

/** Single transport for the bundled catalog, next episode and offline library. */
public final class LocalCatalog extends Application {
    static final String HOME = "https://" + WebViewAssetLoader.DEFAULT_DOMAIN;
    private static final Pattern TMDB = Pattern.compile("/(?:trending/(?:movie|tv|all)/week|(?:movie|tv)/(?:popular|top_rated|now_playing|on_the_air|\\d+)|tv/\\d+/season/\\d+|movie/\\d+/credits|discover/(?:movie|tv)|search/(?:multi|movie|tv|person)|collection/\\d+|person/(?:popular|\\d+))");
    private static final Pattern ANIME = Pattern.compile("/(?:api/(?:home/latest-episodes|archive|anime/[1-9]\\d{0,8}/episodes)|anime/[1-9]\\d{0,8}-[a-zA-Z0-9-]{1,400})");
    private static LocalCatalog instance;
    private WebViewAssetLoader loader;
    private JSONObject config;
    private volatile String token;

    @Override public void onCreate() {
        super.onCreate();
        instance=this;
        try (InputStream input=getAssets().open("providers.json")) {
            config=new JSONObject(EpisodeService.read(input,32768));
        } catch(Exception e) { throw new IllegalStateException("Compila prima il catalogo locale",e); }
        token=getSharedPreferences("catalog",MODE_PRIVATE).getString("tmdb",config.optString("token",""));
        loader=new WebViewAssetLoader.Builder().addPathHandler("/",this::asset).build();
    }

    static void setToken(String value) {
        if(!value.matches("[a-zA-Z0-9._-]{20,1500}"))throw new IllegalArgumentException();
        instance.getSharedPreferences("catalog",MODE_PRIVATE).edit().putString("tmdb",value).apply();
        instance.token=value;
    }

    static boolean isLocal(Uri u) {
        return "https".equals(u.getScheme()) && WebViewAssetLoader.DEFAULT_DOMAIN.equals(u.getEncodedAuthority());
    }

    static WebResourceResponse intercept(WebResourceRequest request) {
        Uri u=request.getUrl();
        if(!isLocal(u))return null;
        if(!"GET".equals(request.getMethod()))return fail(405);
        String p=u.getEncodedPath();
        if(p==null)return fail(400);
        if(p.startsWith("/api/")||p.startsWith("/data/")){
            if(request.isForMainFrame())return fail(403);
            try {
                String body=instance.data(u);
                return text(200,p.startsWith("/data/")?"text/plain":"application/json",body);
            } catch(Status e){return fail(e.status);}
              catch(Exception e){return fail(502);}
        }
        WebResourceResponse response=instance.loader.shouldInterceptRequest(u);
        return response!=null?response:fail(404);
    }

    private WebResourceResponse asset(String path) {
        if(path.startsWith("api/")||path.startsWith("data/"))return fail(404);
        String file=path.matches("(?:assets/)?[a-zA-Z0-9_-]+\\.(?:css|js|woff2?|png|ico)")?path:"index.html";
        String mime;
        switch(file.substring(file.lastIndexOf('.')+1)){
            case "css": mime="text/css";break;
            case "js": mime="text/javascript";break;
            case "woff":mime="font/woff";break;
            case "woff2":mime="font/woff2";break;
            case "png":mime="image/png";break;
            case "ico":mime="image/x-icon";break;
            default:mime="text/html";
        }
        try {
            Map<String,String> headers=headers();
            if(file.equals("index.html"))headers.put("Content-Security-Policy",
                "script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; frame-src https:; form-action 'self'");
            return new WebResourceResponse(mime,mime.startsWith("text/")?"UTF-8":null,200,"OK",
              headers,getAssets().open("ui/"+file,AssetManager.ACCESS_STREAMING));
        } catch(IOException e){return fail(404);}
    }

    private static Map<String,String> headers(){
        Map<String,String> headers=new HashMap<>();
        headers.put("Cache-Control","no-store");
        headers.put("X-Content-Type-Options","nosniff");
        headers.put("Cross-Origin-Resource-Policy","same-origin");
        return headers;
    }
    private static WebResourceResponse text(int status,String type,String body){
        return new WebResourceResponse(type,"UTF-8",status,status==200?"OK":"Unavailable",headers(),
            new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8)));
    }
    private static WebResourceResponse fail(int status){
        return text(status,"application/json","{\"error\":\"Richiesta non disponibile.\"}");
    }
    private static final class Status extends IOException {
        final int status;
        Status(int code){status=code;}
    }
    private static String positive(Uri u,String key) throws Status {
        String value=u.getQueryParameter(key);
        if(value==null||!value.matches("[1-9][0-9]{0,15}")||Long.parseLong(value)>9007199254740991L)throw new Status(400);
        return value;
    }
    static String watch(Uri u,JSONObject providers) throws Exception {
        String kind=u.getQueryParameter("kind");
        if(!"movie".equals(kind)&&!"tv".equals(kind))throw new Status(400);
        String result=providers.getString(kind).replace("{tmdbId}",positive(u,"tmdbId"));
        if(kind.equals("tv")){
            result=result.replace("{season}",positive(u,"season")).replace("{episode}",positive(u,"episode"));
        } else if(u.getQueryParameter("startAt")!=null){
            Uri current=Uri.parse(result);
            Uri.Builder builder=current.buildUpon().clearQuery();
            for(String name:current.getQueryParameterNames())if(!name.equals("startAt"))
                for(String value:current.getQueryParameters(name))builder.appendQueryParameter(name,value);
            result=builder.appendQueryParameter("startAt",positive(u,"startAt")).build().toString();
        }
        if(!PlaybackData.https(result))throw new Status(400);
        return result;
    }

    static JSONObject fetch(String address) throws Exception {
        return new JSONObject(instance.data(Uri.parse(address)));
    }

    private String data(Uri u) throws Exception {
        if(!isLocal(u)||u.toString().length()>8192)throw new Status(400);
        String p=u.getEncodedPath();
        if("/api/ready".equals(p))return new JSONObject().put("ready",!token.isEmpty()).toString();
        if("/api/watch-url".equals(p))return new JSONObject().put("url",watch(u,config)).toString();
        boolean tmdb=p.startsWith("/api/tmdb/");
        if(!tmdb&&!p.startsWith("/data/anime/"))throw new Status(404);
        String route=p.substring(tmdb?9:11);
        if(!(tmdb?TMDB:ANIME).matcher(route).matches())throw new Status(400);
        Uri.Builder remote=Uri.parse((tmdb?"https://api.themoviedb.org/3":"https://animeunity.cv")+route).buildUpon();
        for(String name:u.getQueryParameterNames()){
            if(tmdb&&("language".equals(name)||"api_key".equals(name)))continue;
            for(String v:u.getQueryParameters(name))remote.appendQueryParameter(name,v);
        }
        String credential=token;
        boolean key=credential.matches("[a-fA-F0-9]{32}");
        if(tmdb){
            if(credential.isEmpty())throw new Status(401);
            remote.appendQueryParameter("language","it-IT");
            if(key)remote.appendQueryParameter("api_key",credential);
        }
        HttpURLConnection conn=(HttpURLConnection)new URL(remote.build().toString()).openConnection();
        conn.setConnectTimeout(6000);
        conn.setReadTimeout(10000);
        conn.setInstanceFollowRedirects(false);
        if(tmdb&&!key)conn.setRequestProperty("Authorization","Bearer "+credential);
        try {
            int status=conn.getResponseCode();
            if(status!=200)throw new Status(status>=400 && status<=599?status:502);
            try(InputStream input=conn.getInputStream()){return EpisodeService.read(input,8*1024*1024);}
        } finally {conn.disconnect();}
    }
}

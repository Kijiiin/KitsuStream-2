package app.kitsustream.mobile;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import org.json.JSONObject;

/**
 * An upgrade changes the WebView storage origin. Use two empty in-memory
 * documents, with network access disabled, to copy local history once.
 * Never read authentication data or overwrite values on the new origin.
 */
final class LocalHistory {
    private static final String READ="(()=>{const o={};for(const k of Object.keys(localStorage))"
        +"if(/^(kitsu\\.(mobile|tv)\\.anime\\.|kitsu\\.anime\\.positions\\.|kitsustream_(recent_details|last_backup|backup_history)|(?:anime_)?series_progress_)/.test(k))"
        +"o[k]=localStorage.getItem(k);return o})()";
    private static final String EMPTY="<html><head><meta http-equiv='Content-Security-Policy' content=\"default-src 'none'\"></head></html>";
    private static final String FLAG="history-v1";
    private final Activity activity;
    private final WebView reader;
    private final SharedPreferences prefs;
    private final Runnable ready;
    private boolean done;

    static void start(Activity activity,Runnable ready){
        SharedPreferences prefs=activity.getSharedPreferences("catalog",Context.MODE_PRIVATE);
        if(prefs.getBoolean(FLAG,false)){ready.run();return;}
        try{
            PackageInfo info=activity.getPackageManager().getPackageInfo(activity.getPackageName(),0);
            if(info.firstInstallTime==info.lastUpdateTime){
                prefs.edit().putBoolean(FLAG,true).apply();
                ready.run();
                return;
            }
            new LocalHistory(activity,prefs,ready).read();
        }catch(Exception unavailable){ready.run();}
    }
    private LocalHistory(Activity activity,SharedPreferences prefs,Runnable ready){
        this.activity=activity;
        this.prefs=prefs;
        this.ready=ready;
        reader=new WebView(activity);
        reader.getSettings().setBlockNetworkLoads(true);
        reader.getSettings().setAllowFileAccess(false);
        reader.getSettings().setAllowContentAccess(false);
        reader.getSettings().setDomStorageEnabled(true);
        reader.getSettings().setJavaScriptEnabled(true);
    }
    private void read(){
        // These are storage identifiers only. No page is requested from either host.
        String oldOrigin=activity.getPackageName().endsWith(".tv")?
            "https://kitsu-stream-2.vercel.app":"https://kitsustream-mobile.vercel.app";
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(()->finish(false),2500);
        document(oldOrigin,READ,value->{
            if(value==null||!value.startsWith("{")){finish(false);return;}
            if(value.equals("{}")){finish(true);return;}
            String write="(()=>{for(const [k,v] of Object.entries(JSON.parse("+JSONObject.quote(value)+")))"
                +"if(localStorage.getItem(k)===null)localStorage.setItem(k,v);return true})()";
            document(LocalCatalog.HOME,write,ok->finish("true".equals(ok)));
        });
    }
    private void document(String origin,String script,android.webkit.ValueCallback<String> result){
        reader.setWebViewClient(new WebViewClient(){
            @Override public void onPageFinished(WebView view,String url){
                if(!done && (origin.equals(url)||(origin+"/").equals(url)))
                    reader.evaluateJavascript(script,value->{if(!done)result.onReceiveValue(value);});
            }
        });
        reader.loadDataWithBaseURL(origin+"/",EMPTY,"text/html","UTF-8",null);
    }
    private void finish(boolean success){
        if(done)return;
        done=true;
        if(success)prefs.edit().putBoolean(FLAG,true).apply();
        reader.destroy();
        if(!activity.isFinishing()&&!activity.isDestroyed())ready.run();
    }
}

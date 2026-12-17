package app.kitsustream.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.AtomicFile;
import org.json.*;
import java.io.*;
import java.net.*;
import java.util.Locale;

final class OfflineCatalog {
    final Context context;
    final SharedPreferences store;
    OfflineCatalog(Context c){context=c.getApplicationContext();store=context.getSharedPreferences("offline-catalog-v1",0);}
    static String kind(DownloadsActivity.Entry e){return e.identity.startsWith("movie/")?"movie":e.episode>0?"tv":"movie";}
    static String alias(DownloadsActivity.Entry e){return kind(e)+":"+e.series.trim().toLowerCase(Locale.ROOT);}
    String key(DownloadsActivity.Entry e){
        String[] parts=e.identity.split("/");
        if(parts.length>=2 && parts[1].matches("[1-9][0-9]*"))return parts[0]+"/"+parts[1];
        return store.getString("alias:"+alias(e),alias(e));
    }
    JSONObject cached(String key){try{return new JSONObject(store.getString("meta:"+key,"{}"));}catch(JSONException bad){return new JSONObject();}}
    java.io.File poster(String key){return new File(context.getFilesDir(),"poster-"+key.replace('/','-')+".jpg");}
    static boolean known(String key){return key.matches("(movie|tv)/[1-9][0-9]*");}
    JSONArray search(DownloadsActivity.Entry e)throws Exception{
        return EpisodeService.fetch(EpisodeService.HOME+"/api/tmdb/search/"+kind(e)+"?query="+Uri.encode(e.series)).getJSONArray("results");
    }
    void associate(DownloadsActivity.Entry entry,int id){store.edit().putString("alias:"+alias(entry),kind(entry)+"/"+id).apply();}
    private JSONObject lookup(String key)throws Exception{
        JSONObject data=cached(key);
        if(data.length()==0 || System.currentTimeMillis()-store.getLong("date:"+key,0)>86400000L){
            data=EpisodeService.fetch(EpisodeService.HOME+"/api/tmdb/"+key);
            store.edit().putString("meta:"+key,data.toString()).putLong("date:"+key,System.currentTimeMillis()).apply();
        }
        return data;
    }
    boolean prepare(String key,int season){
        synchronized(OfflineCatalog.class){return load(key,season);}
    }
    private boolean load(String key,int season){
        if(!known(key))return false;
        JSONObject before=cached(key);
        boolean hadPoster=poster(key).isFile(),hadEpisodes=store.contains("episodes:"+key+"/"+season);
        try{
            JSONObject data=lookup(key);
            String path=data.optString("poster_path");
            if(path.matches("/[A-Za-z0-9_.-]+") && (!hadPoster || !path.equals(store.getString("image:"+key,"")))){
                URLConnection connection=new URL("https://image.tmdb.org/t/p/w342"+path).openConnection();
                connection.setConnectTimeout(5000);connection.setReadTimeout(6000);
                AtomicFile out=new AtomicFile(poster(key));FileOutputStream stream=null;
                try(InputStream input=connection.getInputStream()){
                    stream=out.startWrite();byte[] buffer=new byte[8192];int count,total=0;
                    while((count=input.read(buffer))!=-1){total+=count;if(total>2097152)throw new IOException();stream.write(buffer,0,count);}
                    if(total==0)throw new IOException();
                    out.finishWrite(stream);stream=null;
                    store.edit().putString("image:"+key,path).apply();
                }finally{if(stream!=null)out.failWrite(stream);}
            }
            if(season>=0 && (!hadEpisodes || System.currentTimeMillis()-store.getLong("seasonDate:"+key+"/"+season,0)>86400000L)){
                String seasonKey=key+"/"+season;
                JSONArray list=EpisodeService.fetch(EpisodeService.HOME+"/api/tmdb/"+key+"/season/"+season).getJSONArray("episodes");
                JSONObject names=new JSONObject();
                for(int i=0;i<list.length();i++){JSONObject ep=list.getJSONObject(i);names.put(ep.getString("episode_number"),ep.optString("name"));}
                store.edit().putString("episodes:"+seasonKey,names.toString()).putLong("seasonDate:"+seasonKey,System.currentTimeMillis()).apply();
            }
        }catch(Exception unavailable){/* Keep any previously saved detail and the playable local file. */}
        return !before.toString().equals(cached(key).toString()) || hadPoster!=poster(key).isFile() || hadEpisodes!=store.contains("episodes:"+key+"/"+season);
    }
    String episodeName(String key,int season,int episode){
        try{return new JSONObject(store.getString("episodes:"+key+"/"+season,"{}")).optString(String.valueOf(episode));}
        catch(JSONException bad){return "";}
    }
}

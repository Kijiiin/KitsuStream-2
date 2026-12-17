package app.kitsustream.mobile;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import org.json.*;
import java.util.ArrayList;
import java.util.Iterator;

/** Private checkpoint for one explicitly paused download. */
final class PausedDownload {
    private static final String STORE="paused-transfer";
    static boolean save(Context c,Intent job){
        try{
            JSONObject data=new JSONObject();
            for(String name:new String[]{"token","playlist","agent","key","title","format"})data.put(name,job.getStringExtra(name));
            data.put("height",job.getIntExtra("height",0));
            if(job.getData()!=null)data.put("destination",job.getData().toString());
            JSONObject headers=new JSONObject();
            Bundle bundle=job.getBundleExtra("headers");
            if(bundle!=null)for(String key:bundle.keySet())headers.put(key,bundle.getString(key));
            data.put("headers",headers);
            for(String name:new String[]{"audio","subtitles"})data.put(name,new JSONArray(job.getStringArrayListExtra(name)));
            return c.getSharedPreferences(STORE,0).edit().putString("job",data.toString()).commit();
        }catch(JSONException | RuntimeException e){return false;}
    }
    static Intent read(Context c){
        try{
            String saved=c.getSharedPreferences(STORE,0).getString("job",null);
            if(saved==null)return null;
            JSONObject data=new JSONObject(saved);Intent job=new Intent(c,DownloadService.class);
            for(String name:new String[]{"token","playlist","agent","key","title","format"})if(data.has(name))job.putExtra(name,data.getString(name));
            job.putExtra("height",data.optInt("height"));
            java.util.UUID.fromString(job.getStringExtra("token"));
            if(data.has("destination"))job.setData(Uri.parse(data.getString("destination")));
            Bundle bundle=new Bundle();JSONObject headers=data.getJSONObject("headers");
            for(Iterator<String> it=headers.keys();it.hasNext();){String key=it.next();bundle.putString(key,headers.getString(key));}
            job.putExtra("headers",bundle);
            for(String name:new String[]{"audio","subtitles"}){
                ArrayList<String> list=new ArrayList<>();JSONArray a=data.getJSONArray(name);
                for(int i=0;i<a.length();i++)list.add(a.getString(i));
                job.putStringArrayListExtra(name,list);
            }
            return job;
        }catch(JSONException | RuntimeException e){return null;}
    }
    static void clear(Context c){c.getSharedPreferences(STORE,0).edit().remove("job").commit();}
}

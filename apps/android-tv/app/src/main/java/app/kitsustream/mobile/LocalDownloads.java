package app.kitsustream.mobile;

import android.content.ContentResolver;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.*;
import java.util.regex.*;

final class LocalDownloads {
    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("offline-files-v1",0); }

    static void initialize(Context c) {
        SharedPreferences p=prefs(c);
        if (!p.contains("legacyUntil")) p.edit().putLong("legacyUntil",System.currentTimeMillis()).commit();
    }

    static String key(JSONObject data) {
        int id=data.optInt("tmdbId");
        String kind=data.optString("kind");
        if(id<=0) return null;
        if("movie".equals(kind))return "movie/"+id;
        int s=data.optInt("season",-1), e=data.optInt("episode");
        if("tv".equals(kind) && s>=0 && e>0)return "tv/"+id+"/"+s+"/"+e;
        return null;
    }

    static synchronized void record(Context c,String key,Uri uri) {
        if(key==null || uri==null)return;
        prefs(c).edit().putString("uri:"+uri,key).commit();
    }

    static boolean available(ContentResolver cr, Uri uri) {
        try(ParcelFileDescriptor file=cr.openFileDescriptor(uri,"r")){
            return file!=null && file.getStatSize()!=0;
        }catch(Exception unavailable){return false;}
    }

    private static Map<Uri,String> files(Context c,JSONObject request) throws Exception {
        String kind=request.getString("kind");
        int id=request.getInt("tmdbId");
        String title=request.getString("title");
        if(id<=0 || (!"movie".equals(kind) && !"tv".equals(kind)) || title.length()>512)throw new IllegalArgumentException();
        boolean movie="movie".equals(kind);
        String prefix=kind+"/"+id;
        Map<Uri,String> found=new LinkedHashMap<>();
        ContentResolver cr=c.getContentResolver();
        Map<String,?> stored=prefs(c).getAll();
        for(Map.Entry<String,?> entry:stored.entrySet()){
            if(!entry.getKey().startsWith("uri:") || !(entry.getValue() instanceof String))continue;
            String value=(String)entry.getValue();
            if((movie ? value.equals(prefix) : value.startsWith(prefix+"/")) &&
                    available(cr,Uri.parse(entry.getKey().substring(4))))found.put(Uri.parse(entry.getKey().substring(4)),value);
        }

        // Older builds stored no title ID. Match their original filename only in accessible download folders.
        long until=prefs(c).getLong("legacyUntil",0);
        String base=title.replaceAll("[^\\p{L}\\p{N} ._-]","_").trim();
        if(movie && base.length()>120)base=base.substring(0,120);
        Pattern filename=Pattern.compile("^"+Pattern.quote(base)+(movie?"":" S(\\d+)E(\\d+)")+"(?: \\(\\d+\\))?\\.(?:mp4|mkv)$",Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE);
        if(!base.isEmpty()){
            if(Build.VERSION.SDK_INT>=29){
                Uri downloads=MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                try(Cursor cur=cr.query(downloads,new String[]{"_id","_display_name","date_added","_size"},
                        "is_pending=0 AND date_added<=? AND _display_name LIKE ?", new String[]{String.valueOf(until/1000),base+"%"},null)){
                    while(cur!=null && cur.moveToNext()){
                        Uri uri=android.content.ContentUris.withAppendedId(downloads,cur.getLong(0));
                        if(!stored.containsKey("uri:"+uri) && cur.getLong(3)>0 && available(cr,uri))
                            match(filename,cur.getString(1),movie,prefix,found,uri);
                    }
                }catch(RuntimeException ignored){}
            }
            for(UriPermission grant:cr.getPersistedUriPermissions()){
                Uri tree=grant.getUri();
                if(!grant.isReadPermission() || !DocumentsContract.isTreeUri(tree))continue;
                Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree));
                try(Cursor cur=cr.query(children,new String[]{"document_id","_display_name","last_modified","_size"},null,null,null)){
                    while(cur!=null && cur.moveToNext()){
                        if(cur.getLong(2)<=0 || cur.getLong(2)>until || cur.getLong(3)<=0)continue;
                        Uri uri=DocumentsContract.buildDocumentUriUsingTree(tree,cur.getString(0));
                        if(!stored.containsKey("uri:"+uri))match(filename,cur.getString(1),movie,prefix,found,uri);
                    }
                }catch(RuntimeException ignored){}
            }
        }
        SharedPreferences.Editor discovered = prefs(c).edit();
        found.forEach((uri, identity) -> {
            if (!stored.containsKey("uri:" + uri)) discovered.putString("uri:" + uri, identity);
        });
        discovered.apply();
        return found;
    }

    static List<Uri> playable(Context c,JSONObject request) throws Exception {
        String wanted=key(request);
        if(wanted==null)throw new IllegalArgumentException();
        List<Uri> copies=new ArrayList<>();
        files(c,request).forEach((uri,value)->{
            if(value.equals(wanted) && available(c.getContentResolver(),uri))copies.add(uri);
        });
        copies.sort(Comparator.comparing(Uri::toString));
        return copies;
    }

    static JSONObject status(Context c,JSONObject request) throws Exception {
        String prefix=request.getString("kind")+"/"+request.getInt("tmdbId");
        boolean movie="movie".equals(request.getString("kind"));
        Set<String> found=new HashSet<>(files(c,request).values());
        JSONArray episodes=new JSONArray();
        if(!movie)for(String value:found){
            String[] fields=value.split("/");
            if(fields.length==4)episodes.put(new JSONObject().put("season",Integer.parseInt(fields[2])).put("episode",Integer.parseInt(fields[3])));
        }
        return new JSONObject().put("movie",movie && found.contains(prefix)).put("episodes",episodes);
    }
    private static void match(Pattern filename,String name,boolean movie,String prefix,Map<Uri,String> found,Uri uri){
        if(name==null)return;
        Matcher m=filename.matcher(name);
        if(!m.matches())return;
        if(movie)found.put(uri,prefix);
        else try{
            int season=Integer.parseInt(m.group(1)),episode=Integer.parseInt(m.group(2));
            if(episode>0)found.put(uri,prefix+"/"+season+"/"+episode);
        }catch(NumberFormatException ignored){}
    }
}

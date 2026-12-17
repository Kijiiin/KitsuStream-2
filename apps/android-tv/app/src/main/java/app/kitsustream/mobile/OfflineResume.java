package app.kitsustream.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.Locale;

/** Positions are milliseconds. An imported file keeps its point when it gains a catalog ID. */
final class OfflineResume {
    private final SharedPreferences store;
    private final String prefix;

    OfflineResume(Context context,String owner){
        this(context.getSharedPreferences("offline-resume-v1",Context.MODE_PRIVATE),owner);
    }
    OfflineResume(SharedPreferences store,String owner){
        this.store=store;
        prefix=owner.length()+":"+owner+":";
    }

    long read(String identity,String uri){
        long filePoint=store.getLong(prefix+uri,0);
        return identity==null || identity.isEmpty()?filePoint:store.getLong(prefix+identity,filePoint);
    }

    void save(String identity,String uri,long millis){
        long point=millis>=1000?millis:0;
        SharedPreferences.Editor edit=store.edit();
        if(identity!=null && !identity.isEmpty()){
            // A zero also supersedes any older, file-specific point for another copy.
            edit.putLong(prefix+identity,point);
            edit.remove(prefix+uri);
        }else if(point>0)edit.putLong(prefix+uri,point);
        else edit.remove(prefix+uri);
        edit.apply();
    }

    static String label(long millis){
        if(millis<1000)return "Guarda offline";
        long s=millis/1000;
        String time=s>=3600?String.format(Locale.ROOT,"%d:%02d:%02d",s/3600,s/60%60,s%60)
                :String.format(Locale.ROOT,"%d:%02d",s/60,s%60);
        return "Riprendi da "+time;
    }
}

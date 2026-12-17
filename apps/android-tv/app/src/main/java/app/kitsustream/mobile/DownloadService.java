package app.kitsustream.mobile;

import android.app.*;
import android.content.Context;
import android.content.Intent;
import android.os.*;
import java.util.*;

public final class DownloadService extends Service {
    private static final String CHANNEL="mp4_downloads";
    private static final int NOTICE=781;
    static String status,token,activeTitle="";
    static boolean paused,canPause,canCancel;
    static Runnable onChange,libraryChange;
    private static void update(String value){
        status=value;
        if(onChange!=null)onChange.run();
        if(libraryChange!=null)libraryChange.run();
    }
    static void restorePaused(Context c){
        if(status!=null)return;
        Intent saved=PausedDownload.read(c);
        if(saved==null)return;
        token=saved.getStringExtra("token");activeTitle=saved.getStringExtra("title");
        paused=true;canPause=true;canCancel=true;update("Download in pausa");
    }
    static void command(Context c,String action){
        if(token==null)return;
        Intent intent=new Intent(c,DownloadService.class).setAction(action).putExtra("token",token);
        if(action.equals("resume"))c.startForegroundService(intent);
        else c.startService(intent);
    }
    static void start(Context c,String url,String agent,Map<String,String> headers,String title,String key,
                      android.net.Uri destination,ArrayList<String> audio,ArrayList<String> subtitles,String format,int height){
        restorePaused(c);if(status!=null)throw new IllegalStateException("Download già presente");
        Bundle options=new Bundle();headers.forEach(options::putString);
        token=UUID.randomUUID().toString();activeTitle=title;paused=false;canPause=false;canCancel=false;
        Intent job=new Intent(c,DownloadService.class).putExtra("playlist",url).putExtra("agent",agent)
            .putExtra("key",key).putExtra("format",format).putExtra("height",height).putExtra("headers",options).putExtra("token",token).putExtra("title",title)
            .putStringArrayListExtra("audio",audio).putStringArrayListExtra("subtitles",subtitles).setData(destination);
        update("Avvio download…");
        try{c.startForegroundService(job);}catch(RuntimeException e){token=null;update(null);throw e;}
    }

    private final Handler handler=new Handler(Looper.getMainLooper());
    private VideoExport exporter;
    private Intent currentJob;
    private NotificationManager notices;
    private PowerManager.WakeLock cpu;
    private String stopping;
    private boolean finished;
    private int percent=-1;
    private final Runnable tick=new Runnable(){
        public void run(){
            if(finished || exporter==null || stopping!=null)return;
            percent=exporter.progress();
            boolean enabled=exporter.canControl();
            String text=percent==98?"Preparazione video…":percent<0?"Download in corso…":"Download "+percent+"%";
            if(!enabled)text="Salvataggio video…";
            if(!text.equals(status) || canPause!=enabled){
                canPause=enabled;canCancel=enabled;update(text);notices.notify(NOTICE,notice(text,true));
            }
            handler.postDelayed(this,800);
        }
    };
    @Override public void onCreate(){
        super.onCreate();notices=getSystemService(NotificationManager.class);
        notices.createNotificationChannel(new NotificationChannel(CHANNEL,"Download video",NotificationManager.IMPORTANCE_LOW));
    }
    @Override public int onStartCommand(Intent intent,int flags,int startId){
        restorePaused(this);
        if(intent==null){if(exporter==null)stopSelf();return START_NOT_STICKY;}
        String action=intent.getAction(),id=intent.getStringExtra("token");
        if(id==null || (token!=null && !token.equals(id))){if(exporter==null)stopSelf();return START_NOT_STICKY;}
        if("pause".equals(action) || "cancel".equals(action)){
            if(exporter!=null && stopping==null && exporter.canControl()){
                boolean keep="pause".equals(action);
                if(keep && !PausedDownload.save(this,currentJob))return START_NOT_STICKY;
                stopping=action;canPause=false;canCancel=false;
                update(keep?"Sospensione…":"Annullamento…");
                if(!exporter.interrupt(keep)){stopping=null;if(keep)PausedDownload.clear(this);handler.post(tick);}
            }else if(exporter==null && paused && "cancel".equals(action)){
                VideoExport.discard(this,id);finish("Download annullato");
            }else if(exporter==null)stopSelf();
            return START_NOT_STICKY;
        }
        if(exporter!=null && !finished)return START_NOT_STICKY;
        if("resume".equals(action)){
            intent=PausedDownload.read(this);
            if(intent==null || !id.equals(intent.getStringExtra("token"))){stopSelf();return START_NOT_STICKY;}
        }else if(action!=null || paused){stopSelf();return START_NOT_STICKY;}
        finished=false;stopping=null;currentJob=intent;token=id;activeTitle=intent.getStringExtra("title");
        paused=false;canPause=false;canCancel=false;percent=-1;
        update("Avvio download…");
        try{
            startForeground(NOTICE,notice(status,true));
            cpu=getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"KitsuStream:MP4");
            cpu.acquire(6*60*60*1000L);
            Map<String,String> headers=new HashMap<>();Bundle b=intent.getBundleExtra("headers");
            if(b!=null)for(String key:b.keySet())headers.put(key,b.getString(key));
            exporter=VideoExport.start(getApplicationContext(),intent.getStringExtra("playlist"),intent.getStringExtra("agent"),
                headers,activeTitle,intent.getStringExtra("key"),intent.getData(),intent.getStringArrayListExtra("audio"),
                intent.getStringArrayListExtra("subtitles"),intent.getStringExtra("format"),intent.getIntExtra("height",0),id,"resume".equals(action),this::finish);
            handler.post(tick);
        }catch(Exception e){finish("Impossibile iniziare il download");}
        return START_NOT_STICKY;
    }
    private PendingIntent library(String action){
        Intent i=new Intent(this,DownloadsActivity.class);
        if(action!=null)i.putExtra(action,token);
        i.setAction((action==null?"library":action)+"."+token);
        return PendingIntent.getActivity(this,0,i,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
    }
    private Notification notice(String text,boolean active){
        Notification.Builder b=new Notification.Builder(this,CHANNEL)
            .setSmallIcon(active?android.R.drawable.stat_sys_download:android.R.drawable.stat_sys_download_done)
            .setContentTitle(activeTitle).setContentText(text).setOngoing(active).setOnlyAlertOnce(true)
            .setShowWhen(false).setContentIntent(library(null)).setAutoCancel(!active && !paused);
        if(active)b.setProgress(100,Math.max(0,percent),percent<0);
        if(canPause){
            if(paused)b.addAction(0,"Riprendi",library("resumeDownload"));
            else{
                Intent i=new Intent(this,DownloadService.class).setAction("pause").putExtra("token",token);
                i.setData(android.net.Uri.parse("kitsustream:pause/"+token));
                b.addAction(0,"Pausa",PendingIntent.getService(this,0,i,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT));
            }
        }
        if(canCancel)b.addAction(0,"Annulla",library("confirmCancel"));
        if(Build.VERSION.SDK_INT>=31)b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }
    private void finish(String message){
        if(finished)return;
        finished=true;handler.removeCallbacks(tick);
        paused="pause".equals(stopping) || message.endsWith("download in pausa");canPause=paused;canCancel=paused;
        if(!paused)PausedDownload.clear(this);
        update(paused?message:null);
        stopForeground(STOP_FOREGROUND_REMOVE);
        notices.cancel(NOTICE);
        notices.notify(paused?NOTICE:NOTICE+1,notice(message,false));
        if(!paused)token=null;
        if(cpu!=null && cpu.isHeld())cpu.release();
        exporter=null;stopSelf();
    }
    @Override public void onTimeout(int startId,int type){
        if(exporter!=null && stopping==null && exporter.canControl() && PausedDownload.save(this,currentJob)){
            stopping="pause";exporter.interrupt(true);
        }
        stopSelf();
    }
    @Override public void onDestroy(){
        handler.removeCallbacks(tick);
        if(!finished && exporter!=null && stopping==null)exporter.interrupt(false);
        if(cpu!=null && cpu.isHeld())cpu.release();
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent){return null;}
}

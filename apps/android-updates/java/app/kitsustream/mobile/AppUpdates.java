package app.kitsustream.mobile;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.io.*;
import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

/** Process-wide download. Only the local update screen can request an installation. */
final class AppUpdates {
    static final long INTERVAL=6*60*60*1000L;
    enum Phase { IDLE, CHECKING, CURRENT, AVAILABLE, DOWNLOADING, READY, VERIFYING, ERROR }
    private static AppUpdates instance;
    static AppUpdates get(Context ctx) {
        if(instance==null)instance=new AppUpdates((android.app.Application)ctx.getApplicationContext());
        return instance;
    }
    private final android.app.Application app;
    private final File dir;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final ArrayList<Runnable> listeners=new ArrayList<>();
    private UpdateRelease.Transfer transfer;
    private long checkedAt=-1;
    UpdateRelease release;
    Phase phase=Phase.IDLE;
    String message="";
    long bytes;

    private AppUpdates(android.app.Application app) {
        this.app=app;
        dir=new File(app.getCacheDir(),"kitsu-apk");
    }
    void listen(Runnable callback) {
        if(!listeners.contains(callback))listeners.add(callback);
        callback.run();
    }
    void unlisten(Runnable callback) {listeners.remove(callback);}
    private void update(Phase phase,String msg) {
        this.phase=phase;
        message=msg;
        for(Runnable r:new ArrayList<>(listeners))r.run();
    }
    String availableVersion() {return release==null?"":release.version;}
    private File file(UpdateRelease r) {return new File(dir,r.name);}
    void check(boolean manual) {
        if(phase==Phase.CHECKING || phase==Phase.DOWNLOADING || phase==Phase.VERIFYING)return;
        long now=SystemClock.elapsedRealtime();
        if(!manual && checkedAt>=0 && now-checkedAt<INTERVAL)return;
        checkedAt=now;
        update(Phase.CHECKING,"");
        worker.execute(()->{
            try {
                UpdateRelease found=UpdateRelease.latest();
                File[] old=dir.listFiles();
                if(old!=null)for(File f:old) {
                    if(f.getName().endsWith(".part") ||
                            (f.getName().startsWith("KitsuStream-") && f.getName().endsWith(".apk")
                            && (found==null || !f.getName().equals(found.name))))f.delete();
                }
                boolean cached=found!=null && found.valid(app,file(found));
                ui.post(()->{
                    release=found;
                    update(found==null?Phase.CURRENT:cached?Phase.READY:Phase.AVAILABLE,"");
                });
            } catch(Exception failure) {
                ui.post(()->{
                    checkedAt=-1;
                    update(Phase.ERROR,"Non riesco a verificare le release su GitHub. Controlla la connessione e riprova.");
                });
            }
        });
    }

    void cancel() {
        UpdateRelease.Transfer t=transfer;
        if(t!=null && !t.cancelled) {
            t.cancelled=true;
            new Thread(t::close,"KitsuCancelUpdate").start();
        }
    }

    void download() {
        if(phase!=Phase.AVAILABLE || release==null)return;
        UpdateRelease r=release;
        UpdateRelease.Transfer t=new UpdateRelease.Transfer();
        transfer=t;
        bytes=0;
        update(Phase.DOWNLOADING,"");
        worker.execute(()->{
            File partial=new File(dir,r.name+".part");
            String error="";
            try {
                if(!dir.isDirectory() && !dir.mkdirs())throw new IOException();
                if(!partial.delete() && partial.exists())throw new IOException();
                if(dir.getUsableSpace()<r.size+1024*1024)error="Spazio insufficiente per scaricare l’aggiornamento.";
                else {
                    final long[] last={0};
                    boolean ok;
                    try(InputStream input=t.open(r.url,false).getInputStream();
                        OutputStream out=new FileOutputStream(partial)) {
                        ok=r.copy(input,out,t,n->{
                            long now=SystemClock.elapsedRealtime();
                            if(now-last[0]<180 && n!=r.size)return;
                            last[0]=now;
                            ui.post(()->{
                                if(transfer==t) {
                                    bytes=n;
                                    update(Phase.DOWNLOADING,"");
                                }
                            });
                        });
                    }
                    if(!ok || t.cancelled)error="File incompleto o non valido. Riprova il download.";
                    else {
                        File target=file(r);
                        if(!partial.renameTo(target))throw new IOException();
                        if(!r.valid(app,target)){
                            target.delete();
                            error="APK non compatibile. Controlla la versione e la firma della release.";
                        }
                    }
                }
            } catch(Exception failure) {
                error="Download interrotto. Verifica la connessione e riprova.";
            } finally {t.close();partial.delete();}
            String result=error;
            ui.post(()->{
                transfer=null;
                if(t.cancelled)update(Phase.AVAILABLE,"Download annullato.");
                else update(result.isEmpty()?Phase.READY:Phase.AVAILABLE,result);
            });
        });
    }

    void prepareInstall(Consumer<File> ready) {
        if(phase!=Phase.READY || release==null)return;
        UpdateRelease r=release;
        update(Phase.VERIFYING,"");
        worker.execute(()->{
            File apk=file(r);
            boolean valid;
            try {valid=r.valid(app,apk);}
            catch(Exception bad){valid=false;}
            if(!valid) {
                ui.post(()->update(Phase.AVAILABLE,"Verifica non riuscita. Scarica di nuovo l’aggiornamento."));
                return;
            }
            ui.post(()->{
                update(Phase.READY,"");
                ready.accept(apk);
            });
        });
    }
}

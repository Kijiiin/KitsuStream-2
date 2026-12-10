package app.kitsustream.mobile;

import android.app.*;
import android.content.Context;
import android.content.Intent;
import android.os.*;
import androidx.media3.transformer.ProgressHolder;
import androidx.media3.transformer.Transformer;
import java.util.HashMap;
import java.util.Map;

public final class DownloadService extends Service {
    private static final String CHANNEL = "mp4_downloads";
    private static final int NOTICE = 781;
    // The activity and service share the main looper. Observe only while visible.
    static String status;
    static Runnable onChange;
    private static void update(String text) {
        status = text;
        if (onChange != null) onChange.run();
    }

    static void start(Context context, String url, String agent, Map<String,String> headers,
                      String title, String key, android.net.Uri destination, java.util.ArrayList<String> audio, java.util.ArrayList<String> subtitles) {
        if (status != null) return;
        Bundle options = new Bundle();
        headers.forEach(options::putString);
        Intent job = new Intent(context, DownloadService.class).putExtra("playlist", url)
                .putExtra("agent", agent).putExtra("key",key).putExtra("headers", options).putExtra("title", title)
                .putStringArrayListExtra("audio",audio).putStringArrayListExtra("subtitles",subtitles).setData(destination);
        update("Avvio download…");
        try { context.startForegroundService(job); }
        catch (RuntimeException e) { update(null); throw e; }
    }

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ProgressHolder progress = new ProgressHolder();
    private VideoExport exporter;
    private NotificationManager notices;
    private PowerManager.WakeLock cpu;
    private String title;
    private boolean finished;
    private final Runnable tick = new Runnable() {
        public void run() {
            if (finished || exporter == null) return;
            int percent = exporter.progress();
            boolean measured = percent >= 0;
            String text = measured ? "Download " + percent + "%" : "Download in corso…";
            if (percent == 98) text = "Preparazione MP4…";
            if (!text.equals(status)) {
                update(text);
                notices.notify(NOTICE, notification(text, true, measured ? percent : -1));
            }
            handler.postDelayed(this, 1000);
        }
    };

    @Override public int onStartCommand(Intent job, int flags, int startId) {
        if (exporter != null) return START_NOT_STICKY;
        if (job == null) { stopSelf(); return START_NOT_STICKY; }
        title = job.getStringExtra("title");
        notices = getSystemService(NotificationManager.class);
        notices.createNotificationChannel(new NotificationChannel(CHANNEL, "Download video", NotificationManager.IMPORTANCE_LOW));
        try {
            startForeground(NOTICE, notification("Avvio download…", true, -1));
            cpu = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "KitsuStream:MP4");
            cpu.acquire(6 * 60 * 60 * 1000L);
            Map<String,String> headers = new HashMap<>();
            Bundle options = job.getBundleExtra("headers");
            if (options != null) for (String key : options.keySet()) headers.put(key, options.getString(key));
            exporter = VideoExport.start(getApplicationContext(), job.getStringExtra("playlist"), job.getStringExtra("agent"),
                    headers, title, job.getStringExtra("key"), job.getData(), job.getStringArrayListExtra("audio"), job.getStringArrayListExtra("subtitles"), this::finish);
            handler.post(tick);
        } catch (Exception e) { finish("Impossibile iniziare il download"); }
        return START_NOT_STICKY;
    }

    private Notification notification(String text, boolean ongoing, int percent) {
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        Notification.Builder builder = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(ongoing ? android.R.drawable.stat_sys_download : android.R.drawable.stat_sys_download_done)
                .setContentTitle(title).setContentText(text).setOngoing(ongoing).setOnlyAlertOnce(true)
                .setAutoCancel(!ongoing).setShowWhen(false);
        if (launch != null) builder.setContentIntent(PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE));
        if (ongoing) builder.setProgress(100, Math.max(0, percent), percent < 0);
        if (Build.VERSION.SDK_INT >= 31) builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return builder.build();
    }

    private void finish(String message) {
        if (finished) return;
        finished = true;
        handler.removeCallbacks(tick);
        stopForeground(STOP_FOREGROUND_REMOVE);
        notices.notify(NOTICE + 1, notification(message, false, -1));
        if (onChange != null) android.widget.Toast.makeText(this, message, android.widget.Toast.LENGTH_LONG).show();
        if (BuildConfig.DEBUG) android.util.Log.i("KitsuDownloadTest", message);
        stopSelf();
    }

    @Override public void onTimeout(int startId, int type) {
        if (exporter != null) exporter.cancel();
        finish("Download interrotto per il limite di tempo di Android");
    }
    @Override public void onDestroy() {
        handler.removeCallbacks(tick);
        if (!finished && exporter != null) exporter.cancel();
        finished = true;
        if (cpu != null && cpu.isHeld()) cpu.release();
        update(null);
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}

package app.kitsustream.mobile;

import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.util.Clock;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.DataSourceBitmapLoader;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.transformer.*;
import java.io.*;
import java.util.Map;

final class VideoExport {
    static Transformer start(Context context, String url, String agent, Map<String,String> headers,
                             String title, Uri chosenDestination, java.util.function.Consumer<String> done) throws IOException {
        File directory = new File(context.getCacheDir(), "mp4-exports");
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException();
        File[] old = directory.listFiles();
        if (old != null) for (File part : old) {
            if (part.lastModified() < System.currentTimeMillis() - 86400000L) part.delete();
        }
        File output = File.createTempFile("kitsu-", ".mp4", directory);
        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory()
                .setUserAgent(agent).setDefaultRequestProperties(headers);
        DefaultAssetLoaderFactory loader = new DefaultAssetLoaderFactory(context,
                new DefaultDecoderFactory.Builder(context).build(), Clock.DEFAULT,
                new DefaultMediaSourceFactory(http), new DataSourceBitmapLoader(context));
        Transformer exporter = new Transformer.Builder(context).setAssetLoaderFactory(loader)
                .setMuxerFactory(new InAppMuxer.Factory.Builder().build())
                .setMaxDelayBetweenMuxerSamplesMs(120000)
                .addListener(new Transformer.Listener() {
                    @Override public void onError(Composition composition, ExportResult result, ExportException e) {
                        output.delete();
                        done.accept("Download interrotto (" + e.getErrorCodeName() + ")");
                    }
                    @Override public void onCompleted(Composition composition, ExportResult result) {
                        new Thread(() -> {
                            String status;
                            try {
                                verify(output);
                                if (chosenDestination == null) publish(context, output, title);
                                else copy(context, output, chosenDestination);
                                status = chosenDestination == null ? "MP4 salvato in Download" : "MP4 salvato";
                            } catch (Exception e) { status = "Salvataggio MP4 non riuscito"; }
                            finally { output.delete(); }
                            String message = status;
                            new android.os.Handler(context.getMainLooper()).post(() -> done.accept(message));
                        }).start();
                    }
                }).build();
        try {
            exporter.start(new MediaItem.Builder().setUri(url).setMimeType(MimeTypes.APPLICATION_M3U8).build(), output.getPath());
        } catch (RuntimeException e) { output.delete(); throw e; }
        return exporter;
    }

    static long verify(File file) throws IOException {
        android.media.MediaExtractor media = new android.media.MediaExtractor();
        try {
            media.setDataSource(file.getAbsolutePath());
            boolean audio = false, video = false;
            long duration = 0;
            for (int i = 0; i < media.getTrackCount(); i++) {
                android.media.MediaFormat format = media.getTrackFormat(i);
                String mime = format.getString(android.media.MediaFormat.KEY_MIME);
                if (mime == null || !(mime.startsWith("audio/") || mime.startsWith("video/"))) continue;
                audio |= mime.startsWith("audio/");
                video |= mime.startsWith("video/");
                long trackDuration = format.getLong(android.media.MediaFormat.KEY_DURATION);
                if (trackDuration <= 0) throw new IOException("Traccia vuota");
                media.selectTrack(i);
                media.seekTo(trackDuration - trackDuration/20, android.media.MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
                if (media.getSampleTime() < trackDuration * 8 / 10) throw new IOException("Traccia incompleta");
                media.unselectTrack(i);
                duration = Math.max(duration, trackDuration);
            }
            if (!audio || !video) throw new IOException("Manca una traccia");
            return duration / 1000000;
        } finally { media.release(); }
    }

    private static void publish(Context context, File file, String name) throws IOException {
        ContentValues meta = new ContentValues();
        meta.put(MediaStore.MediaColumns.DISPLAY_NAME, name + ".mp4");
        meta.put(MediaStore.MediaColumns.MIME_TYPE, "video/mp4");
        meta.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        meta.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri uri = context.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, meta);
        if (uri == null) throw new IOException();
        try {
            copy(context, file, uri);
            meta.clear();
            meta.put(MediaStore.MediaColumns.IS_PENDING, 0);
            if (context.getContentResolver().update(uri, meta, null, null) != 1) throw new IOException();
        } catch (IOException | RuntimeException e) {
            context.getContentResolver().delete(uri, null, null);
            throw e;
        }
    }
    private static void copy(Context context, File file, Uri uri) throws IOException {
        try (InputStream input = new FileInputStream(file);
                 OutputStream out = context.getContentResolver().openOutputStream(uri)) {
                if (out == null) throw new IOException();
                byte[] bytes = new byte[262144];
                int n;
                while ((n = input.read(bytes)) != -1) out.write(bytes, 0, n);
            }
    }
}

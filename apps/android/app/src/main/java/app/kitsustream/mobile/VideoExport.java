package app.kitsustream.mobile;

import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Environment;
import android.os.Handler;
import android.provider.MediaStore;
import androidx.media3.common.*;
import androidx.media3.common.util.Clock;
import androidx.media3.datasource.*;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.hls.playlist.*;
import androidx.media3.exoplayer.hls.playlist.HlsMultivariantPlaylist.*;
import androidx.media3.transformer.*;
import com.arthenica.ffmpegkit.*;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

@androidx.annotation.OptIn(markerClass=androidx.media3.common.util.UnstableApi.class)
final class VideoExport {
    private final Context context;
    private final String url, agent, title;
    private final Map<String,String> headers;
    private final Uri destination;
    private final java.util.function.Consumer<String> done;
    private final Handler ui;
    private final File dir;
    private final List<Part> parts = new ArrayList<>();
    private final List<Rendition> captions = new ArrayList<>();
    private final List<File> captionFiles = new ArrayList<>();
    private final Map<Integer,Transformer> active = new LinkedHashMap<>();
    private final Set<Integer> completed = new HashSet<>();
    private int parallelism = 2;
    private volatile boolean cancelled;
    private volatile boolean retaining,committed;
    private boolean retryable;
    private androidx.media3.datasource.cache.SimpleCache segmentCache;
    private int workers;

    private boolean finalizing;

    private boolean ended;
    private String downloadKey;
    private Set<String> audioSelection, subtitleSelection;
    private int height;
    private boolean mkv;
    private String extension(){return mkv?".mkv":".mp4";}
    private String mime(){return mkv?"video/x-matroska":"video/mp4";}

    private static final class Part {
        final Uri url;
        final Rendition audio;
        final boolean keepAudio;
        Part(Uri url, Rendition audio, boolean keepAudio) {
            this.url = url; this.audio = audio; this.keepAudio = keepAudio;
        }
    }

    private VideoExport(Context context, String url, String agent, Map<String,String> headers,
                        String title, Uri destination, String token, java.util.function.Consumer<String> done) throws IOException {
        this.context = context; this.url = url; this.agent = agent; this.headers = headers;
        this.title = title; this.destination = destination; this.done = done;
        ui = new Handler(context.getMainLooper());
        dir = directory(context,token);
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException();
    }
    static VideoExport start(Context context, String url, String agent, Map<String,String> headers,
                             String title, String key, Uri destination, ArrayList<String> audio, ArrayList<String> subtitles, String format, int height, String token, boolean resumed, java.util.function.Consumer<String> done) throws IOException {
        VideoExport job = new VideoExport(context,url,agent,headers,title,destination,token,done);
        if(BuildConfig.MOBILE_COMPAT && (!"mp4".equals(format)||!subtitles.isEmpty()))
            throw new IOException("Download da riavviare in MP4");
        job.height=height;job.mkv="mkv".equals(format);job.downloadKey=key;job.retryable=resumed;
        if(key!=null){
            String[] parts=key.split("/");
            if(parts.length==2 || parts.length==4)new Thread(()->{
                try{new OfflineCatalog(context).prepare(parts[0]+"/"+parts[1],parts.length==4?Integer.parseInt(parts[2]):-1);}
                catch(NumberFormatException ignored){}
            },"KitsuDownloadMetadata").start();
        }
        job.audioSelection = new LinkedHashSet<>(audio);
        job.subtitleSelection = new LinkedHashSet<>(subtitles);
        job.work(() -> { job.plan();
            if(!job.cancelled)job.segmentCache=new androidx.media3.datasource.cache.SimpleCache(new File(job.dir,"segments"),new androidx.media3.datasource.cache.NoOpCacheEvictor());
            job.ui.post(job::next); });
        return job;
    }
    interface Task { void run() throws Exception; }
    private void work(Task task) {
        workers++;
        new Thread(() -> {
            try { task.run(); }
            catch (Exception e) { ui.post(() -> {if(!cancelled)finish("Download non completato: " + phase);}); }
            finally { ui.post(() -> {
                workers--;
                if (cancelled && workers==0) finish("Download annullato");
            }); }
        },"KitsuMP4").start();
    }
    private volatile String phase = "lettura tracce";
    private byte[] read(Uri address) throws IOException {
        return read(address, agent, headers, () -> cancelled);
    }
    private static byte[] read(Uri address, String agent, Map<String,String> headers, java.util.function.BooleanSupplier stopped) throws IOException {
        if (!PlaybackData.https(address.toString())) throw new IOException();
        java.net.URLConnection conn = new URL(address.toString()).openConnection();
        conn.setConnectTimeout(20000); conn.setReadTimeout(30000);
        conn.setRequestProperty("User-Agent", agent);
        headers.forEach(conn::setRequestProperty);
        try (InputStream input=conn.getInputStream(); ByteArrayOutputStream bytes=new ByteArrayOutputStream()) {
            byte[] buf = new byte[16384];
            int n;
            while ((n=input.read(buf))!=-1) {
                if (stopped.getAsBoolean() || bytes.size()+n>16*1024*1024) throw new IOException();
                bytes.write(buf,0,n);
            }
            return bytes.toByteArray();
        } finally { ((HttpURLConnection)conn).disconnect(); }
    }
    static TrackMenu inventory(String url, String agent, Map<String,String> headers) throws IOException {
        Uri address = Uri.parse(url);
        byte[] manifest = read(address, agent, headers, () -> false);
        return new TrackMenu(address, new HlsPlaylistParser().parse(address,new ByteArrayInputStream(manifest)));
    }

    private void plan() throws Exception {
        TrackMenu menu = inventory(url, agent, headers);
        if (audioSelection.isEmpty() || !menu.labels(true).keySet().containsAll(audioSelection)
                || !menu.subtitles.keySet().containsAll(subtitleSelection)) throw new IOException("Tracce cambiate");
        if(height>0){
            if(!menu.heights.containsKey(height))throw new IOException("Qualità cambiata");
            menu.video=menu.heights.get(height);
        }
        parts.add(new Part(menu.video,null,audioSelection.contains(TrackMenu.EMBEDDED)));
        menu.audio.forEach((key,r) -> {
            if (audioSelection.contains(key)) parts.add(new Part(Objects.requireNonNull(r.url),r,true));
        });
        menu.subtitles.forEach((key,r) -> { if (subtitleSelection.contains(key)) captions.add(r); });
    }
    private File av(int i) { return new File(dir,"av"+i+".mp4"); }
    int progress() {
        if (finalizing) return 98;
        if (active.isEmpty()) return -1;
        double total = completed.size();
        ProgressHolder p = new ProgressHolder();
        for (Transformer task : active.values()) {
            if (task.getProgress(p) == Transformer.PROGRESS_STATE_AVAILABLE) total += p.progress / 100.0;
        }
        return (int)(95 * total / parts.size());
    }

    private void next() {
        if (cancelled || ended || finalizing) return;
        if (completed.size() == parts.size()) {
            finalizing = true;
            work(this::assemble);
            return;
        }
        for (int i = 0; i < parts.size() && active.size() < parallelism; i++) {
            if (completed.contains(i) || active.containsKey(i)) continue;
            try { startPart(i); }
            catch (RuntimeException e) { failedPart(i, "avvio"); return; }
        }
    }

    private void startPart(int slot) {
        Part part = parts.get(slot);
        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory()
                .setUserAgent(agent).setDefaultRequestProperties(headers);
        DefaultAssetLoaderFactory loader = new DefaultAssetLoaderFactory(context,
                new DefaultDecoderFactory.Builder(context).build(), Clock.DEFAULT,
                new DefaultMediaSourceFactory(new androidx.media3.datasource.cache.CacheDataSource.Factory()
                    .setCache(segmentCache).setUpstreamDataSourceFactory(http)), new DataSourceBitmapLoader(context));
        PartListener listener = new PartListener(slot);
        listener.task = new Transformer.Builder(context).setAssetLoaderFactory(loader)
                .setMuxerFactory(new InAppMuxer.Factory.Builder().build())
                .setMaxDelayBetweenMuxerSamplesMs(120000).addListener(listener).build();
        active.put(slot, listener.task);
        MediaItem media = new MediaItem.Builder().setUri(part.url)
                .setMimeType(MimeTypes.APPLICATION_M3U8).build();
        listener.task.start(new EditedMediaItem.Builder(media).setRemoveVideo(part.audio != null)
                .setRemoveAudio(!part.keepAudio).build(), av(slot).getPath());
    }

    private final class PartListener implements Transformer.Listener {
        final int slot;
        Transformer task;
        PartListener(int slot) { this.slot = slot; }

        @Override public void onError(Composition c, ExportResult result, ExportException e) {
            if (active.get(slot) == task) failedPart(slot, e.getErrorCodeName());
        }
        @Override public void onCompleted(Composition c, ExportResult result) {
            if (active.get(slot) != task) return;
            active.remove(slot);
            completed.add(slot);
            ui.post(VideoExport.this::next);
        }
    }
    private void stopParts() {
        List<Transformer> tasks = new ArrayList<>(active.values());
        active.clear();
        for (Transformer task : tasks) task.cancel();
    }

    private void failedPart(int slot, String reason) {
        boolean retrySerially = parallelism > 1 && parts.size() > 1;
        stopParts();
        if (retrySerially) {
            parallelism = 1;
            for (int i = 0; i < parts.size(); i++) if (!completed.contains(i)) av(i).delete();
            ui.post(this::next);
        } else {
            Part part = parts.get(slot);
            finish("Download interrotto: " + (part.audio == null ? "video" : part.audio.name) + " (" + reason + ")");
        }
    }
    private File subtitles(Rendition r,int id) throws Exception {
        byte[] raw=read(r.url);
        String data=new String(raw,StandardCharsets.UTF_8);
        if(data.trim().startsWith("#EXTM3U")) {
            HlsMediaPlaylist media=(HlsMediaPlaylist)new HlsPlaylistParser().parse(r.url,new ByteArrayInputStream(raw));
            if(media.segments.isEmpty())throw new IOException();
            StringBuilder manifest=new StringBuilder("#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:"+Math.max(1,(media.targetDurationUs+999999)/1000000)+"\n");
            for(int i=0;i<media.segments.size();i++){
                HlsMediaPlaylist.Segment seg=media.segments.get(i);
                if(seg.fullSegmentEncryptionKeyUri!=null || seg.byteRangeLength>=0)throw new IOException();
                Uri resource=Uri.parse(URI.create(r.url.toString()).resolve(seg.url).toString());
                File piece=new File(dir,"sub"+id+"-"+i+".vtt");
                java.nio.file.Files.write(piece.toPath(),read(resource));
                if(media.segments.size()==1)return piece;
                manifest.append("#EXTINF:").append(seg.durationUs/1000000.0).append(",\n").append(piece.getName()).append("\n");
            }
            File local=new File(dir,"sub"+id+".m3u8");
            java.nio.file.Files.write(local.toPath(),manifest.append("#EXT-X-ENDLIST\n").toString().getBytes(StandardCharsets.UTF_8));
            return local;
        }
        File local=new File(dir,"sub"+id+".vtt");
        java.nio.file.Files.write(local.toPath(),raw);
        return local;
    }

    private static String lang(Rendition r) {
        String code=r.format.language;
        if(code==null)return "und";
        try {String iso=Locale.forLanguageTag(code).getISO3Language();return iso.length()==3?iso:"und";}
        catch(MissingResourceException e){return code.length()==3?code:"und";}
    }
    private static void metadata(List<String> args,String key,Rendition r){
        Collections.addAll(args,"-metadata:s:"+key,"language="+lang(r),"-metadata:s:"+key,"handler_name="+r.name,
                "-metadata:s:"+key,"title="+r.name,"-disposition:"+key,
                (r.format.selectionFlags&C.SELECTION_FLAG_FORCED)!=0?"forced":
                (r.format.selectionFlags&C.SELECTION_FLAG_DEFAULT)!=0?"default":"0");
    }
    private File assembleFull() throws Exception {
        for(int i=0;i<captions.size();i++){
            phase="sottotitoli "+captions.get(i).name;
            captionFiles.add(subtitles(captions.get(i),i));
        }
        phase=mkv?"creazione MKV":"creazione MP4";
        List<String> args=new ArrayList<>(Arrays.asList("-hide_banner","-loglevel","error","-nostdin","-y"));
        for(int i=0;i<parts.size();i++)Collections.addAll(args,"-i",av(i).getPath());
        for(File s:captionFiles) {
            if(s.getName().endsWith(".m3u8"))Collections.addAll(args,"-protocol_whitelist","file","-allowed_extensions","vtt");
            Collections.addAll(args,"-i",s.getPath());
        }
        Collections.addAll(args,"-map","0:v:0");
        int audioCount=0;
        for(int i=0;i<parts.size();i++){
            Part p=parts.get(i);
            if(!p.keepAudio)continue;
            Collections.addAll(args,"-map",i+":a:0");
            if(p.audio!=null)metadata(args,"a:"+audioCount,p.audio);
            audioCount++;
        }
        for(int i=0;i<captions.size();i++){
            Collections.addAll(args,"-map",(parts.size()+i)+":s:0");
            metadata(args,"s:"+i,captions.get(i));
        }
        File output=new File(dir,"final"+extension());
        Collections.addAll(args,"-c:v","copy","-c:a","copy","-c:s",mkv?"srt":"mov_text",output.getPath());
        if(cancelled)throw new IOException("Download interrotto");
        FFmpegSession mux=FFmpegKit.executeWithArguments(args.toArray(new String[0]));
        if(!ReturnCode.isSuccess(mux.getReturnCode()))throw new IOException();
        phase="verifica tracce";
        if(cancelled)throw new IOException("Download interrotto");
        verify(output);
        // Matroska lacks a reliable nb_frames header. Count actual packets when validating it.
        List<String> verifyArgs=new ArrayList<>(Arrays.asList("-v","error"));
        if(mkv)verifyArgs.add("-count_packets");
        Collections.addAll(verifyArgs,"-show_entries","stream=codec_type,nb_frames,nb_read_packets:stream_tags=title,handler_name,language",
                "-of","json",output.getPath());
        FFprobeSession probe=FFprobeKit.executeWithArguments(verifyArgs.toArray(new String[0]));
        if(!ReturnCode.isSuccess(probe.getReturnCode()))throw new IOException();
        JSONArray streams=new JSONObject(probe.getOutput()).getJSONArray("streams");
        int a=0,s=0;
        for(int i=0;i<streams.length();i++){
            JSONObject stream=streams.getJSONObject(i);
            String type=stream.getString("codec_type");
            if(type.equals("video"))continue;
            if(stream.optLong(mkv?"nb_read_packets":"nb_frames",0)<=0)throw new IOException();
            if(type.equals("audio")){
                int partIndex = parts.get(0).keepAudio ? a : a + 1;
                Rendition r = parts.get(partIndex).audio;
                if(r != null && !r.name.equals(stream.getJSONObject("tags").optString(mkv?"title":"handler_name")))throw new IOException();
                a++;
            }
            if(type.equals("subtitle")){
                if(!captions.get(s++).name.equals(stream.getJSONObject("tags").optString(mkv?"title":"handler_name")))throw new IOException();
            }
        }
        if(a!=audioCount || s!=captions.size())throw new IOException();
        return output;
    }

    private File assembleCompat() throws IOException {
        phase="creazione MP4";
        List<File> audio=new ArrayList<>();
        List<String> languages=new ArrayList<>();
        for(int i=0;i<parts.size();i++){
            Part part=parts.get(i);
            if(!part.keepAudio)continue;
            audio.add(av(i));
            languages.add(part.audio==null?null:lang(part.audio));
        }
        // A self-contained stream already has the desired MP4 container.
        if(parts.size()==1 && parts.get(0).keepAudio){
            verify(av(0));
            return av(0);
        }
        File output=new File(dir,"final.mp4");
        CompatMuxer.merge(output,av(0),audio,languages,()->cancelled);
        verify(output);
        return output;
    }

    private void assemble() throws Exception {
        File output=BuildConfig.MOBILE_COMPAT?assembleCompat():assembleFull();
        for(int i=0;i<parts.size();i++)if(!output.equals(av(i)))av(i).delete();
        phase="salvataggio";
        if(cancelled)return;
        Uri saved;
        if(destination==null)saved=publish(context,output,title);
        else if(android.provider.DocumentsContract.isTreeUri(destination) && !android.provider.DocumentsContract.isDocumentUri(context,destination)) {
            Uri parent = android.provider.DocumentsContract.buildDocumentUriUsingTree(destination,
                    android.provider.DocumentsContract.getTreeDocumentId(destination));
            Uri created = android.provider.DocumentsContract.createDocument(context.getContentResolver(), parent,mime(),title+extension());
            if(created==null) throw new IOException();
            try { copy(context,output,created);commitOutput();saved=created; }
            catch(IOException | RuntimeException e) {
                android.provider.DocumentsContract.deleteDocument(context.getContentResolver(),created);
                throw e;
            }
        } else {
            // A document selected with CREATE_DOCUMENT can already exist. Finish its write atomically from the UI.
            commitOutput();copy(context,output,destination);saved=destination;
        }
        LocalDownloads.record(context,downloadKey,saved);
        ui.post(()->finish((mkv?"MKV":"MP4")+(destination==null?" salvato in Download":" salvato")));
    }

    private synchronized void commitOutput() throws IOException{
        if(cancelled)throw new IOException("Download interrotto");
        committed=true;
    }
    boolean canControl(){return !ended && !committed && !cancelled;}
    synchronized boolean interrupt(boolean keep){
        if(!canControl())return false;
        retaining=keep;cancelled=true;stopParts();
        if(workers==0)finish("Download annullato");
        return true;
    }
    static File directory(Context context,String token){
        return new File(context.getFilesDir(),"transfer-"+UUID.fromString(token).toString());
    }
    static void discard(Context context,String token){
        clearDirectory(directory(context,token),false);
    }
    private static void clearDirectory(File directory,boolean retain){
        // Only the private job UUID directory is accepted by callers.
        File[] files=directory.listFiles();
        if(files!=null)for(File file:files){
            if(file.getName().equals("segments")){
                if(!retain)androidx.media3.datasource.cache.SimpleCache.delete(file,null);
            }else if(file.isFile())file.delete();
        }
        if(!retain)directory.delete();
    }
    private void finish(String message){
        if(ended)return;
        ended=true;
        if(segmentCache!=null)segmentCache.release();
        if(retryable && !cancelled && !committed && (message.startsWith("Download non completato") || message.startsWith("Download interrotto"))){
            clearDirectory(dir,true);done.accept("Ripresa non riuscita · download in pausa");return;
        }
        clearDirectory(dir,retaining);
        done.accept(retaining?"Download in pausa":cancelled?"Download annullato":message);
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

    private Uri publish(Context context, File file, String name) throws IOException {
        if(android.os.Build.VERSION.SDK_INT<29)throw new IOException("Scegli una cartella per il video");
        ContentValues meta = new ContentValues();
        meta.put(MediaStore.MediaColumns.DISPLAY_NAME, name + extension());
        meta.put(MediaStore.MediaColumns.MIME_TYPE, mime());
        meta.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        meta.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri uri = context.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, meta);
        if (uri == null) throw new IOException();
        try {
            copy(context, file, uri);
            commitOutput();
            meta.clear();
            meta.put(MediaStore.MediaColumns.IS_PENDING, 0);
            if (context.getContentResolver().update(uri, meta, null, null) != 1) throw new IOException();
            return uri;
        } catch (IOException | RuntimeException e) {
            context.getContentResolver().delete(uri, null, null);
            throw e;
        }
    }
    private void copy(Context context, File file, Uri uri) throws IOException {
        try (InputStream input = new FileInputStream(file);
                 OutputStream out = context.getContentResolver().openOutputStream(uri)) {
                if (out == null) throw new IOException();
                byte[] bytes = new byte[262144];
                int n;
                while ((n = input.read(bytes)) != -1) {
                    if(cancelled) throw new IOException("Download annullato");
                    out.write(bytes, 0, n);
                }
            }
    }
}

package app.kitsustream.mobile;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import androidx.media3.exoplayer.hls.playlist.HlsPlaylistParser;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.UUID;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=34)
@androidx.annotation.OptIn(markerClass=androidx.media3.common.util.UnstableApi.class)
public class DownloadsTest {
    @Test public void qualityKeepsCompatibleTracks()throws Exception{
        String m="#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720,AUDIO=\"it\"\n720.m3u8\n"+
            "#EXT-X-STREAM-INF:BANDWIDTH=1000000,RESOLUTION=854x480,AUDIO=\"it\"\n480.m3u8\n"+
            "#EXT-X-STREAM-INF:BANDWIDTH=400000,RESOLUTION=640x360,AUDIO=\"other\"\n360.m3u8\n";
        Uri base=Uri.parse("https://example.test/a.m3u8");
        TrackMenu menu=new TrackMenu(base,new HlsPlaylistParser().parse(base,new ByteArrayInputStream(m.getBytes(StandardCharsets.UTF_8))));
        assertEquals(2,menu.heights.size());assertEquals(720,menu.heights.firstKey().intValue());
        assertTrue(menu.heights.get(480).toString().endsWith("480.m3u8"));
    }
    @Test public void formatMatchesTheInstalledPackage()throws Exception{
        android.app.Activity host=org.robolectric.Robolectric.buildActivity(android.app.Activity.class).setup().get();
        Uri base=Uri.parse("https://example.test/a.m3u8");
        TrackMenu menu=new TrackMenu(base,null);
        DownloadSheet sheet=new DownloadSheet(host,menu,"Titolo",false,()->{},()->{},()->{});
        assertEquals(BuildConfig.MOBILE_COMPAT?"mp4":"mkv",sheet.format);
        assertEquals(BuildConfig.MOBILE_COMPAT?"video/mp4":"video/x-matroska",sheet.mime());
        assertTrue(sheet.selectedAudio.contains(TrackMenu.EMBEDDED));
        if(BuildConfig.MOBILE_COMPAT)assertTrue(sheet.selectedSubs.isEmpty());
    }
    @Test public void formatAndQualitySurvivePause(){
        Context c=RuntimeEnvironment.getApplication();
        Intent job=new Intent(c,DownloadService.class).putExtra("format","mkv").putExtra("height",480)
            .putExtra("token",UUID.randomUUID().toString()).putStringArrayListExtra("audio",new ArrayList<>())
            .putStringArrayListExtra("subtitles",new ArrayList<>());
        assertTrue(PausedDownload.save(c,job));
        Intent restored=PausedDownload.read(c);assertNotNull(restored);
        assertEquals("mkv",restored.getStringExtra("format"));assertEquals(480,restored.getIntExtra("height",0));
    }
    @Test public void downloadedFilesAreGroupedAcrossFormats(){
        for(String extension:new String[]{".mp4",".MKV"}){
            DownloadsActivity.Entry e=new DownloadsActivity.Entry(Uri.parse("content://example/file"),"Titolo S02E03"+extension,"");
            assertEquals("Titolo",e.series);assertEquals(2,e.season);assertEquals(3,e.episode);
        }
    }
}

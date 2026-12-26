package app.kitsustream.mobile;

import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.util.Collections;
import java.util.Map;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=34)
public class LocalCatalogTest {
    private static final String BASE=LocalCatalog.HOME;
    private static WebResourceResponse request(String url,boolean top) {
        return LocalCatalog.intercept(new WebResourceRequest(){
            public Uri getUrl(){return Uri.parse(url);}
            public boolean isForMainFrame(){return top;}
            public boolean isRedirect(){return false;}
            public boolean hasGesture(){return false;}
            public String getMethod(){return "GET";}
            public Map<String,String> getRequestHeaders(){return Collections.emptyMap();}
        });
    }

    @Test public void assetsAndRoutesStayInTheApk() throws Exception {
        WebResourceResponse html=request(BASE+"/serie/1399",true);
        assertEquals(200,html.getStatusCode());
        assertEquals("text/html",html.getMimeType());
        String page=EpisodeService.read(html.getData(),8192);
        String src=page.split("src=\"")[1].split("\"")[0];
        assertTrue(src.startsWith("/assets/"));
        WebResourceResponse script=request(BASE+src,false);
        assertEquals(200,script.getStatusCode());
        assertEquals("text/javascript",script.getMimeType());
        assertTrue(EpisodeService.read(script.getData(),4000000).length()>100000);
        assertEquals(200,request(BASE+"/",true).getStatusCode());
        assertEquals(404,request(BASE+"/assets/unknown.js",false).getStatusCode());
        assertNull(request("https://image.tmdb.org/image.png",false));
        assertNull(request(BASE+".example.org/",false));
        assertEquals(403,request(BASE+"/api/watch-url",true).getStatusCode());
        assertEquals(400,request(BASE+"/api/tmdb/unknown",false).getStatusCode());
        assertEquals(400,request(BASE+"/data/anime/other",false).getStatusCode());
    }

    @Test public void watchLinksDoNotRequireConnectivity() throws Exception {
        JSONObject c=new JSONObject().put("movie","https://example.test/m/{tmdbId}?lang=it&startAt=1")
            .put("tv","https://example.test/t/{tmdbId}/{season}/{episode}");
        Uri movie=Uri.parse(BASE+"/api/watch-url?kind=movie&tmdbId=603&startAt=90");
        Uri tv=Uri.parse(BASE+"/api/watch-url?kind=tv&tmdbId=1399&season=3&episode=2");
        assertEquals("https://example.test/m/603?lang=it&startAt=90",LocalCatalog.watch(movie,c));
        assertEquals("https://example.test/t/1399/3/2",LocalCatalog.watch(tv,c));
        assertThrows(Exception.class,()->LocalCatalog.watch(Uri.parse(tv.toString().replace("season=3","season=0")),c));
        assertThrows(Exception.class,()->LocalCatalog.watch(movie,c.put("movie","http://example.test/")));
        assertTrue(EpisodeService.fetch(tv.toString()).getString("url").startsWith("https://"));
        assertTrue(EpisodeService.fetch(BASE+"/api/ready").has("ready"));
        assertThrows(Exception.class,()->EpisodeService.fetch("https://example.test/api/tmdb/movie/11"));
    }

    @Test public void realPublicMetadataWhenEnabled() throws Exception {
        org.junit.Assume.assumeTrue("1".equals(System.getenv("KITSU_LIVE_TEST")));
        assertEquals(603,EpisodeService.fetch(BASE+"/api/tmdb/movie/603").getInt("id"));
        assertTrue(EpisodeService.fetch(BASE+"/api/tmdb/movie/603/credits").getJSONArray("crew").length()>0);
        assertTrue(EpisodeService.fetch(BASE+"/api/tmdb/tv/1399/season/1").getJSONArray("episodes").length()>1);
        assertTrue(EpisodeService.fetch(BASE+"/data/anime/api/archive?query=naruto").getJSONArray("data").length()>0);
    }
}

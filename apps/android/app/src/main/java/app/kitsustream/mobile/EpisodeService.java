package app.kitsustream.mobile;

import android.net.Uri;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

import static app.kitsustream.mobile.PlaybackData.Next;
import static app.kitsustream.mobile.PlaybackData.Tracking;

final class EpisodeService {
    static final String HOME = BuildConfig.KITSU_SITE_URL;
    private EpisodeService() {}

    static void cacheSeasonLengths(android.content.Context context,int id){
        android.content.SharedPreferences prefs=context.getSharedPreferences("offline-seasons",0);
        if(id<=0 || System.currentTimeMillis()-prefs.getLong("updated:"+id,0)<86400000L)return;
        try{
            JSONArray seasons=fetch(HOME+"/api/tmdb/tv/"+id).getJSONArray("seasons");
            android.content.SharedPreferences.Editor edit=prefs.edit();
            for(int i=0;i<seasons.length();i++){
                JSONObject season=seasons.getJSONObject(i);
                edit.putInt(id+"/"+season.getInt("season_number"),season.getInt("episode_count"));
            }
            edit.putLong("updated:"+id,System.currentTimeMillis()).apply();
        }catch(Exception unavailable){}
    }

    static Next next(Tracking tracking) {
        try {
            JSONObject details = fetch(HOME + "/api/tmdb/tv/" + tracking.id);
            JSONArray seasons = details.getJSONArray("seasons");
            int currentCount = 0;
            int nextSeason = Integer.MAX_VALUE;
            for (int i = 0; i < seasons.length(); i++) {
                JSONObject season = seasons.getJSONObject(i);
                int number = season.optInt("season_number");
                int count = season.optInt("episode_count");
                if (number <= 0 || count <= 0) continue;
                if (number == tracking.season) currentCount = count;
                if (number > tracking.season) nextSeason = Math.min(nextSeason, number);
            }
            int nextEpisode = 1;
            if (tracking.episode < currentCount) {
                nextSeason = tracking.season;
                nextEpisode = tracking.episode + 1;
            }
            JSONObject aired = details.optJSONObject("last_episode_to_air");
            if (aired == null || nextSeason > aired.optInt("season_number") ||
                    (nextSeason == aired.optInt("season_number") && nextEpisode > aired.optInt("episode_number"))) return null;
            String api = Uri.parse(HOME + "/api/watch-url").buildUpon()
                    .appendQueryParameter("kind", "tv")
                    .appendQueryParameter("tmdbId", String.valueOf(tracking.id))
                    .appendQueryParameter("season", String.valueOf(nextSeason))
                    .appendQueryParameter("episode", String.valueOf(nextEpisode)).build().toString();
            String url = fetch(api).optString("url");
            return PlaybackData.https(url) ? new Next(url, tracking.at(nextSeason, nextEpisode)) : null;
        } catch (Exception unavailable) {
            return null;
        }
    }

    private static JSONObject fetch(String address) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
        connection.setConnectTimeout(5000);
        connection.setReadTimeout(5000);
        connection.setInstanceFollowRedirects(false);
        try {
            if (connection.getResponseCode() != 200) throw new IOException("Servizio non disponibile.");
            try (InputStream stream = connection.getInputStream()) {
                return new JSONObject(read(stream, 512 * 1024));
            }
        } finally {
            connection.disconnect();
        }
    }

    static String read(InputStream stream, int limit) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        int size;
        while ((size = stream.read(buffer)) != -1) {
            if (bytes.size() + size > limit) throw new IOException("Dati troppo grandi.");
            bytes.write(buffer, 0, size);
        }
        return new String(bytes.toByteArray(), StandardCharsets.UTF_8);
    }
}

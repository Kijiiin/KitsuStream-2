package app.kitsustream.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.Iterator;
import java.util.UUID;

final class PlaybackData {
    static boolean https(String value) {
        if (value == null || value.length() > 8192) return false;
        Uri uri = Uri.parse(value);
        return "https".equals(uri.getScheme()) && uri.getHost() != null && uri.getUserInfo() == null;
    }

    static JSONObject object(Object... fields) {
        JSONObject value = new JSONObject();
        try {
            for (int i = 0; i < fields.length; i += 2) {
                value.put((String) fields[i], fields[i + 1] == null ? JSONObject.NULL : fields[i + 1]);
            }
        } catch (JSONException error) {
            throw new IllegalArgumentException(error);
        }
        return value;
    }

    static final class Tracking {
        final String owner;
        final JSONObject target;
        final String kind;
        final long id;
        final int season;
        final int episode;
        final String key;

        private Tracking(String owner, JSONObject target) {
            this.owner = owner;
            this.target = target;
            kind = target.optString("kind");
            id = target.optLong("tmdbId");
            season = target.optInt("season");
            episode = target.optInt("episode");
            key = isEpisode() ? "tv:" + id + ":" + season + ":" + episode : "movie:" + id;
        }

        static Tracking parse(JSONObject request) {
            if (request == null) return null;
            String owner = request.optString("owner", "");
            JSONObject target = request.optJSONObject("target");
            if (owner.isEmpty() || owner.length() > 128 || target == null || target.optLong("tmdbId") <= 0 ||
                    target.optString("title").trim().isEmpty() || target.optString("title").length() > 500) return null;
            String kind = target.optString("kind");
            if (!"movie".equals(kind) &&
                    (!"tv".equals(kind) || target.optInt("season") <= 0 || target.optInt("episode") <= 0)) return null;
            JSONObject clean = object("kind", kind, "tmdbId", target.optLong("tmdbId"), "title", target.optString("title"),
                    "poster", target.isNull("poster") || target.optString("poster").length() > 2048 ?
                            null : target.optString("poster"));
            if ("tv".equals(kind)) {
                try {
                    clean.put("season", target.optInt("season")).put("episode", target.optInt("episode"));
                } catch (JSONException error) {
                    throw new IllegalArgumentException(error);
                }
            }
            return new Tracking(owner, clean);
        }

        Tracking at(int nextSeason, int nextEpisode) {
            return parse(object("owner", owner, "target", object("kind", kind, "tmdbId", id, "title", target.optString("title"),
                    "poster", target.opt("poster"), "season", nextSeason, "episode", nextEpisode)));
        }

        boolean isEpisode() { return "tv".equals(kind); }
    }

    static final class Outbox {
        private final SharedPreferences preferences;

        Outbox(Context context) {
            preferences = context.getSharedPreferences("kitsu-playback", Context.MODE_PRIVATE);
        }

        private String id(String owner, String key) { return owner.length() + ":" + owner + ":" + key; }

        boolean save(Tracking tracking, long seconds) {
            JSONObject value = object("key", tracking.key, "revision", UUID.randomUUID().toString(),
                    "target", tracking.target, "owner", tracking.owner, "seconds", seconds, "timestamp", System.currentTimeMillis());
            return preferences.edit().putString(id(tracking.owner, tracking.key), value.toString()).commit();
        }

        void completed(Tracking t) {
            preferences.edit().remove(id(t.owner,t.key)).apply();
        }

        JSONArray read(String owner) {
            JSONArray values = new JSONArray();
            for (String id : preferences.getAll().keySet()) {
                JSONObject value = readEntry(id);
                if (value != null && owner.equals(value.optString("owner"))) values.put(value);
            }
            return values;
        }

        void acknowledge(String owner, String key, String revision) {
            String id = id(owner, key);
            JSONObject value = readEntry(id);
            if (value != null && revision.equals(value.optString("revision"))) preferences.edit().remove(id).apply();
        }

        private JSONObject readEntry(String key) {
            try {
                String value = preferences.getString(key, null);
                return value == null ? null : new JSONObject(value);
            } catch (JSONException error) {
                return null;
            }
        }
    }

    static final class Next {
        final String url;
        final Tracking tracking;
        Next(String url, Tracking tracking) { this.url = url; this.tracking = tracking; }
        String label() { return "Stagione " + tracking.season + " · Episodio " + tracking.episode; }
    }
}

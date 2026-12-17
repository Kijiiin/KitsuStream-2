package app.kitsustream.mobile;

import android.net.Uri;
import androidx.media3.exoplayer.hls.playlist.*;
import androidx.media3.exoplayer.hls.playlist.HlsMultivariantPlaylist.*;
import java.util.*;

@androidx.annotation.OptIn(markerClass=androidx.media3.common.util.UnstableApi.class)
final class TrackMenu {
    static final String EMBEDDED = "@embedded";
    Uri video;
    // Keep only qualities which offer the same set of audio and subtitle tracks.
    final SortedMap<Integer,Uri> heights=new TreeMap<>(Collections.reverseOrder());
    String embeddedName;
    final Map<String,Rendition> audio = new LinkedHashMap<>();
    final Map<String,Rendition> subtitles = new LinkedHashMap<>();

    TrackMenu(Uri address, HlsPlaylist playlist) {
        video = address;
        if (!(playlist instanceof HlsMultivariantPlaylist)) {
            embeddedName = "Audio originale";
            return;
        }
        HlsMultivariantPlaylist master = (HlsMultivariantPlaylist) playlist;
        Variant variant = Collections.max(master.variants, Comparator.comparingInt(v -> v.format.bitrate));
        video = variant.url;
        List<Variant> sorted=new ArrayList<>(master.variants);
        sorted.sort(Comparator.comparingInt((Variant v)->v.format.bitrate).reversed());
        for(Variant v:sorted)if(v.format.height>0&&Objects.equals(v.audioGroupId,variant.audioGroupId)
                &&Objects.equals(v.subtitleGroupId,variant.subtitleGroupId)){
            heights.putIfAbsent(v.format.height,v.url);
        }
        for (Rendition r : master.audios) if (Objects.equals(r.groupId, variant.audioGroupId)) audio.put(key(r), r);
        for (Rendition r : master.subtitles) if (Objects.equals(r.groupId, variant.subtitleGroupId)) subtitles.put(key(r), r);
        if (audio.isEmpty() || master.muxedAudioFormat != null) {
            embeddedName = master.muxedAudioFormat != null && master.muxedAudioFormat.label != null
                    ? master.muxedAudioFormat.label : "Audio principale";
        }
    }

    private static String key(Rendition r) { return r.groupId + "\n" + r.name; }

    Map<String,String> labels(boolean forAudio) {
        Map<String,String> labels = new LinkedHashMap<>();
        if (forAudio && embeddedName != null) labels.put(EMBEDDED, embeddedName);
        (forAudio ? audio : subtitles).forEach((key,r) -> {
            String name = r.name;
            if ("Italian".equalsIgnoreCase(name)) name = "Italiano";
            else if ("English".equalsIgnoreCase(name)) name = "Inglese";
            labels.put(key, name);
        });
        return labels;
    }
}

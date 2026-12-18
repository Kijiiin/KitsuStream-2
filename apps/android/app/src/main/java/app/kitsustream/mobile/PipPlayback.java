package app.kitsustream.mobile;

final class PipPlayback {
    private static final long SOURCE_GRACE_MS = 2500;
    private String frame;
    private double duration;
    private long seen;
    private boolean playing;
    private int width = 16;
    private int height = 9;

    boolean update(String source, double length, boolean active, int videoWidth, int videoHeight, long now) {
        if (frame != null && !frame.equals(source) && now - seen < SOURCE_GRACE_MS &&
                (!active || length <= duration)) return false;
        int nextWidth = videoWidth > 0 && videoHeight > 0 ? videoWidth : width;
        int nextHeight = videoWidth > 0 && videoHeight > 0 ? videoHeight : height;
        boolean changed = !source.equals(frame) || active != playing || nextWidth != width || nextHeight != height;
        frame = source;
        duration = length;
        seen = now;
        playing = active;
        width = nextWidth;
        height = nextHeight;
        return changed;
    }

    boolean clear(String source) {
        if (source != null && !source.equals(frame)) return false;
        boolean changed = frame != null;
        frame = null;
        playing = false;
        seen = 0;
        duration = 0;
        return changed;
    }

    boolean matches(String source) { return source.equals(frame); }
    boolean isPlaying() { return playing; }
    int width() { return width; }
    int height() { return height; }
}

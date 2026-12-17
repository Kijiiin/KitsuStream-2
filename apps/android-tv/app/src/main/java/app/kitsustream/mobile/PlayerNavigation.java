package app.kitsustream.mobile;

import java.net.URI;
import java.util.Locale;

final class PlayerNavigation {
    private String expectedOrigin;
    private boolean committed;

    PlayerNavigation(String initialUrl) {
        expectedOrigin = origin(initialUrl);
    }

    boolean allow(String url, boolean serverRedirect) {
        String destination = origin(url);
        if (destination == null) return false;
        if (destination.equals(expectedOrigin)) return true;
        if (!committed && serverRedirect) {
            expectedOrigin = destination;
            return true;
        }
        return false;
    }

    boolean matches(String url) {
        return expectedOrigin != null && expectedOrigin.equals(origin(url));
    }

    void commit(String url) {
        if (matches(url)) committed = true;
    }

    private static String origin(String value) {
        try {
            URI uri = URI.create(value);
            String host = uri.getHost();
            if (!"https".equalsIgnoreCase(uri.getScheme()) || host == null || uri.getRawUserInfo() != null) return null;
            int port = uri.getPort();
            if (port == 0 || port > 65535) return null;
            return host.toLowerCase(Locale.ROOT) + ":" + (port == -1 ? 443 : port);
        } catch (IllegalArgumentException | NullPointerException invalid) {
            return null;
        }
    }
}

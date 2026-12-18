package app.kitsustream.mobile;

import android.app.Activity;
import android.app.PendingIntent;
import android.app.PictureInPictureParams;
import android.app.RemoteAction;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Rect;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.util.Rational;
import android.view.View;

import androidx.core.content.ContextCompat;

import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

/** Actions shown by Android when the user taps the picture-in-picture window. */
final class PipControls extends BroadcastReceiver implements AutoCloseable {
    enum Command {
        BACK(R.drawable.pip_back_10, "Indietro di 10 secondi", -10),
        PLAY(R.drawable.pip_play, "Riproduci", 0),
        PAUSE(R.drawable.pip_pause, "Pausa", 0),
        FORWARD(R.drawable.pip_forward_10, "Avanti di 10 secondi", 10),
        SKIP(R.drawable.pip_forward_85, "Avanti di 85 secondi", 85);

        final int icon, seconds;
        final String label;
        Command(int icon, String label, int seconds) {
            this.icon = icon;
            this.label = label;
            this.seconds = seconds;
        }
    }

    private final Activity host;
    private final String channel;
    private final Consumer<Command> handle;
    private final EnumMap<Command,RemoteAction> buttons = new EnumMap<>(Command.class);
    private boolean closed;

    PipControls(Activity host, Consumer<Command> handle) {
        this.host = host;
        this.handle = handle;
        // A button from the previous episode must never control a new one.
        channel = host.getPackageName() + ".pip." + UUID.randomUUID();
        ContextCompat.registerReceiver(host, this, new IntentFilter(channel), ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override public void onReceive(Context context, Intent intent) {
        if (closed || !channel.equals(intent.getAction()) || !host.isInPictureInPictureMode() ||
                host.isFinishing() || host.isDestroyed()) return;
        int id = intent.getIntExtra("command", -1);
        Command[] commands = Command.values();
        if (id >= 0 && id < commands.length) handle.accept(commands[id]);
    }

    private RemoteAction button(Command command) {
        return buttons.computeIfAbsent(command, key -> {
            Intent intent = new Intent(channel).setPackage(host.getPackageName()).putExtra("command", key.ordinal());
            PendingIntent tap = PendingIntent.getBroadcast(host, key.ordinal(), intent, PendingIntent.FLAG_IMMUTABLE);
            return new RemoteAction(Icon.createWithResource(host, key.icon), key.label, key.label, tap);
        });
    }

    List<RemoteAction> actions(boolean playing, int slots) {
        if (closed || slots < 1) return Collections.emptyList();
        List<RemoteAction> result = new ArrayList<>(4);
        if (slots >= 3) result.add(button(Command.BACK));
        result.add(button(playing ? Command.PAUSE : Command.PLAY));
        if (slots >= 2) result.add(button(Command.FORWARD));
        if (slots >= 4) result.add(button(Command.SKIP));
        return result;
    }

    PictureInPictureParams params(View video, int width, int height, boolean playing, boolean available) {
        PictureInPictureParams.Builder builder = new PictureInPictureParams.Builder();
        builder.setActions(available ? actions(playing, host.getMaxNumPictureInPictureActions())
                : Collections.emptyList());
        if (width > 0 && height > 0) {
            double ratio = (double) width / height;
            builder.setAspectRatio(ratio > 2.3 ? new Rational(23, 10)
                    : ratio < 0.44 ? new Rational(11, 25) : new Rational(width, height));
        }
        Rect bounds = new Rect();
        if (video.getGlobalVisibleRect(bounds) && !bounds.isEmpty()) builder.setSourceRectHint(bounds);
        if (Build.VERSION.SDK_INT >= 31) {
            builder.setAutoEnterEnabled(available && playing && !host.isInPictureInPictureMode());
        }
        return builder.build();
    }

    static PictureInPictureParams empty() {
        PictureInPictureParams.Builder builder = new PictureInPictureParams.Builder();
        builder.setActions(Collections.emptyList());
        if (Build.VERSION.SDK_INT >= 31) builder.setAutoEnterEnabled(false);
        return builder.build();
    }

    @Override public void close() {
        if (closed) return;
        closed = true;
        host.unregisterReceiver(this);
        for (RemoteAction button : buttons.values()) button.getActionIntent().cancel();
        buttons.clear();
    }
}

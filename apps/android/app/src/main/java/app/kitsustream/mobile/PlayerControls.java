package app.kitsustream.mobile;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;

final class PlayerControls {
    static final int BACKGROUND = Color.rgb(20, 17, 29);
    private static final int PANEL = Color.rgb(43, 34, 61);
    private static final int BORDER = Color.rgb(71, 57, 87);
    private static final int SOFT = Color.rgb(218, 198, 239);
    private static final int ACCENT = Color.rgb(229, 204, 255);
    private static final int INK = Color.rgb(39, 22, 57);

    private final Context context;
    final LinearLayout toolbar;
    final Button mark;
    final Button next;

    PlayerControls(Context context, Runnable confirm, Runnable advance) {
        this.context = context;
        toolbar = new LinearLayout(context);
        toolbar.setOrientation(LinearLayout.VERTICAL);
        toolbar.setBackgroundColor(BACKGROUND);
        toolbar.setPadding(dp(10), dp(6), dp(10), dp(8));


        LinearLayout row = row();
        mark = button("Segna come visto", false, confirm);
        next = button("Prossimo episodio", true, advance);
        next.setMaxLines(2);
        LinearLayout.LayoutParams markSize = new LinearLayout.LayoutParams(0, dp(52), 1f);
        markSize.setMarginEnd(dp(6));
        row.addView(mark, markSize);
        row.addView(next, new LinearLayout.LayoutParams(0, dp(52), 1.15f));
        LinearLayout.LayoutParams rowSize = new LinearLayout.LayoutParams(-1, -2);
        rowSize.topMargin = dp(6);
        toolbar.addView(row, rowSize);
    }

    Button addDownload(Runnable action) {
        Button download = button("Scarica MP4", false, action);
        download.setEnabled(false);
        LinearLayout.LayoutParams size = new LinearLayout.LayoutParams(-1, dp(44));
        size.topMargin = dp(6);
        toolbar.addView(download, size);
        return download;
    }

    void update(boolean canFinish, boolean saved, boolean waiting, String status, PlaybackData.Next following) {
        LinearLayout row = (LinearLayout) mark.getParent();
        row.setVisibility(canFinish || following != null ? View.VISIBLE : View.GONE);
        mark.setVisibility(canFinish ? View.VISIBLE : View.GONE);
        mark.setText(saved ? "✓ Segnato come visto" : status != null ? status : "✓ Segna come visto");
        mark.setEnabled(!saved && !waiting);
        next.setVisibility(following == null ? View.GONE : View.VISIBLE);
        next.setEnabled(!waiting);
        if (following != null) {
            next.setText("Prossimo episodio ›\n" + following.label());
            next.setContentDescription("Prossimo episodio, " + following.label());
        }
    }

    private Button button(String label, boolean primary, Runnable action) {
        Button button = new Button(context);
        button.setText(label);
        button.setTextSize(13);
        button.setTextColor(primary ? INK : SOFT);
        button.setAllCaps(false);
        button.setMinWidth(0);
        button.setMinimumWidth(0);
        button.setPadding(dp(6), 0, dp(6), 0);
        button.setStateListAnimator(null);
        GradientDrawable fill = surface(primary ? ACCENT : PANEL, primary ? ACCENT : BORDER, 11);
        button.setBackground(new RippleDrawable(ColorStateList.valueOf(0x224d246d), fill, null));
        button.setOnClickListener(view -> action.run());
        return button;
    }

    private LinearLayout row() {
        LinearLayout row = new LinearLayout(context);
        row.setGravity(Gravity.CENTER_VERTICAL);
        return row;
    }

    private GradientDrawable surface(int fill, int border, int radius) {
        GradientDrawable surface = new GradientDrawable();
        surface.setColor(fill);
        surface.setStroke(dp(1), border);
        surface.setCornerRadius(dp(radius));
        return surface;
    }

    private int dp(int value) {
        return Math.round(context.getResources().getDisplayMetrics().density * value);
    }
}

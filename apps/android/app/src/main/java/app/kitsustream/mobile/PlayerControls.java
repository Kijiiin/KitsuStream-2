package app.kitsustream.mobile;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

final class PlayerControls {
    static final int BACKGROUND = Color.rgb(20, 17, 29);
    private static final int PANEL = Color.rgb(43, 34, 61);
    private static final int BORDER = Color.rgb(71, 57, 87);
    private static final int TEXT = Color.rgb(249, 242, 255);
    private static final int SOFT = Color.rgb(218, 198, 239);
    private static final int ACCENT = Color.rgb(229, 204, 255);
    private static final int INK = Color.rgb(39, 22, 57);

    private final Context context;
    private final FrameLayout root;
    final LinearLayout toolbar;
    final Button mark;
    final Button next;
    private LinearLayout popup;

    PlayerControls(Context context, FrameLayout root, Runnable back, Runnable confirm, Runnable advance) {
        this.context = context;
        this.root = root;
        toolbar = new LinearLayout(context);
        toolbar.setOrientation(LinearLayout.VERTICAL);
        toolbar.setBackgroundColor(BACKGROUND);
        toolbar.setPadding(dp(10), dp(6), dp(10), dp(8));
        Button backButton = button("‹  Torna a KitsuStream", false, back);
        toolbar.addView(backButton, new LinearLayout.LayoutParams(-1, dp(44)));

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

    void update(boolean canFinish, boolean saved, boolean waiting, PlaybackData.Next following) {
        LinearLayout row = (LinearLayout) mark.getParent();
        row.setVisibility(canFinish || following != null ? View.VISIBLE : View.GONE);
        mark.setVisibility(canFinish ? View.VISIBLE : View.GONE);
        mark.setText(saved ? "✓ Segnato come visto" : "✓ Segna come visto");
        mark.setEnabled(!saved);
        next.setVisibility(following == null ? View.GONE : View.VISIBLE);
        next.setEnabled(!waiting);
        if (following != null) {
            next.setText("Prossimo episodio ›\n" + following.label());
            next.setContentDescription("Prossimo episodio, " + following.label());
        }
    }

    void prompt(String title, String subtitle, String primary, Runnable primaryClick, Runnable dismiss) {
        hidePrompt();
        popup = new LinearLayout(context);
        popup.setOrientation(LinearLayout.VERTICAL);
        popup.setPadding(dp(12), dp(8), dp(12), dp(10));
        popup.setBackground(surface(PANEL, BORDER, 15));
        popup.setElevation(dp(9));
        popup.setClickable(true);

        LinearLayout header = row();
        TextView heading = text(title, 16, TEXT);
        heading.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        header.addView(heading, new LinearLayout.LayoutParams(0, -2, 1));
        Button close = button("×", false, dismiss);
        close.setTextSize(21);
        close.setContentDescription("Nascondi il popup");
        header.addView(close, new LinearLayout.LayoutParams(dp(44), dp(44)));
        popup.addView(header, new LinearLayout.LayoutParams(-1, -2));

        if (subtitle != null && !subtitle.isEmpty()) {
            popup.addView(text(subtitle, 13, SOFT), new LinearLayout.LayoutParams(-1, -2));
        }
        if (primary != null) {
            LinearLayout actions = row();
            Button proceed = button(primary, true, primaryClick);
            LinearLayout.LayoutParams proceedSize = new LinearLayout.LayoutParams(0, dp(46), 1.35f);
            proceedSize.setMarginEnd(dp(7));
            actions.addView(proceed, proceedSize);
            actions.addView(button("Più tardi", false, dismiss), new LinearLayout.LayoutParams(0, dp(46), 1f));
            LinearLayout.LayoutParams actionSize = new LinearLayout.LayoutParams(-1, -2);
            actionSize.topMargin = dp(8);
            popup.addView(actions, actionSize);
        }

        FrameLayout.LayoutParams size = new FrameLayout.LayoutParams(dp(350), -2, Gravity.BOTTOM | Gravity.END);
        size.setMarginEnd(dp(10));
        size.bottomMargin = dp(62);
        root.addView(popup, size);
        fitPrompt();
        popup.bringToFront();
        heading.announceForAccessibility(title);
    }

    void fitPrompt() {
        if (popup == null) return;
        FrameLayout.LayoutParams size = (FrameLayout.LayoutParams) popup.getLayoutParams();
        int available = root.getWidth() - root.getPaddingStart() - root.getPaddingEnd() - dp(20);
        size.width = Math.min(dp(350), available > 0 ? available : dp(310));
        popup.setLayoutParams(size);
        popup.bringToFront();
    }

    void hidePrompt() {
        if (popup == null) return;
        root.removeView(popup);
        popup = null;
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

    private TextView text(String value, int size, int color) {
        TextView view = new TextView(context);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        return view;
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

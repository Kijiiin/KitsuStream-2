package app.kitsustream.mobile;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.graphics.drawable.StateListDrawable;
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
    private final Button backButton;
    private final Button rewind;
    private final Button play;
    private final Button forward;
    private LinearLayout popup;
    private View previousFocus;

    void updateMedia(boolean paused) {
        rewind.setEnabled(true);
        play.setEnabled(true);
        forward.setEnabled(true);
        String label = paused ? "▶ Riproduci" : "Ⅱ Pausa";
        if (!label.contentEquals(play.getText())) {
            play.setText(label);
            play.setContentDescription(paused ? "Riproduci" : "Metti in pausa");
        }
    }

    boolean hasPrompt() { return popup != null; }


    PlayerControls(Context context, FrameLayout root, Runnable back, Runnable confirm, Runnable advance,
            Runnable seekBack, Runnable togglePlay, Runnable seekForward, Runnable expand) {
        this.context = context;
        this.root = root;
        toolbar = new LinearLayout(context);
        toolbar.setOrientation(LinearLayout.HORIZONTAL);
        toolbar.setGravity(Gravity.CENTER_VERTICAL);
        toolbar.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{0xFF15101E, 0xFF221633, 0xFF15101E}));
        toolbar.setPadding(dp(16), dp(7), dp(16), dp(7));

        backButton = button("‹ Indietro", false, back);
        rewind = button("−10 s", false, seekBack);
        play = button("▶ Riproduci", true, togglePlay);
        forward = button("+10 s", false, seekForward);
        mark = button("Segna come visto", false, confirm);
        next = button("Prossimo episodio", true, advance);
        next.setMaxLines(2);
        rewind.setEnabled(false);
        play.setEnabled(false);
        forward.setEnabled(false);

        addControl(backButton, 0.94f);
        addControl(rewind, 0.62f);
        addControl(play, 1f);
        addControl(forward, 0.62f);
        Button fullscreen = button("Schermo intero", false, expand);
        fullscreen.setMaxLines(2);
        addControl(fullscreen, 1.32f);
        addControl(mark, 1.3f);
        addControl(next, 1.6f);
    }

    boolean actionsFocused() { return toolbar.hasFocus() || (popup != null && popup.hasFocus()); }

    void focusActions() {
        (play.isEnabled() ? play : backButton).requestFocus();
    }

    void moveInPrompt(int key) {
        if (popup == null) return;
        View selected = popup.findFocus();
        if (selected == null) {
            popup.requestFocus();
            return;
        }
        int direction = switch (key) {
            case android.view.KeyEvent.KEYCODE_DPAD_LEFT -> View.FOCUS_LEFT;
            case android.view.KeyEvent.KEYCODE_DPAD_RIGHT -> View.FOCUS_RIGHT;
            case android.view.KeyEvent.KEYCODE_DPAD_UP -> View.FOCUS_UP;
            default -> View.FOCUS_DOWN;
        };
        View next = android.view.FocusFinder.getInstance().findNextFocus(popup, selected, direction);
        if (next != null) next.requestFocus();
    }

    private void addControl(Button control, float weight) {
        LinearLayout.LayoutParams size = new LinearLayout.LayoutParams(0, dp(47), weight);
        if (toolbar.getChildCount() != 0) size.setMarginStart(dp(6));
        toolbar.addView(control, size);
    }

    void update(boolean canFinish, boolean saved, boolean waiting, PlaybackData.Next following) {

        mark.setVisibility(canFinish ? View.VISIBLE : View.GONE);
        mark.setText(saved ? "✓ Visto" : "Segna come visto");
        mark.setContentDescription(saved ? "Segnato come visto" : "Segna come visto");
        mark.setEnabled(!saved);
        next.setVisibility(following == null ? View.GONE : View.VISIBLE);
        next.setEnabled(!waiting);
        if (following != null) {
            next.setText("Successivo ›\n" + following.label());
            next.setContentDescription("Prossimo episodio, " + following.label());
        }
    }

    void prompt(String title, String subtitle, String primary, Runnable primaryClick, Runnable dismiss) {
        hidePrompt();
        previousFocus = root.findFocus();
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

        close.requestFocus();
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
        if (previousFocus != null && previousFocus.isShown() && previousFocus.isEnabled()) previousFocus.requestFocus();
        previousFocus = null;
    }

    private Button button(String label, boolean primary, Runnable action) {
        Button button = new Button(context);
        button.setText(label);
        button.setTextSize(14);
        button.setFocusable(true);
        button.setTextColor(primary ? INK : SOFT);
        button.setAllCaps(false);
        button.setMinWidth(0);
        button.setMinimumWidth(0);
        button.setPadding(dp(6), 0, dp(6), 0);
        button.setStateListAnimator(null);
        GradientDrawable fill = surface(primary ? ACCENT : 0xFF2A2136, primary ? ACCENT : 0xFF574465, 12);
        StateListDrawable states = new StateListDrawable();
        GradientDrawable focus = surface(primary ? ACCENT : 0xFF433153, TEXT, 12);
        focus.setStroke(dp(4), 0xFFF5E1FF);
        states.addState(new int[] {-android.R.attr.state_enabled}, surface(BACKGROUND, BORDER, 11));
        states.addState(new int[] {android.R.attr.state_focused}, focus);
        states.addState(new int[0], fill);
        button.setTextColor(new ColorStateList(
                new int[][] {new int[] {-android.R.attr.state_enabled}, new int[0]},
                new int[] {SOFT, primary ? INK : SOFT}));
        button.setBackground(new RippleDrawable(ColorStateList.valueOf(0x224d246d), states, null));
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

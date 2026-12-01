package com.termwise.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

/* Home-screen widget: shows cards due and the study streak. The page sends fresh numbers through the bridge
   (updateWidget); if they're from an earlier day, the widget simply invites the learner to open the app. */
public class Widget extends AppWidgetProvider {

    static void save(Context c, int due, int streak, int done, int goal, long day) {
        Reminder.prefs(c).edit().putInt("wDue", due).putInt("wStreak", streak).putInt("wDone", done)
                .putInt("wGoal", goal).putLong("wDay", day).apply();
        refresh(c);
    }

    static void refresh(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, Widget.class));
        if (ids != null && ids.length > 0) render(c, m, ids);
    }

    static void render(Context c, AppWidgetManager m, int[] ids) {
        SharedPreferences p = Reminder.prefs(c);
        boolean fresh = p.getLong("wDay", -1) == Reminder.today();
        int due = p.getInt("wDue", 0), streak = p.getInt("wStreak", 0), done = p.getInt("wDone", 0), goal = p.getInt("wGoal", 20);
        String big = !fresh ? "Ready to study?" : due == 0 ? "All caught up" : due + (due == 1 ? " card due" : " cards due");
        String sub = (fresh && goal > 0 ? (done >= goal ? "Goal met" : "Goal " + done + "/" + goal) : "Tap to open")
                + (streak > 0 ? "  ·  " + streak + "-day streak" : "");
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent tap = PendingIntent.getActivity(c, 3, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        for (int id : ids) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
            v.setTextViewText(R.id.w_due, big);
            v.setTextViewText(R.id.w_sub, sub);
            v.setOnClickPendingIntent(R.id.w_root, tap);
            v.setContentDescription(R.id.w_root, "Lamplight PN: " + big + ". " + sub);
            m.updateAppWidget(id, v);
        }
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { render(c, m, ids); }
}

package com.termwise.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import java.util.Calendar;
import java.util.TimeZone;

/* One optional daily study reminder. It uses an inexact alarm window (no exact-alarm permission), is skipped on days the
   learner has already studied, rotates a few neutral messages and is re-armed after a reboot or app update. */
public class Reminder extends BroadcastReceiver {
    static final String ACTION = "com.termwise.app.REMIND";
    static final String CHANNEL = "study_reminder";
    private static final String[] MSG = {
            "A few cards are ready when you are.",
            "Two minutes of review keeps your streak going.",
            "Quick check-in: a short Lamplight PN session is waiting.",
            "Ready for a few NCLEX-PN questions?"
    };

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("termwise", Context.MODE_PRIVATE); }

    /* Same day number as the page: days since 1970 in local time. */
    static long today() { long now = System.currentTimeMillis(); return (now + TimeZone.getDefault().getOffset(now)) / 86400000L; }

    static PendingIntent alarmIntent(Context c) {
        Intent i = new Intent(c, Reminder.class).setAction(ACTION);
        return PendingIntent.getBroadcast(c, 1, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /* Arms the next reminder at the saved time (today if it's still ahead, otherwise tomorrow). Does nothing when off. */
    static void arm(Context c) {
        SharedPreferences p = prefs(c);
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        am.cancel(alarmIntent(c));
        int mins = p.getInt("remindAt", -1);
        if (mins < 0) return;
        Calendar t = Calendar.getInstance();
        t.set(Calendar.HOUR_OF_DAY, mins / 60); t.set(Calendar.MINUTE, mins % 60); t.set(Calendar.SECOND, 0); t.set(Calendar.MILLISECOND, 0);
        if (t.getTimeInMillis() <= System.currentTimeMillis() + 60000) t.add(Calendar.DAY_OF_YEAR, 1);
        // Inexact but allowed to fire while the phone is idle (Doze), so the reminder isn't held back for hours.
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t.getTimeInMillis(), alarmIntent(c));
    }

    static void set(Context c, int minutesOfDay) { prefs(c).edit().putInt("remindAt", minutesOfDay).apply(); arm(c); }
    static void off(Context c) { prefs(c).edit().putInt("remindAt", -1).apply(); arm(c); }
    static void studied(Context c, long day) { prefs(c).edit().putLong("studiedDay", day).apply(); }

    static void channel(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && nm.getNotificationChannel(CHANNEL) == null)
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Study reminder", NotificationManager.IMPORTANCE_DEFAULT));
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        String a = intent.getAction();
        if (ACTION.equals(a)) {
            arm(c); // schedule tomorrow's first, so a failure below never stops future reminders
            SharedPreferences p = prefs(c);
            if (p.getInt("remindAt", -1) < 0 || p.getLong("studiedDay", -1) == today()) return;
            if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) return;
            int n = (p.getInt("msgIdx", 0) + 1) % MSG.length;
            p.edit().putInt("msgIdx", n).apply();
            channel(c);
            Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent tap = PendingIntent.getActivity(c, 2, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            Notification note = new Notification.Builder(c, CHANNEL)
                    .setSmallIcon(R.drawable.ic_stat)
                    .setContentTitle("Lamplight PN")
                    .setContentText(MSG[n])
                    .setContentIntent(tap)
                    .setAutoCancel(true)
                    .build();
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(7, note);
        } else if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) {
            arm(c);
        }
    }
}

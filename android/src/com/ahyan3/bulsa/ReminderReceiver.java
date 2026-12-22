package com.ahyan3.bulsa;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Shows the 9 AM (Manila) due reminder from the last list the app saved, then sets the next one. */
public final class ReminderReceiver extends BroadcastReceiver {
    static final String ACTION_REMIND = "com.ahyan3.bulsa.REMIND";
    static final String CHANNEL = "dues";
    static final int NOTIFICATION_ID = 1;
    private static final String KEY = "dues";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (ACTION_REMIND.equals(intent.getAction())) notifyDues(context);
        schedule(context);
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("bulsa", Context.MODE_PRIVATE);
    }

    static List<Dues.Due> parse(String json) throws JSONException {
        JSONArray array = new JSONArray(json);
        List<Dues.Due> dues = new ArrayList<>();
        for (int i = 0; i < array.length(); i++) {
            JSONObject o = array.getJSONObject(i);
            dues.add(new Dues.Due(LocalDate.parse(o.getString("date")), o.getLong("centavos"), o.getString("name")));
        }
        return dues;
    }

    /** Returns how many dues were saved. */
    static int save(Context context, String json) {
        try {
            int count = parse(json).size();
            prefs(context).edit().putString(KEY, json).apply();
            schedule(context);
            return count;
        } catch (JSONException | RuntimeException e) {
            return 0; // Keep the last good list.
        }
    }

    static void clear(Context context) {
        prefs(context).edit().remove(KEY).apply();
        context.getSystemService(NotificationManager.class).cancel(NOTIFICATION_ID);
        context.getSystemService(AlarmManager.class).cancel(alarm(context));
    }

    private static PendingIntent alarm(Context context) {
        Intent intent = new Intent(context, ReminderReceiver.class).setAction(ACTION_REMIND);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void schedule(Context context) {
        if (!prefs(context).contains(KEY)) return;
        long at = Dues.nextReminder(ZonedDateTime.now()).toInstant().toEpochMilli();
        context.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm(context));
    }

    private static void notifyDues(Context context) {
        Dues.Message message;
        try {
            message = Dues.message(parse(prefs(context).getString(KEY, "[]")), LocalDate.now(Dues.MANILA));
        } catch (JSONException | RuntimeException e) {
            return;
        }
        if (message == null) return;

        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(
                CHANNEL, context.getString(R.string.channel_dues), NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(
                context, 0, new Intent(context, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        // Amounts stay hidden on a locked screen that hides sensitive notifications.
        manager.notify(NOTIFICATION_ID, new Notification.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_notify)
                .setColor(context.getColor(R.color.brand))
                .setContentTitle(message.title)
                .setContentText(message.text)
                .setStyle(new Notification.BigTextStyle().bigText(message.text))
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setContentIntent(open)
                .setAutoCancel(true)
                .build());
    }
}

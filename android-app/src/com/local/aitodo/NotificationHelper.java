package com.local.aitodo;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

public final class NotificationHelper {
    public static final String CHANNEL_DUE = "todo_due_alerts";
    public static final String CHANNEL_SUMMARY = "todo_summary";

    private NotificationHelper() {}

    public static void ensureChannels(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;

        NotificationChannel dueChannel = new NotificationChannel(
                CHANNEL_DUE,
                "Task Due Reminders",
                NotificationManager.IMPORTANCE_HIGH
        );
        dueChannel.setDescription("Alerts when tasks are due soon or overdue");
        dueChannel.enableVibration(true);
        nm.createNotificationChannel(dueChannel);

        NotificationChannel summaryChannel = new NotificationChannel(
                CHANNEL_SUMMARY,
                "To-Do Status & Summaries",
                NotificationManager.IMPORTANCE_DEFAULT
        );
        summaryChannel.setDescription("Manual check summaries and export confirmations");
        nm.createNotificationChannel(summaryChannel);
    }

    public static void postTaskAlert(Context ctx, int id, String title, String body, String channelId) {
        ensureChannels(ctx);
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;

        Intent openIntent = new Intent(ctx, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(
                ctx,
                id,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification.Builder builder = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                ? new Notification.Builder(ctx, channelId)
                : new Notification.Builder(ctx);

        builder.setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setContentIntent(pi);

        nm.notify(id, builder.build());
    }
}

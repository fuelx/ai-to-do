package com.local.aitodo;

import android.content.Context;
import android.content.SharedPreferences;

public final class Prefs {
    private static final String NAME = "ai_todo_prefs";
    private static final String KEY_SERVER_URL = "server_url";
    private static final String KEY_NOTIFY_ENABLED = "notify_enabled";
    private static final String KEY_LEAD_MINUTES = "lead_minutes";

    public static final String DEFAULT_SERVER_URL = "http://localhost:3000";
    public static final int DEFAULT_LEAD_MINUTES = 60;

    private Prefs() {}

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(NAME, Context.MODE_PRIVATE);
    }

    public static String getServerUrl(Context ctx) {
        String url = prefs(ctx).getString(KEY_SERVER_URL, DEFAULT_SERVER_URL);
        if (url == null || url.trim().isEmpty()) return DEFAULT_SERVER_URL;
        return url.trim().replaceAll("/+$", "");
    }

    public static void setServerUrl(Context ctx, String url) {
        String cleaned = (url == null || url.trim().isEmpty())
                ? DEFAULT_SERVER_URL
                : url.trim().replaceAll("/+$", "");
        prefs(ctx).edit().putString(KEY_SERVER_URL, cleaned).apply();
    }

    public static boolean isNotificationsEnabled(Context ctx) {
        return prefs(ctx).getBoolean(KEY_NOTIFY_ENABLED, true);
    }

    public static void setNotificationsEnabled(Context ctx, boolean enabled) {
        prefs(ctx).edit().putBoolean(KEY_NOTIFY_ENABLED, enabled).apply();
    }

    public static int getLeadMinutes(Context ctx) {
        return prefs(ctx).getInt(KEY_LEAD_MINUTES, DEFAULT_LEAD_MINUTES);
    }

    public static void setLeadMinutes(Context ctx, int minutes) {
        prefs(ctx).edit().putInt(KEY_LEAD_MINUTES, Math.max(5, minutes)).apply();
    }

    public static boolean wasNotified(Context ctx, String taskId, String dueKey) {
        return prefs(ctx).getBoolean("notified_" + taskId + "_" + dueKey, false);
    }

    public static void markNotified(Context ctx, String taskId, String dueKey) {
        prefs(ctx).edit().putBoolean("notified_" + taskId + "_" + dueKey, true).apply();
    }
}

package com.local.aitodo;

import android.content.Context;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

public final class TaskPoller {
    private TaskPoller() {}

    public static final class PollResult {
        public final boolean serverReachable;
        public final int openCount;
        public final int dueAlertCount;
        public final String message;

        public PollResult(boolean serverReachable, int openCount, int dueAlertCount, String message) {
            this.serverReachable = serverReachable;
            this.openCount = openCount;
            this.dueAlertCount = dueAlertCount;
            this.message = message;
        }
    }

    public static PollResult checkAndNotify(Context ctx, boolean postSummaryAlways) {
        if (!Prefs.isNotificationsEnabled(ctx) && !postSummaryAlways) {
            return new PollResult(true, 0, 0, "Notifications disabled");
        }

        String baseUrl = Prefs.getServerUrl(ctx);
        int leadMinutes = Prefs.getLeadMinutes(ctx);

        try {
            String rawJson = httpGet(baseUrl + "/api/tasks", 5000);
            JSONArray tasks = new JSONArray(rawJson);

            long nowMs = System.currentTimeMillis();
            long windowMs = leadMinutes * 60L * 1000L;
            String todayStr = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(nowMs));

            int openCount = 0;
            int triggered = 0;
            List<String> dueTitles = new ArrayList<>();

            for (int i = 0; i < tasks.length(); i++) {
                JSONObject task = tasks.getJSONObject(i);
                String status = task.optString("status", "todo");
                if ("done".equalsIgnoreCase(status)) continue;
                openCount++;

                String id = task.optString("id", String.valueOf(i));
                String title = task.optString("title", "Untitled task");
                String priority = task.optString("priority", "medium").toUpperCase(Locale.US);
                String due = task.isNull("due") ? "" : task.optString("due", "").trim();
                if (due.isEmpty()) continue;

                DueEvaluation eval = evaluateDue(due, nowMs, windowMs, todayStr);
                if (!eval.shouldNotify) continue;

                dueTitles.add(title);

                if (postSummaryAlways || !Prefs.wasNotified(ctx, id, eval.dedupKey)) {
                    String alertTitle = eval.overdue
                            ? "Overdue Task (" + priority + ")"
                            : "Due Soon (" + priority + ")";
                    String alertBody = title + " — Due: " + due.replace('T', ' ');
                    int notifId = Math.abs((id + "_" + eval.dedupKey).hashCode());
                    if (notifId == 0) notifId = 1000 + i;

                    NotificationHelper.postTaskAlert(
                            ctx,
                            notifId,
                            alertTitle,
                            alertBody,
                            NotificationHelper.CHANNEL_DUE
                    );
                    Prefs.markNotified(ctx, id, eval.dedupKey);
                    triggered++;
                }
            }

            if (postSummaryAlways) {
                String summary = openCount == 0
                        ? "All tasks complete! No pending items."
                        : openCount + " active task(s), " + dueTitles.size() + " due soon/overdue.";
                NotificationHelper.postTaskAlert(
                        ctx,
                        9001,
                        "AI To-Do Sync Complete",
                        summary,
                        NotificationHelper.CHANNEL_SUMMARY
                );
                return new PollResult(true, openCount, triggered, summary);
            }

            return new PollResult(true, openCount, triggered, "Checked " + openCount + " active tasks");
        } catch (Exception e) {
            if (postSummaryAlways) {
                String msg = "Could not reach " + baseUrl + ". Run ./start.sh in Termux.";
                NotificationHelper.postTaskAlert(
                        ctx,
                        9002,
                        "AI To-Do Server Offline",
                        msg,
                        NotificationHelper.CHANNEL_SUMMARY
                );
                return new PollResult(false, 0, 0, msg);
            }
            return new PollResult(false, 0, 0, e.getMessage());
        }
    }

    private static final class DueEvaluation {
        final boolean shouldNotify;
        final boolean overdue;
        final String dedupKey;

        DueEvaluation(boolean shouldNotify, boolean overdue, String dedupKey) {
            this.shouldNotify = shouldNotify;
            this.overdue = overdue;
            this.dedupKey = dedupKey;
        }
    }

    private static DueEvaluation evaluateDue(String due, long nowMs, long windowMs, String todayStr) {
        try {
            if (due.length() == 10) {
                // Date-only task YYYY-MM-DD: notify on or after that date
                int cmp = due.compareTo(todayStr);
                if (cmp < 0) {
                    return new DueEvaluation(true, true, due + "_overdue");
                }
                if (cmp == 0) {
                    return new DueEvaluation(true, false, due + "_today");
                }
                return new DueEvaluation(false, false, due);
            }

            String normalized = due.replace(' ', 'T');
            if (normalized.length() >= 16) {
                normalized = normalized.substring(0, 16);
            }
            SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.US);
            Date parsed = sdf.parse(normalized);
            if (parsed == null) return new DueEvaluation(false, false, due);

            long dueMs = parsed.getTime();
            if (dueMs <= nowMs) {
                return new DueEvaluation(true, true, normalized + "_overdue");
            }
            if (dueMs - nowMs <= windowMs) {
                return new DueEvaluation(true, false, normalized + "_soon");
            }
            return new DueEvaluation(false, false, normalized);
        } catch (Exception ignored) {
            return new DueEvaluation(false, false, due);
        }
    }

    private static String httpGet(String urlString, int timeoutMs) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(urlString).openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(timeoutMs);
        conn.setReadTimeout(timeoutMs);

        int code = conn.getResponseCode();
        if (code < 200 || code >= 300) {
            throw new IllegalStateException("HTTP " + code);
        }

        try (BufferedReader br = new BufferedReader(
                new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line);
            }
            return sb.toString();
        } finally {
            conn.disconnect();
        }
    }
}

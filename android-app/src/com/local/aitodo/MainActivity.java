package com.local.aitodo;

import android.Manifest;
import android.animation.ArgbEvaluator;
import android.animation.ValueAnimator;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.MediaStore;
import android.text.InputType;
import android.view.MotionEvent;
import android.widget.ScrollView;
import android.view.View;
import android.view.animation.DecelerateInterpolator;
import android.view.animation.OvershootInterpolator;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    private static final int REQ_NOTIF_PERM = 101;
    private static final int REQ_FILE_CHOOSER = 102;

    private WebView webView;
    private ProgressBar progressBar;
    private LinearLayout rootLayout;
    private LinearLayout topBar;
    private TextView topTitle;
    private LinearLayout offlineOverlay;
    private TextView offlineDetails;
    private ValueCallback<Uri[]> filePathCallback;
    private boolean currentDarkTheme = true;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        NotificationHelper.ensureChannels(this);
        requestNotificationPermissionIfNeeded();
        ReminderReceiver.scheduleNext(this);

        webView = findViewById(R.id.webView);
        progressBar = findViewById(R.id.progressBar);
        rootLayout = findViewById(R.id.rootLayout);
        topBar = findViewById(R.id.topBar);
        topTitle = findViewById(R.id.topTitle);
        offlineOverlay = findViewById(R.id.offlineOverlay);
        offlineDetails = findViewById(R.id.offlineDetails);

        Button btnCheckDue = findViewById(R.id.btnCheckDue);
        Button btnReload = findViewById(R.id.btnReload);
        Button btnSettings = findViewById(R.id.btnSettings);
        Button btnRetry = findViewById(R.id.btnRetry);

        setupWebView();
        loadConfiguredServer();

        btnCheckDue.setOnClickListener(v -> runManualNotificationCheck());
        btnReload.setOnClickListener(v -> {
            webView.clearCache(false);
            loadConfiguredServer();
        });
        btnRetry.setOnClickListener(v -> loadConfiguredServer());
        btnSettings.setOnClickListener(v -> showSetupDialog());

        attachPressAnimation(btnCheckDue);
        attachPressAnimation(btnReload);
        attachPressAnimation(btnSettings);
        attachPressAnimation(btnRetry);
    }

    private void attachPressAnimation(View target) {
        target.setOnTouchListener((v, event) -> {
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    v.animate().scaleX(0.93f).scaleY(0.93f).setDuration(90)
                            .setInterpolator(new DecelerateInterpolator()).start();
                    break;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    v.animate().scaleX(1f).scaleY(1f).setDuration(180)
                            .setInterpolator(new OvershootInterpolator(2.0f)).start();
                    break;
            }
            return false;
        });
    }

    private void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF_PERM);
            }
        }
    }

    private void setupWebView() {
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setAllowFileAccess(true);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                progressBar.animate().alpha(0f).setDuration(180).withEndAction(() -> {
                    progressBar.setVisibility(View.GONE);
                    progressBar.setAlpha(1f);
                }).start();
                if (offlineOverlay.getVisibility() != View.VISIBLE && webView.getAlpha() < 0.99f) {
                    webView.setTranslationY(18f);
                    webView.animate()
                            .alpha(1f)
                            .translationY(0f)
                            .setDuration(260)
                            .setInterpolator(new DecelerateInterpolator())
                            .start();
                }
                // Run silent due check whenever board loads
                Executors.newSingleThreadExecutor().execute(() ->
                        TaskPoller.checkAndNotify(getApplicationContext(), false));
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    showOfflineScreen(Prefs.getServerUrl(MainActivity.this));
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (newProgress < 100) {
                    progressBar.animate().cancel();
                    progressBar.setAlpha(1f);
                    progressBar.setVisibility(View.VISIBLE);
                    progressBar.setProgress(newProgress);
                } else {
                    progressBar.animate().alpha(0f).setDuration(180).withEndAction(() -> {
                        progressBar.setVisibility(View.GONE);
                        progressBar.setAlpha(1f);
                    }).start();
                }
            }

            @Override
            public boolean onShowFileChooser(
                    WebView webView,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams fileChooserParams) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                try {
                    startActivityForResult(
                            Intent.createChooser(intent, "Select .json or .txt file"),
                            REQ_FILE_CHOOSER
                    );
                } catch (Exception e) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "No file picker available", Toast.LENGTH_SHORT).show();
                    return false;
                }
                return true;
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER && filePathCallback != null) {
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null && data.getData() != null) {
                results = new Uri[]{data.getData()};
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    private void loadConfiguredServer() {
        String url = Prefs.getServerUrl(this);
        if (offlineOverlay.getVisibility() == View.VISIBLE) {
            offlineOverlay.animate().alpha(0f).setDuration(160).withEndAction(() -> {
                offlineOverlay.setVisibility(View.GONE);
                offlineOverlay.setAlpha(1f);
            }).start();
        }
        webView.setVisibility(View.VISIBLE);
        webView.setAlpha(0f);
        webView.loadUrl(url);
    }

    private void showOfflineScreen(String url) {
        offlineDetails.setText("Could not connect to " + url + "\n\nStart Termux and run:\ncd /root/ai-todo && ./start.sh");
        if (offlineOverlay.getVisibility() != View.VISIBLE) {
            offlineOverlay.setAlpha(0f);
            offlineOverlay.setTranslationY(24f);
            offlineOverlay.setVisibility(View.VISIBLE);
            offlineOverlay.animate()
                    .alpha(1f)
                    .translationY(0f)
                    .setDuration(240)
                    .setInterpolator(new DecelerateInterpolator())
                    .start();
        }
    }

    private void runManualNotificationCheck() {
        Toast.makeText(this, "Checking tasks & sending notification…", Toast.LENGTH_SHORT).show();
        Executors.newSingleThreadExecutor().execute(() -> {
            TaskPoller.PollResult res = TaskPoller.checkAndNotify(getApplicationContext(), true);
            runOnUiThread(() -> Toast.makeText(MainActivity.this, res.message, Toast.LENGTH_LONG).show());
        });
    }

    private void showSetupDialog() {
        ScrollView scroll = new ScrollView(this);
        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (18 * getResources().getDisplayMetrics().density);
        container.setPadding(pad, pad, pad, pad);
        scroll.addView(container);

        TextView urlLabel = new TextView(this);
        urlLabel.setText("Server URL (default http://localhost:3000)");
        container.addView(urlLabel);

        EditText urlInput = new EditText(this);
        urlInput.setText(Prefs.getServerUrl(this));
        urlInput.setSingleLine(true);
        container.addView(urlInput);

        TextView geminiLabel = new TextView(this);
        geminiLabel.setText("Gemini API Key (optional, stored on device only)");
        geminiLabel.setPadding(0, pad / 2, 0, 0);
        container.addView(geminiLabel);

        EditText geminiKeyInput = new EditText(this);
        geminiKeyInput.setHint("AIza...");
        geminiKeyInput.setText(Prefs.getGeminiApiKey(this));
        geminiKeyInput.setSingleLine(true);
        geminiKeyInput.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        container.addView(geminiKeyInput);

        Button getKeyBtn = new Button(this);
        getKeyBtn.setText("Sign in with Google & Get Key ↗");
        getKeyBtn.setAllCaps(false);
        getKeyBtn.setOnClickListener(v -> openUrlInBrowser("https://aistudio.google.com/apikey"));
        container.addView(getKeyBtn);

        TextView modelLabel = new TextView(this);
        modelLabel.setText("Gemini Model");
        modelLabel.setPadding(0, pad / 2, 0, 0);
        container.addView(modelLabel);

        EditText modelInput = new EditText(this);
        modelInput.setText(Prefs.getGeminiModel(this));
        modelInput.setSingleLine(true);
        container.addView(modelInput);

        TextView leadLabel = new TextView(this);
        leadLabel.setText("Notify before due time (minutes)");
        leadLabel.setPadding(0, pad / 2, 0, 0);
        container.addView(leadLabel);

        EditText leadInput = new EditText(this);
        leadInput.setText(String.valueOf(Prefs.getLeadMinutes(this)));
        leadInput.setSingleLine(true);
        container.addView(leadInput);

        CheckBox notifyToggle = new CheckBox(this);
        notifyToggle.setText("Enable background task notifications");
        notifyToggle.setChecked(Prefs.isNotificationsEnabled(this));
        container.addView(notifyToggle);

        new AlertDialog.Builder(this)
                .setTitle("AI To-Do Android Setup")
                .setView(scroll)
                .setPositiveButton("Save & Connect", (d, w) -> {
                    Prefs.setServerUrl(this, urlInput.getText().toString());
                    Prefs.setGeminiApiKey(this, geminiKeyInput.getText().toString());
                    Prefs.setGeminiModel(this, modelInput.getText().toString());
                    Prefs.setNotificationsEnabled(this, notifyToggle.isChecked());
                    try {
                        Prefs.setLeadMinutes(this, Integer.parseInt(leadInput.getText().toString().trim()));
                    } catch (NumberFormatException ignored) {}
                    ReminderReceiver.scheduleNext(this);
                    webView.clearCache(false);
                    loadConfiguredServer();
                })
                .setNeutralButton("Test Notification", (d, w) -> {
                    NotificationHelper.postTaskAlert(
                            this,
                            9999,
                            "AI To-Do Notifications Ready",
                            "Connected to " + Prefs.getServerUrl(this),
                            NotificationHelper.CHANNEL_DUE
                    );
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    private void openUrlInBrowser(String url) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "Could not open browser: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    public final class AndroidBridge {
        @JavascriptInterface
        public void saveExportFile(String filename, String content, String mimeType) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, filename);
                    values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) throw new IllegalStateException("MediaStore returned null");
                    try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                        if (os != null) os.write(content.getBytes(StandardCharsets.UTF_8));
                    }
                } else {
                    java.io.File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (!dir.exists()) dir.mkdirs();
                    java.io.File out = new java.io.File(dir, filename);
                    try (java.io.FileOutputStream fos = new java.io.FileOutputStream(out)) {
                        fos.write(content.getBytes(StandardCharsets.UTF_8));
                    }
                }
                NotificationHelper.postTaskAlert(
                        MainActivity.this,
                        9003,
                        "Export Saved to Downloads",
                        filename,
                        NotificationHelper.CHANNEL_SUMMARY
                );
                runOnUiThread(() -> Toast.makeText(
                        MainActivity.this,
                        "Saved " + filename + " to Downloads",
                        Toast.LENGTH_LONG
                ).show());
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(
                        MainActivity.this,
                        "Export failed: " + e.getMessage(),
                        Toast.LENGTH_LONG
                ).show());
            }
        }

        @JavascriptInterface
        public void checkNotificationsNow() {
            Executors.newSingleThreadExecutor().execute(() ->
                    TaskPoller.checkAndNotify(getApplicationContext(), false));
        }

        @JavascriptInterface
        public void haptic() {
            try {
                Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
                if (v != null && v.hasVibrator()) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        v.vibrate(VibrationEffect.createOneShot(18, VibrationEffect.DEFAULT_AMPLITUDE));
                    } else {
                        v.vibrate(18);
                    }
                }
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void syncTheme(boolean isDark) {
            runOnUiThread(() -> {
                if (currentDarkTheme == isDark || rootLayout == null || topBar == null) return;
                currentDarkTheme = isDark;
                int fromBg = isDark ? Color.parseColor("#F4F6FB") : Color.parseColor("#0E131F");
                int toBg = isDark ? Color.parseColor("#0E131F") : Color.parseColor("#F4F6FB");
                int fromBar = isDark ? Color.parseColor("#FFFFFF") : Color.parseColor("#161E2E");
                int toBar = isDark ? Color.parseColor("#161E2E") : Color.parseColor("#FFFFFF");
                int fromTxt = isDark ? Color.parseColor("#182030") : Color.parseColor("#EDF2FF");
                int toTxt = isDark ? Color.parseColor("#EDF2FF") : Color.parseColor("#182030");

                ValueAnimator anim = ValueAnimator.ofFloat(0f, 1f);
                anim.setDuration(240);
                ArgbEvaluator eval = new ArgbEvaluator();
                anim.addUpdateListener(a -> {
                    float f = (float) a.getAnimatedValue();
                    rootLayout.setBackgroundColor((int) eval.evaluate(f, fromBg, toBg));
                    topBar.setBackgroundColor((int) eval.evaluate(f, fromBar, toBar));
                    if (topTitle != null) {
                        topTitle.setTextColor((int) eval.evaluate(f, fromTxt, toTxt));
                    }
                });
                anim.start();
            });
        }

        @JavascriptInterface
        public void notifyTimerDone(String taskTitle) {
            String clean = (taskTitle == null || taskTitle.trim().isEmpty()) ? "Focus session" : taskTitle.trim();
            NotificationHelper.postTaskAlert(
                    MainActivity.this,
                    9004,
                    "Focus Session Complete",
                    "25-minute timer finished for: " + clean,
                    NotificationHelper.CHANNEL_DUE
            );
        }

        @JavascriptInterface
        public String getGeminiApiKey() {
            return Prefs.getGeminiApiKey(MainActivity.this);
        }

        @JavascriptInterface
        public String getGeminiModel() {
            return Prefs.getGeminiModel(MainActivity.this);
        }

        @JavascriptInterface
        public void setGeminiConfig(String apiKey, String model) {
            Prefs.setGeminiApiKey(MainActivity.this, apiKey);
            Prefs.setGeminiModel(MainActivity.this, model);
        }

        @JavascriptInterface
        public void openExternalUrl(String url) {
            if (url == null || (!url.startsWith("https://") && !url.startsWith("http://"))) return;
            runOnUiThread(() -> openUrlInBrowser(url));
        }
    }
}

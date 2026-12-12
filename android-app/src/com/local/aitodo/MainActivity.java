package com.local.aitodo;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.View;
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
    private LinearLayout offlineOverlay;
    private TextView offlineDetails;
    private ValueCallback<Uri[]> filePathCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        NotificationHelper.ensureChannels(this);
        requestNotificationPermissionIfNeeded();
        ReminderReceiver.scheduleNext(this);

        webView = findViewById(R.id.webView);
        progressBar = findViewById(R.id.progressBar);
        offlineOverlay = findViewById(R.id.offlineOverlay);
        offlineDetails = findViewById(R.id.offlineDetails);

        Button btnCheckDue = findViewById(R.id.btnCheckDue);
        Button btnReload = findViewById(R.id.btnReload);
        Button btnSettings = findViewById(R.id.btnSettings);
        Button btnRetry = findViewById(R.id.btnRetry);

        setupWebView();
        loadConfiguredServer();

        btnCheckDue.setOnClickListener(v -> runManualNotificationCheck());
        btnReload.setOnClickListener(v -> loadConfiguredServer());
        btnRetry.setOnClickListener(v -> loadConfiguredServer());
        btnSettings.setOnClickListener(v -> showSetupDialog());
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
                progressBar.setVisibility(View.GONE);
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
                    progressBar.setVisibility(View.VISIBLE);
                    progressBar.setProgress(newProgress);
                } else {
                    progressBar.setVisibility(View.GONE);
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
        offlineOverlay.setVisibility(View.GONE);
        webView.setVisibility(View.VISIBLE);
        webView.loadUrl(url);
    }

    private void showOfflineScreen(String url) {
        offlineDetails.setText("Could not connect to " + url + "\n\nStart Termux and run:\ncd /root/ai-todo && ./start.sh");
        offlineOverlay.setVisibility(View.VISIBLE);
    }

    private void runManualNotificationCheck() {
        Toast.makeText(this, "Checking tasks & sending notification…", Toast.LENGTH_SHORT).show();
        Executors.newSingleThreadExecutor().execute(() -> {
            TaskPoller.PollResult res = TaskPoller.checkAndNotify(getApplicationContext(), true);
            runOnUiThread(() -> Toast.makeText(MainActivity.this, res.message, Toast.LENGTH_LONG).show());
        });
    }

    private void showSetupDialog() {
        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (18 * getResources().getDisplayMetrics().density);
        container.setPadding(pad, pad, pad, pad);

        TextView urlLabel = new TextView(this);
        urlLabel.setText("Server URL (default http://localhost:3000)");
        container.addView(urlLabel);

        EditText urlInput = new EditText(this);
        urlInput.setText(Prefs.getServerUrl(this));
        urlInput.setSingleLine(true);
        container.addView(urlInput);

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
                .setView(container)
                .setPositiveButton("Save & Connect", (d, w) -> {
                    Prefs.setServerUrl(this, urlInput.getText().toString());
                    Prefs.setNotificationsEnabled(this, notifyToggle.isChecked());
                    try {
                        Prefs.setLeadMinutes(this, Integer.parseInt(leadInput.getText().toString().trim()));
                    } catch (NumberFormatException ignored) {}
                    ReminderReceiver.scheduleNext(this);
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
    }
}

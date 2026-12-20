package com.talos.office;

import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.IntentCompat;
import com.getcapacitor.BridgeActivity;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.tasks.Task;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicReference;

public class MainActivity extends BridgeActivity {
    private static final int MAX_INTENT_BYTES = 15 * 1024 * 1024;
    private GoogleSignInClient googleSignInClient;
    private ActivityResultLauncher<Intent> googleSignInLauncher;
    private final AtomicReference<String> pendingIntentJson = new AtomicReference<>("");
    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();
    private WebView activePrintWebView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        googleSignInLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                Intent data = result.getData();
                try {
                    Task<GoogleSignInAccount> task = GoogleSignIn.getSignedInAccountFromIntent(data);
                    GoogleSignInAccount account = task.getResult(ApiException.class);
                    String idToken = account != null ? account.getIdToken() : null;
                    JSONObject obj = new JSONObject();
                    if (idToken != null && !idToken.isEmpty()) {
                        obj.put("ok", true);
                        obj.put("idToken", idToken);
                        obj.put("email", account.getEmail() != null ? account.getEmail() : "");
                    } else {
                        obj.put("ok", false);
                        obj.put("error", "Không nhận được Google ID Token. Vui lòng tạo OAuth Client ID loại Web application và cập nhật GOOGLE_WEB_CLIENT_ID.");
                    }
                    sendJsCallback("__onTalosGoogleSignIn", obj.toString());
                } catch (ApiException e) {
                    try {
                        JSONObject err = new JSONObject();
                        err.put("ok", false);
                        int code = e.getStatusCode();
                        if (code == 10) {
                            err.put("error", "Google Sign-In lỗi DEVELOPER_ERROR (10): kiểm tra SHA-1 & Client ID Web/Android trên Google Cloud Console.");
                        } else if (code == 12501) {
                            err.put("error", "Đã hủy đăng nhập Google.");
                        } else {
                            err.put("error", "Google Sign-In thất bại (mã " + code + ").");
                        }
                        sendJsCallback("__onTalosGoogleSignIn", err.toString());
                    } catch (Exception ignored) {}
                } catch (Exception e) {
                    try {
                        JSONObject err = new JSONObject();
                        err.put("ok", false);
                        err.put("error", "Lỗi đăng nhập Google: " + e.getMessage());
                        sendJsCallback("__onTalosGoogleSignIn", err.toString());
                    } catch (Exception ignored) {}
                }
            }
        );

        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.addJavascriptInterface(new TalosNativeBridge(), "TalosNative");
        }

        handleIncomingIntent(getIntent());
    }

    private void cleanupPrintWebView() {
        if (activePrintWebView != null) {
            try {
                activePrintWebView.stopLoading();
                activePrintWebView.setWebViewClient(null);
                activePrintWebView.destroy();
            } catch (Exception ignored) {}
            activePrintWebView = null;
        }
    }

    @Override
    public void onDestroy() {
        cleanupPrintWebView();
        ioExecutor.shutdownNow();
        super.onDestroy();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
    }

    private boolean isSupportedFileName(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        return lower.endsWith(".docx") || lower.endsWith(".xlsx") || lower.endsWith(".csv")
            || lower.endsWith(".pptx") || lower.endsWith(".txt") || lower.endsWith(".md");
    }

    private void emitFileError(String msg) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("error", msg);
            String json = obj.toString();
            pendingIntentJson.set(json);
            deliverPendingIntentToJs();
        } catch (Exception ignored) {}
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null || ioExecutor.isShutdown()) return;
        String action = intent.getAction();
        Uri uri = null;
        if (Intent.ACTION_VIEW.equals(action)) {
            uri = intent.getData();
        } else if (Intent.ACTION_SEND.equals(action)) {
            uri = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
            if (uri == null) {
                ClipData clip = intent.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    uri = clip.getItemAt(0).getUri();
                }
            }
        }
        if (uri == null) return;

        final Uri targetUri = uri;
        try {
            ioExecutor.execute(() -> {
                String name = resolveFileName(targetUri);
                if (!isSupportedFileName(name)) {
                    emitFileError("Định dạng tệp chưa được hỗ trợ: " + name);
                    return;
                }
                long declaredSize = resolveFileSize(targetUri);
                if (declaredSize > MAX_INTENT_BYTES) {
                    emitFileError("Tệp vượt quá giới hạn 15 MB.");
                    return;
                }
                try (InputStream in = getContentResolver().openInputStream(targetUri)) {
                    if (in == null) {
                        emitFileError("Không đọc được tệp được chia sẻ.");
                        return;
                    }
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    int total = 0;
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        total += read;
                        if (total > MAX_INTENT_BYTES) {
                            emitFileError("Tệp vượt quá giới hạn 15 MB.");
                            return;
                        }
                        out.write(buf, 0, read);
                    }
                    JSONObject obj = new JSONObject();
                    obj.put("name", name);
                    obj.put("base64", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
                    pendingIntentJson.set(obj.toString());
                    deliverPendingIntentToJs();
                } catch (Exception e) {
                    emitFileError("Lỗi đọc tệp: " + e.getMessage());
                }
            });
        } catch (Exception ignored) {}
    }

    // Peek non-destructively: JS pulls atomically inside the callback ONLY if mounted & ready
    private void deliverPendingIntentToJs() {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) return;
        webView.post(() -> webView.evaluateJavascript(
            "if (window.__onTalosOpenFileIntent && window.TalosNative) { var __f = window.TalosNative.getPendingIntentFile(); if (__f) window.__onTalosOpenFileIntent(__f); }",
            null
        ));
    }

    private long resolveFileSize(Uri uri) {
        try (Cursor cursor = getContentResolver().query(uri, new String[]{OpenableColumns.SIZE}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.SIZE);
                if (idx >= 0 && !cursor.isNull(idx)) return cursor.getLong(idx);
            }
        } catch (Exception ignored) {}
        return -1;
    }

    private String resolveFileName(Uri uri) {
        String ext = "";
        try {
            String mime = getContentResolver().getType(uri);
            if (mime != null) {
                if (mime.contains("wordprocessingml")) ext = ".docx";
                else if (mime.contains("spreadsheetml")) ext = ".xlsx";
                else if (mime.contains("presentationml")) ext = ".pptx";
                else if (mime.contains("csv")) ext = ".csv";
                else if (mime.contains("text/plain")) ext = ".txt";
            }
        } catch (Exception ignored) {}

        String name = ext.isEmpty() ? "document.bin" : "document" + ext;
        try (Cursor cursor = getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String found = cursor.getString(idx);
                    if (found != null && !found.isEmpty()) {
                        name = (!ext.isEmpty() && !isSupportedFileName(found)) ? found + ext : found;
                    }
                }
            }
        } catch (Exception ignored) {}
        return name;
    }

    private void sendJsCallback(String fnName, String jsonPayload) {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) return;
        String quoted = JSONObject.quote(jsonPayload);
        webView.post(() -> webView.evaluateJavascript(
            "if (window." + fnName + ") window." + fnName + "(" + quoted + ");",
            null
        ));
    }

    public class TalosNativeBridge {
        @JavascriptInterface
        public void signInWithGoogle(String clientId) {
            runOnUiThread(() -> {
                try {
                    GoogleSignInOptions.Builder builder = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                        .requestEmail()
                        .requestProfile();
                    if (clientId != null && !clientId.trim().isEmpty()) {
                        builder.requestIdToken(clientId.trim());
                    }
                    googleSignInClient = GoogleSignIn.getClient(MainActivity.this, builder.build());
                    googleSignInLauncher.launch(googleSignInClient.getSignInIntent());
                } catch (Exception e) {
                    try {
                        JSONObject err = new JSONObject();
                        err.put("ok", false);
                        err.put("error", "Không mở được Google Sign-In: " + e.getMessage());
                        sendJsCallback("__onTalosGoogleSignIn", err.toString());
                    } catch (Exception ignored) {}
                }
            });
        }

        @JavascriptInterface
        public void signOutGoogle() {
            runOnUiThread(() -> {
                try {
                    if (googleSignInClient == null) {
                        GoogleSignInOptions gso = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                            .requestEmail()
                            .build();
                        googleSignInClient = GoogleSignIn.getClient(MainActivity.this, gso);
                    }
                    googleSignInClient.signOut();
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public String getPendingIntentFile() {
            return pendingIntentJson.getAndSet("");
        }

        @JavascriptInterface
        public void printHtml(String title, String html) {
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) return;
                try {
                    cleanupPrintWebView();
                    String safeTitle = (title != null && !title.trim().isEmpty())
                        ? title.trim()
                        : "TalosDocument";
                    String safeHtml = html != null ? html : "";
                    WebView printView = new WebView(MainActivity.this);
                    printView.getSettings().setJavaScriptEnabled(false);
                    printView.getSettings().setAllowFileAccess(false);
                    printView.getSettings().setAllowContentAccess(false);
                    printView.getSettings().setBlockNetworkLoads(true);
                    printView.setWebViewClient(new WebViewClient() {
                        @Override
                        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                            return true;
                        }

                        @Override
                        public void onPageFinished(WebView view, String url) {
                            if (isFinishing() || isDestroyed()) return;
                            try {
                                PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                                if (printManager != null) {
                                    PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(safeTitle);
                                    PrintAttributes attrs = new PrintAttributes.Builder()
                                        .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                        .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                                        .build();
                                    printManager.print(safeTitle, adapter, attrs);
                                }
                            } catch (Exception ignored) {}
                        }
                    });
                    activePrintWebView = printView;
                    printView.loadDataWithBaseURL(null, safeHtml, "text/html", "UTF-8", null);
                } catch (Exception ignored) {}
            });
        }
    }
}

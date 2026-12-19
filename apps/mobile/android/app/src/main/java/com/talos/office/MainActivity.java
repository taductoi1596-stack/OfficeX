package com.talos.office;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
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

public class MainActivity extends BridgeActivity {
    private static final int MAX_INTENT_BYTES = 15 * 1024 * 1024;
    private GoogleSignInClient googleSignInClient;
    private ActivityResultLauncher<Intent> googleSignInLauncher;
    private String pendingIntentJson = "";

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
                        obj.put("error", "Không nhận được Google ID Token. Vui lòng tạo thêm OAuth Client ID loại Web application trong Google Cloud Console hoặc đăng nhập bằng Email.");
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

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return;
        Uri uri = intent.getData();
        if (uri == null) return;
        try {
            String name = resolveFileName(uri);
            InputStream in = getContentResolver().openInputStream(uri);
            if (in == null) return;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int total = 0;
            int read;
            while ((read = in.read(buf)) != -1) {
                total += read;
                if (total > MAX_INTENT_BYTES) {
                    in.close();
                    return;
                }
                out.write(buf, 0, read);
            }
            in.close();
            JSONObject obj = new JSONObject();
            obj.put("name", name);
            obj.put("base64", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
            pendingIntentJson = obj.toString();
            sendJsCallback("__onTalosOpenFileIntent", pendingIntentJson);
        } catch (Exception ignored) {}
    }

    private String resolveFileName(Uri uri) {
        String name = "document.docx";
        try (Cursor cursor = getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String found = cursor.getString(idx);
                    if (found != null && !found.isEmpty()) name = found;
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
            if (googleSignInClient != null) {
                runOnUiThread(() -> googleSignInClient.signOut());
            }
        }

        @JavascriptInterface
        public String getPendingIntentFile() {
            String out = pendingIntentJson;
            pendingIntentJson = "";
            return out;
        }
    }
}

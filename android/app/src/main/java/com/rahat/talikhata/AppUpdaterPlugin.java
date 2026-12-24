package com.rahat.talikhata;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.graphics.Canvas;
import android.graphics.pdf.PdfDocument;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@CapacitorPlugin(
    name = "AppUpdater",
    permissions = {
        @Permission(
            strings = { Manifest.permission.POST_NOTIFICATIONS },
            alias = "notifications"
        )
    }
)
public class AppUpdaterPlugin extends Plugin {
    private static final String UPDATE_CHANNEL_ID = "app_updates";
    private static final int UPDATE_NOTIFICATION_ID = 10041;
    private static final int INSTALL_READY_NOTIFICATION_ID = 10042;
    private static final String PREFS_NAME = "ibn_sina_updater_prefs";
    private static final String KEY_DL_PREFIX = "dl_file_";
    private static final String KEY_PENDING_DL_ID = "pending_install_dl_id";
    private static final String KEY_PENDING_FILE_NAME = "pending_install_file_name";

    private final Map<Long, String> downloadFileNames = new ConcurrentHashMap<>();
    private BroadcastReceiver downloadCompleteReceiver;

    @Override
    public void load() {
        super.load();
        createNotificationChannel();
        registerDownloadReceiver();
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        notifyListeners("appResumed", new JSObject());
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        long pendingId = prefs.getLong(KEY_PENDING_DL_ID, -1L);
        String pendingFile = prefs.getString(KEY_PENDING_FILE_NAME, null);

        if ((pendingId > 0 || (pendingFile != null && !pendingFile.isEmpty())) && canInstallUnknownApps()) {
            clearPendingInstall(prefs);
            Uri apkUri = resolveApkUri(pendingId, pendingFile);
            if (apkUri != null) {
                boolean launched = launchPackageInstaller(apkUri);
                if (launched) {
                    JSObject event = new JSObject();
                    event.put("downloadId", pendingId);
                    event.put("started", true);
                    event.put("needsPermission", false);
                    notifyListeners("installStateChanged", event);
                }
            }
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (downloadCompleteReceiver != null) {
            try {
                getContext().unregisterReceiver(downloadCompleteReceiver);
            } catch (IllegalArgumentException ignored) {
            }
            downloadCompleteReceiver = null;
        }
        super.handleOnDestroy();
    }

    private boolean canInstallUnknownApps() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return true;
        }
        return getContext().getPackageManager().canRequestPackageInstalls();
    }

    private void savePendingInstall(long downloadId, String fileName) {
        SharedPreferences.Editor editor = getContext()
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit();
        editor.putLong(KEY_PENDING_DL_ID, downloadId);
        if (fileName != null && !fileName.trim().isEmpty()) {
            editor.putString(KEY_PENDING_FILE_NAME, sanitizeApkFileName(fileName));
        }
        editor.apply();
    }

    private void clearPendingInstall(SharedPreferences prefs) {
        prefs.edit()
            .remove(KEY_PENDING_DL_ID)
            .remove(KEY_PENDING_FILE_NAME)
            .apply();
    }

    private String sanitizeApkFileName(String rawFileName) {
        String base = (rawFileName == null || rawFileName.trim().isEmpty())
            ? "ibn-sina-talikhata-update.apk"
            : rawFileName.trim();
        String safe = base.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!safe.endsWith(".apk")) {
            safe = safe + ".apk";
        }
        return safe;
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                UPDATE_CHANNEL_ID,
                "অ্যাপ আপডেট বিজ্ঞপ্তি",
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("ইবনে সিনা টালিখাতা অ্যাপের নতুন আপডেট নোটিফিকেশন");
            NotificationManager manager = getContext().getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private void registerDownloadReceiver() {
        if (downloadCompleteReceiver != null) {
            return;
        }
        downloadCompleteReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (!DownloadManager.ACTION_DOWNLOAD_COMPLETE.equals(intent.getAction())) {
                    return;
                }
                long downloadId = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L);
                if (downloadId <= 0) {
                    return;
                }
                JSObject status = queryDownloadStatus(downloadId);
                status.put("downloadId", downloadId);
                notifyListeners("downloadProgress", status);

                // If download succeeded while user is away or listener isn't active, post tap-to-install notification
                if ("successful".equals(status.getString("status"))) {
                    SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                    String fileName = prefs.getString(KEY_DL_PREFIX + downloadId, downloadFileNames.get(downloadId));
                    if (fileName != null) {
                        Uri apkUri = resolveApkUri(downloadId, fileName);
                        if (apkUri != null && canInstallUnknownApps()) {
                            postReadyToInstallNotification(apkUri);
                        }
                    }
                }
            }
        };
        IntentFilter filter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        ContextCompat.registerReceiver(
            getContext(),
            downloadCompleteReceiver,
            filter,
            ContextCompat.RECEIVER_EXPORTED
        );
    }

    private void postReadyToInstallNotification(Uri apkUri) {
        try {
            createNotificationChannel();
            Intent installIntent = buildInstallIntent(apkUri);
            PendingIntent pendingIntent = PendingIntent.getActivity(
                getContext(),
                (int) (System.currentTimeMillis() & 0xffff),
                installIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            NotificationCompat.Builder builder = new NotificationCompat.Builder(getContext(), UPDATE_CHANNEL_ID)
                .setSmallIcon(getContext().getApplicationInfo().icon)
                .setContentTitle("আপডেট ডাউনলোড সম্পন্ন হয়েছে")
                .setContentText("অ্যাপটি আপডেট / ইনস্টল করতে এখানে ট্যাপ করুন।")
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent);

            NotificationManager manager = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.notify(INSTALL_READY_NOTIFICATION_ID, builder.build());
            }
        } catch (Exception ignored) {
        }
    }

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("versionName", BuildConfig.VERSION_NAME);
        ret.put("versionCode", BuildConfig.VERSION_CODE);
        ret.put("packageName", BuildConfig.APPLICATION_ID);
        ret.put("githubRepo", BuildConfig.GITHUB_REPO);
        ret.put("canInstallPackages", canInstallUnknownApps());
        call.resolve(ret);
    }

    private String readHttpText(String urlStr, String acceptHeader) throws IOException {
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setInstanceFollowRedirects(true);
        conn.setUseCaches(false);
        conn.setConnectTimeout(12000);
        conn.setReadTimeout(12000);
        conn.setRequestProperty("User-Agent", "IbnSinaTallyKhata-Android");
        conn.setRequestProperty("Cache-Control", "no-cache, no-store, must-revalidate");
        conn.setRequestProperty("Pragma", "no-cache");
        if (acceptHeader != null) {
            conn.setRequestProperty("Accept", acceptHeader);
        }
        try {
            int status = conn.getResponseCode();
            if (status < 200 || status >= 300) {
                throw new IOException("HTTP " + status);
            }
            try (InputStream is = conn.getInputStream();
                 BufferedReader reader = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) {
                    sb.append(line).append('\n');
                }
                return sb.toString();
            }
        } finally {
            conn.disconnect();
        }
    }

    private String resolveLatestTagViaRedirect(String repo) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL("https://github.com/" + repo + "/releases/latest").openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(12000);
            conn.setRequestProperty("User-Agent", "IbnSinaTallyKhata-Android");
            conn.setRequestProperty("Cache-Control", "no-cache, no-store, must-revalidate");
            int code = conn.getResponseCode();
            if (code >= 300 && code < 400) {
                String loc = conn.getHeaderField("Location");
                if (loc != null && loc.contains("/releases/tag/")) {
                    int idx = loc.lastIndexOf("/releases/tag/");
                    return loc.substring(idx + "/releases/tag/".length()).trim();
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
        return "";
    }

    @PluginMethod
    public void fetchLatestRelease(PluginCall call) {
        String rawRepo = call.getString("repo", BuildConfig.GITHUB_REPO);
        String repo = rawRepo == null ? "" : rawRepo.trim().replaceFirst("^https?://github\\.com/", "").replaceAll("/+$", "");
        if (repo.isEmpty()) {
            call.reject("Repository slug is required");
            return;
        }

        new Thread(() -> {
            HttpURLConnection apiConn = null;
            try {
                apiConn = (HttpURLConnection) new URL("https://api.github.com/repos/" + repo + "/releases/latest").openConnection();
                apiConn.setUseCaches(false);
                apiConn.setConnectTimeout(12000);
                apiConn.setReadTimeout(12000);
                apiConn.setRequestProperty("Accept", "application/vnd.github+json");
                apiConn.setRequestProperty("User-Agent", "IbnSinaTallyKhata-Android");
                apiConn.setRequestProperty("Cache-Control", "no-cache, no-store, must-revalidate");
                apiConn.setRequestProperty("Pragma", "no-cache");
                int status = apiConn.getResponseCode();
                if (status == 200) {
                    try (InputStream is = apiConn.getInputStream();
                         BufferedReader reader = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                        StringBuilder sb = new StringBuilder();
                        String line;
                        while ((line = reader.readLine()) != null) {
                            sb.append(line).append('\n');
                        }
                        JSObject ret = new JSObject();
                        ret.put("source", "api");
                        ret.put("status", 200);
                        ret.put("jsonBody", sb.toString());
                        call.resolve(ret);
                        return;
                    }
                }
                if (status == 404) {
                    JSObject ret = new JSObject();
                    ret.put("source", "api");
                    ret.put("status", 404);
                    call.resolve(ret);
                    return;
                }
            } catch (Exception ignored) {
            } finally {
                if (apiConn != null) {
                    apiConn.disconnect();
                }
            }

            // Fallback to rate-limit-free GitHub web endpoints (releases/latest + releases.atom + expanded_assets)
            try {
                String tagName = resolveLatestTagViaRedirect(repo);
                String atomXml = "";
                try {
                    atomXml = readHttpText("https://github.com/" + repo + "/releases.atom", "application/atom+xml");
                } catch (Exception ignored) {
                }
                String assetsHtml = "";
                if (!tagName.isEmpty()) {
                    try {
                        assetsHtml = readHttpText("https://github.com/" + repo + "/releases/expanded_assets/" + tagName, "text/html");
                    } catch (Exception ignored) {
                    }
                }

                if (tagName.isEmpty() && atomXml.isEmpty()) {
                    call.reject("Could not fetch latest release from GitHub");
                    return;
                }

                JSObject ret = new JSObject();
                ret.put("source", "web");
                ret.put("status", 200);
                ret.put("tagName", tagName);
                ret.put("atomXml", atomXml);
                ret.put("assetsHtml", assetsHtml);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Release check failed: " + e.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void showUpdateNotification(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "notificationPermCallback");
            return;
        }
        postUpdateNotification(call);
    }

    @PermissionCallback
    private void notificationPermCallback(PluginCall call) {
        if (getPermissionState("notifications") == PermissionState.GRANTED) {
            postUpdateNotification(call);
        } else {
            call.resolve();
        }
    }

    private void postUpdateNotification(PluginCall call) {
        createNotificationChannel();
        String title = call.getString("title", "নতুন অ্যাপ আপডেট পাওয়া গেছে");
        String body = call.getString("body", "নতুন ভার্সন ডাউনলোড ও ইনস্টল করতে ট্যাপ করুন।");

        Intent openIntent = new Intent(getContext(), MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
            getContext(),
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(getContext(), UPDATE_CHANNEL_ID)
            .setSmallIcon(getContext().getApplicationInfo().icon)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent);

        NotificationManager manager = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            manager.notify(UPDATE_NOTIFICATION_ID, builder.build());
        }
        call.resolve();
    }

    @PluginMethod
    public void startApkDownload(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.trim().isEmpty()) {
            call.reject("Download URL is required");
            return;
        }

        String requestedVersion = call.getString("version", "");
        Integer requestedCodeObj = call.getInt("versionCode");
        int requestedCode = requestedCodeObj != null ? requestedCodeObj : 0;
        String cleanReqVer = requestedVersion != null ? requestedVersion.trim().replaceFirst("^[vV]", "") : "";
        String cleanInstalledVer = BuildConfig.VERSION_NAME != null ? BuildConfig.VERSION_NAME.trim().replaceFirst("^[vV]", "") : "";

        boolean isSameOrOlderCode = requestedCode > 0 && requestedCode <= BuildConfig.VERSION_CODE;
        boolean isSameVersionName = !cleanReqVer.isEmpty() && cleanReqVer.equals(cleanInstalledVer);
        if (isSameOrOlderCode || isSameVersionName) {
            JSObject ret = new JSObject();
            ret.put("downloadId", -1L);
            ret.put("alreadyInstalled", true);
            call.resolve(ret);
            return;
        }

        String safeFileName = sanitizeApkFileName(call.getString("fileName", "ibn-sina-talikhata-update.apk"));
        String title = call.getString("title", "ইবনে সিনা টালিখাতা আপডেট");

        File targetDir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (targetDir != null) {
            if (!targetDir.exists()) {
                targetDir.mkdirs();
            }
            File existing = new File(targetDir, safeFileName);
            if (existing.exists()) {
                existing.delete();
            }
        }

        DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        if (dm == null) {
            call.reject("DownloadManager unavailable");
            return;
        }

        DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
        request.setTitle(title);
        request.setDescription("নতুন অ্যাপ আপডেট ডাউনলোড হচ্ছে...");
        request.setMimeType("application/vnd.android.package-archive");
        request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        request.setAllowedOverMetered(true);
        request.setAllowedOverRoaming(true);
        request.setDestinationInExternalFilesDir(getContext(), Environment.DIRECTORY_DOWNLOADS, safeFileName);

        long downloadId = dm.enqueue(request);
        downloadFileNames.put(downloadId, safeFileName);
        getContext()
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_DL_PREFIX + downloadId, safeFileName)
            .apply();

        JSObject ret = new JSObject();
        ret.put("downloadId", downloadId);
        call.resolve(ret);
    }

    @PluginMethod
    public void getDownloadStatus(PluginCall call) {
        Long idLong = call.getLong("downloadId");
        if (idLong == null || idLong <= 0) {
            call.reject("Valid downloadId is required");
            return;
        }
        call.resolve(queryDownloadStatus(idLong));
    }

    private JSObject queryDownloadStatus(long downloadId) {
        JSObject ret = new JSObject();
        DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        if (dm == null) {
            ret.put("status", "unknown");
            ret.put("progress", 0);
            ret.put("downloadedBytes", 0);
            ret.put("totalBytes", 0);
            return ret;
        }

        DownloadManager.Query query = new DownloadManager.Query();
        query.setFilterById(downloadId);
        try (Cursor cursor = dm.query(query)) {
            if (cursor == null || !cursor.moveToFirst()) {
                ret.put("status", "unknown");
                ret.put("progress", 0);
                ret.put("downloadedBytes", 0);
                ret.put("totalBytes", 0);
                return ret;
            }
            int statusCol = cursor.getColumnIndex(DownloadManager.COLUMN_STATUS);
            int downloadedCol = cursor.getColumnIndex(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR);
            int totalCol = cursor.getColumnIndex(DownloadManager.COLUMN_TOTAL_SIZE_BYTES);
            int reasonCol = cursor.getColumnIndex(DownloadManager.COLUMN_REASON);

            int dmStatus = statusCol >= 0 ? cursor.getInt(statusCol) : -1;
            long downloaded = downloadedCol >= 0 ? cursor.getLong(downloadedCol) : 0L;
            long total = totalCol >= 0 ? cursor.getLong(totalCol) : 0L;
            int reason = reasonCol >= 0 ? cursor.getInt(reasonCol) : 0;

            String mapped;
            switch (dmStatus) {
                case DownloadManager.STATUS_PENDING:
                    mapped = "pending";
                    break;
                case DownloadManager.STATUS_RUNNING:
                    mapped = "running";
                    break;
                case DownloadManager.STATUS_PAUSED:
                    mapped = "paused";
                    break;
                case DownloadManager.STATUS_SUCCESSFUL:
                    mapped = "successful";
                    break;
                case DownloadManager.STATUS_FAILED:
                    mapped = "failed";
                    break;
                default:
                    mapped = "unknown";
                    break;
            }

            int progress = 0;
            if (mapped.equals("successful")) {
                progress = 100;
            } else if (total > 0) {
                progress = (int) Math.min(99L, Math.max(0L, (downloaded * 100L) / total));
            }

            ret.put("status", mapped);
            ret.put("progress", progress);
            ret.put("downloadedBytes", downloaded);
            ret.put("totalBytes", total);
            if (mapped.equals("failed")) {
                ret.put("reason", "Download failed (code " + reason + ")");
            }
            return ret;
        }
    }

    private Uri resolveApkUri(long downloadId, String explicitFileName) {
        File externalDownloads = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);

        // 1. Check explicit filename, in-memory map, and persisted SharedPreferences
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String candidateName = explicitFileName;
        if ((candidateName == null || candidateName.trim().isEmpty()) && downloadId > 0) {
            candidateName = downloadFileNames.get(downloadId);
            if (candidateName == null) {
                candidateName = prefs.getString(KEY_DL_PREFIX + downloadId, null);
            }
        }

        if (candidateName != null && !candidateName.trim().isEmpty() && externalDownloads != null) {
            File apkFile = new File(externalDownloads, sanitizeApkFileName(candidateName));
            if (apkFile.exists() && apkFile.length() > 0) {
                return FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    apkFile
                );
            }
        }

        // 2. Query DownloadManager COLUMN_LOCAL_URI -> File -> FileProvider (works reliably on Android 7-15)
        if (downloadId > 0) {
            DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm != null) {
                DownloadManager.Query query = new DownloadManager.Query();
                query.setFilterById(downloadId);
                try (Cursor cursor = dm.query(query)) {
                    if (cursor != null && cursor.moveToFirst()) {
                        int localUriCol = cursor.getColumnIndex(DownloadManager.COLUMN_LOCAL_URI);
                        if (localUriCol >= 0) {
                            String localUriStr = cursor.getString(localUriCol);
                            if (localUriStr != null && localUriStr.startsWith("file://")) {
                                String path = Uri.parse(localUriStr).getPath();
                                if (path != null) {
                                    File file = new File(path);
                                    if (file.exists() && file.length() > 0) {
                                        return FileProvider.getUriForFile(
                                            getContext(),
                                            getContext().getPackageName() + ".fileprovider",
                                            file
                                        );
                                    }
                                }
                            }
                        }
                    }
                } catch (Exception ignored) {
                }

                // 3. Final fallback to DownloadManager URI
                try {
                    Uri dmUri = dm.getUriForDownloadedFile(downloadId);
                    if (dmUri != null) {
                        return dmUri;
                    }
                } catch (Exception ignored) {
                }
            }
        }

        return null;
    }

    private Intent buildInstallIntent(Uri apkUri) {
        Intent installIntent = new Intent(Intent.ACTION_VIEW);
        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        installIntent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION |
            Intent.FLAG_ACTIVITY_NEW_TASK |
            Intent.FLAG_ACTIVITY_CLEAR_TOP
        );
        return installIntent;
    }

    private boolean launchPackageInstaller(Uri apkUri) {
        try {
            Intent installIntent = buildInstallIntent(apkUri);
            Activity activity = getActivity();
            if (activity != null && !activity.isFinishing()) {
                activity.runOnUiThread(() -> {
                    try {
                        activity.startActivity(installIntent);
                    } catch (Exception ignored) {
                    }
                });
                return true;
            }
            getContext().startActivity(installIntent);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private void launchUnknownSourcesSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            Activity activity = getActivity();
            if (activity != null && !activity.isFinishing()) {
                activity.runOnUiThread(() -> activity.startActivity(intent));
            } else {
                getContext().startActivity(intent);
            }
        }
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        Long idObj = call.getLong("downloadId");
        long downloadId = idObj != null ? idObj : -1L;
        String fileName = call.getString("fileName", null);
        boolean openSettingsOnDeny = Boolean.TRUE.equals(call.getBoolean("openSettingsOnDeny", false));

        if (downloadId <= 0 && (fileName == null || fileName.trim().isEmpty())) {
            call.reject("downloadId or fileName is required");
            return;
        }

        if (!canInstallUnknownApps()) {
            savePendingInstall(downloadId, fileName);
            if (openSettingsOnDeny) {
                launchUnknownSourcesSettings();
            }
            JSObject ret = new JSObject();
            ret.put("started", false);
            ret.put("needsPermission", true);
            call.resolve(ret);
            return;
        }

        Uri apkUri = resolveApkUri(downloadId, fileName);
        if (apkUri == null) {
            call.reject("Downloaded APK file could not be located");
            return;
        }

        boolean started = launchPackageInstaller(apkUri);
        if (!started) {
            call.reject("Could not start Android package installer");
            return;
        }

        clearPendingInstall(getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE));

        JSObject ret = new JSObject();
        ret.put("started", true);
        ret.put("needsPermission", false);
        call.resolve(ret);
    }

    @PluginMethod
    public void openUnknownSourcesSettings(PluginCall call) {
        launchUnknownSourcesSettings();
        call.resolve();
    }

    @PluginMethod
    public void saveFileToDownloads(PluginCall call) {
        String base64Data = call.getString("base64Data");
        String rawFileName = call.getString("fileName", "talikhata-file");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        if (base64Data == null || base64Data.trim().isEmpty()) {
            call.reject("base64Data is required");
            return;
        }

        String safeFileName = rawFileName.replaceAll("[^a-zA-Z0-9._-]", "_");
        String cleanBase64 = base64Data.contains(",")
            ? base64Data.substring(base64Data.indexOf(',') + 1)
            : base64Data;

        byte[] bytes;
        try {
            bytes = Base64.decode(cleanBase64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Invalid base64 data");
            return;
        }

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = getContext().getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safeFileName);
                values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/IbnSinaTallyKhata");
                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    call.reject("Could not create download entry");
                    return;
                }
                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) {
                        call.reject("Could not open output stream");
                        return;
                    }
                    out.write(bytes);
                    out.flush();
                }
            } else {
                File downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                File appDir = new File(downloadsDir, "IbnSinaTallyKhata");
                if (!appDir.exists() && !appDir.mkdirs()) {
                    appDir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                }
                if (appDir == null) {
                    call.reject("Downloads directory unavailable");
                    return;
                }
                File targetFile = new File(appDir, safeFileName);
                try (FileOutputStream fos = new FileOutputStream(targetFile)) {
                    fos.write(bytes);
                    fos.flush();
                }
            }

            JSObject ret = new JSObject();
            ret.put("saved", true);
            ret.put("fileName", safeFileName);
            call.resolve(ret);
        } catch (IOException e) {
            call.reject("Failed to save file: " + e.getMessage());
        }
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String base64Data = call.getString("base64Data");
        String rawFileName = call.getString("fileName", "receipt.png");
        String mimeType = call.getString("mimeType", "image/png");
        String title = call.getString("title", "ইবনে সিনা টালিখাতা রসিদ");
        String text = call.getString("text", "");

        if (base64Data == null || base64Data.trim().isEmpty()) {
            call.reject("base64Data is required");
            return;
        }

        String safeFileName = rawFileName.replaceAll("[^a-zA-Z0-9._-]", "_");
        String cleanBase64 = base64Data.contains(",")
            ? base64Data.substring(base64Data.indexOf(',') + 1)
            : base64Data;

        byte[] bytes;
        try {
            bytes = Base64.decode(cleanBase64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Invalid base64 data");
            return;
        }

        try {
            File cacheFile = new File(getContext().getCacheDir(), safeFileName);
            try (FileOutputStream fos = new FileOutputStream(cacheFile)) {
                fos.write(bytes);
                fos.flush();
            }

            Uri uri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                cacheFile
            );

            Intent shareIntent = new Intent(Intent.ACTION_SEND);
            shareIntent.setType(mimeType);
            shareIntent.putExtra(Intent.EXTRA_STREAM, uri);
            if (!text.isEmpty()) {
                shareIntent.putExtra(Intent.EXTRA_TEXT, text);
            }
            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(shareIntent, title);
            if (getActivity() != null) {
                getActivity().runOnUiThread(() -> getActivity().startActivity(chooser));
            } else {
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(chooser);
            }

            JSObject ret = new JSObject();
            ret.put("shared", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to share file: " + e.getMessage());
        }
    }

    @PluginMethod
    public void printHtml(PluginCall call) {
        String html = call.getString("html");
        String jobName = call.getString("jobName", "IbnSina-Receipt");
        if (html == null || html.trim().isEmpty()) {
            call.reject("html content is required");
            return;
        }

        if (getActivity() == null) {
            call.reject("Activity unavailable");
            return;
        }

        getActivity().runOnUiThread(() -> {
            try {
                WebView printWebView = new WebView(getActivity());
                printWebView.getSettings().setJavaScriptEnabled(false);
                printWebView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        PrintManager printManager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                        if (printManager != null) {
                            printManager.print(
                                jobName,
                                view.createPrintDocumentAdapter(jobName),
                                new PrintAttributes.Builder().build()
                            );
                        }
                    }
                });
                printWebView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
                call.resolve();
            } catch (Exception e) {
                call.reject("Failed to start print: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void shareHtmlAsPdf(PluginCall call) {
        String html = call.getString("html");
        String rawFileName = call.getString("fileName", "report.pdf");
        String title = call.getString("title", "রিপোর্ট PDF শেয়ার");

        if (html == null || html.trim().isEmpty()) {
            call.reject("html content is required");
            return;
        }
        if (getActivity() == null) {
            call.reject("Activity unavailable");
            return;
        }

        String cleaned = rawFileName.replaceAll("[^a-zA-Z0-9._-]", "_");
        final String safeFileName = cleaned.toLowerCase().endsWith(".pdf") ? cleaned : cleaned + ".pdf";

        getActivity().runOnUiThread(() -> {
            try {
                final int pageW = 794;
                final int pageH = 1123;
                final WebView pdfWebView = new WebView(getActivity());
                pdfWebView.getSettings().setJavaScriptEnabled(false);
                pdfWebView.measure(
                    View.MeasureSpec.makeMeasureSpec(pageW, View.MeasureSpec.EXACTLY),
                    View.MeasureSpec.makeMeasureSpec(pageH, View.MeasureSpec.EXACTLY)
                );
                pdfWebView.layout(0, 0, pageW, pageH);
                pdfWebView.setWebViewClient(new WebViewClient() {
                    private boolean handled = false;

                    @Override
                    public void onPageFinished(WebView view, String url) {
                        if (handled) return;
                        handled = true;
                        view.postDelayed(() -> {
                            PdfDocument pdfDoc = new PdfDocument();
                            try {
                                float scale = view.getScale() > 0 ? view.getScale() : 1f;
                                int contentH = Math.max(pageH, (int) Math.ceil(view.getContentHeight() * scale) + 40);
                                view.measure(
                                    View.MeasureSpec.makeMeasureSpec(pageW, View.MeasureSpec.EXACTLY),
                                    View.MeasureSpec.makeMeasureSpec(contentH, View.MeasureSpec.EXACTLY)
                                );
                                view.layout(0, 0, pageW, contentH);

                                int totalPages = Math.min(20, Math.max(1, (int) Math.ceil((double) contentH / pageH)));
                                for (int pageIdx = 0; pageIdx < totalPages; pageIdx++) {
                                    PdfDocument.PageInfo pageInfo = new PdfDocument.PageInfo.Builder(
                                        pageW,
                                        pageH,
                                        pageIdx + 1
                                    ).create();
                                    PdfDocument.Page page = pdfDoc.startPage(pageInfo);
                                    Canvas canvas = page.getCanvas();
                                    canvas.save();
                                    canvas.translate(0, -pageIdx * pageH);
                                    view.draw(canvas);
                                    canvas.restore();
                                    pdfDoc.finishPage(page);
                                }

                                File pdfFile = new File(getContext().getCacheDir(), safeFileName);
                                try (FileOutputStream fos = new FileOutputStream(pdfFile)) {
                                    pdfDoc.writeTo(fos);
                                    fos.flush();
                                }

                                Uri uri = FileProvider.getUriForFile(
                                    getContext(),
                                    getContext().getPackageName() + ".fileprovider",
                                    pdfFile
                                );

                                Intent shareIntent = new Intent(Intent.ACTION_SEND);
                                shareIntent.setType("application/pdf");
                                shareIntent.putExtra(Intent.EXTRA_STREAM, uri);
                                shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                                Intent chooser = Intent.createChooser(shareIntent, title);
                                if (getActivity() != null) {
                                    getActivity().startActivity(chooser);
                                } else {
                                    chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                    getContext().startActivity(chooser);
                                }

                                JSObject ret = new JSObject();
                                ret.put("shared", true);
                                call.resolve(ret);
                            } catch (Exception e) {
                                call.reject("Failed to generate PDF: " + e.getMessage());
                            } finally {
                                pdfDoc.close();
                                view.destroy();
                            }
                        }, 250);
                    }
                });
                pdfWebView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
            } catch (Exception e) {
                call.reject("Failed to start PDF share: " + e.getMessage());
            }
        });
    }
}

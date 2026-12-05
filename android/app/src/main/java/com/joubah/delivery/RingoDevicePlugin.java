package com.joubah.delivery;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.widget.Toast;

import androidx.activity.result.ActivityResult;
import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.fragment.app.FragmentActivity;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(
    name = "RingoDevice",
    permissions = {
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            }
        ),
        @Permission(
            alias = "storage",
            strings = {
                Manifest.permission.READ_EXTERNAL_STORAGE,
                Manifest.permission.WRITE_EXTERNAL_STORAGE
            }
        )
    }
)
public class RingoDevicePlugin extends Plugin {

    private boolean hasLocationPermission(Context context) {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasLegacyStoragePermission(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            return true;
        }
        return ContextCompat.checkSelfPermission(context, Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
    }

    private JSObject buildLocationStatusObject(Context context) {
        boolean permissionGranted = hasLocationPermission(context);
        LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
        boolean gpsEnabled = false;
        boolean networkEnabled = false;
        if (lm != null) {
            try {
                gpsEnabled = lm.isProviderEnabled(LocationManager.GPS_PROVIDER);
            } catch (Exception ignored) {}
            try {
                networkEnabled = lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
            } catch (Exception ignored) {}
        }
        JSObject ret = new JSObject();
        ret.put("permissionGranted", permissionGranted);
        ret.put("gpsEnabled", gpsEnabled);
        ret.put("networkEnabled", networkEnabled);
        ret.put("locationEnabled", gpsEnabled || networkEnabled);
        return ret;
    }

    @PluginMethod
    public void checkLocationStatus(PluginCall call) {
        call.resolve(buildLocationStatusObject(getContext()));
    }

    @PluginMethod
    public void requestLocationPermission(PluginCall call) {
        Context context = getContext();
        if (hasLocationPermission(context)) {
            call.resolve(buildLocationStatusObject(context));
            return;
        }
        requestPermissionForAlias("location", call, "locationPermsCallback");
    }

    @PermissionCallback
    private void locationPermsCallback(PluginCall call) {
        if (call == null) return;
        call.resolve(buildLocationStatusObject(getContext()));
    }

    @PluginMethod
    public void openLocationSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
            startActivityForResult(call, intent, "handleLocationSettingsResult");
        } catch (Exception ex) {
            call.reject("تعذر فتح إعدادات الموقع (GPS): " + ex.getMessage());
        }
    }

    @ActivityCallback
    private void handleLocationSettingsResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        call.resolve(buildLocationStatusObject(getContext()));
    }

    @SuppressWarnings("MissingPermission")
    @PluginMethod
    public void getCurrentLocation(PluginCall call) {
        final Context context = getContext();
        if (!hasLocationPermission(context)) {
            call.reject("PERMISSION_DENIED");
            return;
        }

        final LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) {
            call.reject("LOCATION_UNAVAILABLE");
            return;
        }

        boolean gpsEnabled = false;
        boolean networkEnabled = false;
        try {
            gpsEnabled = lm.isProviderEnabled(LocationManager.GPS_PROVIDER);
        } catch (Exception ignored) {}
        try {
            networkEnabled = lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
        } catch (Exception ignored) {}

        if (!gpsEnabled && !networkEnabled) {
            call.reject("GPS_DISABLED");
            return;
        }

        final boolean finalGpsEnabled = gpsEnabled;
        final boolean finalNetworkEnabled = networkEnabled;
        final Handler mainHandler = new Handler(Looper.getMainLooper());
        final AtomicBoolean resolved = new AtomicBoolean(false);

        mainHandler.post(() -> {
            try {
                Location bestLast = null;
                if (finalGpsEnabled) {
                    bestLast = lm.getLastKnownLocation(LocationManager.GPS_PROVIDER);
                }
                if (finalNetworkEnabled) {
                    Location netLoc = lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
                    if (netLoc != null && (bestLast == null || netLoc.getTime() > bestLast.getTime())) {
                        bestLast = netLoc;
                    }
                }

                // If we have a very fresh location (< 60 seconds old), return immediately
                if (bestLast != null && (System.currentTimeMillis() - bestLast.getTime()) < 60000) {
                    if (resolved.compareAndSet(false, true)) {
                        JSObject ret = new JSObject();
                        ret.put("lat", bestLast.getLatitude());
                        ret.put("lng", bestLast.getLongitude());
                        ret.put("accuracy", bestLast.getAccuracy());
                        call.resolve(ret);
                        return;
                    }
                }

                final Location fallbackLocation = bestLast;

                final LocationListener listener = new LocationListener() {
                    @Override
                    public void onLocationChanged(@NonNull Location location) {
                        if (resolved.compareAndSet(false, true)) {
                            try {
                                lm.removeUpdates(this);
                            } catch (Exception ignored) {}
                            JSObject ret = new JSObject();
                            ret.put("lat", location.getLatitude());
                            ret.put("lng", location.getLongitude());
                            ret.put("accuracy", location.getAccuracy());
                            call.resolve(ret);
                        }
                    }

                    @Override
                    public void onStatusChanged(String provider, int status, Bundle extras) {}

                    @Override
                    public void onProviderEnabled(@NonNull String provider) {}

                    @Override
                    public void onProviderDisabled(@NonNull String provider) {}
                };

                if (finalGpsEnabled) {
                    lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 0L, 0f, listener, Looper.getMainLooper());
                }
                if (finalNetworkEnabled) {
                    lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 0L, 0f, listener, Looper.getMainLooper());
                }

                mainHandler.postDelayed(() -> {
                    if (resolved.compareAndSet(false, true)) {
                        try {
                            lm.removeUpdates(listener);
                        } catch (Exception ignored) {}
                        if (fallbackLocation != null) {
                            JSObject ret = new JSObject();
                            ret.put("lat", fallbackLocation.getLatitude());
                            ret.put("lng", fallbackLocation.getLongitude());
                            ret.put("accuracy", fallbackLocation.getAccuracy());
                            call.resolve(ret);
                        } else {
                            call.reject("LOCATION_TIMEOUT");
                        }
                    }
                }, 6000L);
            } catch (Exception ex) {
                if (resolved.compareAndSet(false, true)) {
                    call.reject("LOCATION_ERROR: " + ex.getMessage());
                }
            }
        });
    }

    @PluginMethod
    public void saveFileToStorage(PluginCall call) {
        Context context = getContext();
        if (!hasLegacyStoragePermission(context)) {
            requestPermissionForAlias("storage", call, "storageSaveCallback");
            return;
        }
        performSaveFileToStorage(call);
    }

    @PermissionCallback
    private void storageSaveCallback(PluginCall call) {
        if (call == null) return;
        if (!hasLegacyStoragePermission(getContext())) {
            call.reject("يرجى السماح بصلاحية الوصول للملفات لحفظ التقرير في ذاكرة الهاتف");
            return;
        }
        performSaveFileToStorage(call);
    }

    private byte[] decodeBase64Payload(String base64Data) {
        String clean = base64Data;
        int commaIdx = clean.indexOf(',');
        if (commaIdx >= 0) {
            clean = clean.substring(commaIdx + 1);
        }
        return Base64.decode(clean, Base64.DEFAULT);
    }

    private File writeToAppReportDir(Context context, String subFolder, String fileName, byte[] bytes) throws Exception {
        File baseDir = context.getExternalFilesDir(null);
        if (baseDir == null) {
            baseDir = context.getFilesDir();
        }
        File folder = new File(baseDir, subFolder);
        if (!folder.exists()) {
            folder.mkdirs();
        }
        File target = new File(folder, fileName);
        try (FileOutputStream fos = new FileOutputStream(target)) {
            fos.write(bytes);
            fos.flush();
        }
        return target;
    }

    private String writeToPublicDownloads(Context context, String subFolder, String fileName, String mimeType, byte[] bytes) throws Exception {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentResolver resolver = context.getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
            values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + subFolder);

            Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri != null) {
                try (OutputStream os = resolver.openOutputStream(uri)) {
                    if (os != null) {
                        os.write(bytes);
                        os.flush();
                    }
                }
                return "Download/" + subFolder + "/" + fileName;
            }
        }

        File publicDownloads = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        File folder = new File(publicDownloads, subFolder);
        if (!folder.exists()) {
            folder.mkdirs();
        }
        File outFile = new File(folder, fileName);
        try (FileOutputStream fos = new FileOutputStream(outFile)) {
            fos.write(bytes);
            fos.flush();
        }
        MediaScannerConnection.scanFile(
            context,
            new String[]{outFile.getAbsolutePath()},
            new String[]{mimeType},
            null
        );
        return "Download/" + subFolder + "/" + fileName;
    }

    private void performSaveFileToStorage(PluginCall call) {
        String fileName = call.getString("fileName", "RINGO_Report.pdf");
        String base64Data = call.getString("base64Data", "");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String subFolder = call.getString("subFolder", "RINGO_Reports");

        if (base64Data == null || base64Data.trim().isEmpty()) {
            call.reject("بيانات الملف فارغة");
            return;
        }

        try {
            Context context = getContext();
            byte[] bytes = decodeBase64Payload(base64Data);

            // 1. Save in App External Directory for instant sharing
            File appFile = writeToAppReportDir(context, subFolder, fileName, bytes);

            // 2. Save in Phone Public Downloads/RINGO_Reports folder
            String publicDisplayPath;
            try {
                publicDisplayPath = writeToPublicDownloads(context, subFolder, fileName, mimeType, bytes);
            } catch (Exception pubEx) {
                publicDisplayPath = appFile.getAbsolutePath();
            }

            final String toastMsg = "تم حفظ الملف في ذاكرة الهاتف: " + publicDisplayPath;
            FragmentActivity activity = getActivity();
            if (activity != null) {
                activity.runOnUiThread(() -> Toast.makeText(context, toastMsg, Toast.LENGTH_LONG).show());
            }

            JSObject ret = new JSObject();
            ret.put("saved", true);
            ret.put("fileName", fileName);
            ret.put("displayPath", publicDisplayPath);
            ret.put("internalPath", appFile.getAbsolutePath());
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("فشل حفظ الملف في ذاكرة الهاتف: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String fileName = call.getString("fileName", "RINGO_Report.pdf");
        String base64Data = call.getString("base64Data", "");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String title = call.getString("title", "مشاركة تقرير RINGO");
        String targetApp = call.getString("targetApp", "any");
        String subFolder = call.getString("subFolder", "RINGO_Reports");

        if (base64Data == null || base64Data.trim().isEmpty()) {
            call.reject("بيانات الملف فارغة");
            return;
        }

        try {
            Context context = getContext();
            byte[] bytes = decodeBase64Payload(base64Data);

            // Save to app folder for FileProvider URI and also public Downloads
            File shareFile = writeToAppReportDir(context, subFolder, fileName, bytes);
            try {
                if (hasLegacyStoragePermission(context)) {
                    writeToPublicDownloads(context, subFolder, fileName, mimeType, bytes);
                }
            } catch (Exception ignored) {}

            Uri contentUri = FileProvider.getUriForFile(
                context,
                context.getPackageName() + ".fileprovider",
                shareFile
            );

            Intent shareIntent = new Intent(Intent.ACTION_SEND);
            shareIntent.setType(mimeType);
            shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
            shareIntent.putExtra(Intent.EXTRA_SUBJECT, title);
            shareIntent.putExtra(Intent.EXTRA_TEXT, title);
            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            if ("whatsapp".equalsIgnoreCase(targetApp)) {
                boolean launchedWhatsApp = tryStartPackageShare(context, shareIntent, "com.whatsapp")
                    || tryStartPackageShare(context, shareIntent, "com.whatsapp.w4b");
                if (launchedWhatsApp) {
                    JSObject ret = new JSObject();
                    ret.put("shared", true);
                    ret.put("fileName", fileName);
                    call.resolve(ret);
                    return;
                }
                shareIntent.setPackage(null);
            }

            Intent chooser = Intent.createChooser(shareIntent, title);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            context.startActivity(chooser);

            JSObject ret = new JSObject();
            ret.put("shared", true);
            ret.put("fileName", fileName);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("تعذر مشاركة الملف: " + ex.getMessage());
        }
    }

    private boolean tryStartPackageShare(Context context, Intent baseIntent, String packageName) {
        try {
            Intent pkgIntent = new Intent(baseIntent);
            pkgIntent.setPackage(packageName);
            pkgIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            pkgIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            context.startActivity(pkgIntent);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @PluginMethod
    public void exitApp(PluginCall call) {
        FragmentActivity activity = getActivity();
        call.resolve();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                activity.finishAffinity();
            });
        }
    }
}

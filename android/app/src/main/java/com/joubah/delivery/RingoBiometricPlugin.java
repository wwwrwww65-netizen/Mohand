package com.joubah.delivery;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.activity.result.ActivityResult;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.concurrent.Executor;

@CapacitorPlugin(name = "RingoBiometric")
public class RingoBiometricPlugin extends Plugin {

    private int getAllowedAuthenticators() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            return BiometricManager.Authenticators.BIOMETRIC_STRONG
                    | BiometricManager.Authenticators.BIOMETRIC_WEAK
                    | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        }
        return BiometricManager.Authenticators.BIOMETRIC_WEAK
                | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
    }

    private boolean isDeviceLockConfigured(Context context) {
        KeyguardManager km = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
        return km != null && km.isDeviceSecure();
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        Context context = getContext();
        BiometricManager biometricManager = BiometricManager.from(context);
        int authenticators = getAllowedAuthenticators();
        int canAuth = biometricManager.canAuthenticate(authenticators);
        int canBioOnly = biometricManager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK);

        boolean hasBiometric = canBioOnly == BiometricManager.BIOMETRIC_SUCCESS;
        boolean hasDeviceCredential = isDeviceLockConfigured(context);
        boolean available = (canAuth == BiometricManager.BIOMETRIC_SUCCESS) || hasDeviceCredential;

        JSObject ret = new JSObject();
        ret.put("available", available);
        ret.put("hasBiometric", hasBiometric);
        ret.put("hasDeviceCredential", hasDeviceCredential);
        ret.put("statusCode", canAuth);
        if (hasBiometric) {
            ret.put("message", "بصمة الهاتف وقفل الشاشة متاحان للتحقق");
        } else if (hasDeviceCredential) {
            ret.put("message", "قفل الهاتف (الرمز / النمط / كلمة المرور) متاح للتحقق");
        } else {
            ret.put("message", "يرجى تفعيل بصمة أو رمز قفل أو نمط من إعدادات الهاتف أولاً");
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        final String title = call.getString("title", "التحقق من الهوية - RINGO");
        final String subtitle = call.getString(
                "subtitle",
                "استخدم بصمة الهاتف أو رمز القفل / النمط للمتابعة"
        );
        final String description = call.getString("description", "");

        final FragmentActivity activity = getActivity();
        if (activity == null) {
            call.reject("تعذر الوصول لشاشة التحقق في النظام");
            return;
        }

        final Context context = getContext();
        final BiometricManager biometricManager = BiometricManager.from(context);
        final int authenticators = getAllowedAuthenticators();
        final int canAuth = biometricManager.canAuthenticate(authenticators);
        final boolean hasDeviceLock = isDeviceLockConfigured(context);

        if (canAuth != BiometricManager.BIOMETRIC_SUCCESS) {
            if (hasDeviceLock) {
                launchKeyguardCredentialFallback(call, title, subtitle);
                return;
            }
            call.reject("لم يتم إعداد بصمة أو رمز قفل أو نمط على هاتفك. يرجى تفعيل قفل الشاشة من إعدادات الهاتف أولاً.");
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                Executor executor = ContextCompat.getMainExecutor(activity);
                BiometricPrompt biometricPrompt = new BiometricPrompt(
                        activity,
                        executor,
                        new BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                                super.onAuthenticationSucceeded(result);
                                JSObject ret = new JSObject();
                                ret.put("verified", true);
                                ret.put("authenticationType", result.getAuthenticationType());
                                ret.put("method", "ANDROID_BIOMETRIC_PROMPT");
                                call.resolve(ret);
                            }

                            @Override
                            public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                                super.onAuthenticationError(errorCode, errString);
                                if (errorCode == BiometricPrompt.ERROR_USER_CANCELED
                                        || errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON
                                        || errorCode == BiometricPrompt.ERROR_CANCELED) {
                                    call.reject("تم إلغاء التحقق ببصمة الهاتف أو قفل الشاشة");
                                } else if (errorCode == BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL
                                        || errorCode == BiometricPrompt.ERROR_NO_BIOMETRICS) {
                                    call.reject("لا توجد بصمة أو رمز قفل مسجل في الهاتف — فعّل قفل الشاشة من إعدادات جهازك");
                                } else if (errorCode == BiometricPrompt.ERROR_LOCKOUT
                                        || errorCode == BiometricPrompt.ERROR_LOCKOUT_PERMANENT) {
                                    if (isDeviceLockConfigured(context)) {
                                        launchKeyguardCredentialFallback(call, title, subtitle);
                                    } else {
                                        call.reject("تم إيقاف مستشعر البصمة مؤقتاً لكثرة المحاولات — يرجى المحاولة لاحقاً");
                                    }
                                } else {
                                    String msg = errString != null && errString.length() > 0
                                            ? errString.toString()
                                            : "فشل التحقق ببصمة الهاتف";
                                    call.reject(msg);
                                }
                            }

                            @Override
                            public void onAuthenticationFailed() {
                                super.onAuthenticationFailed();
                                // Keep system prompt open so user can retry finger or switch to PIN/Pattern
                            }
                        }
                );

                BiometricPrompt.PromptInfo.Builder promptBuilder = new BiometricPrompt.PromptInfo.Builder()
                        .setTitle(title)
                        .setSubtitle(subtitle)
                        .setAllowedAuthenticators(authenticators);

                if (description != null && !description.trim().isEmpty()) {
                    promptBuilder.setDescription(description);
                }

                biometricPrompt.authenticate(promptBuilder.build());
            } catch (Exception ex) {
                if (hasDeviceLock) {
                    launchKeyguardCredentialFallback(call, title, subtitle);
                } else {
                    call.reject("تعذر فتح نافذة بصمة الهاتف: " + ex.getMessage());
                }
            }
        });
    }

    @SuppressWarnings("deprecation")
    private void launchKeyguardCredentialFallback(PluginCall call, String title, String subtitle) {
        Context context = getContext();
        KeyguardManager km = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
        if (km == null || !km.isDeviceSecure()) {
            call.reject("لم يتم إعداد رمز قفل أو نمط على الهاتف");
            return;
        }
        Intent intent = km.createConfirmDeviceCredentialIntent(title, subtitle);
        if (intent == null) {
            call.reject("تعذر فتح شاشة فك القفل (النمط / الرمز)");
            return;
        }
        startActivityForResult(call, intent, "handleDeviceCredentialResult");
    }

    @ActivityCallback
    private void handleDeviceCredentialResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() == Activity.RESULT_OK) {
            JSObject ret = new JSObject();
            ret.put("verified", true);
            ret.put("method", "ANDROID_DEVICE_CREDENTIAL");
            call.resolve(ret);
        } else {
            call.reject("تم إلغاء التحقق برمز القفل أو النمط");
        }
    }
}

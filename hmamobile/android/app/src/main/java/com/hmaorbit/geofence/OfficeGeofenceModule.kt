package com.hmaorbit.geofence

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.util.concurrent.TimeUnit

class OfficeGeofenceModule(
    private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

    private val checkoutReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val eventJson = intent?.getStringExtra(EXTRA_CHECKOUT_EVENT) ?: return
            emitCheckoutEvent(eventJson)
        }
    }

    override fun getName() = "OfficeGeofence"

    override fun initialize() {
        super.initialize()
        ContextCompat.registerReceiver(
            reactContext,
            checkoutReceiver,
            IntentFilter(ACTION_CHECKOUT),
            ContextCompat.RECEIVER_NOT_EXPORTED,
        )
    }

    override fun invalidate() {
        try {
            reactContext.unregisterReceiver(checkoutReceiver)
        } catch (error: IllegalArgumentException) {
            // The receiver may not have been registered if initialization was interrupted.
        }
        super.invalidate()
    }

    @ReactMethod
    fun setAuth(token: String, baseUrl: String, promise: Promise) {
        val uri = Uri.parse(baseUrl)
        if (token.isBlank() || uri.scheme !in setOf("http", "https") || uri.host.isNullOrBlank()) {
            promise.reject("INVALID_AUTH", "A valid JWT token and HTTP(S) base URL are required.")
            return
        }
        if (OfficeTrackingStorage.saveAuth(reactContext, token, baseUrl)) {
            promise.resolve(true)
        } else {
            promise.reject("AUTH_PERSIST_FAILED", "Unable to persist the background tracking credentials.")
        }
    }

    @ReactMethod
    fun startOfficeTracking(
        officeId: String,
        latitude: Double,
        longitude: Double,
        radiusMeters: Double,
        attendanceApi: String,
        promise: Promise,
    ) {
        if (
            officeId.isBlank() ||
            !latitude.isFinite() ||
            latitude !in -90.0..90.0 ||
            !longitude.isFinite() ||
            longitude !in -180.0..180.0 ||
            !radiusMeters.isFinite() ||
            radiusMeters <= 0.0 ||
            attendanceApi !in setOf(ATTENDANCE_API_DIRECT, ATTENDANCE_API_EMPLOYEE)
        ) {
            promise.reject("INVALID_OFFICE", "A valid office id, location, and radius are required.")
            return
        }
        if (OfficeTrackingStorage.token(reactContext).isNullOrBlank() ||
            OfficeTrackingStorage.baseUrl(reactContext).isNullOrBlank()
        ) {
            promise.reject("AUTH_NOT_SAVED", "Persist the JWT token and base URL before starting tracking.")
            return
        }
        if (!hasBackgroundLocationPermission()) {
            promise.reject(
                "BACKGROUND_LOCATION_PERMISSION_REQUIRED",
                "Allow background location access to enable automatic checkout.",
            )
            return
        }
        if (!OfficeTrackingStorage.saveOffice(
                reactContext,
                OfficeDetails(officeId, latitude, longitude, radiusMeters, attendanceApi),
            )
        ) {
            promise.reject("OFFICE_PERSIST_FAILED", "Unable to persist the checked-in office.")
            return
        }

        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        try {
            val request = PeriodicWorkRequestBuilder<OfficeTrackingWorker>(
                CHECK_INTERVAL_MINUTES,
                TimeUnit.MINUTES,
            )
                .setConstraints(constraints)
                .build()
            WorkManager.getInstance(reactContext).enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.REPLACE,
                request,
            )
            Log.i(TAG, "TRACKING_SCHEDULED interval=${CHECK_INTERVAL_MINUTES}m")
            promise.resolve(true)
        } catch (error: Exception) {
            OfficeTrackingStorage.clearOffice(reactContext)
            promise.reject("WORK_SCHEDULE_FAILED", "Unable to schedule office tracking.", error)
        }
    }

    @ReactMethod
    fun stopOfficeTracking(promise: Promise) {
        WorkManager.getInstance(reactContext).cancelUniqueWork(WORK_NAME)
        val cleared = OfficeTrackingStorage.clearOffice(reactContext)
        if (cleared) {
            Log.i(TAG, "TRACKING_STOPPED")
            promise.resolve(true)
        }
        else promise.reject("OFFICE_CLEAR_FAILED", "Unable to clear the checked-in office.")
    }

    @ReactMethod
    fun getPendingCheckout(promise: Promise) {
        val event = OfficeTrackingStorage.pendingCheckout(reactContext)
        promise.resolve(
            event?.let {
                Arguments.createMap().apply {
                    putString("eventId", it.optString("eventId"))
                    putString("officeId", it.optString("officeId"))
                    putDouble("latitude", it.optDouble("latitude"))
                    putDouble("longitude", it.optDouble("longitude"))
                    putDouble("checkedOutAt", it.optDouble("checkedOutAt"))
                }
            },
        )
    }

    private fun hasBackgroundLocationPermission(): Boolean {
        val fineGranted = ContextCompat.checkSelfPermission(
            reactContext,
            Manifest.permission.ACCESS_FINE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED
        val coarseGranted = ContextCompat.checkSelfPermission(
            reactContext,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED
        val backgroundGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
            ContextCompat.checkSelfPermission(
                reactContext,
                Manifest.permission.ACCESS_BACKGROUND_LOCATION,
            ) == PackageManager.PERMISSION_GRANTED
        return (fineGranted || coarseGranted) && backgroundGranted
    }

    private fun emitCheckoutEvent(eventJson: String) {
        val event = try {
            org.json.JSONObject(eventJson)
        } catch (error: Exception) {
            Log.e(TAG, "Received an invalid automatic checkout event.", error)
            return
        }
        val map = Arguments.createMap().apply {
            putString("eventId", event.optString("eventId"))
            putString("officeId", event.optString("officeId"))
            putDouble("latitude", event.optDouble("latitude"))
            putDouble("longitude", event.optDouble("longitude"))
            putDouble("checkedOutAt", event.optDouble("checkedOutAt"))
        }
        if (reactContext.hasActiveReactInstance()) {
            reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit(EVENT_NAME, map)
        }
    }

    companion object {
        const val WORK_NAME = "office-geofence-checkout"
        const val ACTION_CHECKOUT = "com.hmaorbit.OFFICE_AUTO_CHECKOUT"
        const val EXTRA_CHECKOUT_EVENT = "checkout_event"
        const val EVENT_NAME = "OfficeAutoCheckout"
        const val ATTENDANCE_API_DIRECT = "direct"
        const val ATTENDANCE_API_EMPLOYEE = "employee"
        private const val TAG = "OfficeGeoModule"
        private const val CHECK_INTERVAL_MINUTES = 15L
    }
}

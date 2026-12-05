package com.hmaorbit.geofence

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Location
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.os.Build
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.Worker
import androidx.work.WorkerParameters
import androidx.work.WorkManager
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.android.gms.tasks.CancellationTokenSource
import com.google.android.gms.tasks.Tasks
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import java.util.concurrent.TimeUnit

class OfficeTrackingWorker(context: Context, params: WorkerParameters) :
    Worker(context, params) {

    override fun doWork(): Result {
        val office = OfficeTrackingStorage.office(applicationContext)
        if (office == null) {
            WorkManager.getInstance(applicationContext)
                .cancelUniqueWork(OfficeGeofenceModule.WORK_NAME)
            return Result.success()
        }

        val token = OfficeTrackingStorage.token(applicationContext)
        val baseUrl = OfficeTrackingStorage.baseUrl(applicationContext)
        if (token.isNullOrBlank() || baseUrl.isNullOrBlank()) {
            Log.w(TAG, "Geofence tracking is waiting for saved authentication.")
            return Result.retry()
        }

        if (!hasLocationPermission()) {
            Log.w(TAG, "Geofence tracking is waiting for location permission.")
            return Result.retry()
        }

        val location = try {
            val client = LocationServices.getFusedLocationProviderClient(applicationContext)
            Tasks.await(
                client.getCurrentLocation(
                    Priority.PRIORITY_HIGH_ACCURACY,
                    CancellationTokenSource().token,
                ),
                LOCATION_TIMEOUT_SECONDS,
                TimeUnit.SECONDS,
            )
        } catch (error: Exception) {
            Log.w(TAG, "Unable to get the current location for geofence tracking.", error)
            return Result.retry()
        } ?: return Result.retry()

        val distance = FloatArray(1)
        Location.distanceBetween(
            office.latitude,
            office.longitude,
            location.latitude,
            location.longitude,
            distance,
        )
        if (distance[0] <= office.radiusMeters) return Result.success()

        val checkoutAccepted = try {
            submitCheckout(baseUrl, token, office, location)
        } catch (error: Exception) {
            Log.w(TAG, "Automatic attendance checkout request failed.", error)
            return Result.retry()
        }
        if (!checkoutAccepted) {
            Log.w(TAG, "Automatic attendance checkout was rejected by the server.")
            return Result.retry()
        }

        val event = JSONObject()
            .put("eventId", UUID.randomUUID().toString())
            .put("officeId", office.officeId)
            .put("latitude", location.latitude)
            .put("longitude", location.longitude)
            .put("checkedOutAt", System.currentTimeMillis())
        if (!OfficeTrackingStorage.finishCheckout(applicationContext, office.officeId, event)) {
            if (OfficeTrackingStorage.office(applicationContext)?.officeId == office.officeId) {
                Log.e(TAG, "Attendance was checked out but office state could not be cleared.")
                return Result.retry()
            }
            return Result.success()
        }
        WorkManager.getInstance(applicationContext)
            .cancelUniqueWork(OfficeGeofenceModule.WORK_NAME)
        showCheckoutNotification(event)
        applicationContext.sendBroadcast(
            Intent(OfficeGeofenceModule.ACTION_CHECKOUT)
                .setPackage(applicationContext.packageName)
                .putExtra(OfficeGeofenceModule.EXTRA_CHECKOUT_EVENT, event.toString()),
        )
        return Result.success()
    }

    private fun hasLocationPermission(): Boolean {
        val fineGranted = ContextCompat.checkSelfPermission(
            applicationContext,
            Manifest.permission.ACCESS_FINE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED
        val coarseGranted = ContextCompat.checkSelfPermission(
            applicationContext,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED
        val backgroundGranted = android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.Q ||
            ContextCompat.checkSelfPermission(
                applicationContext,
                Manifest.permission.ACCESS_BACKGROUND_LOCATION,
            ) == PackageManager.PERMISSION_GRANTED
        return (fineGranted || coarseGranted) && backgroundGranted
    }

    private fun submitCheckout(
        baseUrl: String,
        token: String,
        office: OfficeDetails,
        location: android.location.Location,
    ): Boolean {
        val endpoint = when (office.attendanceApi) {
            OfficeGeofenceModule.ATTENDANCE_API_EMPLOYEE ->
                "/api/employee/attendance/mark"
            OfficeGeofenceModule.ATTENDANCE_API_DIRECT -> "/mark-attendance"
            else -> throw IllegalStateException("Unsupported attendance API.")
        }
        val url = URL("${baseUrl.trimEnd('/')}$endpoint")
        val connection = url.openConnection() as HttpURLConnection
        try {
            connection.requestMethod = "POST"
            connection.connectTimeout = NETWORK_TIMEOUT_MILLIS
            connection.readTimeout = NETWORK_TIMEOUT_MILLIS
            connection.doOutput = true
            connection.setRequestProperty("Authorization", "Bearer $token")
            connection.setRequestProperty("Content-Type", "application/json")
            connection.setRequestProperty("Accept", "application/json")

            val attendance = JSONObject()
                .put("type", "out")
                .put("project_id", office.officeId.toLongOrNull() ?: office.officeId)
                .put("latitude", location.latitude)
                .put("longitude", location.longitude)
                .put("date", SimpleDateFormat("dd:MM:yyyy HH:mm:ss", Locale.US).format(Date()))
            val payload = if (office.attendanceApi == OfficeGeofenceModule.ATTENDANCE_API_EMPLOYEE) {
                JSONObject().put("params", attendance)
            } else {
                attendance.put("mode", "manual")
            }

            connection.outputStream.use { output ->
                output.write(payload.toString().toByteArray(Charsets.UTF_8))
            }
            val responseCode = connection.responseCode
            if (responseCode !in 200..299) return false
            val responseBody = connection.inputStream.bufferedReader().use { it.readText() }
            if (responseBody.isBlank()) return true
            val response = JSONObject(responseBody)
            return response.optJSONObject("result")?.optString("status") != "error"
        } finally {
            connection.disconnect()
        }
    }

    private fun showCheckoutNotification(event: JSONObject) {
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(
                applicationContext,
                Manifest.permission.POST_NOTIFICATIONS,
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            Log.w(TAG, "Checkout notification permission is not granted.")
            return
        }

        val notificationManager = NotificationManagerCompat.from(applicationContext)
        if (!notificationManager.areNotificationsEnabled()) {
            Log.w(TAG, "App notifications are disabled.")
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                NOTIFICATION_CHANNEL_ID,
                NOTIFICATION_CHANNEL_NAME,
                NotificationManager.IMPORTANCE_DEFAULT,
            )
            applicationContext
                .getSystemService(NotificationManager::class.java)
                .createNotificationChannel(channel)
        }

        val contentIntent = applicationContext.packageManager
            .getLaunchIntentForPackage(applicationContext.packageName)
            ?.let { intent ->
                PendingIntent.getActivity(
                    applicationContext,
                    NOTIFICATION_REQUEST_CODE,
                    intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                )
            }
        val notification = NotificationCompat.Builder(
            applicationContext,
            NOTIFICATION_CHANNEL_ID,
        )
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("Automatic check-out")
            .setContentText("You were checked out because you left the office area.")
            .setAutoCancel(true)
            .apply {
                if (contentIntent != null) setContentIntent(contentIntent)
            }
            .build()

        try {
            notificationManager.notify(event.optString("eventId").hashCode(), notification)
        } catch (error: SecurityException) {
            Log.w(TAG, "Unable to display the automatic checkout notification.", error)
        }
    }

    companion object {
        private const val TAG = "OfficeTrackingWorker"
        private const val LOCATION_TIMEOUT_SECONDS = 30L
        private const val NETWORK_TIMEOUT_MILLIS = 20_000
        private const val NOTIFICATION_CHANNEL_ID = "office_auto_checkout"
        private const val NOTIFICATION_CHANNEL_NAME = "Automatic office check-out"
        private const val NOTIFICATION_REQUEST_CODE = 1001
    }
}

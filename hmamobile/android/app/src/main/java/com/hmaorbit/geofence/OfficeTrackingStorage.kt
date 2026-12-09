package com.hmaorbit.geofence

import android.content.Context
import android.util.Log
import org.json.JSONObject

internal data class OfficeDetails(
    val officeId: String,
    val latitude: Double,
    val longitude: Double,
    val radiusMeters: Double,
    val attendanceApi: String,
)

internal object OfficeTrackingStorage {
    private const val PREFERENCES = "office_geofence"
    private const val KEY_TOKEN = "jwt_token"
    private const val KEY_BASE_URL = "base_url"
    private const val KEY_OFFICE_ID = "office_id"
    private const val KEY_LATITUDE = "office_latitude"
    private const val KEY_LONGITUDE = "office_longitude"
    private const val KEY_RADIUS = "office_radius"
    private const val KEY_ATTENDANCE_API = "attendance_api"
    private const val KEY_PENDING_CHECKOUT = "pending_checkout"

    private fun preferences(context: Context) =
        context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

    fun saveAuth(context: Context, token: String, baseUrl: String): Boolean =
        preferences(context).edit()
            .putString(KEY_TOKEN, token)
            .putString(KEY_BASE_URL, baseUrl)
            .commit()

    fun token(context: Context): String? =
        preferences(context).getString(KEY_TOKEN, null)

    fun baseUrl(context: Context): String? =
        preferences(context).getString(KEY_BASE_URL, null)

    fun saveOffice(context: Context, office: OfficeDetails): Boolean =
        preferences(context).edit()
            .putString(KEY_OFFICE_ID, office.officeId)
            .putString(KEY_LATITUDE, office.latitude.toString())
            .putString(KEY_LONGITUDE, office.longitude.toString())
            .putString(KEY_RADIUS, office.radiusMeters.toString())
            .putString(KEY_ATTENDANCE_API, office.attendanceApi)
            .commit()

    fun clearOffice(context: Context): Boolean =
        preferences(context).edit()
            .remove(KEY_OFFICE_ID)
            .remove(KEY_LATITUDE)
            .remove(KEY_LONGITUDE)
            .remove(KEY_RADIUS)
            .remove(KEY_ATTENDANCE_API)
            .commit()

    fun office(context: Context): OfficeDetails? {
        val prefs = preferences(context)
        val officeId = prefs.getString(KEY_OFFICE_ID, null) ?: return null
        val latitude = prefs.getString(KEY_LATITUDE, null)?.toDoubleOrNull() ?: return null
        val longitude = prefs.getString(KEY_LONGITUDE, null)?.toDoubleOrNull() ?: return null
        val radius = prefs.getString(KEY_RADIUS, null)?.toDoubleOrNull() ?: return null
        val attendanceApi = prefs.getString(KEY_ATTENDANCE_API, null) ?: return null
        return OfficeDetails(officeId, latitude, longitude, radius, attendanceApi)
    }

    @Synchronized
    fun finishCheckout(context: Context, officeId: String, event: JSONObject): Boolean {
        val prefs = preferences(context)
        if (prefs.getString(KEY_OFFICE_ID, null) != officeId) return false
        return prefs.edit()
            .remove(KEY_OFFICE_ID)
            .remove(KEY_LATITUDE)
            .remove(KEY_LONGITUDE)
            .remove(KEY_RADIUS)
            .remove(KEY_ATTENDANCE_API)
            .putString(KEY_PENDING_CHECKOUT, event.toString())
            .commit()
    }

    fun pendingCheckout(context: Context): JSONObject? {
        val prefs = preferences(context)
        val value = prefs.getString(KEY_PENDING_CHECKOUT, null) ?: return null
        val event = try {
            JSONObject(value)
        } catch (error: Exception) {
            Log.e(TAG, "Stored automatic checkout event is invalid.", error)
            null
        }
        if (event == null || !prefs.edit().remove(KEY_PENDING_CHECKOUT).commit()) return null
        return event
    }

    private const val TAG = "OfficeTrackingStorage"
}

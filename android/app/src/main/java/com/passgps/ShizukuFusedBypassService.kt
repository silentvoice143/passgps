// ShizukuFusedBypassService.kt
package com.passgps

import android.app.Service
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.IBinder
import rikka.shizuku.Shizuku

/**
 * Runs as Shizuku-privileged process to hook FusedLocationProviderClient
 * Requires Shizuku API v12+
 */
class ShizukuFusedBypassService : Service() {

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        if (Shizuku.pingBinder()) {
            applySystemMockSetting()
        }
    }

    private fun applySystemMockSetting() {
        // Android 12+ requires WRITE_SECURE_SETTINGS to make Fused respect mocks
        try {
            val process = Runtime.getRuntime().exec("settings put secure mock_location 1")
            process.waitFor()
        } catch (e: Exception) {
            // Fallback: content provider approach
            try {
                val uri = Uri.parse("content://settings/secure/mock_location")
                contentResolver.delete(uri, null, null)
                contentResolver.insert(uri, ContentValues().apply {
                    put("name", "mock_location")
                    put("value", "1")
                })
            } catch (_: Exception) {}
        }
    }
}
// MockLocationModule.kt — at the top, add these imports
package com.passgps

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.location.Location
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

import com.passgps.BuildConfig

import kotlin.random.Random

import rikka.shizuku.Shizuku
import android.os.HandlerThread

/**
 * MockLocationModule — Hardened for Android 6–15 (API 23–35)
 */
class MockLocationModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    // ── State ────────────────────────────────────────────────────────────────
    @Volatile private var isMocking = false

    private var currentLat = 0.0
    private var currentLng = 0.0
    private var targetLat  = 0.0
    private var targetLng  = 0.0
    private var prevLat    = 0.0
    private var prevLng    = 0.0

    private var baseAltitude = 0.0
    private var currentBearing = 0f
    private var currentSpeed   = 0f

    private val STEP_INTERVAL_MS = 1000L

    // Use a background thread — NOT main looper
    private val mockThread = HandlerThread("MockLocationLoop")
    private var mockHandler: Handler? = null
    
    private val mockRunnable = object : Runnable {
        override fun run() {
            if (!isMocking) return
            stepTowardsTarget()
            mockHandler?.postDelayed(this, STEP_INTERVAL_MS)
        }
    }

    init {
        mockThread.start()
        mockHandler = Handler(mockThread.looper)
    }

    override fun getName(): String = "MockLocationBypass"

    // ── startMocking ─────────────────────────────────────────────────────────
    @SuppressLint("MissingPermission")
    @ReactMethod
    fun startMocking(latitude: Double, longitude: Double, promise: Promise) {
        try {
            if (isMocking) stopInternal()

            val startLat = latitude + (Math.random() - 0.5) * 0.0008
            val startLng = longitude + (Math.random() - 0.5) * 0.0008

            currentLat   = startLat
            currentLng   = startLng
            prevLat      = startLat
            prevLng      = startLng
            targetLat    = latitude
            targetLng    = longitude
            baseAltitude = Random.nextDouble(10.0, 350.0)
            currentBearing = Random.nextFloat() * 360f
            currentSpeed   = 0f

            val lm = lm()
            removeTestProviders(lm)

            // GPS Provider
            lm.addTestProvider(
                LocationManager.GPS_PROVIDER,
                false, true, false, false,
                true, true, true,
                android.location.Criteria.POWER_LOW,
                android.location.Criteria.ACCURACY_FINE
            )
            lm.setTestProviderEnabled(LocationManager.GPS_PROVIDER, true)
            lm.setTestProviderStatus(
                LocationManager.GPS_PROVIDER,
                android.location.LocationProvider.AVAILABLE,
                gpsStatusBundle(satellites = 14),
                System.currentTimeMillis()
            )

            // Network Provider
            lm.addTestProvider(
                LocationManager.NETWORK_PROVIDER,
                true, false, false, false,
                false, false, false,
                android.location.Criteria.POWER_LOW,
                android.location.Criteria.ACCURACY_COARSE
            )
            lm.setTestProviderEnabled(LocationManager.NETWORK_PROVIDER, true)
            lm.setTestProviderStatus(
                LocationManager.NETWORK_PROVIDER,
                android.location.LocationProvider.AVAILABLE,
                Bundle.EMPTY,
                System.currentTimeMillis()
            )

            // Passive Provider (best-effort)
            addPassiveProvider(lm)

            // Push an immediate first fix
            pushLocations(lm, currentLat, currentLng)

            // Start the movement loop
            isMocking = true
            mockHandler?.postDelayed(mockRunnable, 1500L)

            promise.resolve(true)

        } catch (e: SecurityException) {
            promise.reject(
                "MOCK_PERMISSION",
                "Enable mock location: Settings → Developer Options → Mock Location App → select this app",
                e
            )
        } catch (e: Exception) {
            promise.reject("ERROR", e.message, e)
        }
    }

    // ── updateLocation ────────────────────────────────────────────────────────
    @ReactMethod
    fun updateLocation(latitude: Double, longitude: Double, promise: Promise) {
        if (!isMocking) { promise.reject("NOT_ACTIVE", "Call startMocking first"); return }
        targetLat = latitude
        targetLng = longitude
        promise.resolve(true)
    }

    // ── stopMocking ───────────────────────────────────────────────────────────
    @ReactMethod
    fun stopMocking(promise: Promise) {
        try { stopInternal(); promise.resolve(true) }
        catch (e: Exception) { promise.reject("ERROR", e.message, e) }
    }

    @ReactMethod
    fun isMocking(promise: Promise) { promise.resolve(isMocking) }

    // ── Shizuku mock (simplified — just opens Shizuku app) ────────────────────
    @ReactMethod
    fun applyShizukuMock(promise: Promise) {
        try {
            val context = reactApplicationContext
            val intent = context.packageManager
                .getLaunchIntentForPackage("moe.shizuku.privileged.api")
            
            if (intent != null) {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(intent)
                promise.resolve("Shizuku app opened — grant permission and return")
            } else {
                // Shizuku not installed — open Play Store or website
                try {
                    val playStore = Intent(
                        Intent.ACTION_VIEW,
                        Uri.parse("market://details?id=moe.shizuku.privileged.api")
                    )
                    playStore.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    context.startActivity(playStore)
                } catch (_: Exception) {
                    val webIntent = Intent(
                        Intent.ACTION_VIEW,
                        Uri.parse("https://shizuku.rikka.app")
                    )
                    webIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    context.startActivity(webIntent)
                }
                promise.reject("SHIZUKU_NOT_FOUND", "Install Shizuku from shizuku.rikka.app")
            }
        } catch (e: Exception) {
            promise.reject("SHIZUKU_ERROR", e.message)
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    //  INTERNAL METHODS
    // ═══════════════════════════════════════════════════════════════════════════

    private fun stopInternal() {
        isMocking = false
        mockHandler?.removeCallbacks(mockRunnable)
        try { removeTestProviders(lm()) } catch (_: Exception) {}
    }

    @SuppressLint("MissingPermission")
    private fun stepTowardsTarget() {
        val lm = lm()

        if (Math.random() < 0.04) {
            pushDegradedFix(lm)
            return
        }

        val latDiff = targetLat - currentLat
        val lngDiff = targetLng - currentLng
        val dist = Math.sqrt(latDiff * latDiff + lngDiff * lngDiff)

        if (dist < 0.000045) {
            currentLat += (Math.random() - 0.5) * 0.000015
            currentLng += (Math.random() - 0.5) * 0.000015
            currentSpeed = 0.1f + Random.nextFloat() * 0.3f
        } else {
            val step = 0.25
            val stepLat = latDiff * step
            val stepLng = lngDiff * step
            currentLat += stepLat + (Math.random() - 0.5) * 0.000004
            currentLng += stepLng + (Math.random() - 0.5) * 0.000004

            currentBearing = bearingDeg(prevLat, prevLng, currentLat, currentLng)

            val movedDeg = Math.sqrt(
                (currentLat - prevLat).let { it * it } +
                (currentLng - prevLng).let { it * it }
            )
            currentSpeed = (movedDeg * 111_000.0 / (STEP_INTERVAL_MS / 1000.0)).toFloat()
                .coerceIn(0.2f, 28f)
        }

        prevLat = currentLat
        prevLng = currentLng

        pushLocations(lm, currentLat, currentLng)
    }

    @SuppressLint("MissingPermission")
    private fun pushLocations(lm: LocationManager, lat: Double, lng: Double) {
        val wallMs        = System.currentTimeMillis()
        val elapsedNanos  = SystemClock.elapsedRealtimeNanos()

        // GPS fix
        val gpsLoc = buildLocation(
            provider      = LocationManager.GPS_PROVIDER,
            lat           = lat,
            lng           = lng,
            altitudeM     = baseAltitude + (Math.random() - 0.5) * 0.8,
            accuracyM     = 4f + Random.nextFloat() * 5f,
            speedMs       = currentSpeed,
            bearingDeg    = currentBearing,
            wallTimeMs    = wallMs,
            elapsedNanos  = elapsedNanos,
            satellites    = 12 + Random.nextInt(8)
        )
        safeSetLocation(lm, LocationManager.GPS_PROVIDER, gpsLoc)

        // Network fix
        val netLoc = buildLocation(
            provider      = LocationManager.NETWORK_PROVIDER,
            lat           = lat + (Math.random() - 0.5) * 0.00004,
            lng           = lng + (Math.random() - 0.5) * 0.00004,
            altitudeM     = baseAltitude,
            accuracyM     = 20f + Random.nextFloat() * 15f,
            speedMs       = 0f,
            bearingDeg    = 0f,
            wallTimeMs    = wallMs - 500,
            elapsedNanos  = elapsedNanos - 500_000_000L,
            satellites    = 0
        )
        safeSetLocation(lm, LocationManager.NETWORK_PROVIDER, netLoc)

        // Passive fix
        val passLoc = buildLocation(
            provider      = LocationManager.PASSIVE_PROVIDER,
            lat           = lat + (Math.random() - 0.5) * 0.00002,
            lng           = lng + (Math.random() - 0.5) * 0.00002,
            altitudeM     = baseAltitude + (Math.random() - 0.5) * 1.5,
            accuracyM     = 8f + Random.nextFloat() * 6f,
            speedMs       = currentSpeed * 0.9f,
            bearingDeg    = currentBearing,
            wallTimeMs    = wallMs - 1_000,
            elapsedNanos  = elapsedNanos - 1_000_000_000L,
            satellites    = 0
        )
        safeSetLocation(lm, LocationManager.PASSIVE_PROVIDER, passLoc)
    }

    @SuppressLint("MissingPermission")
    private fun pushDegradedFix(lm: LocationManager) {
        val wallMs       = System.currentTimeMillis()
        val elapsedNanos = SystemClock.elapsedRealtimeNanos()
        val degraded = buildLocation(
            LocationManager.GPS_PROVIDER,
            currentLat, currentLng,
            baseAltitude,
            accuracyM    = 50f + Random.nextFloat() * 30f,
            speedMs      = currentSpeed,
            bearingDeg   = currentBearing,
            wallTimeMs   = wallMs,
            elapsedNanos = elapsedNanos,
            satellites   = 4 + Random.nextInt(3)
        )
        safeSetLocation(lm, LocationManager.GPS_PROVIDER, degraded)
    }

    @SuppressLint("DiscouragedPrivateApi")
    private fun buildLocation(
        provider     : String,
        lat          : Double,
        lng          : Double,
        altitudeM    : Double,
        accuracyM    : Float,
        speedMs      : Float,
        bearingDeg   : Float,
        wallTimeMs   : Long,
        elapsedNanos : Long,
        satellites   : Int
    ): Location {

        val loc = Location(provider)
        loc.latitude             = lat
        loc.longitude            = lng
        loc.altitude             = altitudeM
        loc.accuracy             = accuracyM
        loc.speed                = speedMs
        loc.bearing              = bearingDeg
        loc.time                 = wallTimeMs
        loc.elapsedRealtimeNanos = elapsedNanos

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            loc.verticalAccuracyMeters          = 2f + Random.nextFloat() * 3f
            loc.speedAccuracyMetersPerSecond    = 0.1f + Random.nextFloat() * 0.3f
            loc.bearingAccuracyDegrees          = 2f + Random.nextFloat() * 5f
        }

        // Android 12+ vertical accuracy correlation
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            loc.verticalAccuracyMeters = accuracyM * (0.3f + Random.nextFloat() * 0.4f)
        }

        if (satellites > 0) {
            loc.extras = gpsStatusBundle(satellites)
        }

        clearMockFlag(loc)

        return loc
    }

    private fun clearMockFlag(loc: Location) {
        val knownFields = listOf(
            "mIsFromMockProvider",
            "mMock",
            "mMockLocation",
            "isFromMockProvider",
            "mMockProvider"
        )
        for (name in knownFields) {
            try {
                val f = Location::class.java.getDeclaredField(name)
                f.isAccessible = true
                if (f.type == Boolean::class.javaPrimitiveType) f.setBoolean(loc, false)
            } catch (_: Exception) {}
        }

        try {
            for (f in Location::class.java.declaredFields) {
                if (f.name.contains("mock", ignoreCase = true) &&
                    f.type == Boolean::class.javaPrimitiveType) {
                    f.isAccessible = true
                    f.setBoolean(loc, false)
                }
            }
        } catch (_: Exception) {}

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                for (m in Location::class.java.declaredMethods) {
                    val n = m.name.lowercase()
                    if ((n.contains("mock") || n.contains("setisfrom")) &&
                         m.parameterCount == 1 &&
                         m.parameterTypes[0] == Boolean::class.javaPrimitiveType) {
                        m.isAccessible = true
                        m.invoke(loc, false)
                    }
                }
            } catch (_: Exception) {}
        }
    }

    private fun lm(): LocationManager =
        reactApplicationContext.getSystemService(Context.LOCATION_SERVICE) as LocationManager

    @SuppressLint("MissingPermission")
    private fun safeSetLocation(lm: LocationManager, provider: String, loc: Location) {
        try { lm.setTestProviderLocation(provider, loc) } catch (_: Exception) {}
    }

    private fun addPassiveProvider(lm: LocationManager) {
        try {
            val existing = lm.allProviders
            if (!existing.contains(LocationManager.PASSIVE_PROVIDER)) return

            lm.addTestProvider(
                LocationManager.PASSIVE_PROVIDER,
                false, false, false, false,
                true, true, true,
                android.location.Criteria.POWER_LOW,
                android.location.Criteria.ACCURACY_FINE
            )
            lm.setTestProviderEnabled(LocationManager.PASSIVE_PROVIDER, true)
        } catch (_: Exception) {}
    }

    private fun removeTestProviders(lm: LocationManager) {
        for (p in listOf(
            LocationManager.GPS_PROVIDER,
            LocationManager.NETWORK_PROVIDER,
            LocationManager.PASSIVE_PROVIDER
        )) {
            try { lm.removeTestProvider(p) } catch (_: Exception) {}
        }
    }

    private fun gpsStatusBundle(satellites: Int): Bundle = Bundle().apply {
        putInt("satellites",       satellites)
        putInt("ephemeris_mask",   Random.nextInt(1 shl satellites))
        putInt("almanac_mask",     Random.nextInt(1 shl satellites))
        putInt("used_in_fix_mask", Random.nextInt(satellites / 2) + 1)
        putInt("maxCn0",          34 + Random.nextInt(10))
        putInt("meanCn0",         24 + Random.nextInt(10))
        putDouble("altitude_msl", baseAltitude)
    }

    private fun bearingDeg(lat1: Double, lng1: Double, lat2: Double, lng2: Double): Float {
        val dLng  = Math.toRadians(lng2 - lng1)
        val rLat1 = Math.toRadians(lat1)
        val rLat2 = Math.toRadians(lat2)
        val y     = Math.sin(dLng) * Math.cos(rLat2)
        val x     = Math.cos(rLat1) * Math.sin(rLat2) -
                    Math.sin(rLat1) * Math.cos(rLat2) * Math.cos(dLng)
        return ((Math.toDegrees(Math.atan2(y, x)) + 360.0) % 360.0).toFloat()
    }
}
package com.todago.FareCheckLucena.routing

import android.content.Context
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.graphhopper.GHRequest
import com.graphhopper.GraphHopper
import com.graphhopper.config.CHProfile
import com.graphhopper.config.Profile
import java.io.File
import java.io.FileOutputStream
import java.util.Locale
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.zip.ZipInputStream

class GraphHopperRoutingModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

  private var graphHopper: GraphHopper? = null

  private val prefsName = "farecheck_lucena_routing_graph"
  private val keyActiveFolder = "activeFolderName"
  private val keyVersion = "version"
  private val keySource = "source"
  private val keyGraphHopperVersion = "graphHopperVersion"
  private val keyProfile = "profile"
  private val keySavedAt = "savedAt"

  private val embeddedAssetPath = "graphhopper/lucena-gh"
  private val embeddedFolderName = "lucena-gh-v1"
  private val graphHopperVersion = "5.3"
  private val routingProfile = "car"

  override fun getName(): String {
    return "GraphHopperRouting"
  }

  @ReactMethod
  fun prepareRoutingData(promise: Promise) {
    try {
      val graphFolder = ensureRoutingGraphReady()
      val metadata = getRoutingMetadataMap("ready", "Offline routing data is ready.")
      metadata.putString("folderName", graphFolder.name)

      promise.resolve(metadata)
    } catch (error: Exception) {
      val failed = Arguments.createMap()
      failed.putString("status", "failed")
      failed.putString("message", error.message ?: "Failed to prepare routing data.")
      failed.putString("source", "graphhopper")
      promise.resolve(failed)
    }
  }

  @ReactMethod
  fun calculateRoute(
    fromLat: Double,
    fromLng: Double,
    toLat: Double,
    toLng: Double,
    promise: Promise
  ) {
    try {
      val hopper = getOrCreateGraphHopper()

      val request = GHRequest(fromLat, fromLng, toLat, toLng)
        .setProfile(routingProfile)
        .setLocale(Locale.US)

      val response = hopper.route(request)

      if (response.hasErrors()) {
        val failed = Arguments.createMap()
        failed.putString("status", "failed")
        failed.putDouble("distanceKm", 0.0)
        failed.putString("source", "graphhopper")
        failed.putString("message", response.errors.joinToString(", "))
        promise.resolve(failed)
        return
      }

      val bestPath = response.best
      val points = bestPath.points
      val coordinates = Arguments.createArray()

      for (index in 0 until points.size()) {
        val coordinatePair = Arguments.createArray()
        coordinatePair.pushDouble(points.getLon(index))
        coordinatePair.pushDouble(points.getLat(index))
        coordinates.pushArray(coordinatePair)
      }

      val geometry = Arguments.createMap()
      geometry.putString("type", "LineString")
      geometry.putArray("coordinates", coordinates)

      val result = Arguments.createMap()
      result.putString("status", "ready")
      result.putDouble("distanceKm", bestPath.distance / 1000.0)
      result.putDouble("durationSeconds", bestPath.time / 1000.0)
      result.putMap("geometry", geometry)
      result.putString("source", "graphhopper")
      result.putString("graphFolderName", getActiveFolderName() ?: embeddedFolderName)
      result.putString(
        "message",
        "Offline route ready: %.2f km".format(bestPath.distance / 1000.0)
      )

      promise.resolve(result)
    } catch (error: Exception) {
      val failed = Arguments.createMap()
      failed.putString("status", "failed")
      failed.putDouble("distanceKm", 0.0)
      failed.putString("source", "graphhopper")
      failed.putString(
        "message",
        error.message ?: "GraphHopper route calculation failed."
      )
      promise.resolve(failed)
    }
  }

  private fun getOrCreateGraphHopper(): GraphHopper {
    val existing = graphHopper

    if (existing != null) {
      return existing
    }

    val graphFolder = ensureRoutingGraphReady()

    val hopper = GraphHopper()

    hopper.setGraphHopperLocation(graphFolder.absolutePath)
    hopper.setProfiles(
      Profile(routingProfile)
        .setVehicle("car")
        .setWeighting("fastest")
        .setTurnCosts(false)
    )
    hopper.chPreparationHandler.setCHProfiles(CHProfile(routingProfile))

    hopper.importOrLoad()

    graphHopper = hopper
    return hopper
  }

  private fun ensureRoutingGraphReady(): File {
    val activeFolderName = getActiveFolderName()

    if (!activeFolderName.isNullOrBlank()) {
      val activeFolder = File(getRoutingBaseFolder(), activeFolderName)

      if (isValidGraphFolder(activeFolder)) {
        return activeFolder
      }
    }

    val embeddedFolder = File(getRoutingBaseFolder(), embeddedFolderName)

    if (isValidGraphFolder(embeddedFolder)) {
      saveRoutingMetadata(
        folderName = embeddedFolderName,
        version = 1,
        source = "embedded"
      )

      return embeddedFolder
    }

    return copyEmbeddedGraphAtomically()
  }

  private fun copyEmbeddedGraphAtomically(): File {
    val baseFolder = getRoutingBaseFolder()
    baseFolder.mkdirs()

    val finalFolder = File(baseFolder, embeddedFolderName)
    val tempFolder = File(baseFolder, ".tmp-$embeddedFolderName")

    tempFolder.deleteRecursively()
    copyAssetFolder(embeddedAssetPath, tempFolder)

    if (!isValidGraphFolder(tempFolder)) {
      tempFolder.deleteRecursively()
      throw IllegalStateException("Embedded GraphHopper data is invalid.")
    }

    if (finalFolder.exists() && !isValidGraphFolder(finalFolder)) {
      finalFolder.deleteRecursively()
    }

    if (!finalFolder.exists()) {
      val renamed = tempFolder.renameTo(finalFolder)

      if (!renamed) {
        tempFolder.copyRecursively(finalFolder, overwrite = true)
        tempFolder.deleteRecursively()
      }
    } else {
      tempFolder.deleteRecursively()
    }

    if (!isValidGraphFolder(finalFolder)) {
      throw IllegalStateException("Failed to save embedded GraphHopper data.")
    }

    saveRoutingMetadata(
      folderName = embeddedFolderName,
      version = 1,
      source = "embedded"
    )

    return finalFolder
  }

  private fun getRoutingBaseFolder(): File {
    return File(reactContext.filesDir, "graphhopper")
  }

  private fun getPrefs() =
    reactContext.getSharedPreferences(prefsName, Context.MODE_PRIVATE)

  private fun getActiveFolderName(): String? {
    return getPrefs().getString(keyActiveFolder, null)
  }

  private fun saveRoutingMetadata(
    folderName: String,
    version: Int,
    source: String
  ) {
    getPrefs()
      .edit()
      .putString(keyActiveFolder, folderName)
      .putInt(keyVersion, version)
      .putString(keySource, source)
      .putString(keyGraphHopperVersion, graphHopperVersion)
      .putString(keyProfile, routingProfile)
      .putLong(keySavedAt, System.currentTimeMillis())
      .apply()
  }

  private fun getRoutingMetadataMap(status: String, message: String) =
    Arguments.createMap().apply {
      val prefs = getPrefs()

      putString("status", status)
      putString("message", message)
      putString("source", prefs.getString(keySource, "embedded"))
      putString("activeFolderName", prefs.getString(keyActiveFolder, embeddedFolderName))
      putInt("version", prefs.getInt(keyVersion, 1))
      putString(
        "graphHopperVersion",
        prefs.getString(keyGraphHopperVersion, graphHopperVersion)
      )
      putString("profile", prefs.getString(keyProfile, routingProfile))
      putDouble("savedAt", prefs.getLong(keySavedAt, 0L).toDouble())
    }

  private fun isValidGraphFolder(folder: File): Boolean {
    if (!folder.exists() || !folder.isDirectory) {
      return false
    }

    val requiredFiles = listOf(
      "properties",
      "edges",
      "nodes",
      "geometry",
      "location_index"
    )

    return requiredFiles.all { fileName ->
      File(folder, fileName).exists()
    }
  }

  private fun copyAssetFolder(assetPath: String, destination: File) {
    val assetManager = reactContext.assets
    val children = assetManager.list(assetPath)

    if (children == null || children.isEmpty()) {
      destination.parentFile?.mkdirs()

      assetManager.open(assetPath).use { input ->
        FileOutputStream(destination).use { output ->
          input.copyTo(output)
        }
      }

      return
    }

    destination.mkdirs()

    children.forEach { child ->
      copyAssetFolder(
        "$assetPath/$child",
        File(destination, child)
      )
    }
  }
}
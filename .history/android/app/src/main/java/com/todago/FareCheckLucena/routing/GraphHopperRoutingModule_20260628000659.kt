package com.todago.FareCheckLucena.routing

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.graphhopper.GHRequest
import com.graphhopper.GraphHopper
import com.graphhopper.config.CHProfile
import com.graphhopper.config.Profile
import com.graphhopper.util.GHUtility
import java.io.File
import java.io.FileOutputStream
import java.util.Locale

class GraphHopperRoutingModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

  private var graphHopper: GraphHopper? = null

  override fun getName(): String {
    return "GraphHopperRouting"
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
        .setProfile("car")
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

    val graphFolder = File(reactContext.filesDir, "graphhopper/lucena-gh")

    if (!isValidGraphFolder(graphFolder)) {
      graphFolder.deleteRecursively()
      copyAssetFolder("graphhopper/lucena-gh", graphFolder)
    }

    if (!isValidGraphFolder(graphFolder)) {
      throw IllegalStateException(
        "GraphHopper graph-cache is missing or incomplete."
      )
    }

    val hopper = GraphHopper()

    hopper.setGraphHopperLocation(graphFolder.absolutePath)
    hopper.setEncodedValuesString("car_access, car_average_speed")
    val carProfile = Profile("car")

    carProfile.putHint("custom_model_files", listOf("car.json"))
    carProfile.hints.remove("custom_model")
    carProfile.setCustomModel(GHUtility.loadCustomModelFromJar("car.json"))

    hopper.setProfiles(carProfile)
    hopper.chPreparationHandler.setCHProfiles(CHProfile("car"))

    hopper.importOrLoad()

    graphHopper = hopper
    return hopper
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
      "location_index",
      "shortcuts_car",
      "nodes_ch_car"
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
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
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Locale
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
  private val keySha256 = "sha256"
  private val keySizeBytes = "sizeBytes"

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
      val metadata = getRoutingMetadataMap(
        "ready",
        "Offline routing data is ready."
      )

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
  fun checkAndUpdateRoutingData(
    downloadUrl: String,
    version: Double,
    sha256: String,
    sizeBytes: Double,
    remoteGraphHopperVersion: String,
    remoteProfile: String,
    promise: Promise
  ) {
    try {
      ensureRoutingGraphReady()

      val remoteVersion = version.toInt()
      val expectedSizeBytes = sizeBytes.toLong()
      val expectedSha256 = sha256.trim().lowercase()
      val currentVersion = getPrefs().getInt(keyVersion, 1)

      if (remoteGraphHopperVersion != graphHopperVersion || remoteProfile != routingProfile) {
        promise.resolve(
          getRoutingMetadataMap(
            "failed",
            "Remote routing graph is incompatible. Using local routing data."
          )
        )
        return
      }

      if (expectedSha256.isBlank()) {
        promise.resolve(
          getRoutingMetadataMap(
            "failed",
            "Remote routing graph has no SHA-256 hash. Using local routing data."
          )
        )
        return
      }

      if (remoteVersion <= currentVersion) {
        promise.resolve(
          getRoutingMetadataMap(
            "up-to-date",
            "Lucena routing data is already up to date."
          )
        )
        return
      }

      val baseFolder = getRoutingBaseFolder()
      baseFolder.mkdirs()

      val folderName = "lucena-gh-v$remoteVersion"
      val finalFolder = File(baseFolder, folderName)
      val tempFolder = File(baseFolder, ".tmp-$folderName")
      val downloadFolder = File(baseFolder, ".downloads")
      val zipFile = File(downloadFolder, "$folderName.zip")

      downloadFolder.mkdirs()

      if (isValidGraphFolder(finalFolder)) {
        saveRoutingMetadata(
          folderName = folderName,
          version = remoteVersion,
          source = "downloaded",
          sha256 = expectedSha256,
          sizeBytes = expectedSizeBytes
        )

        graphHopper = null

        promise.resolve(
          getRoutingMetadataMap(
            "updated",
            "Lucena routing data switched to v$remoteVersion."
          )
        )
        return
      }

      tempFolder.deleteRecursively()
      zipFile.delete()

      downloadFile(downloadUrl, zipFile)

      if (expectedSizeBytes > 0L && zipFile.length() != expectedSizeBytes) {
        zipFile.delete()
        throw IllegalStateException("Downloaded routing graph size does not match manifest.")
      }

      val actualSha256 = calculateSha256(zipFile)

      if (actualSha256.lowercase() != expectedSha256) {
        zipFile.delete()
        throw IllegalStateException("Downloaded routing graph hash does not match manifest.")
      }

      unzipFile(zipFile, tempFolder)

      val extractedGraphFolder = findExtractedGraphFolder(tempFolder)

      if (extractedGraphFolder == null || !isValidGraphFolder(extractedGraphFolder)) {
        tempFolder.deleteRecursively()
        zipFile.delete()
        throw IllegalStateException("Downloaded routing graph is invalid.")
      }

      if (finalFolder.exists() && !isValidGraphFolder(finalFolder)) {
        finalFolder.deleteRecursively()
      }

      if (!finalFolder.exists()) {
        extractedGraphFolder.copyRecursively(finalFolder, overwrite = true)
      }

      if (!isValidGraphFolder(finalFolder)) {
        tempFolder.deleteRecursively()
        zipFile.delete()
        throw IllegalStateException("Failed to save downloaded routing graph.")
      }

      saveRoutingMetadata(
        folderName = folderName,
        version = remoteVersion,
        source = "downloaded",
        sha256 = expectedSha256,
        sizeBytes = expectedSizeBytes
      )

      graphHopper = null

      tempFolder.deleteRecursively()
      zipFile.delete()

      promise.resolve(
        getRoutingMetadataMap(
          "updated",
          "Lucena routing data updated to v$remoteVersion."
        )
      )
    } catch (error: Exception) {
      val failed = getRoutingMetadataMap(
        "failed",
        error.message ?: "Routing graph update failed. Using local routing data."
      )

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
    source: String,
    sha256: String? = null,
    sizeBytes: Long = 0L
  ) {
    getPrefs()
      .edit()
      .putString(keyActiveFolder, folderName)
      .putInt(keyVersion, version)
      .putString(keySource, source)
      .putString(keyGraphHopperVersion, graphHopperVersion)
      .putString(keyProfile, routingProfile)
      .putString(keySha256, sha256)
      .putLong(keySizeBytes, sizeBytes)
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
      putString("sha256", prefs.getString(keySha256, null))
      putDouble("sizeBytes", prefs.getLong(keySizeBytes, 0L).toDouble())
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

  private fun downloadFile(downloadUrl: String, destination: File) {
    val connection = URL(downloadUrl).openConnection() as HttpURLConnection

    try {
      connection.requestMethod = "GET"
      connection.connectTimeout = 20000
      connection.readTimeout = 60000
      connection.instanceFollowRedirects = true

      val responseCode = connection.responseCode

      if (responseCode !in 200..299) {
        throw IllegalStateException("Routing graph download failed with HTTP $responseCode.")
      }

      destination.parentFile?.mkdirs()

      connection.inputStream.use { input ->
        FileOutputStream(destination).use { output ->
          input.copyTo(output)
        }
      }
    } finally {
      connection.disconnect()
    }
  }

  private fun calculateSha256(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    val buffer = ByteArray(DEFAULT_BUFFER_SIZE)

    file.inputStream().use { input ->
      while (true) {
        val read = input.read(buffer)

        if (read <= 0) break

        digest.update(buffer, 0, read)
      }
    }

    return digest.digest().joinToString("") { byte ->
      "%02x".format(byte)
    }
  }

  private fun unzipFile(zipFile: File, destinationFolder: File) {
    destinationFolder.mkdirs()

    val destinationPath = destinationFolder.canonicalPath + File.separator

    ZipInputStream(zipFile.inputStream()).use { zip ->
      var entry = zip.nextEntry

      while (entry != null) {
        val outputFile = File(destinationFolder, entry.name)
        val outputPath = outputFile.canonicalPath

        if (!outputPath.startsWith(destinationPath)) {
          throw IllegalStateException("Unsafe zip entry detected.")
        }

        if (entry.isDirectory) {
          outputFile.mkdirs()
        } else {
          outputFile.parentFile?.mkdirs()

          FileOutputStream(outputFile).use { output ->
            zip.copyTo(output)
          }
        }

        zip.closeEntry()
        entry = zip.nextEntry
      }
    }
  }

  private fun findExtractedGraphFolder(tempFolder: File): File? {
    if (isValidGraphFolder(tempFolder)) {
      return tempFolder
    }

    val lucenaFolder = File(tempFolder, "lucena-gh")

    if (isValidGraphFolder(lucenaFolder)) {
      return lucenaFolder
    }

    val children = tempFolder.listFiles() ?: return null

    return children.firstOrNull { child ->
      isValidGraphFolder(child)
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
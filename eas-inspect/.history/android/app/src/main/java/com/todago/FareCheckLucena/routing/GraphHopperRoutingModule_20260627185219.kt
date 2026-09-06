package com.todago.FareCheckLucena.routing

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class GraphHopperRoutingModule(
  reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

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
    val result = Arguments.createMap()

    result.putString("status", "routing-unavailable")
    result.putDouble("distanceKm", 0.0)
    result.putString("source", "graphhopper")
    result.putString(
      "message",
      "Native bridge is working. GraphHopper engine is not plugged in yet."
    )

    promise.resolve(result)
  }
}
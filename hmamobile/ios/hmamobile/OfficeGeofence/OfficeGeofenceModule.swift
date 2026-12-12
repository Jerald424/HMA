import Foundation
import React
import Security

@objc(OfficeGeofence)
final class OfficeGeofenceModule: RCTEventEmitter {
  private var checkoutObserver: NSObjectProtocol?
  private var hasListeners = false

  override init() {
    super.init()
    checkoutObserver = NotificationCenter.default.addObserver(
      forName: Notification.Name("OfficeAutoCheckout"),
      object: nil,
      queue: .main
    ) { [weak self] notification in
      guard let self, self.hasListeners, let event = notification.userInfo else { return }
      self.sendEvent(withName: "OfficeAutoCheckout", body: event)
    }
  }

  deinit {
    if let checkoutObserver {
      NotificationCenter.default.removeObserver(checkoutObserver)
    }
  }

  @objc override static func requiresMainQueueSetup() -> Bool {
    true
  }

  override func supportedEvents() -> [String]! {
    ["OfficeAutoCheckout"]
  }

  override func startObserving() {
    hasListeners = true
  }

  override func stopObserving() {
    hasListeners = false
  }

  @objc(setAuth:baseUrl:resolver:rejecter:)
  func setAuth(
    _ token: String,
    baseUrl: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    guard !token.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
          let url = URL(string: baseUrl),
          ["http", "https"].contains(url.scheme?.lowercased() ?? ""),
          url.host != nil
    else {
      reject("INVALID_AUTH", "A valid JWT token and HTTP(S) base URL are required.", nil)
      return
    }
    OfficeGeofenceManager.shared.saveCredentials(token: token, baseURL: baseUrl) { status in
      DispatchQueue.main.async {
        guard status == errSecSuccess else {
          reject(
            "AUTH_PERSIST_FAILED",
            "Unable to securely persist the office tracking credentials (Keychain status \(status)).",
            nil
          )
          return
        }
        resolve(true)
      }
    }
  }

  @objc(startOfficeTracking:latitude:longitude:radiusMeters:attendanceApi:resolver:rejecter:)
  func startOfficeTracking(
    _ officeID: String,
    latitude: Double,
    longitude: Double,
    radiusMeters: Double,
    attendanceApi: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    let manager = OfficeGeofenceManager.shared
    manager.hasCredentials { hasCredentials in
      DispatchQueue.main.async {
        guard hasCredentials else {
          reject(
            "AUTH_NOT_SAVED",
            "Persist the JWT token and base URL before starting tracking.",
            nil
          )
          return
        }
        manager.startTracking(
          officeID: officeID,
          latitude: latitude,
          longitude: longitude,
          radiusMeters: radiusMeters,
          attendanceAPI: attendanceApi
        ) { error in
          if let error {
            reject(
              error.userInfo["code"] as? String ?? "TRACKING_START_FAILED",
              error.localizedDescription,
              error
            )
          } else {
            resolve(true)
          }
        }
      }
    }
  }

  @objc(stopOfficeTracking:rejecter:)
  func stopOfficeTracking(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    OfficeGeofenceManager.shared.stopTracking { error in
      if let error {
        reject(
          error.userInfo["code"] as? String ?? "TRACKING_STOP_FAILED",
          error.localizedDescription,
          error
        )
      } else {
        resolve(true)
      }
    }
  }

  @objc(getPendingCheckout:rejecter:)
  func getPendingCheckout(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    DispatchQueue.main.async {
      resolve(OfficeGeofenceManager.shared.consumePendingCheckout())
    }
  }
}

import CoreLocation
import Foundation
import React
import Security
import UIKit
import UserNotifications

private struct OfficeTrackingConfiguration: Codable {
  let trackingId: String
  let officeId: String
  let latitude: Double
  let longitude: Double
  let radiusMeters: Double
  let attendanceApi: String
  var checkoutPending: Bool
}

private final class OfficeGeofenceNotificationDelegate: NSObject, UNUserNotificationCenterDelegate {
  static let shared = OfficeGeofenceNotificationDelegate()

  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    completionHandler([.banner, .list, .sound])
  }
}

final class OfficeGeofenceManager: NSObject, CLLocationManagerDelegate {
  static let shared = OfficeGeofenceManager()

  private let locationManager = CLLocationManager()
  private let defaults = UserDefaults.standard
  private let configurationKey = "hma.officeGeofence.configuration"
  private let pendingCheckoutKey = "hma.officeGeofence.pendingCheckout"
  private let keychainService = Bundle.main.bundleIdentifier ?? "com.hmaorbit"
  private var configuration: OfficeTrackingConfiguration?
  private var checkoutInFlight = false
  private var checkoutRequestId: UUID?
  private var checkoutTask: URLSessionDataTask?
  private var locationRequestInFlight = false
  private var locationRequestTimeout: DispatchWorkItem?
  private var regionStateRequestInFlight = false
  private var regionStateRequestTimeout: DispatchWorkItem?
  private var retryAttempt = 0
  private var retryWorkItem: DispatchWorkItem?
  private var backgroundTask: UIBackgroundTaskIdentifier = .invalid
  var onCheckout: (([String: Any]) -> Void)?

  private override init() {
    super.init()
    locationManager.delegate = self
    locationManager.desiredAccuracy = kCLLocationAccuracyBest
    UNUserNotificationCenter.current().delegate = OfficeGeofenceNotificationDelegate.shared
    configuration = loadConfiguration()
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(applicationDidBecomeActive),
      name: UIApplication.didBecomeActiveNotification,
      object: nil
    )
  }

  func saveAuth(token: String, baseUrl: String) -> NSError? {
    guard
      let components = URLComponents(string: baseUrl),
      let scheme = components.scheme?.lowercased(),
      ["http", "https"].contains(scheme),
      let host = components.host,
      !host.isEmpty
    else {
      return error("INVALID_AUTH", "A valid JWT token and HTTP(S) base URL are required.")
    }

    guard saveKeychainValue(token, account: "jwt_token"),
      saveKeychainValue(baseUrl, account: "base_url")
    else {
      return error("AUTH_PERSIST_FAILED", "Unable to persist the background tracking credentials.")
    }
    return nil
  }

  func startTracking(
    officeId: String,
    latitude: Double,
    longitude: Double,
    radiusMeters: Double,
    attendanceApi: String,
    completion: @escaping (Error?) -> Void
  ) {
    runOnMain {
      guard !officeId.isEmpty,
        latitude.isFinite, (-90.0...90.0).contains(latitude),
        longitude.isFinite, (-180.0...180.0).contains(longitude),
        radiusMeters.isFinite, radiusMeters > 0,
        ["direct", "employee"].contains(attendanceApi)
      else {
        completion(self.error("INVALID_OFFICE", "A valid office id, location, and radius are required."))
        return
      }
      guard self.hasAuth else {
        completion(self.error("AUTH_NOT_SAVED", "Persist the JWT token and base URL before starting tracking."))
        return
      }
      guard CLLocationManager.locationServicesEnabled(),
        CLLocationManager.isMonitoringAvailable(for: CLCircularRegion.self)
      else {
        completion(self.error("LOCATION_UNAVAILABLE", "iOS region monitoring is unavailable on this device."))
        return
      }
      guard self.locationManager.authorizationStatus == .authorizedAlways else {
        completion(self.error(
          "BACKGROUND_LOCATION_PERMISSION_REQUIRED",
          "Allow Always location access to enable automatic checkout."
        ))
        return
      }

      let nextRegionIdentifier = "hma.office.\(officeId)"
      let alreadyMonitoringOffice = self.locationManager.monitoredRegions.contains {
        $0.identifier.hasPrefix("hma.office.")
      }
      let alreadyMonitoringTarget = self.locationManager.monitoredRegions.contains {
        $0.identifier == nextRegionIdentifier
      }
      guard alreadyMonitoringTarget || alreadyMonitoringOffice
        || self.locationManager.monitoredRegions.count < 20
      else {
        completion(self.error("REGION_LIMIT_REACHED", "iOS is already monitoring the maximum number of location regions."))
        return
      }

      let nextConfiguration = OfficeTrackingConfiguration(
        trackingId: UUID().uuidString,
        officeId: officeId,
        latitude: latitude,
        longitude: longitude,
        radiusMeters: radiusMeters,
        attendanceApi: attendanceApi,
        checkoutPending: false
      )
      self.replaceConfiguration(with: nextConfiguration)
      self.beginMonitoring(nextConfiguration)
      completion(nil)
    }
  }

  func stopTracking(completion: @escaping (Error?) -> Void) {
    runOnMain {
      self.cancelCheckoutRequest()
      self.cancelLocationRequests()
      self.retryWorkItem?.cancel()
      self.retryWorkItem = nil
      self.stopOfficeRegions()
      self.locationManager.stopMonitoringSignificantLocationChanges()
      self.configuration = nil
      self.defaults.removeObject(forKey: self.configurationKey)
      completion(nil)
    }
  }

  func takePendingCheckout() -> [String: Any]? {
    defer { defaults.removeObject(forKey: pendingCheckoutKey) }
    return defaults.dictionary(forKey: pendingCheckoutKey)
  }

  func restoreTracking() {
    runOnMain {
      guard let configuration = self.loadConfiguration() else {
        self.stopOfficeRegions()
        return
      }
      self.configuration = configuration
      guard self.locationManager.authorizationStatus == .authorizedAlways else { return }

      if configuration.checkoutPending {
        self.beginMonitoring(configuration)
        self.locationManager.startMonitoringSignificantLocationChanges()
        self.requestCurrentLocation()
        return
      }

      self.beginMonitoring(configuration)
    }
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    guard manager.authorizationStatus == .authorizedAlways else { return }
    restoreTracking()
  }

  func locationManager(_ manager: CLLocationManager, didStartMonitoringFor region: CLRegion) {
    guard region.identifier == currentRegionIdentifier, let circle = region as? CLCircularRegion else {
      return
    }
    requestRegionState(for: circle)
  }

  func locationManager(_ manager: CLLocationManager, didEnterRegion region: CLRegion) {
    guard region.identifier == currentRegionIdentifier else { return }
    finishLocationRequest()
    guard var current = configuration else { return }
    current.checkoutPending = false
    configuration = current
    saveConfiguration(current)
    retryAttempt = 0
    retryWorkItem?.cancel()
    retryWorkItem = nil
    manager.stopMonitoringSignificantLocationChanges()
  }

  func locationManager(_ manager: CLLocationManager, didExitRegion region: CLRegion) {
    guard region.identifier == currentRegionIdentifier else { return }
    markCheckoutPendingAndCheckLocation()
  }

  func locationManager(_ manager: CLLocationManager, didDetermineState state: CLRegionState, for region: CLRegion) {
    guard region.identifier == currentRegionIdentifier else { return }
    finishRegionStateRequest()
    if state == .outside {
      markCheckoutPendingAndCheckLocation()
    } else if state == .inside {
      locationManager(manager, didEnterRegion: region)
    }
  }

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    finishLocationRequest()
    guard let location = locations.last, configuration?.checkoutPending == true else { return }
    processCheckoutLocation(location)
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    finishLocationRequest()
    NSLog("OfficeGeofence location request failed: %@", error.localizedDescription)
    if configuration?.checkoutPending == true {
      scheduleRetry()
    }
  }

  func locationManager(_ manager: CLLocationManager, monitoringDidFailFor region: CLRegion?, withError error: Error) {
    NSLog("OfficeGeofence region monitoring failed: %@", error.localizedDescription)
  }

  @objc private func applicationDidBecomeActive() {
    restoreTracking()
  }

  private var hasAuth: Bool {
    keychainValue(account: "jwt_token") != nil && keychainValue(account: "base_url") != nil
  }

  private var currentRegionIdentifier: String? {
    configuration.map { "hma.office.\($0.officeId)" }
  }

  private var currentRegion: CLCircularRegion? {
    guard let identifier = currentRegionIdentifier else { return nil }
    return locationManager.monitoredRegions.first(where: { $0.identifier == identifier }) as? CLCircularRegion
  }

  private func beginMonitoring(_ configuration: OfficeTrackingConfiguration) {
    let identifier = "hma.office.\(configuration.officeId)"
    stopOfficeRegions(except: identifier)

    if let existing = locationManager.monitoredRegions.first(where: { $0.identifier == identifier }) as? CLCircularRegion {
      if existing.center.latitude == configuration.latitude,
        existing.center.longitude == configuration.longitude,
        existing.radius == monitoredRadius(for: configuration.radiusMeters) {
        requestRegionState(for: existing)
        return
      }
      locationManager.stopMonitoring(for: existing)
    }

    let region = CLCircularRegion(
      center: CLLocationCoordinate2D(latitude: configuration.latitude, longitude: configuration.longitude),
      radius: monitoredRadius(for: configuration.radiusMeters),
      identifier: identifier
    )
    region.notifyOnExit = true
    region.notifyOnEntry = true
    locationManager.startMonitoring(for: region)
  }

  private func monitoredRadius(for requestedRadius: Double) -> Double {
    let minimumRadius = 100.0
    let maximumRadius = locationManager.maximumRegionMonitoringDistance
    guard maximumRadius > 0 else { return max(minimumRadius, requestedRadius) }
    return min(maximumRadius, max(minimumRadius, requestedRadius))
  }

  private func markCheckoutPendingAndCheckLocation() {
    guard var current = configuration else { return }
    if !current.checkoutPending {
      current.checkoutPending = true
      configuration = current
      saveConfiguration(current)
    }
    requestCurrentLocation()
  }

  private func processCheckoutLocation(_ location: CLLocation) {
    guard let current = configuration, current.checkoutPending, !checkoutInFlight else { return }
    let locationAge = Date().timeIntervalSince(location.timestamp)
    guard locationAge >= -30,
      locationAge <= 120,
      location.horizontalAccuracy >= 0,
      location.horizontalAccuracy <= 500
    else {
      scheduleRetry()
      return
    }
    let officeLocation = CLLocation(latitude: current.latitude, longitude: current.longitude)
    let distanceWithAccuracy = location.distance(from: officeLocation) - location.horizontalAccuracy
    guard distanceWithAccuracy > current.radiusMeters else {
      scheduleRetry()
      return
    }
    submitCheckout(configuration: current, location: location)
  }

  private func submitCheckout(configuration: OfficeTrackingConfiguration, location: CLLocation) {
    guard !checkoutInFlight else { return }
    guard
      let token = keychainValue(account: "jwt_token"),
      let baseUrl = keychainValue(account: "base_url")
    else {
      scheduleRetry()
      return
    }
    let endpoint = configuration.attendanceApi == "employee"
      ? "/api/employee/attendance/mark"
      : "/mark-attendance"
    guard let url = URL(string: baseUrl.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + endpoint) else {
      scheduleRetry()
      return
    }

    let projectId: Any
    if let numericId = Int64(configuration.officeId) {
      projectId = NSNumber(value: numericId)
    } else {
      projectId = configuration.officeId
    }
    var attendance: [String: Any] = [
      "type": "out",
      "project_id": projectId,
      "latitude": location.coordinate.latitude,
      "longitude": location.coordinate.longitude,
      "date": attendanceDate()
    ]
    if configuration.attendanceApi == "direct" {
      attendance["mode"] = "manual"
    }
    let payload: [String: Any]
    if configuration.attendanceApi == "employee" {
      payload = ["params": attendance]
    } else {
      payload = attendance
    }
    guard let body = try? JSONSerialization.data(withJSONObject: payload) else {
      scheduleRetry()
      return
    }

    var request = URLRequest(url: url, timeoutInterval: 20)
    request.httpMethod = "POST"
    request.httpBody = body
    request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue("application/json", forHTTPHeaderField: "Accept")

    let requestId = UUID()
    checkoutRequestId = requestId
    checkoutInFlight = true
    backgroundTask = UIApplication.shared.beginBackgroundTask(withName: "OfficeAutoCheckout") {
      DispatchQueue.main.async {
        guard self.checkoutRequestId == requestId else { return }
        self.checkoutTask?.cancel()
        self.checkoutTask = nil
        self.checkoutRequestId = nil
        self.checkoutInFlight = false
        self.endBackgroundTask()
        self.scheduleRetry()
      }
    }
    checkoutTask = URLSession.shared.dataTask(with: request) { data, response, error in
      DispatchQueue.main.async {
        guard self.checkoutRequestId == requestId else { return }
        self.checkoutRequestId = nil
        self.checkoutTask = nil
        self.checkoutInFlight = false
        self.endBackgroundTask()
        guard error == nil, let httpResponse = response as? HTTPURLResponse,
          (200...299).contains(httpResponse.statusCode),
          self.responseAccepted(data)
        else {
          NSLog("OfficeGeofence checkout request failed: %@", error?.localizedDescription ?? "server rejected request")
          self.scheduleRetry()
          return
        }
        self.finishCheckout(configuration: configuration, location: location)
      }
    }
    checkoutTask?.resume()
  }

  private func responseAccepted(_ data: Data?) -> Bool {
    guard let data = data, !data.isEmpty else { return true }
    guard let decoded = try? JSONSerialization.jsonObject(with: data),
      let response = decoded as? [String: Any]
    else { return false }
    guard let result = response["result"] as? [String: Any] else { return true }
    return (result["status"] as? String) != "error"
  }

  private func finishCheckout(configuration: OfficeTrackingConfiguration, location: CLLocation) {
    guard self.configuration?.trackingId == configuration.trackingId else { return }
    retryWorkItem?.cancel()
    retryWorkItem = nil
    retryAttempt = 0
    if let region = currentRegion {
      locationManager.stopMonitoring(for: region)
    }
    locationManager.stopMonitoringSignificantLocationChanges()
    self.configuration = nil
    defaults.removeObject(forKey: configurationKey)

    let event: [String: Any] = [
      "eventId": UUID().uuidString,
      "officeId": configuration.officeId,
      "latitude": location.coordinate.latitude,
      "longitude": location.coordinate.longitude,
      "checkedOutAt": Date().timeIntervalSince1970 * 1000
    ]
    defaults.set(event, forKey: pendingCheckoutKey)
    showCheckoutNotification(eventId: event["eventId"] as? String ?? "")
    onCheckout?(event)
  }

  private func showCheckoutNotification(eventId: String) {
    UNUserNotificationCenter.current().getNotificationSettings { settings in
      guard settings.authorizationStatus == .authorized
        || settings.authorizationStatus == .provisional
        || settings.authorizationStatus == .ephemeral
      else { return }

      let content = UNMutableNotificationContent()
      content.title = "Automatic check-out"
      content.body = "You were checked out because you left the office area."
      content.sound = .default
      UNUserNotificationCenter.current().add(
        UNNotificationRequest(identifier: eventId, content: content, trigger: nil)
      ) { error in
        if let error = error {
          NSLog("OfficeGeofence notification failed: %@", error.localizedDescription)
        }
      }
    }
  }

  private func scheduleRetry() {
    guard configuration?.checkoutPending == true else { return }
    locationManager.startMonitoringSignificantLocationChanges()
    retryAttempt += 1
    let delay = min(pow(2.0, Double(min(retryAttempt, 8))) * 5, 900)
    retryWorkItem?.cancel()
    let workItem = DispatchWorkItem { [weak self] in
      self?.retryCheckoutNow()
    }
    retryWorkItem = workItem
    DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: workItem)
  }

  private func retryCheckoutNow() {
    guard configuration?.checkoutPending == true, !checkoutInFlight else { return }
    requestCurrentLocation()
  }

  private func attendanceDate() -> String {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.dateFormat = "dd:MM:yyyy HH:mm:ss"
    return formatter.string(from: Date())
  }

  private func replaceConfiguration(with next: OfficeTrackingConfiguration) {
    cancelCheckoutRequest()
    cancelLocationRequests()
    stopOfficeRegions()
    locationManager.stopMonitoringSignificantLocationChanges()
    retryWorkItem?.cancel()
    retryWorkItem = nil
    retryAttempt = 0
    configuration = next
    saveConfiguration(next)
  }

  private func loadConfiguration() -> OfficeTrackingConfiguration? {
    guard let data = defaults.data(forKey: configurationKey) else { return nil }
    return try? JSONDecoder().decode(OfficeTrackingConfiguration.self, from: data)
  }

  private func saveConfiguration(_ configuration: OfficeTrackingConfiguration) {
    guard let data = try? JSONEncoder().encode(configuration) else { return }
    defaults.set(data, forKey: configurationKey)
  }

  private func stopOfficeRegions(except identifier: String? = nil) {
    let regions = locationManager.monitoredRegions.filter {
      $0.identifier.hasPrefix("hma.office.") && $0.identifier != identifier
    }
    for region in regions {
      locationManager.stopMonitoring(for: region)
    }
  }

  private func requestCurrentLocation() {
    guard !locationRequestInFlight else { return }
    locationRequestInFlight = true
    let timeout = DispatchWorkItem { [weak self] in
      guard let self else { return }
      self.finishLocationRequest()
      if self.configuration?.checkoutPending == true {
        NSLog("OfficeGeofence location request timed out")
        self.scheduleRetry()
      }
    }
    locationRequestTimeout?.cancel()
    locationRequestTimeout = timeout
    DispatchQueue.main.asyncAfter(deadline: .now() + 30, execute: timeout)
    locationManager.requestLocation()
  }

  private func finishLocationRequest() {
    locationRequestInFlight = false
    locationRequestTimeout?.cancel()
    locationRequestTimeout = nil
  }

  private func requestRegionState(for region: CLCircularRegion) {
    guard !regionStateRequestInFlight else { return }
    regionStateRequestInFlight = true
    let timeout = DispatchWorkItem { [weak self] in
      guard let self else { return }
      self.finishRegionStateRequest()
      if self.configuration?.checkoutPending == true {
        self.requestCurrentLocation()
      }
    }
    regionStateRequestTimeout?.cancel()
    regionStateRequestTimeout = timeout
    DispatchQueue.main.asyncAfter(deadline: .now() + 15, execute: timeout)
    locationManager.requestState(for: region)
  }

  private func finishRegionStateRequest() {
    regionStateRequestInFlight = false
    regionStateRequestTimeout?.cancel()
    regionStateRequestTimeout = nil
  }

  private func cancelLocationRequests() {
    finishLocationRequest()
    finishRegionStateRequest()
  }

  private func saveKeychainValue(_ value: String, account: String) -> Bool {
    guard let data = value.data(using: .utf8) else { return false }
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: keychainService,
      kSecAttrAccount as String: account
    ]
    let update: [String: Any] = [kSecValueData as String: data]
    let status = SecItemUpdate(query as CFDictionary, update as CFDictionary)
    if status == errSecSuccess { return true }
    guard status == errSecItemNotFound else { return false }
    var add = query
    add[kSecValueData as String] = data
    add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    return SecItemAdd(add as CFDictionary, nil) == errSecSuccess
  }

  private func keychainValue(account: String) -> String? {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: keychainService,
      kSecAttrAccount as String: account,
      kSecReturnData as String: true,
      kSecMatchLimit as String: kSecMatchLimitOne
    ]
    var result: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
      let data = result as? Data
    else { return nil }
    return String(data: data, encoding: .utf8)
  }

  private func endBackgroundTask() {
    guard backgroundTask != .invalid else { return }
    UIApplication.shared.endBackgroundTask(backgroundTask)
    backgroundTask = .invalid
  }

  private func cancelCheckoutRequest() {
    checkoutRequestId = nil
    checkoutTask?.cancel()
    checkoutTask = nil
    checkoutInFlight = false
    endBackgroundTask()
  }

  private func error(_ code: String, _ message: String) -> NSError {
    NSError(domain: code, code: 1, userInfo: [NSLocalizedDescriptionKey: message])
  }

  private func runOnMain(_ action: @escaping () -> Void) {
    if Thread.isMainThread {
      action()
    } else {
      DispatchQueue.main.async(execute: action)
    }
  }
}

@objc(OfficeGeofence)
final class OfficeGeofence: RCTEventEmitter {
  private let manager = OfficeGeofenceManager.shared
  private var hasListeners = false

  override init() {
    super.init()
    manager.onCheckout = { [weak self] event in
      guard let self = self, self.hasListeners else { return }
      self.sendEvent(withName: "OfficeAutoCheckout", body: event)
    }
  }

  override static func requiresMainQueueSetup() -> Bool {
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
    resolver resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    guard !token.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
      reject("INVALID_AUTH", "A valid JWT token and HTTP(S) base URL are required.", nil)
      return
    }
    if let error = manager.saveAuth(token: token, baseUrl: baseUrl) {
      reject(error.domain, error.localizedDescription, error)
      return
    }
    manager.restoreTracking()
    resolve(true)
  }

  @objc(startOfficeTracking:latitude:longitude:radiusMeters:attendanceApi:resolver:rejecter:)
  func startOfficeTracking(
    _ officeId: String,
    latitude: Double,
    longitude: Double,
    radiusMeters: Double,
    attendanceApi: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    manager.startTracking(
      officeId: officeId,
      latitude: latitude,
      longitude: longitude,
      radiusMeters: radiusMeters,
      attendanceApi: attendanceApi
    ) { error in
      if let error = error {
        reject((error as NSError).domain, error.localizedDescription, error)
      } else {
        resolve(true)
      }
    }
  }

  @objc(stopOfficeTracking:rejecter:)
  func stopOfficeTracking(
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    manager.stopTracking { error in
      if let error = error {
        reject((error as NSError).domain, error.localizedDescription, error)
      } else {
        resolve(true)
      }
    }
  }

  @objc(getPendingCheckout:rejecter:)
  func getPendingCheckout(
    resolver resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    if let event = manager.takePendingCheckout() {
      resolve(event)
    } else {
      resolve(NSNull())
    }
  }
}

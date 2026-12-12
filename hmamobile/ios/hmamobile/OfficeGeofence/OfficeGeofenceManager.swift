import CoreLocation
import Foundation
import Security
import UIKit
import UserNotifications

private struct OfficeTrackingConfiguration: Codable, Equatable {
  let trackingID: String
  let officeID: String
  let latitude: Double
  let longitude: Double
  let radiusMeters: Double
  let attendanceAPI: String

  var regionIdentifier: String {
    "hma.office.\(trackingID)"
  }

  var isValid: Bool {
    !trackingID.isEmpty &&
      !officeID.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty &&
      latitude.isFinite && (-90...90).contains(latitude) &&
      longitude.isFinite && (-180...180).contains(longitude) &&
      radiusMeters.isFinite && radiusMeters > 0 &&
      ["direct", "employee"].contains(attendanceAPI)
  }
}

private struct OfficeCheckoutState: Codable {
  let checkoutID: String
  let trackingID: String
  let createdAt: Date
  var retryCount: Int
}

private struct OfficeCheckoutEvent: Codable {
  let eventId: String
  let officeId: String
  let latitude: Double
  let longitude: Double
  let checkedOutAt: Double

  var isValid: Bool {
    !eventId.isEmpty && !officeId.isEmpty &&
      latitude.isFinite && (-90...90).contains(latitude) &&
      longitude.isFinite && (-180...180).contains(longitude) &&
      checkedOutAt.isFinite &&
      Date().timeIntervalSince1970 - (checkedOutAt / 1000) >= -300 &&
      Date().timeIntervalSince1970 - (checkedOutAt / 1000) < 60 * 60 * 24 * 30
  }
}

private struct OfficeTrackingCredentials: Codable {
  let token: String
  let baseURL: String
}

private enum OfficeTrackingKeychain {
  private static let service =
    "\(Bundle.main.bundleIdentifier ?? "hmamobile").office-tracking"
  private static let account = "credentials"

  static func save(token: String, baseURL: String) -> OSStatus {
    guard let data = try? JSONEncoder().encode(
      OfficeTrackingCredentials(token: token, baseURL: baseURL)
    ) else {
      return errSecParam
    }

    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account,
    ]
    let attributes: [String: Any] = [
      kSecValueData as String: data,
      kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
    ]
    let updateStatus = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
    guard updateStatus == errSecItemNotFound else { return updateStatus }

    var addQuery = query
    attributes.forEach { addQuery[$0.key] = $0.value }
    let addStatus = SecItemAdd(addQuery as CFDictionary, nil)
    guard addStatus == errSecDuplicateItem else { return addStatus }
    return SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
  }

  static func load() -> OfficeTrackingCredentials? {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account,
      kSecReturnData as String: true,
      kSecMatchLimit as String: kSecMatchLimitOne,
    ]
    var result: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
          let data = result as? Data,
          let credentials = try? JSONDecoder().decode(
            OfficeTrackingCredentials.self,
            from: data
          ),
          !credentials.token.isEmpty,
          let url = URL(string: credentials.baseURL),
          ["http", "https"].contains(url.scheme?.lowercased() ?? ""),
          url.host != nil
    else {
      return nil
    }
    return credentials
  }
}

private extension Notification.Name {
  static let officeAutoCheckout = Notification.Name("OfficeAutoCheckout")
}

final class OfficeGeofenceManager: NSObject, CLLocationManagerDelegate {
  static let shared = OfficeGeofenceManager()

  private enum StorageKey {
    static let configuration = "office.geofence.configuration"
    static let checkoutState = "office.geofence.pending-checkout"
    static let checkoutEvent = "office.geofence.checkout-event"
  }

  private struct LocationRequest {
    let attemptID: String
    let requestedAt: Date
    let timeout: DispatchWorkItem
  }

  private let locationManager = CLLocationManager()
  private let defaults = UserDefaults.standard
  private var configuration: OfficeTrackingConfiguration?
  private var checkoutState: OfficeCheckoutState?
  private var locationRequest: LocationRequest?
  private var activeAttemptID: String?
  private var networkTask: URLSessionDataTask?
  private var retryWorkItem: DispatchWorkItem?
  private var stateRequestTimeout: DispatchWorkItem?
  private var stateRequestExpectedFor: String?
  private var stateRequestAttemptedFor: String?
  private var regionStartRequestedFor: String?
  private var restoreRegionStartTimeout: DispatchWorkItem?
  private var backgroundTaskID: UIBackgroundTaskIdentifier = .invalid
  private var pendingStart: (trackingID: String, completions: [(NSError?) -> Void])?
  private var pendingStartTimeout: DispatchWorkItem?
  private var restoreWasCalled = false

  private override init() {
    super.init()
    locationManager.delegate = self
    locationManager.desiredAccuracy = kCLLocationAccuracyBest
    configuration = loadConfiguration()
    checkoutState = loadCheckoutState()
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(applicationDidBecomeActive),
      name: UIApplication.didBecomeActiveNotification,
      object: nil
    )
  }

  func saveCredentials(token: String, baseURL: String, completion: @escaping (OSStatus) -> Void) {
    DispatchQueue.global(qos: .utility).async {
      let status = OfficeTrackingKeychain.save(token: token, baseURL: baseURL)
      completion(status)
    }
  }

  func hasCredentials(completion: @escaping (Bool) -> Void) {
    DispatchQueue.global(qos: .utility).async {
      completion(OfficeTrackingKeychain.load() != nil)
    }
  }

  func startTracking(
    officeID: String,
    latitude: Double,
    longitude: Double,
    radiusMeters: Double,
    attendanceAPI: String,
    completion: @escaping (NSError?) -> Void
  ) {
    dispatchPrecondition(condition: .onQueue(.main))
    guard !officeID.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
          latitude.isFinite, (-90...90).contains(latitude),
          longitude.isFinite, (-180...180).contains(longitude),
          radiusMeters.isFinite, radiusMeters > 0,
          ["direct", "employee"].contains(attendanceAPI)
    else {
      completion(error("INVALID_OFFICE", "A valid office id, coordinates, radius, and attendance API are required."))
      return
    }
    guard CLLocationManager.locationServicesEnabled() else {
      completion(error("LOCATION_SERVICES_DISABLED", "Enable Location Services to start automatic checkout."))
      return
    }
    guard locationManager.authorizationStatus == .authorizedAlways else {
      completion(error("LOCATION_ALWAYS_PERMISSION_REQUIRED", "Allow Always location access to start automatic checkout."))
      return
    }
    guard CLLocationManager.isMonitoringAvailable(for: CLCircularRegion.self) else {
      completion(error("REGION_MONITORING_UNAVAILABLE", "This device cannot monitor office regions."))
      return
    }

    if let current = configuration,
       current.officeID == officeID.trimmingCharacters(in: .whitespacesAndNewlines),
       current.latitude == latitude,
       current.longitude == longitude,
       current.radiusMeters == radiusMeters,
       current.attendanceAPI == attendanceAPI {
      if pendingStart?.trackingID == current.trackingID {
        pendingStart?.completions.append(completion)
        return
      }
      if regionStartRequestedFor == current.trackingID {
        completion(nil)
        return
      }
      let existingRegion = locationManager.monitoredRegions.first {
        $0.identifier == current.regionIdentifier &&
          regionMatchesConfiguration($0, configuration: current)
      }
      if existingRegion != nil {
        requestRegionStateIfNeeded(for: current, region: makeRegion(for: current))
        completion(nil)
        return
      }
    }

    let maximumDistance = locationManager.maximumRegionMonitoringDistance
    guard maximumDistance > 0 else {
      completion(error("REGION_MONITORING_UNAVAILABLE", "iOS did not report a supported region radius."))
      return
    }
    if radiusMeters > maximumDistance {
      completion(error("RADIUS_EXCEEDS_LIMIT", "The office radius exceeds this device's region monitoring limit."))
      return
    }
    let activeOfficeRegions = locationManager.monitoredRegions.filter {
      $0.identifier.hasPrefix("hma.office.")
    }.count
    if locationManager.monitoredRegions.count - activeOfficeRegions >= 20 {
      completion(error("REGION_LIMIT_REACHED", "iOS has reached its monitored-region limit."))
      return
    }

    finishPendingStart(with: error("TRACKING_REPLACED", "Office tracking was replaced."))
    cancelCheckout(clearPersistedState: true)
    stopCurrentRegion()
    let newConfiguration = OfficeTrackingConfiguration(
      trackingID: UUID().uuidString,
      officeID: officeID.trimmingCharacters(in: .whitespacesAndNewlines),
      latitude: latitude,
      longitude: longitude,
      radiusMeters: radiusMeters,
      attendanceAPI: attendanceAPI
    )
    guard newConfiguration.isValid, persist(newConfiguration, forKey: StorageKey.configuration) else {
      completion(error("OFFICE_PERSIST_FAILED", "Unable to save the office tracking configuration."))
      return
    }
    configuration = newConfiguration
    stateRequestAttemptedFor = nil

    let region = makeRegion(for: newConfiguration)
    if let monitoredRegion = locationManager.monitoredRegions.first(where: {
      $0.identifier == region.identifier &&
        regionMatchesConfiguration($0, configuration: newConfiguration)
    }) as? CLCircularRegion {
      regionStartRequestedFor = nil
      restoreRegionStartTimeout?.cancel()
      restoreRegionStartTimeout = nil
      requestRegionStateIfNeeded(for: newConfiguration, region: monitoredRegion)
      completion(nil)
      return
    }
    for monitoredRegion in locationManager.monitoredRegions
    where monitoredRegion.identifier == region.identifier {
      locationManager.stopMonitoring(for: monitoredRegion)
    }
    pendingStart = (newConfiguration.trackingID, [completion])
    let timeout = DispatchWorkItem { [weak self] in
      guard let self, self.pendingStart?.trackingID == newConfiguration.trackingID else { return }
      self.finishPendingStart(
        with: self.error("REGION_START_TIMEOUT", "iOS did not confirm office region monitoring.")
      )
      self.stopCurrentRegion()
      self.configuration = nil
      self.defaults.removeObject(forKey: StorageKey.configuration)
    }
    pendingStartTimeout = timeout
    regionStartRequestedFor = newConfiguration.trackingID
    DispatchQueue.main.asyncAfter(deadline: .now() + 15, execute: timeout)
    locationManager.startMonitoring(for: region)
  }

  func stopTracking(completion: @escaping (NSError?) -> Void) {
    dispatchToMain { [weak self] in
      guard let self else {
        completion(nil)
        return
      }
      self.finishPendingStart(with: self.error("TRACKING_STOPPED", "Office tracking was stopped."))
      self.cancelCheckout(clearPersistedState: true)
      self.stopCurrentRegion()
      self.configuration = nil
      self.defaults.removeObject(forKey: StorageKey.configuration)
      completion(nil)
    }
  }

  func consumePendingCheckout() -> [String: Any]? {
    dispatchPrecondition(condition: .onQueue(.main))
    guard let data = defaults.data(forKey: StorageKey.checkoutEvent) else { return nil }
    guard let event = try? JSONDecoder().decode(OfficeCheckoutEvent.self, from: data),
          event.isValid
    else {
      NSLog("[OfficeGeofence] Discarded invalid persisted checkout event.")
      defaults.removeObject(forKey: StorageKey.checkoutEvent)
      return nil
    }
    defaults.removeObject(forKey: StorageKey.checkoutEvent)
    return [
      "eventId": event.eventId,
      "officeId": event.officeId,
      "latitude": event.latitude,
      "longitude": event.longitude,
      "checkedOutAt": event.checkedOutAt,
    ]
  }

  func restoreTracking() {
    guard Thread.isMainThread else {
      DispatchQueue.main.async { [weak self] in self?.restoreTracking() }
      return
    }
    restoreWasCalled = true
    guard let restored = loadConfiguration() else {
      configuration = nil
      stopCurrentRegion()
      return
    }
    guard restored.isValid else {
      NSLog("[OfficeGeofence] Removed invalid persisted tracking configuration.")
      defaults.removeObject(forKey: StorageKey.configuration)
      configuration = nil
      stopCurrentRegion()
      return
    }
    configuration = restored
    checkoutState = loadCheckoutState()
    guard CLLocationManager.locationServicesEnabled(),
          locationManager.authorizationStatus == .authorizedAlways,
          CLLocationManager.isMonitoringAvailable(for: CLCircularRegion.self)
    else {
      NSLog("[OfficeGeofence] Tracking restore deferred: location services or Always permission unavailable.")
      stopCurrentRegion()
      return
    }

    let region = makeRegion(for: restored)
    for monitoredRegion in locationManager.monitoredRegions
    where monitoredRegion.identifier.hasPrefix("hma.office.") &&
      monitoredRegion.identifier != region.identifier {
      locationManager.stopMonitoring(for: monitoredRegion)
    }
    let existingRegion = locationManager.monitoredRegions.first {
      $0.identifier == region.identifier
    }
    if let existingRegion,
       regionMatchesConfiguration(existingRegion, configuration: restored) {
      regionStartRequestedFor = nil
      restoreRegionStartTimeout?.cancel()
      restoreRegionStartTimeout = nil
      requestRegionStateIfNeeded(for: restored, region: region)
    } else {
      if let existingRegion {
        locationManager.stopMonitoring(for: existingRegion)
      }
      let activeOfficeRegions = locationManager.monitoredRegions.filter {
        $0.identifier.hasPrefix("hma.office.")
      }.count
      let occupiedRegions = locationManager.monitoredRegions.count - activeOfficeRegions
      if regionStartRequestedFor != restored.trackingID,
         occupiedRegions < 20 {
        regionStartRequestedFor = restored.trackingID
        let timeout = DispatchWorkItem { [weak self] in
          guard let self,
                self.regionStartRequestedFor == restored.trackingID
          else { return }
          self.regionStartRequestedFor = nil
          self.restoreRegionStartTimeout = nil
          NSLog("[OfficeGeofence] Restored region monitoring did not receive confirmation.")
        }
        restoreRegionStartTimeout?.cancel()
        restoreRegionStartTimeout = timeout
        DispatchQueue.main.asyncAfter(deadline: .now() + 15, execute: timeout)
        locationManager.startMonitoring(for: region)
      } else if regionStartRequestedFor != restored.trackingID {
        NSLog("[OfficeGeofence] Tracking restore deferred: monitored-region limit reached.")
      }
    }
    if checkoutState?.trackingID == restored.trackingID {
      attemptCheckoutIfNeeded()
    } else if checkoutState != nil {
      defaults.removeObject(forKey: StorageKey.checkoutState)
      checkoutState = nil
    }
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    dispatchToMain { [weak self] in
      guard let self, self.configuration != nil else { return }
      switch manager.authorizationStatus {
      case .authorizedAlways:
        self.restoreTracking()
      case .denied, .restricted:
        NSLog("[OfficeGeofence] Location authorization was denied or restricted.")
        self.cancelActiveAttemptForPermissionChange()
        self.stopCurrentRegion()
      default:
        NSLog("[OfficeGeofence] Always location authorization is required for tracking.")
      }
    }
  }

  func locationManager(_ manager: CLLocationManager, didStartMonitoringFor region: CLRegion) {
    dispatchToMain { [weak self] in
      guard let self,
            let configuration = self.configuration,
            self.regionMatchesConfiguration(region, configuration: configuration)
      else { return }
      NSLog("[OfficeGeofence] Region monitoring started for office \(configuration.officeID).")
      self.regionStartRequestedFor = nil
      self.restoreRegionStartTimeout?.cancel()
      self.restoreRegionStartTimeout = nil
      self.finishPendingStart(with: nil)
      self.requestRegionStateIfNeeded(
        for: configuration,
        region: self.makeRegion(for: configuration)
      )
    }
  }

  func locationManager(_ manager: CLLocationManager, didFailMonitoringFor region: CLRegion?, withError error: Error) {
    dispatchToMain { [weak self] in
      guard let self else { return }
      NSLog("[OfficeGeofence] Region monitoring failed: \(error.localizedDescription)")
      if let region,
         let configuration = self.configuration,
         self.regionMatchesConfiguration(region, configuration: configuration) {
        self.regionStartRequestedFor = nil
        self.restoreRegionStartTimeout?.cancel()
        self.restoreRegionStartTimeout = nil
        if self.pendingStart?.trackingID == configuration.trackingID {
          self.finishPendingStart(with: self.error("REGION_MONITORING_FAILED", error.localizedDescription))
          self.configuration = nil
          self.defaults.removeObject(forKey: StorageKey.configuration)
        }
      }
    }
  }

  func locationManager(_ manager: CLLocationManager, didDetermineState state: CLRegionState, for region: CLRegion) {
    dispatchToMain { [weak self] in
      guard let self,
            let configuration = self.configuration,
            self.regionMatchesConfiguration(region, configuration: configuration),
            self.stateRequestExpectedFor == configuration.trackingID
      else { return }
      self.stateRequestExpectedFor = nil
      self.stateRequestTimeout?.cancel()
      self.stateRequestTimeout = nil
      switch state {
      case .outside:
        self.beginCheckoutIfNeeded()
      case .inside:
        self.cancelCheckout(clearPersistedState: true)
      case .unknown:
        NSLog("[OfficeGeofence] Office region state is unknown; waiting for a region callback.")
      @unknown default:
        NSLog("[OfficeGeofence] Received an unsupported office region state.")
      }
    }
  }

  func locationManager(_ manager: CLLocationManager, didExitRegion region: CLRegion) {
    dispatchToMain { [weak self] in
      guard let self,
            let configuration = self.configuration,
            self.regionMatchesConfiguration(region, configuration: configuration)
      else { return }
      self.stateRequestExpectedFor = nil
      self.stateRequestTimeout?.cancel()
      self.stateRequestTimeout = nil
      self.beginCheckoutIfNeeded()
    }
  }

  func locationManager(_ manager: CLLocationManager, didEnterRegion region: CLRegion) {
    dispatchToMain { [weak self] in
      guard let self,
            let configuration = self.configuration,
            self.regionMatchesConfiguration(region, configuration: configuration)
      else { return }
      self.stateRequestExpectedFor = nil
      self.stateRequestTimeout?.cancel()
      self.stateRequestTimeout = nil
      self.cancelCheckout(clearPersistedState: true)
      NSLog("[OfficeGeofence] Office re-entry canceled pending automatic checkout.")
    }
  }

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    dispatchToMain { [weak self] in
      guard let self,
            let request = self.locationRequest,
            request.attemptID == self.activeAttemptID,
            let location = locations.last,
            let configuration = self.configuration,
            let checkoutState = self.checkoutState,
            checkoutState.trackingID == configuration.trackingID
      else { return }
      request.timeout.cancel()
      self.locationRequest = nil
      guard self.isRecentAndAccurate(location, requestedAt: request.requestedAt) else {
        NSLog("[OfficeGeofence] Rejected stale or inaccurate location for automatic checkout.")
        self.finishAttemptAndRetry(checkoutID: checkoutState.checkoutID)
        return
      }

      let officeLocation = CLLocation(
        latitude: configuration.latitude,
        longitude: configuration.longitude
      )
      let distance = location.distance(from: officeLocation)
      if distance <= configuration.radiusMeters {
        self.cancelCheckout(clearPersistedState: true)
        NSLog("[OfficeGeofence] Checkout canceled because the latest location is inside the office radius.")
        return
      }
      if distance - location.horizontalAccuracy <= configuration.radiusMeters {
        NSLog("[OfficeGeofence] Location accuracy cannot confirm that the user is outside the office radius.")
        self.finishAttemptAndRetry(checkoutID: checkoutState.checkoutID)
        return
      }
      self.submitCheckout(
        location: location,
        configuration: configuration,
        checkoutState: checkoutState,
        attemptID: request.attemptID
      )
    }
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    dispatchToMain { [weak self] in
      guard let self,
            let request = self.locationRequest,
            request.attemptID == self.activeAttemptID,
            let checkoutState = self.checkoutState
      else { return }
      NSLog("[OfficeGeofence] Location request failed: \(error.localizedDescription)")
      request.timeout.cancel()
      self.locationRequest = nil
      self.finishAttemptAndRetry(checkoutID: checkoutState.checkoutID)
    }
  }

  private func beginCheckoutIfNeeded() {
    guard let configuration, checkoutState == nil else {
      attemptCheckoutIfNeeded()
      return
    }
    let state = OfficeCheckoutState(
      checkoutID: UUID().uuidString,
      trackingID: configuration.trackingID,
      createdAt: Date(),
      retryCount: 0
    )
    guard persist(state, forKey: StorageKey.checkoutState) else {
      NSLog("[OfficeGeofence] Unable to persist pending checkout.")
      return
    }
    checkoutState = state
    attemptCheckoutIfNeeded()
  }

  private func attemptCheckoutIfNeeded() {
    guard let configuration,
          let checkoutState,
          configuration.trackingID == checkoutState.trackingID
    else { return }
    guard activeAttemptID == nil else { return }
    guard CLLocationManager.locationServicesEnabled() else {
      NSLog("[OfficeGeofence] Pending checkout is waiting for Location Services.")
      return
    }
    guard locationManager.authorizationStatus == .authorizedAlways else {
      NSLog("[OfficeGeofence] Pending checkout is waiting for Always location permission.")
      return
    }
    retryWorkItem?.cancel()
    retryWorkItem = nil

    let attemptID = UUID().uuidString
    activeAttemptID = attemptID
    beginBackgroundTask(checkoutID: checkoutState.checkoutID)
    let requestedAt = Date()
    let timeout = DispatchWorkItem { [weak self] in
      guard let self,
            self.locationRequest?.attemptID == attemptID,
            let state = self.checkoutState
      else { return }
      self.locationRequest = nil
      self.locationManager.stopUpdatingLocation()
      NSLog("[OfficeGeofence] Fresh location request timed out.")
      self.finishAttemptAndRetry(checkoutID: state.checkoutID)
    }
    locationRequest = LocationRequest(
      attemptID: attemptID,
      requestedAt: requestedAt,
      timeout: timeout
    )
    DispatchQueue.main.asyncAfter(deadline: .now() + 25, execute: timeout)
    locationManager.requestLocation()
  }

  private func submitCheckout(
    location: CLLocation,
    configuration: OfficeTrackingConfiguration,
    checkoutState: OfficeCheckoutState,
    attemptID: String
  ) {
    DispatchQueue.global(qos: .utility).async { [weak self] in
      let credentials = OfficeTrackingKeychain.load()
      DispatchQueue.main.async {
        guard let self,
              self.activeAttemptID == attemptID,
              self.checkoutState?.checkoutID == checkoutState.checkoutID,
              self.configuration?.trackingID == configuration.trackingID
        else { return }
        guard let credentials else {
          NSLog("[OfficeGeofence] Checkout retry required: credentials are unavailable.")
          self.finishAttemptAndRetry(checkoutID: checkoutState.checkoutID)
          return
        }
        guard let request = self.makeCheckoutRequest(
          location: location,
          configuration: configuration,
          checkoutState: checkoutState,
          credentials: credentials
        ) else {
          NSLog("[OfficeGeofence] Checkout retry required: request could not be constructed.")
          self.finishAttemptAndRetry(checkoutID: checkoutState.checkoutID)
          return
        }

        self.networkTask = URLSession.shared.dataTask(with: request) { [weak self] data, response, error in
          self?.dispatchToMain {
            guard let self,
                  self.activeAttemptID == attemptID,
                  self.checkoutState?.checkoutID == checkoutState.checkoutID,
                  self.configuration?.trackingID == configuration.trackingID
            else { return }
            self.networkTask = nil
            guard error == nil,
                  let httpResponse = response as? HTTPURLResponse,
                  (200...299).contains(httpResponse.statusCode),
                  let data,
                  self.serverAccepted(data)
            else {
              let status = (response as? HTTPURLResponse)?.statusCode
              NSLog("[OfficeGeofence] Checkout rejected or failed; HTTP status \(status.map { String($0) } ?? "unavailable").")
              self.finishAttemptAndRetry(checkoutID: checkoutState.checkoutID)
              return
            }
            self.finishCheckoutSuccessfully(
              location: location,
              configuration: configuration,
              checkoutState: checkoutState
            )
          }
        }
        self.networkTask?.resume()
      }
    }
  }

  private func makeCheckoutRequest(
    location: CLLocation,
    configuration: OfficeTrackingConfiguration,
    checkoutState: OfficeCheckoutState,
    credentials: OfficeTrackingCredentials
  ) -> URLRequest? {
    guard var components = URLComponents(string: credentials.baseURL),
          let scheme = components.scheme?.lowercased(),
          ["http", "https"].contains(scheme),
          components.host != nil
    else { return nil }
    let endpoint = configuration.attendanceAPI == "employee"
      ? "api/employee/attendance/mark"
      : "mark-attendance"
    let basePath = components.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
    components.path = "/" + [basePath, endpoint].filter { !$0.isEmpty }.joined(separator: "/")
    guard let url = components.url else { return nil }

    let projectID: Any
    if let numericID = Int64(configuration.officeID) {
      projectID = numericID
    } else {
      projectID = configuration.officeID
    }
    let dateFormatter = DateFormatter()
    dateFormatter.locale = Locale(identifier: "en_US_POSIX")
    dateFormatter.dateFormat = "dd:MM:yyyy HH:mm:ss"
    var attendance: [String: Any] = [
      "type": "out",
      "project_id": projectID,
      "latitude": location.coordinate.latitude,
      "longitude": location.coordinate.longitude,
      "date": dateFormatter.string(from: Date()),
    ]
    var payload: [String: Any]
    if configuration.attendanceAPI == "employee" {
      payload = ["params": attendance]
    } else {
      attendance["mode"] = "manual"
      payload = attendance
    }
    guard JSONSerialization.isValidJSONObject(payload),
          let body = try? JSONSerialization.data(withJSONObject: payload)
    else { return nil }

    var request = URLRequest(url: url, timeoutInterval: 25)
    request.httpMethod = "POST"
    request.httpBody = body
    request.setValue("Bearer \(credentials.token)", forHTTPHeaderField: "Authorization")
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue("application/json", forHTTPHeaderField: "Accept")
    request.setValue(checkoutState.checkoutID, forHTTPHeaderField: "Idempotency-Key")
    return request
  }

  private func serverAccepted(_ data: Data) -> Bool {
    guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
      return false
    }
    let result = json["result"] as? [String: Any]
    let status = (result?["status"] as? String ?? json["status"] as? String)?
      .trimmingCharacters(in: .whitespacesAndNewlines)
      .lowercased()
    return status == "success"
  }

  private func finishCheckoutSuccessfully(
    location: CLLocation,
    configuration: OfficeTrackingConfiguration,
    checkoutState: OfficeCheckoutState
  ) {
    let event = OfficeCheckoutEvent(
      eventId: checkoutState.checkoutID,
      officeId: configuration.officeID,
      latitude: location.coordinate.latitude,
      longitude: location.coordinate.longitude,
      checkedOutAt: Date().timeIntervalSince1970 * 1000
    )
    guard event.isValid,
          let eventData = try? JSONEncoder().encode(event)
    else {
      finishAttemptAndRetry(checkoutID: checkoutState.checkoutID)
      return
    }

    defaults.set(eventData, forKey: StorageKey.checkoutEvent)
    cancelCheckout(clearPersistedState: true)
    stopCurrentRegion()
    self.configuration = nil
    defaults.removeObject(forKey: StorageKey.configuration)
    postCheckoutEvent(event)
    showCheckoutNotification()
    NSLog("[OfficeGeofence] Automatic checkout succeeded; region monitoring stopped.")
  }

  private func postCheckoutEvent(_ event: OfficeCheckoutEvent) {
    NotificationCenter.default.post(
      name: .officeAutoCheckout,
      object: nil,
      userInfo: [
        "eventId": event.eventId,
        "officeId": event.officeId,
        "latitude": event.latitude,
        "longitude": event.longitude,
        "checkedOutAt": event.checkedOutAt,
      ]
    )
  }

  private func showCheckoutNotification() {
    let center = UNUserNotificationCenter.current()
    center.getNotificationSettings { settings in
      guard settings.authorizationStatus == .authorized ||
              settings.authorizationStatus == .provisional ||
              settings.authorizationStatus == .ephemeral
      else {
        NSLog("[OfficeGeofence] Checkout succeeded; notification permission is unavailable.")
        return
      }
      let content = UNMutableNotificationContent()
      content.title = "Automatic check-out"
      content.body = "You were checked out because you left the office area."
      content.sound = .default
      let request = UNNotificationRequest(
        identifier: UUID().uuidString,
        content: content,
        trigger: nil
      )
      center.add(request) { error in
        if let error {
          NSLog("[OfficeGeofence] Unable to show checkout notification: \(error.localizedDescription)")
        }
      }
    }
  }

  private func finishAttemptAndRetry(checkoutID: String) {
    guard checkoutState?.checkoutID == checkoutID else { return }
    locationRequest?.timeout.cancel()
    locationRequest = nil
    locationManager.stopUpdatingLocation()
    networkTask?.cancel()
    networkTask = nil
    activeAttemptID = nil
    endBackgroundTask()
    guard var state = checkoutState else { return }
    state.retryCount = min(state.retryCount + 1, 10)
    checkoutState = state
    guard persist(state, forKey: StorageKey.checkoutState) else {
      NSLog("[OfficeGeofence] Unable to persist checkout retry state.")
      return
    }
    let delay = min(15 * pow(2, Double(state.retryCount - 1)), 900)
    retryWorkItem?.cancel()
    let retry = DispatchWorkItem { [weak self] in
      guard let self, self.checkoutState?.checkoutID == checkoutID else { return }
      self.attemptCheckoutIfNeeded()
    }
    retryWorkItem = retry
    DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: retry)
    NSLog("[OfficeGeofence] Checkout retry scheduled after \(Int(delay)) seconds.")
  }

  private func cancelCheckout(clearPersistedState: Bool) {
    retryWorkItem?.cancel()
    retryWorkItem = nil
    locationRequest?.timeout.cancel()
    locationRequest = nil
    locationManager.stopUpdatingLocation()
    networkTask?.cancel()
    networkTask = nil
    activeAttemptID = nil
    endBackgroundTask()
    if clearPersistedState {
      checkoutState = nil
      defaults.removeObject(forKey: StorageKey.checkoutState)
    }
  }

  private func cancelActiveAttemptForPermissionChange() {
    locationRequest?.timeout.cancel()
    locationRequest = nil
    locationManager.stopUpdatingLocation()
    networkTask?.cancel()
    networkTask = nil
    activeAttemptID = nil
    retryWorkItem?.cancel()
    retryWorkItem = nil
    endBackgroundTask()
  }

  private func beginBackgroundTask(checkoutID: String) {
    guard backgroundTaskID == .invalid else { return }
    backgroundTaskID = UIApplication.shared.beginBackgroundTask(
      withName: "OfficeAutoCheckout"
    ) { [weak self] in
      self?.dispatchToMain {
        guard let self,
              self.checkoutState?.checkoutID == checkoutID
        else { return }
        NSLog("[OfficeGeofence] Background task expired; checkout remains pending.")
        self.finishAttemptAndRetry(checkoutID: checkoutID)
      }
    }
  }

  private func endBackgroundTask() {
    guard backgroundTaskID != .invalid else { return }
    let taskID = backgroundTaskID
    backgroundTaskID = .invalid
    UIApplication.shared.endBackgroundTask(taskID)
  }

  private func requestRegionStateIfNeeded(
    for configuration: OfficeTrackingConfiguration,
    region: CLCircularRegion
  ) {
    guard stateRequestAttemptedFor != configuration.trackingID else { return }
    stateRequestAttemptedFor = configuration.trackingID
    stateRequestExpectedFor = configuration.trackingID
    locationManager.requestState(for: region)
    let timeout = DispatchWorkItem { [weak self] in
      guard let self,
            self.stateRequestExpectedFor == configuration.trackingID
      else { return }
      self.stateRequestExpectedFor = nil
      self.stateRequestTimeout = nil
      NSLog("[OfficeGeofence] Region state request timed out.")
    }
    stateRequestTimeout?.cancel()
    stateRequestTimeout = timeout
    DispatchQueue.main.asyncAfter(deadline: .now() + 15, execute: timeout)
  }

  private func makeRegion(for configuration: OfficeTrackingConfiguration) -> CLCircularRegion {
    let region = CLCircularRegion(
      center: CLLocationCoordinate2D(
        latitude: configuration.latitude,
        longitude: configuration.longitude
      ),
      radius: configuration.radiusMeters,
      identifier: configuration.regionIdentifier
    )
    region.notifyOnEntry = true
    region.notifyOnExit = true
    return region
  }

  private func regionMatchesConfiguration(
    _ region: CLRegion,
    configuration: OfficeTrackingConfiguration
  ) -> Bool {
    guard region.identifier == configuration.regionIdentifier,
          let circularRegion = region as? CLCircularRegion
    else { return false }
    let expectedCenter = CLLocation(
      latitude: configuration.latitude,
      longitude: configuration.longitude
    )
    let actualCenter = CLLocation(
      latitude: circularRegion.center.latitude,
      longitude: circularRegion.center.longitude
    )
    return expectedCenter.distance(from: actualCenter) < 1 &&
      abs(circularRegion.radius - configuration.radiusMeters) < 1
  }

  private func stopCurrentRegion() {
    for region in locationManager.monitoredRegions
    where region.identifier.hasPrefix("hma.office.") {
      locationManager.stopMonitoring(for: region)
    }
    regionStartRequestedFor = nil
    restoreRegionStartTimeout?.cancel()
    restoreRegionStartTimeout = nil
    stateRequestTimeout?.cancel()
    stateRequestTimeout = nil
    stateRequestExpectedFor = nil
    stateRequestAttemptedFor = nil
  }

  private func finishPendingStart(with error: NSError?) {
    guard let pendingStart else { return }
    self.pendingStart = nil
    pendingStartTimeout?.cancel()
    pendingStartTimeout = nil
    pendingStart.completions.forEach { $0(error) }
  }

  private func isRecentAndAccurate(_ location: CLLocation, requestedAt: Date) -> Bool {
    let age = Date().timeIntervalSince(location.timestamp)
    return location.horizontalAccuracy > 0 &&
      location.horizontalAccuracy <= 100 &&
      age >= -5 && age <= 30 &&
      location.timestamp.timeIntervalSince(requestedAt) >= -2
  }

  private func loadConfiguration() -> OfficeTrackingConfiguration? {
    guard let data = defaults.data(forKey: StorageKey.configuration) else { return nil }
    guard let value = try? JSONDecoder().decode(OfficeTrackingConfiguration.self, from: data),
          value.isValid
    else {
      NSLog("[OfficeGeofence] Removed invalid persisted tracking configuration.")
      defaults.removeObject(forKey: StorageKey.configuration)
      return nil
    }
    return value
  }

  private func loadCheckoutState() -> OfficeCheckoutState? {
    guard let data = defaults.data(forKey: StorageKey.checkoutState) else { return nil }
    guard let value = try? JSONDecoder().decode(OfficeCheckoutState.self, from: data),
          !value.checkoutID.isEmpty,
          !value.trackingID.isEmpty,
          value.retryCount >= 0,
          Date().timeIntervalSince(value.createdAt) >= -300,
          Date().timeIntervalSince(value.createdAt) < 60 * 60 * 24 * 30
    else {
      NSLog("[OfficeGeofence] Removed invalid or stale persisted checkout state.")
      defaults.removeObject(forKey: StorageKey.checkoutState)
      return nil
    }
    return value
  }

  private func persist<T: Encodable>(_ value: T, forKey key: String) -> Bool {
    guard let data = try? JSONEncoder().encode(value) else { return false }
    defaults.set(data, forKey: key)
    return true
  }

  private func error(_ code: String, _ message: String) -> NSError {
    NSError(
      domain: "OfficeGeofence",
      code: 1,
      userInfo: [
        "code": code,
        NSLocalizedDescriptionKey: message,
      ]
    )
  }

  private func dispatchToMain(_ work: @escaping () -> Void) {
    if Thread.isMainThread {
      work()
    } else {
      DispatchQueue.main.async(execute: work)
    }
  }

  @objc private func applicationDidBecomeActive() {
    guard restoreWasCalled else { return }
    restoreTracking()
  }
}

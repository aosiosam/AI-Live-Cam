import Foundation
import CoreMediaIO
import CoreVideo
import CoreMedia

let duration = CMTime(value: 1, timescale: 24)
let queue = DispatchQueue(label: "com.ai-live-cam.frames")
let width = 640, height = 480
var descriptionRef: CMVideoFormatDescription?
guard CMVideoFormatDescriptionCreate(allocator: nil, codecType: kCVPixelFormatType_32BGRA,
    width: Int32(width), height: Int32(height), extensions: nil, formatDescriptionOut: &descriptionRef) == 0,
    let format = descriptionRef else { fatalError("BGRA format unavailable") }

final class Port: NSObject, CMIOExtensionStreamSource {
    let input: Bool
    let formats = [CMIOExtensionStreamFormat(formatDescription: format, maxFrameDuration: duration,
        minFrameDuration: duration, validFrameDurations: nil)]
    var stream: CMIOExtensionStream!
    var client: CMIOExtensionClient?
    var active = false
    init(input: Bool) {
        self.input = input
        super.init()
        let id = input ? "157998B6-6D20-46D1-B4C0-BAB6E6393647" : "5AFBD38C-2CFD-45F1-A754-C564688BEF92"
        stream = CMIOExtensionStream(localizedName: input ? "AI-live-Cam Input" : "AI-live-Cam",
            streamID: UUID(uuidString: id)!, direction: input ? .sink : .source, clockType: .hostTime, source: self)
    }
    var availableProperties: Set<CMIOExtensionProperty> {
        var result: Set<CMIOExtensionProperty> = [.streamActiveFormatIndex, .streamFrameDuration]
        if input { result.formUnion([.streamSinkBufferQueueSize, .streamSinkBuffersRequiredForStartup]) }
        return result
    }
    func streamProperties(forProperties keys: Set<CMIOExtensionProperty>) throws -> CMIOExtensionStreamProperties {
        let p = CMIOExtensionStreamProperties(dictionary: [:])
        p.activeFormatIndex = 0
        p.frameDuration = duration
        if input {
            p.sinkBufferQueueSize = 3
            p.sinkBuffersRequiredForStartup = 1
        }
        return p
    }
    func setStreamProperties(_ properties: CMIOExtensionStreamProperties) throws {}
    func authorizedToStartStream(for candidate: CMIOExtensionClient) -> Bool {
        if !input { return true }
        guard candidate.signingID == "com.ai-live-cam.studio", !active else { return false }
        client = candidate
        return true
    }
    func startStream() throws {
        active = true
        camera.update()
    }
    func stopStream() throws {
        active = false
        client = nil
        if input { camera.reset() }
        camera.update()
    }
}

final class Camera: NSObject, CMIOExtensionDeviceSource, CMIOExtensionProviderSource {
    let sink = Port(input: true)
    let output = Port(input: false)
    var provider: CMIOExtensionProvider!
    var device: CMIOExtensionDevice!
    var timer: DispatchSourceTimer?
    var latest: CVPixelBuffer?
    var received: UInt64 = 0
    var reading = false
    var epoch = 0
    var blank: CVPixelBuffer!
    func run() throws {
        provider = CMIOExtensionProvider(source: self, clientQueue: queue)
        device = CMIOExtensionDevice(localizedName: "AI-live-Cam", deviceID: UUID(uuidString: "2576EA79-4D8A-4882-BD32-6CE4955BF85C")!,
            legacyDeviceID: "com.ai-live-cam.virtual", source: self)
        var buffer: CVPixelBuffer?
        let attrs = [kCVPixelBufferIOSurfacePropertiesKey as String: [:] as [String: Any]]
        guard CVPixelBufferCreate(nil, width, height, kCVPixelFormatType_32BGRA, attrs as CFDictionary, &buffer) == 0,
              let black = buffer else { fatalError("No frame buffer") }
        blank = black
        CVPixelBufferLockBaseAddress(black, [])
        memset(CVPixelBufferGetBaseAddress(black)!, 0, CVPixelBufferGetDataSize(black))
        CVPixelBufferUnlockBaseAddress(black, [])
        try device.addStream(output.stream)
        try device.addStream(sink.stream)
        try provider.addDevice(device)
        CMIOExtensionProvider.startService(provider: provider)
    }
    func reset() {
        epoch += 1
        latest = nil
        reading = false
    }
    func update() {
        if !sink.active && !output.active {
            timer?.cancel()
            timer = nil
            return
        }
        guard timer == nil else { return }
        let t = DispatchSource.makeTimerSource(queue: queue)
        t.schedule(deadline: .now(), repeating: .nanoseconds(1_000_000_000 / 24))
        t.setEventHandler { self.tick() }
        timer = t
        t.resume()
    }
    func tick() {
        if sink.active, let client = sink.client, !reading {
            reading = true
            let token = epoch
            sink.stream.consumeSampleBuffer(from: client) { sample, sequence, _, _, error in
                queue.async {
                    guard self.epoch == token else { return }
                    self.reading = false
                    guard error == nil, let sample = sample else { return }
                    let now = DispatchTime.now().uptimeNanoseconds
                    if let image = CMSampleBufferGetImageBuffer(sample),
                       CVPixelBufferGetWidth(image) == width, CVPixelBufferGetHeight(image) == height,
                       CVPixelBufferGetPixelFormatType(image) == kCVPixelFormatType_32BGRA {
                        self.latest = image
                        self.received = now
                    }
                    self.sink.stream.notifyScheduledOutputChanged(CMIOExtensionScheduledOutput(
                        sequenceNumber: sequence, hostTimeInNanoseconds: now))
                }
            }
        }
        guard output.active else { return }
        let now = DispatchTime.now().uptimeNanoseconds
        if now - received > 500_000_000 { latest = nil }
        var timing = CMSampleTimingInfo(duration: duration, presentationTimeStamp: CMClockGetTime(CMClockGetHostTimeClock()), decodeTimeStamp: .invalid)
        var sample: CMSampleBuffer?
        if CMSampleBufferCreateReadyWithImageBuffer(allocator: nil, imageBuffer: latest ?? blank!,
            formatDescription: format, sampleTiming: &timing, sampleBufferOut: &sample) == 0, let sample = sample {
            output.stream.send(sample, discontinuity: [], hostTimeInNanoseconds: now)
        }
    }
    var availableProperties: Set<CMIOExtensionProperty> { [.providerManufacturer, .deviceModel, .deviceTransportType] }
    func connect(to client: CMIOExtensionClient) throws {}
    func disconnect(from client: CMIOExtensionClient) {
        if client.clientID == sink.client?.clientID { try? sink.stopStream() }
    }
    func providerProperties(forProperties keys: Set<CMIOExtensionProperty>) throws -> CMIOExtensionProviderProperties {
        let p = CMIOExtensionProviderProperties(dictionary: [:])
        p.manufacturer = "AI-live-Cam"
        return p
    }
    func deviceProperties(forProperties keys: Set<CMIOExtensionProperty>) throws -> CMIOExtensionDeviceProperties {
        let p = CMIOExtensionDeviceProperties(dictionary: [:])
        p.model = "AI-live-Cam"
        p.transportType = 0x76697274 // virtual transport, FourCC virt
        return p
    }
    func setProviderProperties(_ properties: CMIOExtensionProviderProperties) throws {}
    func setDeviceProperties(_ properties: CMIOExtensionDeviceProperties) throws {}
}

let camera = Camera()
try camera.run()
dispatchMain()



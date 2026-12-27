// main.swift — orkosi-speech: the small macOS helper behind the microphone of the message box. It is the system's
// own speech recogniser (Apple's Speech framework), held to recognition ON THIS COMPUTER: the request is refused
// when the language has no on-device model, so no sound ever leaves the Mac, and nothing is recorded or kept.
// It speaks one JSON object per line on stdout (src/main/speech.js reads them) and reads one word on stdin: "stop".
//
//   orkosi-speech --check [--lang en-GB]     what this computer can do: {"type":"check","available":…,"onDevice":…,"authorized":…,"microphone":…}
//   orkosi-speech --lang en-GB               listen to the microphone until "stop" (stdin), EOF or SIGTERM
//   orkosi-speech --lang en-GB --file x.aiff recognise a sound file the same way (the test of the recogniser without a microphone)
//
// Lines: {"type":"ready"} {"type":"level","value":0.0-1.0} {"type":"partial","text":…} {"type":"final","text":…}
//        {"type":"error","code":…,"message":…} {"type":"end"}
// Built by scripts/speech-mac.mjs with the command-line swiftc (no Xcode project); Info.plist is embedded so the
// system can show its reason when it asks for the microphone and for speech recognition.

import AVFoundation
import Foundation
import Speech

// ── output ─────────────────────────────────────────────────────────────────────────────────────────────────────
let out = FileHandle.standardOutput
let outLock = NSLock()
func emit(_ object: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: object), var line = String(data: data, encoding: .utf8) else { return }
    line += "\n"
    outLock.lock()
    out.write(line.data(using: .utf8)!)
    outLock.unlock()
}
func fail(_ code: String, _ message: String) -> Never {
    emit(["type": "error", "code": code, "message": message])
    emit(["type": "end"])
    exit(0)
}

// ── its own permissions ────────────────────────────────────────────────────────────────────────────────────────
// The system holds the process *responsible* for a helper to the usage descriptions (the app that started it, not
// this program's own Info.plist), and a Terminal or a development Electron has none for speech recognition: the
// helper would be ended at once. So the helper starts itself again "disclaimed" (the way Chromium starts its own
// helpers): the copy answers for its own permissions, with the words of its embedded Info.plist, and the system's
// questions name it. The first process only waits for the copy and passes a stop on.
@_silgen_name("responsibility_spawnattrs_setdisclaim")
func responsibility_spawnattrs_setdisclaim(_ attrs: UnsafeMutablePointer<posix_spawnattr_t?>, _ disclaim: Int32) -> Int32

var childPid: pid_t = 0
func passOn(_ sig: Int32) { if childPid > 0 { kill(childPid, sig) } }

if ProcessInfo.processInfo.environment["ORKOSI_SPEECH_DISCLAIMED"] == nil {
    var attrs: posix_spawnattr_t? = nil
    posix_spawnattr_init(&attrs)
    let disclaimed = responsibility_spawnattrs_setdisclaim(&attrs, 1) == 0
    if disclaimed, let program = Bundle.main.executablePath {
        var environment = ProcessInfo.processInfo.environment
        environment["ORKOSI_SPEECH_DISCLAIMED"] = "1"
        let argv: [UnsafeMutablePointer<CChar>?] = CommandLine.arguments.map { strdup($0) } + [nil]
        let envp: [UnsafeMutablePointer<CChar>?] = environment.map { strdup("\($0.key)=\($0.value)") } + [nil]
        var pid: pid_t = 0
        let rc = posix_spawn(&pid, program, nil, &attrs, argv, envp)
        posix_spawnattr_destroy(&attrs)
        if rc == 0 {
            childPid = pid
            signal(SIGTERM) { passOn($0) }
            signal(SIGINT) { passOn($0) }
            var status: Int32 = 0
            while waitpid(pid, &status, 0) < 0, errno == EINTR {}
            exit((status & 0x7f) == 0 ? (status >> 8) & 0xff : 1)
        }
    } else {
        posix_spawnattr_destroy(&attrs)
    }
    // (could not be started that way: goes on in this process, answerable to the app that started it)
}

// ── arguments ──────────────────────────────────────────────────────────────────────────────────────────────────
let args = CommandLine.arguments
func after(_ flag: String) -> String? {
    guard let at = args.firstIndex(of: flag), at + 1 < args.count else { return nil }
    return args[at + 1]
}
let check = args.contains("--check")
let lang = after("--lang") ?? Locale.current.identifier.replacingOccurrences(of: "_", with: "-")
let file = after("--file")
let locale = Locale(identifier: lang)

func authorizationWords(_ status: SFSpeechRecognizerAuthorizationStatus) -> String {
    switch status {
    case .authorized: return "authorized"
    case .denied: return "denied"
    case .restricted: return "restricted"
    case .notDetermined: return "notDetermined"
    @unknown default: return "unknown"
    }
}

func microphoneWords(_ status: AVAuthorizationStatus) -> String {
    switch status {
    case .authorized: return "granted"
    case .notDetermined: return "not-determined"
    default: return "denied"
    }
}

// ── --check: nothing is asked of the person here ───────────────────────────────────────────────────────────────
if check {
    let recognizer = SFSpeechRecognizer(locale: locale)
    emit([
        "type": "check",
        "locale": lang,
        "available": recognizer != nil,
        "onDevice": recognizer?.supportsOnDeviceRecognition ?? false,
        "authorized": authorizationWords(SFSpeechRecognizer.authorizationStatus()),
        "microphone": microphoneWords(AVCaptureDevice.authorizationStatus(for: .audio)),
    ])
    exit(0)
}

// ── the recogniser, on this computer only ──────────────────────────────────────────────────────────────────────
guard let recognizer = SFSpeechRecognizer(locale: locale) else {
    fail("language-not-supported", "This computer cannot recognise \(lang).")
}
guard recognizer.supportsOnDeviceRecognition else {
    fail("on-device-not-supported", "This computer has no model of \(lang) for recognition on the computer itself.")
}

// the system asks once; a refusal is said in words and nothing else happens
let authorization = DispatchSemaphore(value: 0)
var granted = SFSpeechRecognizer.authorizationStatus()
if granted == .notDetermined {
    SFSpeechRecognizer.requestAuthorization { status in
        granted = status
        authorization.signal()
    }
    authorization.wait()
}
guard granted == .authorized else {
    fail("not-allowed", "Speech recognition is off for Orkosi in System Settings, Privacy and Security.")
}

var ended = false
let endLock = NSLock()
func endOnce(_ then: () -> Void) {
    endLock.lock()
    let first = !ended
    ended = true
    endLock.unlock()
    if first {
        then()
        emit(["type": "end"])
        exit(0)
    }
}

// ── a sound file: the recogniser proven without a microphone ──────────────────────────────────────────────────
if let file = file {
    let request = SFSpeechURLRecognitionRequest(url: URL(fileURLWithPath: file))
    request.requiresOnDeviceRecognition = true
    request.shouldReportPartialResults = true
    if #available(macOS 13, *) { request.addsPunctuation = true }
    emit(["type": "ready"])
    recognizer.recognitionTask(with: request) { result, error in
        if let result = result {
            emit(["type": result.isFinal ? "final" : "partial", "text": result.bestTranscription.formattedString])
            if result.isFinal { endOnce {} }
        }
        if let error = error {
            emit(["type": "error", "code": "recognition-failed", "message": error.localizedDescription])
            endOnce {}
        }
    }
    RunLoop.main.run()
    exit(0)
}

// ── the microphone ─────────────────────────────────────────────────────────────────────────────────────────────
let engine = AVAudioEngine()
let input = engine.inputNode
let format = input.outputFormat(forBus: 0)
guard format.sampleRate > 0, format.channelCount > 0 else {
    fail("no-microphone", "No microphone was found on this computer.")
}

var request: SFSpeechAudioBufferRecognitionRequest?
var task: SFSpeechRecognitionTask?
var listening = true
var lastLevelAt = Date.distantPast

func newRequest() -> SFSpeechAudioBufferRecognitionRequest {
    let r = SFSpeechAudioBufferRecognitionRequest()
    r.requiresOnDeviceRecognition = true
    r.shouldReportPartialResults = true
    if #available(macOS 13, *) { r.addsPunctuation = true }
    return r
}

/** One stretch of speech. The recogniser closes a stretch by itself after a pause; while the person still
 *  listens, the next stretch starts at once, and the app joins the final words of each. */
func listen() {
    let r = newRequest()
    request = r
    task = recognizer.recognitionTask(with: r) { result, error in
        if let result = result {
            emit(["type": result.isFinal ? "final" : "partial", "text": result.bestTranscription.formattedString])
            if result.isFinal, listening { listen() }
        }
        if let error = error {
            let ns = error as NSError
            // 1110 "No speech detected" and 216/301 (a request ended on purpose) are the quiet ends of a stretch
            let quiet = [216, 301, 1107, 1110].contains(ns.code)
            if !quiet { emit(["type": "error", "code": "recognition-failed", "message": error.localizedDescription]) }
            if listening, quiet { listen() } else if !listening { endOnce { engine.stop() } } else { endOnce { engine.stop() } }
        }
    }
}

input.installTap(onBus: 0, bufferSize: 2048, format: format) { buffer, _ in
    request?.append(buffer)
    // how loud it is, for the animation of the button: the root mean square of the samples, about ten times a second
    let now = Date()
    guard now.timeIntervalSince(lastLevelAt) >= 0.1, let channel = buffer.floatChannelData?[0] else { return }
    lastLevelAt = now
    let n = Int(buffer.frameLength)
    guard n > 0 else { return }
    var sum: Float = 0
    for i in 0..<n { sum += channel[i] * channel[i] }
    let rms = sqrtf(sum / Float(n))
    // speech sits around 0.01 to 0.2 of full scale: scaled so a normal voice moves the bars well
    let level = min(1, max(0, Double(rms) * 6))
    emit(["type": "level", "value": (level * 100).rounded() / 100])
}

engine.prepare()
do {
    try engine.start()
} catch {
    fail("no-microphone", "The microphone could not be opened: \(error.localizedDescription)")
}
listen()
emit(["type": "ready"])

func stop() {
    listening = false
    input.removeTap(onBus: 0)
    request?.endAudio()
    // the last words come with the final result; a recogniser that says nothing more is given a moment, then let go
    DispatchQueue.global().asyncAfter(deadline: .now() + 2.5) { endOnce { engine.stop() } }
}

// "stop" on stdin, or the end of it, stops the listening; so does SIGTERM
DispatchQueue.global().async {
    while let line = readLine() {
        if line.trimmingCharacters(in: .whitespacesAndNewlines) == "stop" { stop(); return }
    }
    stop()
}
signal(SIGTERM) { _ in stop() }
signal(SIGINT) { _ in stop() }
RunLoop.main.run()

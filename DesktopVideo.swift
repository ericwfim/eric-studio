import AppKit
import AVFoundation

let files = FileManager.default
let session = URL(fileURLWithPath: CommandLine.arguments[1])
let video = URL(fileURLWithPath: CommandLine.arguments[2])
func flag(_ name: String) -> URL { session.appendingPathComponent(name) }
func exists(_ name: String) -> Bool { files.fileExists(atPath: flag(name).path) }
let lock = open(flag("lock").path, O_CREAT | O_RDWR, 0o600)
guard lock >= 0, flock(lock, LOCK_EX | LOCK_NB) == 0 else { exit(1) }
let asset = AVURLAsset(url: video)
guard asset.isPlayable, !asset.tracks(withMediaType: .video).isEmpty,
      asset.duration.seconds.isFinite, asset.duration.seconds > 0 else { exit(2) }

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let win = NSWindow(contentRect: .zero, styleMask: .borderless, backing: .buffered, defer: false)
win.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) + 1)
win.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
win.ignoresMouseEvents = true
win.hasShadow = false
win.contentView!.wantsLayer = true
let layer = AVPlayerLayer()
layer.videoGravity = .resizeAspectFill
win.contentView!.layer!.addSublayer(layer)
@MainActor func position() {
    let internalScreen = NSScreen.screens.first {
        let id = $0.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as! NSNumber
        return CGDisplayIsBuiltin(id.uint32Value) != 0
    }
    guard let screen = internalScreen ?? NSScreen.screens.first else { return }
    win.setFrame(screen.frame, display: true)
    layer.frame = win.contentView!.bounds
}
let observer = NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { _ in MainActor.assumeIsolated { position() } }
MainActor.assumeIsolated { position() }
let player = AVQueuePlayer()
player.isMuted = true
let loop = AVPlayerLooper(player: player, templateItem: AVPlayerItem(asset: asset))
layer.player = player
let bar = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
bar.button?.title = "🐸"
bar.button?.toolTip = "Eric Studio · Mac 动态壁纸"
let menu = NSMenu()
class Actions: NSObject {
    @objc func toggle() {
        if exists("pause") { try? files.removeItem(at: flag("pause")) }
        else { try? Data().write(to: flag("pause")) }
        syncPlayback()
    }
}
let actions = Actions()
let toggle = menu.addItem(withTitle: "暂停", action: #selector(Actions.toggle), keyEquivalent: "")
toggle.target = actions
menu.addItem(withTitle: "关闭动态壁纸", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q").target = app
bar.menu = menu
var paused = false
func syncPlayback() {
    paused = exists("pause")
    toggle.title = paused ? "继续播放" : "暂停"
    if paused { player.pause() } else { player.play() }
}
let wake = NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { _ in
    MainActor.assumeIsolated { position() }
    syncPlayback()
}
var ready = false
var previous = -1.0
var previousLoops = 0
var stalled = 0
let timer = Timer.scheduledTimer(withTimeInterval: 0.4, repeats: true) { _ in
    if exists("stop") || !exists("lock") { exit(0) }
    if loop.status == .failed || player.status == .failed || player.currentItem?.status == .failed { exit(3) }
    if !ready && layer.isReadyForDisplay {
        win.orderFrontRegardless()
        try? Data().write(to: flag("ready"))
        ready = true
    }
    if paused != exists("pause") { syncPlayback() }
    let now = player.currentTime().seconds
    stalled = !paused && abs(now - previous) < 0.001 && previousLoops == loop.loopCount ? stalled + 1 : 0
    if stalled >= 5 { player.seek(to: .zero); player.play(); stalled = 0 }
    previous = now
    previousLoops = loop.loopCount
    if ready && loop.loopCount <= 3 && !exists("loops-\(loop.loopCount)") {
        try? Data().write(to: flag("loops-\(loop.loopCount)"))
    }
}
player.play()
app.run()

// The container app. Safari only finds an extension inside an app, so this
// exists to carry it. Opening it explains how to turn the extension on.
import AppKit
import SafariServices

let extensionID = "local.gpgmail.Extension"

let app = NSApplication.shared
app.setActivationPolicy(.regular)
app.activate(ignoringOtherApps: true)

let alert = NSAlert()
alert.messageText = "GPGmail is installed"
alert.informativeText = """
Turn it on in Safari > Settings > Extensions.

Because this copy isn't signed by Apple, first turn on \
Settings > Advanced > "Show features for web developers", then \
Settings > Developer > "Allow unsigned extensions". \
Safari turns that off each time it quits.
"""
alert.addButton(withTitle: "Open Safari Extensions")
alert.addButton(withTitle: "Quit")

if alert.runModal() == .alertFirstButtonReturn {
    SFSafariApplication.showPreferencesForExtension(withIdentifier: extensionID) { _ in
        DispatchQueue.main.async { NSApp.terminate(nil) }
    }
    app.run()
}

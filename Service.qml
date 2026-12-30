import QtQuick
import Quickshell
import Quickshell.Io
import qs.Commons
import qs.Commons as Commons
import "RotateModel.js" as Model

// Runs once per shell (a bar widget exists once per monitor): looks at the
// desktop every 30 seconds and changes the wallpaper when it is time.
Item {
  id: root

  property var shell: null
  readonly property string script: Qt.resolvedUrl("bin/wallpaper-scan").toString().replace(/^file:\/\//, "")
  readonly property string stateHome: Quickshell.env("XDG_STATE_HOME") || (Quickshell.env("HOME") + "/.local/state")

  property var settings: Model.parseSettings(settingsFile.text())
  property var memo: ({ nextAt: 0, held: 0, current: "", seen: [] })
  property bool skipping: false
  property bool again: false

  function look() {
    if (scan.running) again = true
    else scan.running = true
  }

  function apply(text) {
    var data = Model.parseScan(text)
    if (!data) return
    var result = Model.step(data, settings, memo, Date.now(), Math.random(), skipping)
    skipping = false
    memo = result.memo
    view.setText(JSON.stringify(result.view))
    if (result.set !== "") Commons.Util.execArgv(["omarchy-theme-bg-set", result.set])
  }

  function change(next) {
    if (next.minutes !== settings.minutes) memo = Object.assign({}, memo, { nextAt: 0 })
    settings = next
    settingsFile.setText(JSON.stringify(next, null, 2) + "\n")
    look()
  }

  ShellIpc {
    target: "joao.wallpaper-rotate"

    function pause(): void { if (!root.settings.paused) root.change(Model.flip(root.settings, "paused")) }
    function resume(): void { if (root.settings.paused) root.change(Model.flip(root.settings, "paused")) }
    function skip(): void { root.skipping = true; root.look() }
    function flip(name: string): void { root.change(Model.flip(root.settings, name)) }
    function every(minutes: string): void { root.change(Model.withMinutes(root.settings, minutes)) }
    function toggleImage(key: string): void { root.change(Model.toggleImage(root.settings, key)) }
    function toggleCheck(name: string): void { root.change(Model.toggleCheck(root.settings, name)) }
    function status(): string { return view.text() }
  }

  Process {
    id: scan
    // The scan caps its own output. A stalled one is stopped, so the next look can run.
    command: ["timeout", "-k", "1", "10", root.script]
    stdout: StdioCollector { onStreamFinished: root.apply(text) }
    onExited: if (root.again) { root.again = false; rerun.restart() }
  }
  Timer { id: rerun; interval: 10; onTriggered: root.look() }

  FileView {
    id: settingsFile
    path: root.stateHome + "/joao.wallpaper-rotate/settings.json"
    blockLoading: true
    printErrors: false
  }
  FileView {
    id: view
    path: Quickshell.env("XDG_RUNTIME_DIR") + "/wallpaper-rotate.json"
    printErrors: false
  }

  Timer { interval: 30000; running: true; repeat: true; triggeredOnStart: true; onTriggered: root.look() }
}

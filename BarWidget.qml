import QtQuick
import Quickshell
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "RotateModel.js" as Model

BarWidget {
  id: root
  moduleName: "joao.wallpaper-rotate"
  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  property bool popupOpen: false
  property var view: Model.parseView(viewFile.text)
  readonly property string statusText: view.reason === ""
    ? strings.tn("status.on", view.left).arg(Commons.I18n.formatNumber(view.left))
    : view.reason === "check" ? strings.t("status.check").arg(view.detail)
    : strings.t("status." + view.reason)

  function close() { popupOpen = false }
  function togglePopup() { popupOpen = !popupOpen }
  function service(method, args) { Commons.IpcRegistry.call("joao.wallpaper-rotate", method, args || []) }

  WatchedFile { id: viewFile; path: Quickshell.env("XDG_RUNTIME_DIR") + "/wallpaper-rotate.json" }
  Commons.Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  ShellIpc {
    target: "joao.wallpaper-rotate.card"

    function toggle(): void { root.broadcast("togglePopup") }
    function close(): void { root.broadcast("close") }
  }

  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: Model.icon(root.view.reason)
    tooltipText: root.statusText + "\n" + strings.t("tooltip.hint")
    onPressed: function(mouseButton) {
      if (mouseButton === Qt.RightButton) root.service("flip", ["paused"])
      else if (mouseButton === Qt.MiddleButton) root.service("skip")
      else root.togglePopup()
    }
  }

  component Caption: Text {
    width: parent.width
    wrapMode: Text.Wrap
    textFormat: Text.PlainText
    color: Qt.darker(Commons.Color.popups.text, 1.4)
    font.family: Style.font.family
    font.pixelSize: Style.font.caption
  }

  component Switch: Item {
    id: line
    required property string name
    required property string label
    property bool on: root.view[name] === true
    property string method: "flip"
    width: parent.width
    height: knob.height
    Text {
      anchors.left: parent.left
      anchors.right: knob.left
      anchors.verticalCenter: parent.verticalCenter
      elide: Text.ElideRight
      textFormat: Text.PlainText
      text: line.label
      color: Commons.Color.popups.text
      font.family: Style.font.family
      font.pixelSize: Style.font.body
    }
    ToggleSwitch {
      id: knob
      anchors.right: parent.right
      foreground: Commons.Color.popups.text
      checked: line.on
      onToggled: root.service(line.method, [line.name])
    }
  }

  PopupCard {
    id: popup
    anchorItem: root
    bar: root.bar
    owner: root
    open: root.popupOpen
    contentWidth: popup.fittedContentWidth(Style.space(380))
    contentHeight: popup.fittedContentHeight(column.implicitHeight)

    Column {
      id: column
      width: parent.width
      spacing: Style.space(8)

      Text {
        textFormat: Text.PlainText
        text: strings.t("title")
        color: Commons.Color.popups.text
        font.family: Style.font.family
        font.pixelSize: Style.font.subtitle
        font.bold: true
      }
      Caption { text: root.statusText }

      Row {
        spacing: Style.space(8)
        Button {
          bordered: true
          foreground: Commons.Color.popups.text
          iconText: root.view.paused ? "󰐊" : "󰏤"
          text: strings.t(root.view.paused ? "action.resume" : "action.pause")
          onClicked: root.service("flip", ["paused"])
        }
        Button {
          bordered: true
          foreground: Commons.Color.popups.text
          iconText: "󰒭"
          text: strings.t("action.skip")
          onClicked: root.service("skip")
        }
      }

      Caption { text: strings.t("every") }
      ButtonGroup {
        foreground: Commons.Color.popups.text
        value: String(root.view.minutes)
        options: Model.MINUTES.map(function(m) {
          return { value: String(m), label: m < 60
            ? strings.t("every.minutes").arg(Commons.I18n.formatNumber(m))
            : strings.t("every.hours").arg(Commons.I18n.formatNumber(m / 60)) }
        })
        onChanged: function(value) { root.service("every", [value]) }
      }

      Switch { name: "shuffle"; label: strings.t("shuffle") }
      Switch { name: "pauseCapture"; label: strings.t("pause.capture") }
      Switch { name: "pauseBattery"; label: strings.t("pause.battery") }
      Repeater {
        model: root.view.checks
        Switch {
          required property var modelData
          name: modelData.name
          label: strings.t("pause.check").arg(modelData.label)
          on: modelData.on
          method: "toggleCheck"
        }
      }

      Caption {
        text: strings.t("images").arg(Commons.I18n.formatNumber(Model.countOn(root.view))).arg(Commons.I18n.formatNumber(root.view.images.length))
      }
      Flickable {
        width: parent.width
        height: Math.min(grid.implicitHeight, Style.space(260))
        contentHeight: grid.implicitHeight
        clip: true
        boundsBehavior: Flickable.StopAtBounds

        Grid {
          id: grid
          width: parent.width
          columns: 3
          spacing: Style.space(6)

          Repeater {
            // Thumbnails load only while the card is open.
            model: root.popupOpen ? root.view.images : []
            Rectangle {
              id: tile
              required property var modelData
              width: (grid.width - 2 * grid.spacing) / 3
              height: Math.round(width * 9 / 16)
              color: Commons.Color.popups.background
              border.width: tile.modelData.current ? 2 : 1
              border.color: tile.modelData.current ? Commons.Color.accent : Qt.darker(Commons.Color.popups.text, 2.5)

              Image {
                anchors.fill: parent
                anchors.margins: tile.border.width
                visible: !tile.modelData.video
                source: tile.modelData.video ? "" : tile.modelData.url
                sourceSize.width: 320
                asynchronous: true
                fillMode: Image.PreserveAspectCrop
                opacity: tile.modelData.on ? 1 : 0.2
              }
              Text {
                anchors.fill: parent
                anchors.margins: Style.space(4)
                visible: tile.modelData.video
                textFormat: Text.PlainText
                text: tile.modelData.name
                elide: Text.ElideRight
                color: Commons.Color.popups.text
                opacity: tile.modelData.on ? 1 : 0.4
                font.family: Style.font.family
                font.pixelSize: Style.font.caption
              }
              Text {
                anchors.centerIn: parent
                visible: !tile.modelData.on
                textFormat: Text.PlainText
                text: "󰈉"
                color: Commons.Color.popups.text
                font.family: Style.font.family
                font.pixelSize: Style.font.subtitle
              }
              MouseArea {
                anchors.fill: parent
                cursorShape: Qt.PointingHandCursor
                onClicked: root.service("toggleImage", [tile.modelData.key])
              }
            }
          }
        }
      }
    }
  }
}

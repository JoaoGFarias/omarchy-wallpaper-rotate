.pragma library

// All decisions of the plugin, without QML, so they can be tested in Node.

/** @typedef {{path: string, mine: boolean}} Picture */
/** @typedef {{theme: string, current: string, images: Picture[], battery: boolean, capture: boolean, devbench: string}} Scan */
/** @typedef {{paused: boolean, shuffle: boolean, pauseCapture: boolean, pauseDevbench: boolean, pauseBattery: boolean, minutes: number, excluded: string[], devbenchStatus: string}} Settings */
/** @typedef {{nextAt: number, current: string, seen: string[]}} Memo */

var MINUTES = [5, 15, 30, 60, 180]
var MAX_IMAGES = 200
var MAX_EXCLUDED = 1000

/** @param {string} text @returns {any} */
function parseObject(text) {
  var d = null
  try { d = Object(JSON.parse(text)) } catch (e) {}
  return d
}

/** @param {any} list @returns {string[]} */
function strings(list) {
  return Array.isArray(list) ? list.filter(function(s) { return typeof s === "string" }) : []
}

/** @param {string} text @returns {Settings} */
function parseSettings(text) {
  var d = parseObject(text) || {}
  return {
    paused: d.paused === true,
    shuffle: d.shuffle === true,
    pauseCapture: d.pauseCapture !== false,
    pauseDevbench: d.pauseDevbench !== false,
    pauseBattery: d.pauseBattery !== false,
    minutes: MINUTES.indexOf(d.minutes) >= 0 ? d.minutes : 30,
    excluded: strings(d.excluded).slice(0, MAX_EXCLUDED),
    devbenchStatus: typeof d.devbenchStatus === "string" ? d.devbenchStatus : ""
  }
}

/** Null when the scan failed; then nothing changes.
 * @param {string} text @returns {Scan | null} */
function parseScan(text) {
  var d = parseObject(text)
  if (!d || !Array.isArray(d.images)) return null
  return {
    theme: String(d.theme),
    current: String(d.current),
    images: d.images
      .filter(function(/** @type {any} */ i) { return /^\//.test(Object(i).path) })
      .slice(0, MAX_IMAGES)
      .map(function(/** @type {any} */ i) { return { path: String(i.path), mine: i.mine === true } }),
    battery: d.battery === true,
    capture: d.capture === true,
    devbench: String(d.devbench)
  }
}

/** @param {string} path */
function fileName(path) { return path.slice(path.lastIndexOf("/") + 1) }

/** Names an image in the settings, so a choice survives a theme switch.
 * @param {string} theme @param {Picture} image */
function imageKey(theme, image) {
  return theme + (image.mine ? "/mine/" : "/theme/") + fileName(image.path)
}

/** For showing: no control characters, no endless names.
 * @param {string} path */
function label(path) {
  return fileName(path).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "").slice(0, 80)
}

/** @param {string} path */
function fileUrl(path) { return "file://" + path.split("/").map(encodeURIComponent).join("/") }

/** @param {string} path */
function isVideo(path) { return /\.(mp4|m4v|mov|webm|mkv|avi)$/i.test(path) }

/** @param {Scan} scan @param {Settings} settings @returns {string[]} */
function allowed(scan, settings) {
  return scan.images
    .filter(function(i) { return settings.excluded.indexOf(imageKey(scan.theme, i)) < 0 })
    .map(function(i) { return i.path })
}

/** Why it does not rotate now; empty when it does.
 * @param {Scan} scan @param {Settings} settings */
function pauseReason(scan, settings) {
  if (settings.paused) return "manual"
  if (settings.pauseCapture && scan.capture) return "capture"
  if (settings.pauseDevbench && /^(running|waiting_for_window|paused_safety_auto)$/.test(scan.devbench)) return "devbench"
  if (settings.pauseBattery && scan.battery) return "battery"
  return allowed(scan, settings).length < 2 ? "few" : ""
}

/** The image after the current one, or a random one not shown this round.
 * @param {Scan} scan @param {Settings} settings @param {string[]} seen @param {number} random from 0 up to 1
 * @returns {{path: string, seen: string[]}} path is empty when there is no other image */
function pick(scan, settings, seen, random) {
  var ok = allowed(scan, settings)
  var paths = scan.images.map(function(i) { return i.path })
  var here = paths.indexOf(scan.current)
  var others = ok.filter(function(p) { return p !== scan.current })
  if (!settings.shuffle) {
    var later = ok.filter(function(p) { return paths.indexOf(p) > here })
    return { path: later.concat(others, "")[0], seen: [] }
  }
  var shown = seen.concat(scan.current)
  var fresh = others.filter(function(p) { return shown.indexOf(p) < 0 })
  if (fresh.length === 0) {
    fresh = others
    shown = [scan.current]
  }
  return { path: fresh.concat("")[Math.floor(random * fresh.length)], seen: shown }
}

/** One look at the desktop: what to show, and which image to set, if any.
 * @param {Scan} scan @param {Settings} settings @param {Memo} memo @param {number} now @param {number} random @param {boolean} skip */
function step(scan, settings, memo, now, random, skip) {
  var reason = pauseReason(scan, settings)
  var every = settings.minutes * 60000
  // A pause, a new interval or a wallpaper changed by hand starts a full wait.
  var restart = memo.nextAt === 0 || memo.current !== scan.current
  var nextAt = restart ? now + every : memo.nextAt
  var set = ""
  var seen = memo.seen
  if (skip || (reason === "" && now >= nextAt)) {
    var next = pick(scan, settings, seen, random)
    set = next.path
    seen = next.seen
    nextAt = now + every
  }
  var current = set || scan.current
  return {
    set: set,
    memo: { nextAt: reason === "" ? nextAt : 0, current: current, seen: seen },
    view: {
      reason: reason,
      left: Math.ceil((nextAt - now) / 60000),
      minutes: settings.minutes,
      paused: settings.paused,
      shuffle: settings.shuffle,
      pauseCapture: settings.pauseCapture,
      pauseDevbench: settings.pauseDevbench,
      pauseBattery: settings.pauseBattery,
      devbench: settings.devbenchStatus !== "",
      images: scan.images.map(function(i) {
        var key = imageKey(scan.theme, i)
        return { key: key, name: label(i.path), url: fileUrl(i.path), video: isVideo(i.path),
          on: settings.excluded.indexOf(key) < 0, current: i.path === current }
      })
    }
  }
}

/** What the bar shows, from the file the service writes.
 * @param {string} text */
function parseView(text) {
  var d = parseObject(text)
  return d && Array.isArray(d.images) ? d : { reason: "wait", left: 0, minutes: 0, images: [] }
}

/** @param {{images: {on: boolean}[]}} view */
function countOn(view) { return view.images.filter(function(i) { return i.on }).length }

/** @param {string} reason */
function icon(reason) { return reason === "" ? "󰸉" : "󰏤" }

/** Settings after one switch is flipped; unknown names change nothing.
 * @param {Settings} settings @param {string} name @returns {Settings} */
function flip(settings, name) {
  /** @type {any} */
  var next = Object.assign({}, settings)
  if (typeof next[name] === "boolean") next[name] = !next[name]
  return next
}

/** @param {Settings} settings @param {string} minutes @returns {Settings} */
function withMinutes(settings, minutes) {
  return parseSettings(JSON.stringify(Object.assign({}, settings, { minutes: Number(minutes) })))
}

/** Leaves an image out, or takes it back.
 * @param {Settings} settings @param {string} key @returns {Settings} */
function toggleImage(settings, key) {
  var rest = settings.excluded.filter(function(k) { return k !== key })
  var excluded = rest.length < settings.excluded.length ? rest : [key].concat(rest)
  return Object.assign({}, settings, { excluded: excluded.slice(0, MAX_EXCLUDED) })
}

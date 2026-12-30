.pragma library

// All decisions of the plugin, without QML, so they can be tested in Node.

/** @typedef {{path: string, mine: boolean}} Picture */
/** @typedef {{name: string, active: boolean}} Check a script of the user that asks for a pause */
/** @typedef {{theme: string, current: string, images: Picture[], battery: boolean, capture: boolean, checks: Check[]}} Scan */
/** @typedef {{paused: boolean, shuffle: boolean, pauseCapture: boolean, pauseBattery: boolean, minutes: number, excluded: string[], ignored: string[]}} Settings */
/** @typedef {{nextAt: number, held: number, current: string, seen: string[]}} Memo held is the wait that was left when a pause began, 0 when not paused */

var MINUTES = [5, 15, 30, 60, 180]
var MAX_IMAGES = 200
var MAX_CHECKS = 20
var MAX_LIST = 1000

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
    pauseBattery: d.pauseBattery !== false,
    minutes: MINUTES.indexOf(d.minutes) >= 0 ? d.minutes : 30,
    excluded: strings(d.excluded).slice(0, MAX_LIST),
    ignored: strings(d.ignored).slice(0, MAX_LIST)
  }
}

/** Null when the scan failed; then nothing changes.
 * @param {string} text @returns {Scan | null} */
function parseScan(text) {
  var d = parseObject(text)
  if (!d || !Array.isArray(d.images) || !Array.isArray(d.checks)) return null
  return {
    theme: String(d.theme),
    current: String(d.current),
    images: d.images
      .filter(function(/** @type {any} */ i) { return /^\//.test(Object(i).path) })
      .slice(0, MAX_IMAGES)
      .map(function(/** @type {any} */ i) { return { path: String(i.path), mine: i.mine === true } }),
    battery: d.battery === true,
    capture: d.capture === true,
    checks: d.checks
      .filter(function(/** @type {any} */ c) { return typeof Object(c).name === "string" && /^\w[\w.-]{0,39}$/.test(c.name) })
      .slice(0, MAX_CHECKS)
      .map(function(/** @type {any} */ c) { return { name: String(c.name), active: c.active === true } })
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

/** "my-long_job.sh" reads as "my long job".
 * @param {string} name */
function checkLabel(name) { return name.replace(/\.\w+$/, "").replace(/[-_]/g, " ") }

/** The checks that ask for a pause and are not switched off.
 * @param {Scan} scan @param {Settings} settings */
function activeChecks(scan, settings) {
  return scan.checks.filter(function(c) { return c.active && settings.ignored.indexOf(c.name) < 0 })
}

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
  if (settings.pauseBattery && scan.battery) return "battery"
  if (activeChecks(scan, settings).length > 0) return "check"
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
  // A new interval or a wallpaper changed by hand starts a full wait. A pause
  // holds the wait that was left.
  var restart = memo.nextAt === 0 || memo.current !== scan.current
  var nextAt = restart ? now + every : memo.held > 0 ? now + memo.held : memo.nextAt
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
    memo: { nextAt: nextAt, held: reason === "" ? 0 : Math.max(1, nextAt - now), current: current, seen: seen },
    view: {
      reason: reason,
      left: Math.ceil((nextAt - now) / 60000),
      minutes: settings.minutes,
      paused: settings.paused,
      shuffle: settings.shuffle,
      pauseCapture: settings.pauseCapture,
      pauseBattery: settings.pauseBattery,
      detail: activeChecks(scan, settings).map(function(c) { return checkLabel(c.name) }).join(", "),
      checks: scan.checks.map(function(c) {
        return { name: c.name, label: checkLabel(c.name), on: settings.ignored.indexOf(c.name) < 0 }
      }),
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
  return d && Array.isArray(d.images) && Array.isArray(d.checks) ? d : { reason: "wait", detail: "", left: 0, minutes: 0, images: [], checks: [] }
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

/** @param {string[]} list @param {string} item @returns {string[]} the list without the item, or with it when it was not there */
function toggled(list, item) {
  var rest = list.filter(function(i) { return i !== item })
  return (rest.length < list.length ? rest : [item].concat(rest)).slice(0, MAX_LIST)
}

/** Leaves an image out, or takes it back.
 * @param {Settings} settings @param {string} key @returns {Settings} */
function toggleImage(settings, key) {
  return Object.assign({}, settings, { excluded: toggled(settings.excluded, key) })
}

/** Switches one of the user's checks off, or on again.
 * @param {Settings} settings @param {string} name @returns {Settings} */
function toggleCheck(settings, name) {
  return Object.assign({}, settings, { ignored: toggled(settings.ignored, name) })
}

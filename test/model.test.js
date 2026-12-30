const test = require("node:test")
const assert = require("node:assert")
const M = require("../testlib/load-model")

const plain = (x) => JSON.parse(JSON.stringify(x))
const same = (a, b) => assert.deepStrictEqual(plain(a), b)
const DEFAULTS = { paused: false, shuffle: false, pauseCapture: true, pauseDevbench: true, pauseBattery: true,
  minutes: 30, excluded: [], devbenchStatus: "" }
const set = (o) => ({ ...DEFAULTS, ...o })
const T = "/s/theme/"
const scan = (o) => ({ theme: "t", current: T + "a.png", battery: false, capture: false, devbench: "",
  images: ["a", "b", "c"].map((n) => ({ path: T + n + ".png", mine: false })), ...o })
const MIN = 60000

test("parseSettings: defaults for missing, broken and non-object input", () => {
  for (const t of ["", "{", "null", "3", "{}", "[]"]) same(M.parseSettings(t), DEFAULTS)
})
test("parseSettings: keeps valid values and rejects wrong types", () => {
  const s = { paused: true, shuffle: true, pauseCapture: false, pauseDevbench: false, pauseBattery: false,
    minutes: 5, excluded: ["x"], devbenchStatus: "/p" }
  same(M.parseSettings(JSON.stringify(s)), s)
  same(M.parseSettings(JSON.stringify({ paused: 1, shuffle: "yes", pauseCapture: 0, pauseDevbench: null, pauseBattery: "",
    minutes: 7, excluded: [1, "k", null], devbenchStatus: 4 })), set({ excluded: ["k"] }))
  same(M.parseSettings('{"excluded":"abc","minutes":"5"}'), DEFAULTS)
  for (const m of [5, 15, 30, 60, 180]) assert.strictEqual(M.parseSettings(`{"minutes":${m}}`).minutes, m)
  const many = Array.from({ length: 1001 }, (_, i) => "k" + i)
  same(M.parseSettings(JSON.stringify({ excluded: many })).excluded, many.slice(0, 1000))
})
test("parseScan", () => {
  for (const t of ["", "null", "{}", '{"images":{}}']) assert.strictEqual(M.parseScan(t), null)
  same(M.parseScan(JSON.stringify({ theme: "t", current: "/c", battery: true, capture: true, devbench: "running",
    images: [{ path: "/a", mine: true }, { path: "rel/a" }, null, 3, { path: "/b", mine: 1 }] })),
  { theme: "t", current: "/c", battery: true, capture: true, devbench: "running",
    images: [{ path: "/a", mine: true }, { path: "/b", mine: false }] })
  const loose = M.parseScan('{"images":[],"battery":1,"capture":"x"}')
  assert.strictEqual(loose.battery, false)
  assert.strictEqual(loose.capture, false)
  const many = Array.from({ length: 201 }, (_, i) => ({ path: "/" + i, mine: false }))
  same(M.parseScan(JSON.stringify({ images: many })).images, many.slice(0, 200))
})
test("names, keys and urls", () => {
  assert.strictEqual(M.imageKey("t", { path: "/x/y.png", mine: true }), "t/mine/y.png")
  assert.strictEqual(M.imageKey("t", { path: "/x/y.png", mine: false }), "t/theme/y.png")
  assert.strictEqual(M.label("/x/a\u0007\u009f\u202eb\u2066.png"), "ab.png")
  assert.strictEqual(M.label("/x/" + "n".repeat(81)), "n".repeat(80))
  assert.strictEqual(M.fileUrl("/a b/c#1?.png"), "file:///a%20b/c%231%3F.png")
})
test("isVideo", () => {
  for (const e of ["mp4", "m4v", "mov", "webm", "mkv", "avi", "MP4"]) assert.strictEqual(M.isVideo("/a." + e), true)
  for (const p of ["/a.png", "/a.mp4.png", "/amp4"]) assert.strictEqual(M.isVideo(p), false)
})
test("pauseReason: each reason, its switch, and their order", () => {
  const all = scan({ capture: true, devbench: "running", battery: true })
  assert.strictEqual(M.pauseReason(all, set({ paused: true })), "manual")
  assert.strictEqual(M.pauseReason(all, set({})), "capture")
  assert.strictEqual(M.pauseReason(all, set({ pauseCapture: false })), "devbench")
  assert.strictEqual(M.pauseReason(all, set({ pauseCapture: false, pauseDevbench: false })), "battery")
  assert.strictEqual(M.pauseReason(all, set({ pauseCapture: false, pauseDevbench: false, pauseBattery: false })), "")
  assert.strictEqual(M.pauseReason(scan({}), set({})), "")
})
test("pauseReason: devbench states", () => {
  for (const s of ["running", "waiting_for_window", "paused_safety_auto"])
    assert.strictEqual(M.pauseReason(scan({ devbench: s }), set({})), "devbench")
  for (const s of ["finished", "ended", "paused_owner", "not running", "running late"])
    assert.strictEqual(M.pauseReason(scan({ devbench: s }), set({})), "")
})
test("pauseReason: needs two images", () => {
  assert.strictEqual(M.pauseReason(scan({}), set({ excluded: ["t/theme/a.png"] })), "")
  assert.strictEqual(M.pauseReason(scan({}), set({ excluded: ["t/theme/a.png", "t/theme/b.png"] })), "few")
})
test("pick: in order, wrapping, skipping left-out images", () => {
  const p = (cur, ex = []) => plain(M.pick(scan({ current: cur }), set({ excluded: ex }), ["z"], 0.99))
  same(p(T + "a.png"), { path: T + "b.png", seen: [] })
  same(p(T + "c.png"), { path: T + "a.png", seen: [] })
  same(p("/elsewhere.png"), { path: T + "a.png", seen: [] })
  same(p(T + "a.png", ["t/theme/b.png"]), { path: T + "c.png", seen: [] })
  same(p(T + "b.png", ["t/theme/b.png"]), { path: T + "c.png", seen: [] })
  same(p(T + "a.png", ["t/theme/b.png", "t/theme/c.png"]), { path: "", seen: [] })
})
test("pick: shuffle shows every image before repeating", () => {
  const s = set({ shuffle: true })
  same(M.pick(scan({}), s, [], 0), { path: T + "b.png", seen: [T + "a.png"] })
  same(M.pick(scan({}), s, [], 0.99), { path: T + "c.png", seen: [T + "a.png"] })
  same(M.pick(scan({}), s, [T + "b.png"], 0), { path: T + "c.png", seen: [T + "b.png", T + "a.png"] })
  same(M.pick(scan({}), s, [T + "b.png", T + "c.png"], 0), { path: T + "b.png", seen: [T + "a.png"] })
  assert.strictEqual(M.pick(scan({ images: [] }), s, [], 0.5).path, "")
})
test("step: first look waits a full interval", () => {
  const r = plain(M.step(scan({}), set({ devbenchStatus: "/p", excluded: ["t/theme/b.png"] }), { nextAt: 0, current: "", seen: ["q"] }, 1000, 0, false))
  same(r, { set: "", memo: { nextAt: 1000 + 30 * MIN, current: T + "a.png", seen: ["q"] },
    view: { reason: "", left: 30, minutes: 30, paused: false, shuffle: false, pauseCapture: true, pauseDevbench: true, pauseBattery: true, devbench: true,
      images: [
        { key: "t/theme/a.png", name: "a.png", url: "file:///s/theme/a.png", video: false, on: true, current: true },
        { key: "t/theme/b.png", name: "b.png", url: "file:///s/theme/b.png", video: false, on: false, current: false },
        { key: "t/theme/c.png", name: "c.png", url: "file:///s/theme/c.png", video: false, on: true, current: false }] } })
  assert.strictEqual(M.step(scan({}), set({}), { nextAt: 0, current: "", seen: [] }, 0, 0, false).view.devbench, false)
})
test("step: after a pause a full wait starts, even with the same image", () => {
  const r = M.step(scan({}), set({}), { nextAt: 0, current: T + "a.png", seen: [] }, 5000, 0, false)
  assert.strictEqual(r.set, "")
  assert.strictEqual(r.memo.nextAt, 5000 + 30 * MIN)
})
test("step: changes exactly when it is due", () => {
  const memo = { nextAt: 90000, current: T + "a.png", seen: [] }
  const early = M.step(scan({}), set({}), memo, 89999, 0, false)
  assert.strictEqual(early.set, "")
  assert.strictEqual(early.memo.nextAt, 90000)
  assert.strictEqual(early.view.left, 1)
  const due = plain(M.step(scan({}), set({ minutes: 5 }), memo, 90000, 0, false))
  assert.strictEqual(due.set, T + "b.png")
  same(due.memo, { nextAt: 90000 + 5 * MIN, current: T + "b.png", seen: [] })
  assert.strictEqual(due.view.left, 5)
  same(due.view.images.map((i) => i.current), [false, true, false])
})
test("step: a wallpaper changed by hand restarts the wait", () => {
  const r = M.step(scan({}), set({}), { nextAt: 10, current: T + "c.png", seen: [] }, 20, 0, false)
  assert.strictEqual(r.set, "")
  assert.strictEqual(r.memo.nextAt, 20 + 30 * MIN)
})
test("step: paused never changes by itself, but skip still works", () => {
  const memo = { nextAt: 10, current: T + "a.png", seen: [] }
  const held = plain(M.step(scan({}), set({ paused: true }), memo, 20, 0, false))
  assert.strictEqual(held.set, "")
  assert.strictEqual(held.view.reason, "manual")
  same(held.memo, { nextAt: 0, current: T + "a.png", seen: [] })
  const skipped = plain(M.step(scan({}), set({ paused: true, shuffle: true }), memo, 5, 0, true))
  assert.strictEqual(skipped.set, T + "b.png")
  same(skipped.memo, { nextAt: 0, current: T + "b.png", seen: [T + "a.png"] })
  assert.strictEqual(M.step(scan({}), set({}), memo, 5, 0, true).memo.nextAt, 5 + 30 * MIN)
})
test("step: skip with nothing else to show keeps the image", () => {
  const r = M.step(scan({ images: [] }), set({}), { nextAt: 0, current: "", seen: [] }, 0, 0, true)
  assert.strictEqual(r.set, "")
  assert.strictEqual(r.memo.current, T + "a.png")
})
test("view helpers", () => {
  const wait = { reason: "wait", left: 0, minutes: 0, images: [] }
  for (const t of ["", "null", '{"images":1}']) same(M.parseView(t), wait)
  same(M.parseView('{"images":[],"left":2}'), { images: [], left: 2 })
  assert.strictEqual(M.countOn({ images: [{ on: true }, { on: false }, { on: true }] }), 2)
  assert.strictEqual(M.icon(""), "󰸉")
  assert.strictEqual(M.icon("battery"), "󰏤")
})
test("changing settings", () => {
  const s = set({ excluded: ["a", "b"] })
  same(M.flip(s, "paused"), { ...s, paused: true })
  same(M.flip(s, "pauseBattery"), { ...s, pauseBattery: false })
  for (const n of ["minutes", "nope"]) same(M.flip(s, n), s)
  same(M.withMinutes(s, "60"), { ...s, minutes: 60 })
  same(M.withMinutes(s, "61"), s)
  same(M.toggleImage(s, "c"), { ...s, excluded: ["c", "a", "b"] })
  same(M.toggleImage(s, "a"), { ...s, excluded: ["b"] })
  const full = Array.from({ length: 1000 }, (_, i) => "k" + i)
  same(M.toggleImage(set({ excluded: full }), "new").excluded, ["new", ...full.slice(0, 999)])
})
test("every reason has its text", () => {
  const en = JSON.parse(require("node:fs").readFileSync(require("node:path").join(__dirname, "../i18n/en.json"), "utf8"))
  for (const r of ["manual", "capture", "devbench", "battery", "few", "wait"]) assert.ok(en["status." + r], r)
})

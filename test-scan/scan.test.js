// Runs bin/wallpaper-scan in a throwaway home, with stand-ins for pgrep and
// pw-dump. Kept out of test/ so mutation testing does not repeat it.
const test = require("node:test")
const assert = require("node:assert")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const { spawnSync } = require("node:child_process")

const SCRIPT = path.join(__dirname, "..", "bin", "wallpaper-scan")

function home(t, { pw = "echo '[]'", pgrep = "exit 1" } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "scan-")))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const h = {
    root,
    shipped: path.join(root, ".local/state/omarchy/current/theme/backgrounds"),
    mine: path.join(root, ".config/omarchy/backgrounds/tt"),
    checks: path.join(root, ".config/joao.wallpaper-rotate/pause.d"),
    bin: path.join(root, "bin"),
  }
  for (const d of [h.shipped, h.mine, h.checks, h.bin]) fs.mkdirSync(d, { recursive: true })
  fs.writeFileSync(path.join(root, ".local/state/omarchy/current/theme.name"), "tt\n")
  h.script = (dir, name, body, mode = 0o755) => {
    fs.writeFileSync(path.join(dir, name), "#!/bin/bash\n" + body + "\n")
    fs.chmodSync(path.join(dir, name), mode)
  }
  h.script(h.bin, "pw-dump", pw)
  h.script(h.bin, "pgrep", pgrep)
  h.scan = () => {
    const env = { ...process.env, HOME: root, PATH: h.bin + ":" + process.env.PATH, POWER_SUPPLY_DIR: path.join(root, "none") }
    delete env.XDG_STATE_HOME
    delete env.XDG_CONFIG_HOME
    const began = Date.now()
    const r = spawnSync(SCRIPT, { env, encoding: "utf8", maxBuffer: 1 << 26 })
    return { out: r.stdout, data: r.stdout ? JSON.parse(r.stdout) : null, ms: Date.now() - began }
  }
  return h
}
const touch = (dir, name) => fs.writeFileSync(path.join(dir, name), "")

test("lists both folders, the user's first, and only pictures and videos", (t) => {
  const h = home(t)
  touch(h.shipped, "b c.png"); touch(h.shipped, "note.txt"); touch(h.mine, "ü#1.JPG")
  const d = h.scan().data
  assert.deepStrictEqual(d.images, [{ path: h.mine + "/ü#1.JPG", mine: true }, { path: h.shipped + "/b c.png", mine: false }])
  assert.deepStrictEqual([d.theme, d.battery, d.capture, d.checks], ["tt", false, false, []])
})
test("an empty desktop is a valid answer", (t) => {
  assert.deepStrictEqual(home(t).scan().data.images, [])
})
test("huge folders are cut to 200 images", (t) => {
  const h = home(t)
  for (let i = 0; i < 250; i++) { touch(h.mine, `m${1000 + i}.png`); touch(h.shipped, `s${1000 + i}.png`) }
  const d = h.scan().data
  assert.strictEqual(d.images.length, 200)
  assert.strictEqual(d.images[199].path, h.mine + "/m1199.png")
})
test("odd names are left out, and the longest list still fits", (t) => {
  const h = home(t)
  touch(h.shipped, "a\nb.png"); touch(h.shipped, "ok.png")
  for (let i = 0; i < 200; i++) touch(h.mine, `${100 + i}${'"'.repeat(240)}.png`)
  const r = h.scan()
  assert.strictEqual(r.data.images.length, 200)
  assert.ok(Buffer.byteLength(r.out) <= 512 * 1024 + 1)
  fs.rmSync(h.mine, { recursive: true })
  assert.deepStrictEqual(h.scan().data.images.map((i) => path.basename(i.path)), ["ok.png"])
})
test("sees a program that takes in video, and a recorder", (t) => {
  const node = (c) => `echo '[{"info":null},{"info":{"props":{"media.class":"${c}"}}}]'`
  assert.strictEqual(home(t, { pw: node("Stream/Input/Video") }).scan().data.capture, true)
  assert.strictEqual(home(t, { pw: node("Stream/Output/Audio") }).scan().data.capture, false)
  assert.strictEqual(home(t, { pgrep: "exit 0" }).scan().data.capture, true)
})
test("endless PipeWire output is cut off", (t) => {
  const r = home(t, { pw: "yes '[1,'" }).scan()
  assert.strictEqual(r.data.capture, false)
  assert.ok(r.ms < 8000, `${r.ms} ms`)
})
test("a hung pw-dump and hung checks do not hold up the answer", (t) => {
  const h = home(t, { pw: "sleep 30" })
  h.script(h.checks, "hung", "trap '' TERM; while :; do sleep 1; done")
  h.script(h.checks, "yes", "exit 0")
  const r = h.scan()
  assert.deepStrictEqual(r.data.checks, [{ name: "hung", active: false }, { name: "yes", active: true }])
  assert.ok(r.ms < 9000, `${r.ms} ms`)
})
test("checks: only safe executables, at most 20", (t) => {
  const h = home(t)
  h.script(h.checks, "plain", "exit 0", 0o644)
  h.script(h.checks, "open", "exit 0", 0o777)
  assert.deepStrictEqual(h.scan().data.checks, [])
  for (let i = 0; i < 25; i++) h.script(h.checks, "c" + (10 + i), "echo noise; exit 1")
  const c = h.scan().data.checks
  assert.strictEqual(c.length, 20)
  assert.ok(c.every((x) => x.active === false))
})

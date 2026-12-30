# Wallpaper Rotate

![The Wallpaper Rotate card in the Omarchy bar: pause and skip buttons, the interval, switches for shuffle and automatic pauses, and a grid of wallpapers](preview.png)

A bar widget for the [Omarchy](https://omarchy.org/) shell that changes the wallpaper on a timer, within the current theme. It pauses itself while you stream or record, so a wallpaper never changes on air.

- Rotates the wallpapers of whichever theme is active, plus your own in `~/.config/omarchy/backgrounds/<theme>/`
- Changes every 5, 15 or 30 minutes, or every 1 or 3 hours
- In order, or shuffled: a shuffle shows every image before repeating one
- Leave images out by clicking them in the card; the choice is remembered for each theme
- Pauses by itself while OBS, `gpu-screen-recorder` or `wf-recorder` is open, while a program takes in a shared screen or a camera, and on battery. Each has its own switch
- Add your own reasons to pause with [small scripts](#your-own-pause-rules); each gets a switch too
- Uses Omarchy's own background command, so transitions look the same as when you change it by hand

It holds the current image while paused; it does not swap it for another. If that image should not be on a stream, skip to one that should.

## Use

| On the bar icon | |
|---|---|
| Left-click | open the card |
| Right-click | pause or resume |
| Middle-click | next image (works while paused too) |

A pause holds the countdown, and it goes on from there afterwards. A new interval, or a wallpaper you change yourself, starts a full wait.

## Requirements

Everything ships with Omarchy: `jq`, and `pw-dump` from PipeWire to notice a shared screen or camera. It makes no network requests.

## Install

```bash
omarchy plugin add https://github.com/JoaoGFarias/omarchy-wallpaper-rotate.git --enable
omarchy bar put joao.wallpaper-rotate --section right
```

## Update

```bash
omarchy plugin update joao.wallpaper-rotate
```

## Limits

The first 200 wallpapers of a theme rotate, in name order. Files with control characters in their name, or a path over 1024 bytes, are left out. Each look at the desktop is stopped after 10 seconds, and the next one starts fresh.

## Commands

For keybindings or scripts:

```bash
omarchy-shell joao.wallpaper-rotate pause
omarchy-shell joao.wallpaper-rotate resume
omarchy-shell joao.wallpaper-rotate skip
omarchy-shell joao.wallpaper-rotate every 15       # 5, 15, 30, 60 or 180 minutes
omarchy-shell joao.wallpaper-rotate status
omarchy-shell joao.wallpaper-rotate.card toggle
```

## Settings

The card saves to `~/.local/state/joao.wallpaper-rotate/settings.json`.

## Your own pause rules

Put a script in `~/.config/joao.wallpaper-rotate/pause.d/`. While it succeeds (exit code 0), rotation pauses. The card shows a switch named after the file: `long-job.sh` becomes "Pause: long job".

For example, pause while a game runs:

```bash
mkdir -p ~/.config/joao.wallpaper-rotate/pause.d
cat > ~/.config/joao.wallpaper-rotate/pause.d/gaming <<'EOF'
#!/bin/bash
pgrep -x gamescope
EOF
chmod 755 ~/.config/joao.wallpaper-rotate/pause.d/gaming
```

The last lines of some others:

```bash
[[ $(date +%u) -le 5 && $(date +%H) -ge 9 && $(date +%H) -lt 17 ]]   # working hours
jq -e '.state == "running"' ~/my-job/status.json                     # a job that writes its state to a file
[[ -e ~/.no-wallpaper-change ]]                                      # a file you create by hand
```

Scripts run every 30 seconds with your permissions, so only add ones you trust. Each has 2 seconds to answer; a slower one does not pause anything. The first 20 are used. Names use letters, digits, `.`, `_` and `-`, up to 40 characters. A file that belongs to someone else, or that others can write to, is ignored.

## Remove

```bash
omarchy plugin remove joao.wallpaper-rotate
rm -r ~/.local/state/joao.wallpaper-rotate   # also forget the settings
rm -r ~/.config/joao.wallpaper-rotate        # and your own pause rules, if you added any
```

## Development

All decisions live in `RotateModel.js`, typed with JSDoc and tested in Node; the QML only shows them. `bin/wallpaper-scan` prints what the desktop is doing as JSON. It creates the settings folder and runs your pause rules; it changes nothing else.

```bash
npm test               # typecheck + unit tests
npm run coverage       # fails below 100% lines, branches or functions
npm run mutation       # StrykerJS in a throwaway folder; fails below 100%
npm run check          # all of it
```

## License

[WTFPL](LICENSE), version 2.

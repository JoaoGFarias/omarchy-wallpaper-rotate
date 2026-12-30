# Wallpaper Rotate

![The Wallpaper Rotate card in the Omarchy bar: pause and skip buttons, the interval, switches for shuffle and automatic pauses, and a grid of wallpapers](preview.png)

A bar widget for the [Omarchy](https://omarchy.org/) shell that changes the wallpaper on a timer, within the current theme. It pauses itself while you stream or record, so a wallpaper never changes on air.

- Rotates the wallpapers of whichever theme is active, plus your own in `~/.config/omarchy/backgrounds/<theme>/`
- Changes every 5, 15 or 30 minutes, or every 1 or 3 hours
- In order, or shuffled: a shuffle shows every image before repeating one
- Leave images out by clicking them in the card; the choice is remembered for each theme
- Pauses by itself while OBS, `gpu-screen-recorder` or `wf-recorder` is open, while a program takes in a shared screen or a camera, and on battery. Each has its own switch
- Uses Omarchy's own background command, so transitions look the same as when you change it by hand

It holds the current image while paused; it does not swap it for another. If that image should not be on a stream, skip to one that should.

## Use

| On the bar icon | |
|---|---|
| Left-click | open the card |
| Right-click | pause or resume |
| Middle-click | next image (works while paused too) |

After a pause, a new interval, or a wallpaper you change yourself, a full wait starts.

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

One setting is only in that file. `devbenchStatus` is the path of a JSON file whose `state` is `running` while a long benchmark runs; rotation then pauses, and the card gets a switch for it. Leave it out if you have no such file. Restart the shell after editing the file by hand.

## Remove

```bash
omarchy plugin remove joao.wallpaper-rotate
rm -r ~/.local/state/joao.wallpaper-rotate   # also forget the settings
```

## Development

All decisions live in `RotateModel.js`, typed with JSDoc and tested in Node; the QML only shows them. `bin/wallpaper-scan` prints what the desktop is doing as JSON and changes nothing but the settings folder it creates.

```bash
npm test               # typecheck + unit tests
npm run coverage       # fails below 100% lines, branches or functions
npm run mutation       # StrykerJS in a throwaway folder; fails below 100%
npm run check          # all of it
```

## License

[WTFPL](LICENSE), version 2.

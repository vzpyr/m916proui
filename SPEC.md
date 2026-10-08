# Redragon M916 Pro Protocol

## Identifiers

- VID: `0x3554`, CID: `23` (`0x17`)
- USB Interface: 1 (`0xFF04` / `0x0002` or `0x0001`)
- Reports: 17-byte HID Feature/Output on Report ID `0x08`
- 1K PIDs (MID 5, max 1000 Hz): `0xF55D` (2.4G), `0xF5D5` (alt 2.4G), `0xF55E` (wired)
- 4K PIDs (MID 6, max 4000 Hz): `0xF54C` (1K RF), `0xF54F` (4K RF), `0xF55F` (alt 4K RF), `0xF54E` (wired)

## Framing

Host sends 16 data bytes on Report ID `0x08`. Ignore unsolicited `0x0A` (`StatusChanged`). Send `0x02` (`[0x01]`) every few seconds as keep-alive.

- `[0]` cmdId
- `[1]` subCmd (`0x00`)
- `[2..3]` addrHi, addrLo
- `[4]` length (0..10)
- `[5..14]` payload (zero-padded)
- `[15]` checksum: Host = `(0x55 - (0x08 + sum(buf[0..14]))) & 0xFF`, Device = `(0x4D - sum(payload[0..14])) & 0xFF`

## Commands

- `0x02` Heartbeat: Keep-alive ping (`[0x01]`)
- `0x03` Ping: Online link query (`[0x01]`)
- `0x04` Battery: Query battery (`[]`). Response `[level %, isCharging, voltHi, voltLo]` at `[5..8]`
- `0x05` Pair: Dongle 2.4G pairing (`[CID, MID]`)
- `0x06` Pair Status: Query pairing state (`1` in progress, `2` success, `3` fail)
- `0x07` Write Flash: Write up to 10 bytes to address
- `0x08` Read Flash: Read up to 10 bytes from address
- `0x09` Factory Reset: Reset settings (`[0x01]`)
- `0x0F` Reload Sensor: Reload sensor registers from flash (`[profile & 0x01]`)
- `0x10` Read Chip ID: Query board CID and MID (`[0x01]`)
- `0x11` Calibrate Sensor: Start PAW3395 surface calibration (`[0x01]`)
- `0x12` Read Version: Read firmware version string (`[0x01]`)
- `0x14` Set Dongle LED: 4K receiver LED mode and colors (`mode` + 3 RGB tuples)
- `0x15` Get Dongle LED: Read 4K receiver LED mode and colors (`[0x01]`)
- `0x16` Set RF Boost: Long-range RF amplifier (`[0x01]` on, `[0x00]` off)
- `0x17` Get RF Boost: Read long-range RF amplifier state (`[0x00]`)

## Flash Memory Map (0x0000 - 0x1AFF)

2-byte values: `[val, (0x55 - val) & 0xFF]`. 4-byte records: `[b0, b1, b2, (0x55 - (b0 + b1 + b2)) & 0xFF]`.

| Address  | Size   | Field             | Values                                                                                         |
| -------- | ------ | ----------------- | ---------------------------------------------------------------------------------------------- |
| `0x0000` | 2 B    | reportRate        | 1=1000Hz, 2=500Hz, 4=250Hz, 8=125Hz, 16=2000Hz, 32=4000Hz                                      |
| `0x0002` | 2 B    | maxDPI            | Stage count (1..8)                                                                             |
| `0x0004` | 2 B    | currentDPI        | Active stage (0..maxDPI - 1)                                                                   |
| `0x000A` | 2 B    | silenceHeight     | LOD: 0=1.0mm, 1=2.0mm                                                                          |
| `0x000C` | 32 B   | dpiStages[8]      | `[xDPI, yDPI, DPIex, checksum]`                                                                |
| `0x002C` | 32 B   | dpiColors[8]      | `[R, G, B, checksum]`                                                                          |
| `0x004C` | 2 B    | keyDebounce       | Debounce ms (0..20)                                                                            |
| `0x004E` | 2 B    | motionSync        | 0 or 1                                                                                         |
| `0x0052` | 2 B    | linearCorrection  | Angle snapping: 0 or 1                                                                         |
| `0x0054` | 2 B    | rippleControl     | 0 or 1                                                                                         |
| `0x0056` | 2 B    | powerSaving       | 0 or 1                                                                                         |
| `0x0058` | 2 B    | sensorSleepTime   | Sleep seconds                                                                                  |
| `0x005A` | 2 B    | customSleepEnable | Sleep timer: 0 or 1                                                                            |
| `0x0060` | 64 B   | keyBindings[16]   | `[class, p1, p2, checksum]` (btns 1-6 at `+0x00`, `+0x04`, `+0x08`, `+0x0C`, `+0x10`, `+0x14`) |
| `0x0100` | 512 B  | shortcuts[16]     | 16 slots x 32 bytes                                                                            |
| `0x0300` | 6144 B | macros[16]        | 16 slots x 384 bytes                                                                           |

## DPI

50..26,000 in 50-step increments. Live switch: write stage index to `0x0004`, send `0x0F` with `[stage & 0x01]`.

```
raw = round(dpi / 50) - 1
dpiEx = ((raw >> 8) << 2) | ((raw >> 8) << 6) if dpi > 12800 else 0
xDPI = raw & 0xFF, yDPI = raw & 0xFF
```

## Key Bindings

Records: `[class, param1, param2, checksum]`. Media codes: Play/Pause `0x00CD`, Mute `0x00E2`, VolUp `0x00E9`, VolDown `0x00EA`, Next `0x00B5`, Prev `0x00B6`, Player `0x0183`, Calc `0x0192`, Web `0x0223`.

- `0x00` Disabled
- `0x01` Mouse button: param1 mask (1=Left, 2=Right, 4=Middle, 8=Back, 16=Forward)
- `0x02` DPI switch: param1 (1=Loop, 2=DPI+, 3=DPI-)
- `0x03` Tilt scroll: param1 (1=Left, 2=Right)
- `0x04` Rapid fire: param1 interval ms (1..255), param2 repeat (0 = held)
- `0x05` Multimedia / Shortcut: param1 media code or shortcut slot index (0..15)
- `0x06` Macro: param1 slot (0..15), param2 loop (0=once, 1..250=times, 254=held)
- `0x07` Polling rate cycle
- `0x09` Profile toggle
- `0x0A` Sniper DPI: param1 raw DPI code
- `0x0B` Scroll wheel: param1 (1=Up, 2=Down)

## Shortcuts (0x0100 + i * 32)

16 slots x 32 bytes. Forward downs, reverse ups (e.g. Ctrl-down, C-down, C-up, Ctrl-up). Erase by writing 32 zero bytes (or `count = 0`).

- `[0]`: Context count (even 2..6, or 0 empty)
- `[1..]`: 3-byte contexts `[flags|type, codeLo, codeHi]` (flags: `0x80` down, `0x40` up; types: `0` mod, `1` key, `4` mouse)
- `[1 + count * 3]`: `(0x55 - sum(count, contexts)) & 0xFF`

## Macros (0x0300 + i * 384)

16 slots x 384 bytes. Erase by writing 32 zero bytes to header (`nameLen = 0`).

- Header (32 B): `[0]` nameLen (1..30, 0 empty), `[1..30]` ASCII name, `[31]` context count (2..70)
- Contexts (5 B from offset 32): `[flags|type, codeLo, codeHi, delayHi, delayLo]` (flags: `0x80` down, `0x40` up; types: `0` mod, `1` key, `4` mouse)
- Checksum at `32 + count * 5`: `(0x55 - sum(count, contexts)) & 0xFF`

## Battery Lookup (mV to %)

Linear interpolation: 3050mV=0%, 3420=5%, 3480=10%, 3540=15%, 3600=20%, 3660=25%, 3720=30%, 3760=35%, 3800=40%, 3840=45%, 3880=50%, 3920=55%, 3940=60%, 3960=65%, 3980=70%, 4000=75%, 4020=80%, 4040=85%, 4060=90%, 4080=95%, 4110=100%.

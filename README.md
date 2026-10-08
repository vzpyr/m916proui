# M916 Pro UI

Control center for the Redragon M916 Pro (1K+4K)

<p align="center">
  <img src="screenshots/screenshot1.png" width="49%">
  <img src="screenshots/screenshot2.png" width="49%">
</p>

## Features

- WebHID-based (Chromium-based browsers on Desktop only)
- Hardware button rebinding to all kinds of actions
- DPI stage management (50-26,000 DPI) with colors and polling rate
- Shortcut and combo management
- Motion sync, ripple control, angle snapping, and surface calibration configuration
- Long-range mode, power saving, and sleep timer configuration
- Ability to switch profiles with JSON presets for quick importing/exporting, and factory reset

## Web

[vzpyr.github.io/m916proui](https://vzpyr.github.io/m916proui)

## Permissions

You need a chromium-based browser on Desktop. Choose your mouse when prompted. On Linux, you might need udev rules so the browser can interact with the device. Run this command and possibly reconnect the device:

```bash
sudo tee /etc/udev/rules.d/99-m916-pro.rules <<'EOF'
SUBSYSTEM=="hidraw", ATTRS{idVendor}=="3554", MODE="0666"
EOF
sudo udevadm control --reload-rules
```

## License

[MIT](LICENSE)

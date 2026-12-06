# axistream

AxiStream is an opinionated Windows and Linux desktop app that gets a Guild Wars 2 player live on YouTube in about three clicks. It's an Electron front end that drives an AxiStream-owned OBS Studio runtime over obs-websocket: it captures a display, hardware-encodes (NVENC on Linux today, with automatic x264 fallback) using GW2-tuned bitrate presets, and streams to YouTube over RTMPS through a YouTube OAuth connection. Differentiation is UX: user-positioned privacy masks drawn on the live preview keep chat/DMs off the stream, audio (desktop + mic) is configured in-app with device pickers, and stream-health chips tell you when the encoder is struggling.

## Status

Shipped: isolated managed OBS runtimes on Windows and Linux, capture provisioning (including Wayland portal flow and Windows monitor selection), YouTube OAuth go-live + title templates, baseline audio with device pickers, privacy masks, a webcam source with corner placement, sizing, and optional mirroring, an encoder picker (vendor + codec) with hardware detection and software fallback — AV1 and HEVC rows are listed but disabled since plain RTMP can't carry them yet, and VAAPI isn't used on Linux because OBS's Simple output mode has no VAAPI mapping — single-instance lock, auto-update, and Linux/Windows packaging. AxiStream never discovers, launches, configures, or stops a user's personal OBS installation.

## Linux requirements

Install [`cage`](https://github.com/cage-kiosk/cage) (`sudo pacman -S cage`, `sudo apt install cage`, `sudo dnf install cage`). AxiStream runs its OBS inside a headless cage compositor so no OBS window appears; without it, OBS runs as a visible window and the app shows a notice.

## Development

```bash
npm install
npm run prepare:obs-runtime -- --platform=linux   # or --platform=windows (add --rebuild to build OBS from source)
npm run dev          # launch the app with the verified owned OBS runtime
npm test             # all workspace test suites
npm run dist         # package the current platform; fails if its runtime is absent
```

Linux runtime preparation downloads the published, hash-pinned `link.axi.AxiStream.OBS` bundle (never the standard OBS Flatpak); `--rebuild` builds it from the pinned recipe instead and needs Flatpak plus `flatpak-builder`. YouTube OAuth needs `AXI_YT_CLIENT_ID`/`AXI_YT_CLIENT_SECRET` in a repo-root `.env` (see `docs/superpowers/plans/2026-06-24-youtube-oauth-golive.md` for the one-time Google Cloud setup).

If an older AxiStream build changed a personal OBS profile, follow [the manual recovery guide](docs/obs-recovery.md). Runtime provenance and redistribution details are in [the OBS redistribution notes](docs/obs-redistribution.md).

Design specs live in `docs/superpowers/specs/`, implementation plans in `docs/superpowers/plans/`.

## Access

AxiStream checks a public access list when it starts and every few hours, by downloading `https://config.axi.link/v1/manifest`. Access to the Axi apps can be revoked for accounts, guilds or Discord servers that violate the terms of use. The list holds only one-way SHA-256 hashes, and the comparison happens on your device: AxiStream compares the Discord server behind your announce webhook against it and never sends it, or anything else about you, anywhere. To find a webhook's server, AxiStream sends an unauthenticated GET request to the webhook URL on discord.com; that is the only other request the check makes. If the list can't be reached, AxiStream keeps working. If you believe your access was revoked by mistake, use the contact link on the block screen, or reach the author through https://github.com/darkharasho.

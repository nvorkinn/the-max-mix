# The kiosk image

What the A/B image is made of, as plain files: the image build reads them, and nothing on the Pi changes them. A
release replaces the whole root file system, so a file removed here is gone from every Pi after its next update. Only
what [persist.list](persist.list) names outlives an update.

Every bundle is built from this folder: `dev` on each merge to `main`, and a release's from its tag.

| File                         | What the build does with it                                                                                                               |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| [packages.txt](packages.txt) | Installs these on Raspberry Pi OS Lite (arm64) with no recommended packages, after adding the archives in `rootfs/`; purges the `-` lines |
| [rootfs/](rootfs)            | Copies it over the root file system as root:root, keeping symlinks and the executable bit (files 0644, programs 0755)                     |
| [boot/](boot)                | The boot partition for either slot (`root=PARTLABEL=root-a`); RAUC's post-install handler points slot B's at `root-b`                     |
| [units.txt](units.txt)       | `systemctl enable`, `systemctl --global enable` or `systemctl mask` for each line                                                         |
| [persist.list](persist.list) | Each line becomes a bind mount from `/data`; the build makes each path, empty, in the image                                               |

After copying, the build also runs `systemd-sysusers` (the accounts, `rootfs/usr/lib/sysusers.d`), `locale-gen`, and
writes `/usr/lib/the-max-mix/release.env`:

```sh
KIOSK_RELEASE_REF=v2.53.0   # the tag, or the channel (dev, branch-<name>)
KIOSK_RELEASE_COMMIT=<the full commit>
KIOSK_RELEASE_OS=<names everything but the app: the base layer's Pi OS and package versions, and image/>
```

It drops in the built artefacts: the web app at `/opt/the-max-mix/app`, `server/src` (without its tests) with its
`node_modules` (installed from [server/package-lock.json](../server/package-lock.json)) at
`/opt/the-max-mix/server`, and `shared/src` beside it at `/opt/the-max-mix/shared`, so the server's imports of it
resolve as they do in the repository, and Linux Voice Assistant at `/opt/linux-voice-assistant` (below). Spotify Soloist is not in the image: its terms do not allow passing it
on, and each build expires after 90 days, so `kiosk-soloist-update.timer` fetches it onto `/data/soloist`, where
`/usr/local/bin/soloist` links (the build makes the link).

Beside the bundle, the build packs the app on its own: `the-max-mix.app.tar.gz` (`app`, `server`, `shared` and that
`release.env`), `the-max-mix.app.json` (its version, `KIOSK_RELEASE_OS`, and the archive's size and SHA-256) and
`the-max-mix.app.json.sig`, the signature of that file by the bundle's key. A release whose `KIOSK_RELEASE_OS` is the
running slot's changed only the app, so a Pi can take the archive alone, onto `/data/the-max-mix/apps`, with no reboot.

Nothing on the Pi names `/opt/the-max-mix` itself, apart from the first boot. `kiosk-app.service` points
`/run/the-max-mix/app` at the app each boot uses (`app-select`): the image's own, or the newer one on `/data` when it
was put over this slot's release. The units and wrappers run kiosk-server's programs through
`/usr/local/lib/the-max-mix/app-node`, which follows that link.

## The admin shell

iTerm2's [`it2copy`](https://iterm2.com/utilities/it2copy) and [`it2dl`](https://iterm2.com/utilities/it2dl) are in
`/usr/local/bin` as iTerm2 publishes them (not linted here): over SSH from iTerm2, `it2copy` puts its input on the
Mac's clipboard and `it2dl` downloads a file or folder to the Mac. To move to a newer copy, download it over the old one.
[`clipboard.sh`](rootfs/etc/profile.d/clipboard.sh) gives every interactive bash login (admin's over SSH) `cpc`, which
copies a command, its prompt and its output with `it2copy` (`some command |& cpc`), and `cpm`, the same as a Markdown
code block.

## Linux Voice Assistant

[Linux Voice Assistant](https://github.com/OHF-Voice/linux-voice-assistant) (Apache-2.0) makes the kiosk a Home
Assistant voice satellite over the ESPHome API (port 6053; Home Assistant finds it over mDNS). The release is pinned in
[voice-assistant/release.env](voice-assistant/release.env) and its Python packages, with their hashes, in
[voice-assistant/requirements.txt](voice-assistant/requirements.txt): `build.sh voice-assistant` fetches that commit and
installs those wheels for the Pi (Python 3.13, arm64), as an artefact beside the app, and the bundle puts it at
`/opt/linux-voice-assistant` with its bytecode compiled. The build stops if Pi OS's Python is not 3.13. To move to a new
release, change both files.

`linux-voice-assistant.service` is a user unit for the kiosk user, so it records and plays through that user's PipeWire
session. Its program (`/usr/local/lib/the-max-mix/voice-assistant`) listens on the first USB microphone PipeWire has,
and waits for one when there is none. It plays into `kiosk_voice`, a sink nothing plays (PipeWire's
`50-kiosk-voice.conf`): kiosk-server records each answer from it and sends it to the kiosk's reply room, one Sonos
speaker, as an audio clip over whatever that room plays, never to the music's other speakers. Without a reply room an
answer is only shown on the screen. Its peripheral WebSocket API is on its own port, 6055, on `127.0.0.1` only, for
the app. Everything it keeps is in `/data/voice-assistant`, so it outlives every update:

| File               | What it holds                                                                                                                                                                                                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings.env`     | `LVA_NAME` (its name in Home Assistant), `LVA_WAKE_WORD` (until Home Assistant chooses one), `LVA_MIC` (a source's `node.name`, for another microphone), `LVA_REPLY_ROOM` (the Sonos room its answers play in) and `LVA_REPLY_VOLUME` (their volume there, 20 to start with) |
| `preferences.json` | What Home Assistant set: the wake words, volume, sensitivities and microphone settings                                                                                                                                                                                       |
| `downloads/`       | Wake words Home Assistant had it download                                                                                                                                                                                                                                    |

The first start writes `settings.env` with the kiosk's own name (`KIOSK_NAME`, else a friend's kiosk's name, else the
host name) and `hey_home_assistant`. A change counts from the next start: `sudo systemctl --user -M kiosk@ restart
linux-voice-assistant`. A factory reset wipes the folder.

## The Pi's own settings

`/data/the-max-mix/kiosk.env` holds what differs from one Pi to the next, as `KEY=value` lines (a systemd
`EnvironmentFile`). Every key may be missing.

| Key                    | Read by                                       | Meaning                                                      |
| ---------------------- | --------------------------------------------- | ------------------------------------------------------------ |
| `KIOSK_NAME`           | kiosk-server.service                          | The name Soloist goes by in Spotify Connect; else host name  |
| `KIOSK_SSH`            | ssh.service (drop-in)                         | `off` keeps sshd from starting                               |
| `KIOSK_TAILSCALE`      | tailscaled.service (drop-in)                  | `off` keeps Tailscale from starting                          |
| `KIOSK_ROTATION`       | kiosk.service, `screen-setup.ts --rotation`   | 0, 90, 180 or 270, for a screen it does not know             |
| `KIOSK_SCALE`          | kiosk.service, `screen-setup.ts --scale`      | Such as 1.5, for a screen it does not know                   |
| `KIOSK_VIDEO_MODE`     | kiosk.service, `screen-setup.ts --video-mode` | Such as 1280x800@60, for a screen with a wrong EDID          |
| `KIOSK_UPDATE_CHANNEL` | kiosk-update                                  | `dev` or `branch-<name>`; else the registry's stable or beta |

A friend's kiosk has a name of its own in place of The Max Mix: flash it in Raspberry Pi Imager with a host name such as
`the-max-mix-101`, and its first boot looks the number up in `FRIEND_NAMES` ([shared/src/brand.ts](../shared/src/brand.ts))
and keeps the name in `/data/the-max-mix/kiosk-name`. The logo, the setup screens, Spotify Connect, Bluetooth, the
setup hotspot and Sonos all go by it. Updates and resets keep it; a new flash looks it up
again. To add a friend, add their number and name to `FRIEND_NAMES`.

A Pi's own lines for the boot firmware go in `/data/the-max-mix/config.txt`, such as the `dtoverlay` of a screen the
firmware does not find by itself:

```ini
# Waveshare RPI-HMI-101D on DSI0
dtoverlay=vc4-kms-dsi-waveshare-panel,10_1_inch,dsi0
```

A screen listed in [screens.json](screens.json) needs none of this by hand. Each entry is a screen, the Pis it goes
with (`pis`, Imager's device tags) and, for a screen the firmware does not find, its `config` lines and the name of a
flash `image` of its own. The Flash image workflow builds that image beside the plain one
(`the-max-mix-<image>.img.zst`): the same card with the lines already in slot A's `config.txt`, and in
`the-max-mix-config.txt` on the first partition, which the first boot moves to `/data/the-max-mix/config.txt`. Imager's
list then has a device for each Pi and screen ("Raspberry Pi 5 with Waveshare RPI-HMI-101D"), and choosing it leads to
that image, so a card flashed again still gets its screen's lines. Add a screen there once it has been tried on a Pi.

Every slot's `config.txt` comes from the image, so the updater writes these lines into the end of it, under `[all]`:
into each new slot as it is installed (RAUC's post-install handler), and into the slot the Pi runs from with
`sudo kiosk-update boot-config` after the file changed, which counts from the next boot. Without them such a Pi
shows nothing after an update, the app sends no heartbeat, and `kiosk-health` goes back to the old slot.

## From Ansible

Where each part of the Ansible role that set up the first Pis went:

- Values from `defaults/main.yml` are written into the files (the kiosk and admin accounts, ports, timer intervals,
  the journal cap, the AirPlay latency), except the ones above, which each Pi reads from `kiosk.env`.
- The accounts are `sysusers.d` with fixed IDs (admin 1000, kiosk 1001), as their homes on `/data` outlive images.
- `/etc/hosts` no longer gets the host name: `libnss-myhostname` resolves it, so the file is the same on every Pi.
- The kernel command line and `config.txt` are whole files in `boot/` instead of edits to Pi OS's. `video=` is written
  at kiosk start by `screen-setup.ts`.
- SSH host keys live on `/data` (`/etc/ssh/host-keys`); `kiosk-ssh-host-keys` makes missing ones before sshd starts.
- The cursor links, the tty1 mask and the kiosk-server link are symlinks in `rootfs/` or lines in `units.txt`.

Left out, because the image replaces them:

- `kiosk-pull`, the release tarball, the restart marker, the package and part stamps, `install-files.ts`, `task_progress.py`: updates are
  `kiosk-update` and RAUC.
- `kiosk-app-switch` and the app's `releases/`, `next` and `current`: the app is part of the image, and the reboot into
  the new slot is the switch.
- unattended-upgrades and its settings: security fixes ship as image releases.

The read-only root: `/tmp`, `/var/tmp` and `/var/cache` are in memory, and `/var/lib` is an overlay whose changes stay
in memory (logind, the backlight level, udisks2), with `persist.list`'s binds from `/data` on top. Swap is zram only
(`/etc/rpi/swap.conf.d`), and the radios' rfkill state is not restored, so Wi-Fi is never left blocked.
`timedatectl set-timezone` cannot replace `/etc/localtime` on it, so `/etc/localtime` and `/etc/timezone` link into
`/etc/the-max-mix/zone` (bound from `/data`, Europe/London at first), where kiosk-server sets the zone countdown-server
gives the kiosk's config (`server/src/timezone.ts`) and restarts the session.

Proven on a Pi 5 with the Touch Display 2 (the spike, 2026-11-24): booting from either slot on the read-only root with
Wi-Fi, SSH, Cage, Chromium and kiosk-server up; adaptive installs that download under a tenth of the bundle; a healthy
trial slot kept, and a failed one marked bad with the Pi back on its old slot. After a fallback, the firmware's
[tryboot] section points at the good slot again, so a plain `reboot '0 tryboot'` does not retry the bad one: only a
new install, or `rauc status mark-active other`, makes it the slot to try.

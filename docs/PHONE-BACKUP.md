# Phone backup

[← README](../README.md) · [Install OpenWrt](INSTALL-OPENWRT.md) · [Setup guide](SETUP-GUIDE.md) · [Windows](WINDOWS.md) · [NFS](NFS.md) · **Phone backup** · [Maintenance](MAINTENANCE.md)

Phone backup copies the photos and videos from your phones to the NAS by itself, whenever the
phone is online: at home, and away from home too if you want. It uses
[Syncthing](https://syncthing.net), a free, open-source sync program, with its app on the
phone. It is an **optional plugin**: `setup.sh` never installs it. Once installed, the
dashboard gets its own **Phone backup** page.

The backup is **one way**: photos you delete on the phone (to free space) **stay on the NAS**,
and nothing on the NAS is ever sent back to the phone.

---

## Tutorial: back up your phone

About 10 minutes. You need:

- the NAS set up with this project (`setup.sh` steps done), and your computer with this repo;
- internet on the NAS for the install (it downloads Syncthing from OpenWrt);
- the phone on the same Wi-Fi as the NAS for the first pairing.

### Step 1. Install phone backup on the NAS

From your computer, in the repo folder (Windows: `.\plugins.cmd` instead of `./plugins.sh`):

```sh
./plugins.sh syncthing install
```

It installs Syncthing (about 13 MB of the NAS's flash; the install stops first if there isn't
enough room) and switches it on. Reload the dashboard: **Phone backup** appears in the menu.

### Step 2. Install the app on the phone

| Phone | App | Notes |
|---|---|---|
| Android | **Syncthing-Fork** (free, Google Play or F-Droid) | Backs up in the background by itself. |
| iPhone | **Möbius Sync** (paid) | iOS lets apps run in the background only now and then, so open the app once in a while to back up. |

Open the app once and allow what it asks for (access to photos and files), so it can read the
camera folder.

### Step 3. Pair the phone with the NAS

1. On the dashboard's **Phone backup** page, choose **Add phone**. It shows a QR code.
2. In the app, add a device and **scan the QR code** (or type the NAS's device ID shown
   below it). Save it.

<img src="images/phone-backup-add.png" alt="Add a phone: QR code with the NAS's device ID" width="420">

3. Within a minute the phone shows up on the page under **Waiting for you**. Check that its ID
   starts with the same letters as the phone's own ID in the app, give it a name (e.g.
   "Anna's phone"), and choose **Accept**.

Only phones you accept here can connect. **Decline** ignores a request for good.

### Step 4. Choose what to back up

1. In the app, share the phone's camera (or photos) folder with the NAS: in that folder's
   settings, tick the NAS as a device to share it with.
2. Within a minute the folder shows up under **Waiting for you**:

<img src="images/phone-backup-waiting.png" alt="Waiting for you: the phone shares a folder" width="860">

3. Choose **Back up…**, check where it goes, and choose **Back up**.

<img src="images/phone-backup-save.png" alt="Back up a folder: where on the NAS it goes" width="420">

By default it goes to `Phone Backup/<phone>/<folder>` on the NAS. Any folder in `/mnt/data`
works, except Time Machine folders. **Skip** doesn't back up that folder and doesn't ask
again. Repeat this step for other folders (screenshots, WhatsApp images, …).

### Step 5. See the photos on your computers

The photos are on the NAS now, but no share shows them yet. On the **Shares** page, add a share
for the folder `Phone Backup` and choose who may open it (read-only is a good choice: the backup
is the NAS's copy). Then open it like any other share, e.g. `smb://nas.local/Phone%20Backup` on a
Mac or `\\nas\Phone Backup` on Windows.

### Step 6. Check that it works

Take a photo with the phone. With the app running, it shows up on the NAS within a minute or
two: the backup folder's card on the **Phone backup** page shows it as **Last photo**, and
the state as **Up to date**.

<img src="images/phone-backup-page.png" alt="The Phone backup page: Syncthing status, phones and backup folders" width="860">

**Done.** From now on the phone backs up by itself whenever it is online.

## Day to day

- Each backup folder's card shows how many photos and videos it holds, the last one that
  arrived, whether it is up to date or still receiving, and whether a share shows it.
- **Free space on the phone** whenever you like: photos you delete on the phone stay on the NAS.
  Make sure the card says **Up to date** first, so the newest ones have arrived.
- **Stop backup** stops new photos from arriving in that folder; the photos already on the NAS
  stay. **Remove** (bin icon) on a phone unpairs it and stops its backup folders; its photos stay
  too.
- **A new phone**: pair it with **Add phone** like the first one. Its backup gets its own folder
  under `Phone Backup`.

## At home, or from anywhere

By default phones also back up **away from home**: they find the NAS through Syncthing's free
discovery servers, and connect directly when they can, or through a free relay server
otherwise. Everything is **end-to-end encrypted** (relays only pass on data they can't read),
and only phones you accepted can connect. If your router allows it (UPnP), Syncthing asks it to
forward its port, so phones can connect directly.

**Only at home** (button in the Syncthing bar) switches that off: phones then reach the NAS only
on the home network, and photos taken away are copied once the phone is back.

> [!TIP]
> Backups over a relay are slower. If the phone page says *Connected through a relay* away from
> home, forward port **22000** (TCP and UDP) on your router to the NAS: phones then connect
> directly from anywhere.

## Switch phone backup off

The **Syncthing** bar has **Switch off**: phones can't back up, also not after a restart, but
your phones and backup folders are kept for when you switch it on again.
**Overview → Services → Phone backup** shows the state and opens this page.

## Command line

The dashboard is the easy way, because pairing needs the QR code. Everything else also works
from your computer:

```sh
./plugins.sh syncthing status                          # NAS device ID, phones, backup folders, requests
./plugins.sh syncthing accept <device-id> "Pixel 8"      # pair a phone that asked to connect
./plugins.sh syncthing save <device-id> <folder-id>    # back up a folder a phone offers
./plugins.sh syncthing internet off                    # only at home (on: from anywhere)
./plugins.sh syncthing uninstall                       # remove Syncthing (the photos stay)
```

## Good to know

- **Disks can still sleep.** Syncthing never looks through the backup folders on a timer (it
  doesn't have to: the folders only receive), and tidies its database once a week instead of
  every 8 hours. The disks spin up when a phone sends new photos.
- **Idle power-off**: new photos count as use, like files copied over SMB. A connected phone
  with nothing new doesn't keep the NAS on. A NAS that powered itself off can't receive
  backups until it is woken up.
- **Where things live**: Syncthing's keys and settings in `/etc/syncthing` (on the flash, so
  phones stay paired even with new disks), its database in `/mnt/data/.syncthing`. It runs as
  its own user `syncthing` at low priority, so file sharing stays fast while photos come in.
  It starts only when the data volume is mounted.
- **The photos belong to the `syncthing` user** on the NAS and are readable by everyone, so SMB
  shares show them. To sort photos, copy them to another folder and leave the backup folders
  as Syncthing fills them.
- **OpenWrt upgrades** (Attended Sysupgrade) keep Syncthing, your phones and folders.
- **Syncthing's own web interface** is only reachable on the NAS itself. You don't need it, but
  if you do, from your computer: `ssh -L 8384:127.0.0.1:8384 root@nas.local`, then open
  `http://localhost:8384`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| The phone never shows up under "Waiting for you" | Check the device ID in the app (scan the QR code again). At home, phone and NAS must be on the same network. Away from home, **Only at home** must be off. |
| "Waiting for the disks" | The data volume isn't mounted, so Syncthing can't start: check the disks on the Overview page. |
| A backup folder shows a problem | Usually the disk is full, or the folder was renamed or deleted on the NAS. Log: `logread \| grep -i syncthing` and `/var/log/syncthing/syncthing.log` |
| Slow backups away from home | The phone goes through a relay: see the tip above (port 22000). |
| No Phone backup page in the menu | It isn't installed (`./plugins.sh syncthing install`), or the browser shows old pages: reload. |

> [!NOTE]
> Phone backup is new. It was tested on OpenWrt 25.12.6 in a virtual machine, with a second
> Syncthing standing in for the phone, and on the dashboard; it hasn't been run on an EX2 Ultra
> or with the phone apps yet. If something doesn't work, `./plugins.sh syncthing uninstall`
> removes it (your photos stay), and an
> [issue](https://github.com/Argentron-Technologies/ex2-ultra-reborn/issues) helps us fix it.

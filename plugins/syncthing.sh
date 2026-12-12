# plugins/syncthing.sh: loaded by plugins.sh, never run on its own.
# about: phone photo backup with Syncthing (Android and iPhone), at home or away
#
# Syncthing copies the photos and videos from your phones to the NAS, by itself, whenever
# the phone is online: at home, and also away from home (through Syncthing's free
# discovery and relay servers, end-to-end encrypted). Switch that off to back up only at home.
#
# Phone apps: on Android "Syncthing-Fork" (free, F-Droid or Google Play); on iPhone
# "Möbius Sync" (paid; iOS lets it run in the background only now and then).
#
# Backups are one way: photos deleted on the phone (to free space) stay on the NAS, and
# nothing on the NAS is ever sent back to the phone.
#
# Commands:
#   install                           install Syncthing (about 13 MB of flash) and start it
#   status                            this NAS's ID, the phones and their backup folders
#   accept <device-id> [name]         pair a phone that asked to connect (see status)
#   save <device-id> <folder-id> [dir]
#                                     back up a folder the phone offers, into /mnt/data/<dir>
#                                     (default "Phone Backup/<phone>/<folder>")
#   internet on|off                   reachable away from home (on, the default) or only at home
#   uninstall                         remove Syncthing; the backed-up photos stay
#
# The dashboard has a "Phone backup" page that does all of this: it shows a QR code to scan
# with the phone app, and asks when a phone wants to connect or offers a folder.

ST_HELPER=/usr/sbin/nas-syncthing

st_need() {
	on "[ -x $ST_HELPER ] && [ \"\$($ST_HELPER state)\" != missing ]" || \
		die "Syncthing isn't installed: run $PRUN syncthing install first"
}

st_device_ok() { printf '%s\n' "$1" | grep -qxE '[A-Z2-7]{7}(-[A-Z2-7]{7}){7}'; }
st_folder_id_ok() { printf '%s\n' "$1" | grep -qxE '[A-Za-z0-9][A-Za-z0-9._-]{0,63}'; }
# folder names as on the dashboard, up to 3 levels
st_dir_ok() {
	case "$1" in *..*|/*|*/|*//*|*"
"*) return 1 ;; esac
	printf '%s\n' "$1" | grep -qxE '[A-Za-z0-9][A-Za-z0-9_. -]{0,63}(/[A-Za-z0-9][A-Za-z0-9_. -]{0,63}){0,2}'
}
# names: no quote characters (they're passed to the NAS in single quotes)
st_arg_ok() { case "$1" in *"'"*|*'"'*|*'\'*|*'$'*|*'`'*) return 1 ;; esac; }

st_install() {
	# the program is 32 MB; UBIFS compresses it to about 13 MB, but df counts it uncompressed
	free=$(on 'df -k /overlay 2>/dev/null | awk "NR == 2 { print \$4 }"' || true)
	[ -n "$free" ] || free=$(on 'df -k / | awk "NR == 2 { print \$4 }"')
	[ "$free" -ge 35000 ] 2>/dev/null || \
		die "only $((free / 1024)) MB free on the NAS's flash (df -h /overlay); Syncthing needs about 35 MB there"
	say "copying nas-syncthing (keeps phones and folders for this script and the dashboard)"
	(cd "$HERE/nas-system/root" && tar -X "$EXCL" -cf - usr/sbin/nas-syncthing etc/init.d/nas-syncthing) | on 'tar -x -o -f - -C / &&
		chown root:root /usr/sbin/nas-syncthing /etc/init.d/nas-syncthing &&
		chmod 755 /usr/sbin/nas-syncthing /etc/init.d/nas-syncthing'
	say "installing Syncthing (needs internet; about 13 MB)"
	on 'apk update && apk add syncthing luci-lib-uqr'
	say "starting it"
	on 'set -e
		# the package'"'"'s own service stays off: /etc/init.d/nas-syncthing runs Syncthing instead
		uci set syncthing.syncthing.enabled=0; uci commit syncthing
		/etc/init.d/syncthing disable 2>/dev/null || true
		# keep the service across OpenWrt upgrades (the package keeps /etc/syncthing itself)
		for f in /usr/sbin/nas-syncthing /etc/init.d/nas-syncthing /etc/rc.d/S95nas-syncthing /etc/rc.d/K10nas-syncthing; do
			grep -qxF $f /etc/sysupgrade.conf || echo $f >> /etc/sysupgrade.conf
		done
		/usr/sbin/nas-syncthing enable
		# the dashboard shows the Phone backup page now: new menu, and browsers load the new files
		rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache
		touch /lib/apk/db/installed'
	echo "done. Open the dashboard's Phone backup page (reload it first) and scan its QR code"
	echo "with the Syncthing app on your phone."
}

st_status() {
	on "[ -x $ST_HELPER ] && $ST_HELPER status || echo 'Syncthing: not installed'"
}

st_accept() {
	st_device_ok "$1" || die "use: $PRUN syncthing accept <device-id> [name] (the ID is in: $PRUN syncthing status)"
	st_arg_ok "$2" || die "names can't contain quotes, \\, \$ or \`"
	st_need
	on "$ST_HELPER accept '$1' '$2'"
	echo "paired. Now share a folder with the NAS in the phone app, then: $PRUN syncthing status"
}

st_save() {
	dev=$1; fid=$2; dir=$3
	st_device_ok "$dev" && st_folder_id_ok "$fid" || \
		die "use: $PRUN syncthing save <device-id> <folder-id> [dir] (both IDs are in: $PRUN syncthing status)"
	st_need
	if [ -z "$dir" ]; then
		dir=$(on "$ST_HELPER suggest '$dev' '$fid'")
	fi
	st_dir_ok "$dir" || die "'$dir' isn't a folder name the NAS uses (letters, digits, spaces and . _ -, up to 3 levels)"
	echo "The phone's folder $fid will be backed up to /mnt/data/$dir."
	ask "Back it up?" || { echo cancelled; exit 1; }
	on "$ST_HELPER save '$dev' '$fid' '$dir'"
	echo "done. Photos start arriving as soon as the phone is online."
}

st_internet() {
	case "$1" in on|off) ;; *) die "use: $PRUN syncthing internet on|off" ;; esac
	st_need
	on "$ST_HELPER internet $1"
	if [ "$1" = on ]; then echo "phones can now back up from anywhere."
	else echo "phones now back up only on the home network."; fi
}

st_uninstall() {
	st_need
	ask "Remove Syncthing? Phones are unpaired; the backed-up photos stay in their folders." || { echo cancelled; exit 1; }
	on 'set -e
		/usr/sbin/nas-syncthing disable || true
		apk del syncthing
		# its keys, settings and database (not the photos)
		rm -rf /etc/syncthing /mnt/data/.syncthing /var/log/syncthing
		for f in /etc/rc.d/S95nas-syncthing /etc/rc.d/K10nas-syncthing; do
			grep -vxF $f /etc/sysupgrade.conf > /tmp/sysupgrade.conf.$$ || true
			cat /tmp/sysupgrade.conf.$$ > /etc/sysupgrade.conf; rm -f /tmp/sysupgrade.conf.$$
		done
		# browsers reload the dashboard, which hides the Phone backup page again
		rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache
		touch /lib/apk/db/installed'
	echo "removed. The backed-up photos are still in /mnt/data (e.g. Phone Backup)."
}

plugin_main() {
	cmd=$1; [ $# -gt 0 ] && shift
	case "$cmd" in
		install)   st_install ;;
		status)    st_status ;;
		accept)    st_accept "$@" ;;
		save)      st_save "$@" ;;
		internet)  st_internet "$@" ;;
		uninstall) st_uninstall ;;
		*)         plugin_help syncthing; exit 1 ;;
	esac
}

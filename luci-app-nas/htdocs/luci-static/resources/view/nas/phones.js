'use strict';
'require view';
'require ui';
'require poll';
'require nas.common as nas';

/* Phone backup page (optional plugin: ./plugins.sh syncthing install). Syncthing copies the
 * photos from the phones to the NAS. A phone pairs by scanning this NAS's QR code in its
 * Syncthing app; the NAS then asks here before it accepts the phone and each folder the phone
 * offers. Everything goes through /usr/sbin/nas-syncthing, which the command line uses too.
 * Backup folders are one way: photos deleted on the phone stay on the NAS. */

const NEW_FOLDER = '\u0000new';

/* a phone or folder name as a folder name on the NAS (the same rule as nas-syncthing suggest) */
function clean(s, fallback) {
	s = String(s || '').replace(/[^A-Za-z0-9_. -]+/g, ' ').replace(/  +/g, ' ').replace(/^[ ._-]+/, '').trim().slice(0, 40).trim();
	return /^[A-Za-z0-9][A-Za-z0-9_. -]*$/.test(s) && s.indexOf('..') < 0 ? s : fallback;
}

function ago(iso) {
	const t = Date.parse(iso || '');
	if (!t || t < 86400000) return null;   /* Syncthing's "never" is the year 1970 */
	const s = Math.max(0, (Date.now() - t) / 1000);
	if (s < 90) return _('just now');
	if (s < 5400) return _('%d min ago').format(Math.round(s / 60));
	if (s < 129600) return _('%d h ago').format(Math.round(s / 3600));
	return _('%d days ago').format(Math.round(s / 86400));
}

return view.extend({
	load() {
		nas.css();
		return nas.callStInfo();
	},

	render(d) {
		this.data = d;
		this.seen = JSON.stringify(d);
		/* new phones and folders show up by themselves: they arrive while you use the phone app */
		poll.add(L.bind(function() { return this.refresh(); }, this), 5);
		return E('div', { class: 'nas' }, [
			E('div', { class: 'nas-head' }, [
				E('div', {}, [ E('h2', {}, _('Phone backup')),
					E('p', {}, _('Photos and videos from your phones, copied to the NAS by Syncthing')) ]),
				E('div', { class: 'nas-actions', id: 'nas-st-actions' }, this.renderActions(d))
			]),
			E('div', { id: 'nas-st' }, this.renderBody(d))
		]);
	},

	refresh(force) {
		return nas.callStInfo().then((d) => {
			const s = JSON.stringify(d);
			if (!force && s == this.seen) return;
			this.data = d; this.seen = s;
			const box = document.getElementById('nas-st'), act = document.getElementById('nas-st-actions');
			if (box) box.replaceChildren(...this.renderBody(d));
			if (act) act.replaceChildren(...this.renderActions(d));
		});
	},

	renderActions(d) {
		return d && d.state == 'running'
			? [ nas.button(_('Add phone'), 'plus', () => this.addPhoneDialog(), 'primary') ] : [];
	},

	phoneName(id) {
		const p = (this.data.phones || []).find((x) => x.id == id);
		return p ? p.name : id.slice(0, 7);
	},

	/* ------------------------------------------------------------------ Syncthing on/off */

	renderServer(d) {
		const on = d.state != 'off';
		const kind = d.state == 'running' ? 'ok' : d.state == 'off' ? 'off' : 'bad';
		const text = { running: _('Running'), off: _('Off'), nodata: _('Waiting for the disks') }[d.state] || _('Stopped');
		const detail = d.state == 'off' ? _('Phones can\'t back up. Your phones and backup folders are kept.')
			: d.state == 'nodata' ? _('The data volume isn\'t mounted, so Syncthing can\'t start (its database lives there). Check the disks on the Overview page.')
			: d.state != 'running' ? _('Switched on, but not running. Switch it off and on again; if it stays stopped, check the log: logread | grep -i syncthing')
			: d.internet ? _('Phones back up at home and away from home.') : _('Phones back up only when they are on the home network.');
		return E('section', { class: 'nas-card', style: 'padding:14px 20px;margin-bottom:16px' }, [
			E('div', { style: 'display:flex;align-items:center;gap:16px;flex-wrap:wrap' }, [
				E('div', { style: 'display:flex;align-items:center;gap:12px;flex-shrink:0' }, [
					E('h3', { style: 'margin:0' }, _('Syncthing')),
					E('span', { class: 'nas-state ' + kind }, [ E('span', { class: 'nas-led ' + kind }), text ])
				]),
				E('div', { class: 'nas-muted nas-small', style: 'flex:1;min-width:200px' }, detail),
				d.state == 'running' ? nas.button(d.internet ? _('Only at home') : _('Also away from home'), 'globe', () => this.internetDialog(!d.internet)) : '',
				nas.button(on ? _('Switch off') : _('Switch on'), 'power', () => nas.callStSet(!on, undefined).then((res) => {
					if (res && res.error) { nas.notify(res.error, 'danger'); return; }
					nas.notify(on ? _('Phone backup is off. Your phones and backup folders are kept.') : _('Phone backup is on.'));
					return this.refresh(true);
				}), on ? 'danger' : 'primary')
			])
		]);
	},

	internetDialog(on) {
		nas.confirm(on ? _('Back up away from home too?') : _('Back up only at home?'),
			on ? _('Phones then reach the NAS from anywhere, through Syncthing\'s free discovery and relay servers on the internet. Everything stays end-to-end encrypted, and only phones you accepted here can connect.')
				: _('Phones then reach the NAS only while they are on the home network. Photos taken away from home are copied once the phone is back.'),
			on ? _('Also away from home') : _('Only at home'),
			() => nas.callStSet(undefined, on).then((res) => {
				if (!res || !res.error) { nas.notify(on ? _('Phones can now back up from anywhere.') : _('Phones now back up only at home.')); this.refresh(true); }
				return res;
			}));
	},

	/* ------------------------------------------------------------------ waiting for you */

	renderRequests(d) {
		const rows = [];
		(d.pending || []).forEach((p) => rows.push(E('div', { class: 'nas-list-row' }, [
			E('div', { class: 'nas-row', style: 'gap:10px;min-width:0' }, [
				nas.avatar(p.name || '?', true),
				E('div', { style: 'min-width:0' }, [
					E('div', { class: 'nas-ellipsis' }, [ E('b', {}, p.name || _('A device')), ' ', _('wants to connect') ]),
					E('div', { class: 'nas-muted nas-small nas-ellipsis' }, _('ID %s… · from %s').format(p.id.slice(0, 7), p.address || '?'))
				])
			]),
			E('div', { style: 'display:flex;gap:6px' }, [
				nas.button(_('Accept'), '', () => this.acceptDialog(p), 'primary'),
				nas.button(_('Decline'), '', () => this.declineDialog(p))
			])
		])));
		(d.offers || []).filter((f) => (d.phones || []).some((p) => p.id == f.device)).forEach((f) => rows.push(E('div', { class: 'nas-list-row' }, [
			E('div', { class: 'nas-row', style: 'gap:10px;min-width:0' }, [
				nas.tile('image', 'green'),
				E('div', { style: 'min-width:0' }, [
					E('div', { class: 'nas-ellipsis' }, [ E('b', {}, this.phoneName(f.device)), ' ', _('shares the folder'), ' ', E('b', {}, f.label) ]),
					E('div', { class: 'nas-muted nas-small' }, _('Back it up to the NAS?'))
				])
			]),
			E('div', { style: 'display:flex;gap:6px' }, [
				nas.button(_('Back up…'), '', () => this.saveDialog(f), 'primary'),
				nas.button(_('Skip'), '', () => this.skipDialog(f))
			])
		])));
		if (!rows.length) return '';
		return E('section', { class: 'nas-card', style: 'margin-bottom:16px;border-color:var(--nas-accent)' }, [
			E('div', { class: 'nas-card-head' }, [ E('h3', {}, _('Waiting for you')) ]),
			E('div', {}, rows)
		]);
	},

	acceptDialog(p) {
		const name = E('input', { type: 'text', value: (p.name || '').slice(0, 40), placeholder: _('e.g. Anna\'s phone'), maxlength: 40 });
		const err = E('div', { class: 'nas-error' });
		ui.showModal(_('Accept this phone?'), [
			E('div', { class: 'nas form nas-form' }, [
				E('p', {}, _('Only accept a device you just added in your Syncthing app. Its ID starts with %s.').format(p.id.slice(0, 7))),
				nas.field(_('Name'), name, _('How the phone shows here, and the name of its folder under Phone Backup.')),
				err
			]),
			E('div', { class: 'right' }, [
				E('button', { class: 'btn cbi-button', click: ui.hideModal }, _('Cancel')), ' ',
				E('button', { class: 'btn cbi-button cbi-button-positive', click: ui.createHandlerFn(this, () => {
					const n = name.value.trim();
					if (!n) { err.textContent = _('Please give the phone a name.'); return; }
					return nas.callStDevice('accept', p.id, n).then((res) => {
						if (res && res.error) { err.textContent = res.error; return; }
						ui.hideModal();
						nas.notify(_('"%s" is paired. Now share its camera folder with this NAS in the Syncthing app.').format(n));
						return this.refresh(true);
					});
				}) }, _('Accept'))
			])
		]);
		name.focus();
	},

	declineDialog(p) {
		nas.confirm(_('Decline "%s"?').format(p.name || p.id.slice(0, 7)),
			_('It can\'t connect, and it isn\'t shown here again. To pair it later after all, add the phone with "Add phone".'),
			_('Decline'),
			() => nas.callStDevice('decline', p.id, undefined).then((res) => { if (!res || !res.error) this.refresh(true); return res; }), true);
	},

	saveDialog(f) {
		const d = this.data;
		const phone = this.phoneName(f.device);
		const usable = (d.folders_nas || []).filter((x) => !x.timemachine);
		const hasBase = usable.some((x) => x.name == 'Phone Backup');
		const folderSel = E('select', {}, [
			...(d.folders_nas || []).map((x) => E('option', { value: x.name, disabled: x.timemachine ? '' : null },
				x.name + (x.timemachine ? ' · ' + _('Time Machine, not possible') : x.smb.length ? ' · ' + _('SMB share: %s').format(x.smb.join(', ')) : ''))),
			E('option', { value: NEW_FOLDER }, _('➕ New folder…'))
		]);
		folderSel.value = hasBase ? 'Phone Backup' : NEW_FOLDER;
		const newFolder = E('input', { type: 'text', value: hasBase ? '' : 'Phone Backup', placeholder: _('Name of the new folder'), style: 'margin-top:8px' });
		const sub = E('input', { type: 'text', value: clean(phone, 'Phone') + '/' + clean(f.label, 'Photos') });
		const path = E('code', { style: 'font-family:var(--nas-mono);word-break:break-all' });
		const err = E('div', { class: 'nas-error' });
		const dir = () => [ folderSel.value === NEW_FOLDER ? newFolder.value.trim() : folderSel.value ]
			.concat(sub.value.split('/').map((x) => x.trim())).filter((x) => x).join('/');
		const sync = () => {
			newFolder.style.display = folderSel.value === NEW_FOLDER ? '' : 'none';
			path.textContent = d.base + '/' + dir();
		};
		[ folderSel, newFolder, sub ].forEach((el) => el.addEventListener('input', sync));
		folderSel.addEventListener('change', sync);
		sync();

		ui.showModal(_('Back up "%s" from %s').format(f.label, phone), [
			E('div', { class: 'nas form nas-form' }, [
				nas.field(_('Folder on the NAS'), E('div', {}, [ folderSel, newFolder ]),
					_('Make it an SMB share on the Shares page to see the photos on your computers.')),
				nas.field(_('Subfolder'), sub, _('Up to two levels, e.g. phone name / folder name.')),
				E('div', { class: 'nas-hint' }, [ _('Photos go to:'), ' ', path ]),
				E('div', { class: 'nas-hint' }, _('One way: photos you delete on the phone stay on the NAS, and nothing on the NAS is sent to the phone.')),
				err
			]),
			E('div', { class: 'right' }, [
				E('button', { class: 'btn cbi-button', click: ui.hideModal }, _('Cancel')), ' ',
				E('button', { class: 'btn cbi-button cbi-button-positive', click: ui.createHandlerFn(this, () => {
					const target = dir();
					if (target.split('/').length > 3) { err.textContent = _('Please use at most two subfolder levels.'); return; }
					return nas.callStFolder('save', f.device, f.folder, target).then((res) => {
						if (res && res.error) { err.textContent = res.error; return; }
						ui.hideModal();
						nas.notify(_('"%s" is backed up to %s. Photos start arriving in a moment.').format(f.label, d.base + '/' + target));
						return this.refresh(true);
					});
				}) }, _('Back up'))
			])
		]);
	},

	skipDialog(f) {
		nas.confirm(_('Skip "%s"?').format(f.label),
			_('This folder of %s isn\'t backed up, and you aren\'t asked again.').format(this.phoneName(f.device)),
			_('Skip'),
			() => nas.callStFolder('skip', f.device, f.folder, undefined).then((res) => { if (!res || !res.error) this.refresh(true); return res; }));
	},

	/* ------------------------------------------------------------------ add a phone */

	addPhoneDialog() {
		const d = this.data;
		const qr = E('div', { style: 'width:220px;height:220px;margin:4px auto 10px;background:#fff;border-radius:12px;padding:10px;display:flex;align-items:center;justify-content:center' });
		L.require('uqr').then((uqr) => {
			qr.innerHTML = uqr.renderSVG(d.id, { pixelSize: 5, whiteColor: 'white', blackColor: 'black', ecc: 'M', border: 1 });
			const svg = qr.querySelector('svg');
			if (svg) { svg.style.width = '100%'; svg.style.height = '100%'; }
		}).catch(() => { qr.style.display = 'none'; });
		const step = (n, body) => E('div', { style: 'display:flex;gap:10px;margin:10px 0' }, [
			E('span', { class: 'nas-avatar sm', style: 'background:var(--nas-accent);color:var(--nas-on-accent);flex-shrink:0' }, String(n)),
			E('div', {}, body)
		]);
		ui.showModal(_('Add a phone'), [
			E('div', { class: 'nas' }, [
				step(1, [ _('Install the Syncthing app:'), ' ', E('b', {}, 'Syncthing-Fork'), ' ', _('on Android (free), or'), ' ',
					E('b', {}, 'Möbius Sync'), ' ', _('on iPhone.') ]),
				step(2, [ _('In the app, add a device and scan this code:') ]),
				qr,
				E('div', { class: 'nas-muted nas-small', style: 'text-align:center;margin-bottom:6px' }, _('or type this NAS\'s device ID:')),
				E('code', { style: 'display:block;text-align:center;font-family:var(--nas-mono);user-select:all;word-break:break-all;margin-bottom:8px' }, d.id),
				step(3, [ _('The phone then shows up on this page under "Waiting for you": accept it.') ]),
				step(4, [ _('In the app, share the camera folder with "%s", and accept it here too.').format(d.name || 'NAS') ])
			]),
			E('div', { class: 'right' }, [ E('button', { class: 'btn cbi-button cbi-button-positive', click: ui.hideModal }, _('Done')) ])
		]);
	},

	/* ------------------------------------------------------------------ phones */

	renderPhones(d) {
		const list = d.phones || [];
		const count = (id) => (d.folders || []).filter((f) => f.device == id).length;
		return E('section', { class: 'nas-card', style: 'margin-bottom:16px' }, [
			E('div', { class: 'nas-card-head' }, [ E('h3', {}, _('Phones')) ]),
			list.length ? E('div', {}, list.map((p) => {
				const seen = ago(p.lastSeen);
				const where = p.connected ? (p.relay ? _('Connected through a relay') : _('Connected'))
					: seen ? _('Last seen %s').format(seen) : _('Not connected yet');
				const n = count(p.id);
				return E('div', { class: 'nas-list-row' }, [
					E('div', { class: 'nas-row', style: 'gap:10px;min-width:0' }, [
						nas.avatar(p.name, true),
						E('div', { style: 'min-width:0' }, [
							E('div', { class: 'nas-ellipsis' }, p.name),
							E('div', { class: 'nas-muted nas-small' }, [
								E('span', { class: 'nas-led ' + (p.connected ? 'ok' : 'off'), style: 'margin-right:6px' }), where, ' · ',
								n == 1 ? _('1 backup folder') : _('%d backup folders').format(n)
							])
						])
					]),
					E('button', { class: 'nas-chip nas-chip-btn', title: _('Remove'), click: () => this.removePhone(p, n) }, nas.icon('trash', 'nas-ico'))
				]);
			})) : E('p', { class: 'nas-muted nas-small', style: 'margin:4px 0' },
				_('No phones yet. Click "Add phone" and scan the code with the Syncthing app.'))
		]);
	},

	removePhone(p, n) {
		nas.confirm(_('Remove "%s"?').format(p.name),
			(n ? _('Its %d backup folders stop receiving photos. The photos already on the NAS stay.').format(n) + ' ' : '') +
				_('To back it up again later, pair it again with "Add phone".'),
			_('Remove'),
			() => nas.callStDevice('remove', p.id, undefined).then((res) => {
				if (!res || !res.error) { nas.notify(_('"%s" removed.').format(p.name)); this.refresh(true); }
				return res;
			}), true);
	},

	/* ------------------------------------------------------------------ backup folders */

	renderFolders(d) {
		const list = d.folders || [];
		if (!list.length)
			return E('div', { class: 'nas-empty' }, [ nas.icon('image', ''), E('div', {}, [
				E('b', {}, _('No backup folders yet')), E('br'),
				_('Once a phone is paired, share its camera folder with this NAS in the Syncthing app; it shows up here to accept.') ]) ]);
		const shared = {};
		(d.folders_nas || []).forEach((x) => { if (x.smb.length) shared[x.name] = x.smb; });
		return E('div', { class: 'nas-grid' }, list.map((f) => {
			const top = (f.path || '').slice((d.base || '').length + 1).split('/')[0];
			const chips = [ nas.pill(this.phoneName(f.device || ''), 'info') ];
			if (f.error || f.pullErrors) chips.push(nas.pill(_('Problem: %s').format(f.error || _('%d files could not be saved').format(f.pullErrors)), 'bad'));
			else if (f.needFiles > 0 || f.state == 'syncing' || f.state == 'sync-preparing')
				chips.push(nas.pill(f.needFiles > 0 ? _('Receiving %d files (%s)').format(f.needFiles, nas.bytes(f.needBytes)) : _('Receiving'), 'warn'));
			else if (f.state == 'idle') chips.push(nas.pill(_('Up to date'), 'ok'));
			else if (f.state) chips.push(nas.pill(f.state.indexOf('scan') == 0 ? _('Checking')
				: f.state.indexOf('sync') == 0 ? _('Waiting to receive') : f.state.indexOf('clean') == 0 ? _('Tidying up') : f.state, ''));
			if (d.state != 'running') chips.push(nas.pill(_('Syncthing off'), ''));
			const last = f.lastFile ? ago(f.lastFile.at) : null;
			return E('div', { class: 'nas-card' }, [
				E('div', { class: 'nas-row' }, [
					nas.tile('image', ''),
					E('div', { class: 'nas-grow', style: 'min-width:0' }, [
						E('div', { class: 'nas-name nas-ellipsis' }, f.label),
						E('div', { class: 'nas-muted nas-small nas-ellipsis', title: f.path }, f.path)
					])
				]),
				E('div', { class: 'nas-chips', style: 'margin-top:12px' }, chips),
				nas.kv(_('Photos and videos'), (f.files == 1 ? _('1 file') : _('%d files').format(f.files || 0)) + ' · ' + nas.bytes(f.bytes || 0)),
				nas.kv(_('Last photo'), last ? f.lastFile.filename.split('/').pop() + ' · ' + last : '—'),
				nas.kv(_('On your computers'), shared[top] ? _('SMB share: %s').format(shared[top].join(', ')) : _('Not shared: add "%s" on the Shares page').format(top)),
				E('div', { class: 'nas-card-foot' }, [
					nas.button(_('Stop backup'), 'trash', () => this.forgetDialog(f), 'danger')
				])
			]);
		}));
	},

	forgetDialog(f) {
		nas.confirm(_('Stop backing up "%s"?').format(f.label),
			_('New photos from %s no longer arrive in this folder. The photos already in %s stay.').format(this.phoneName(f.device || ''), f.path),
			_('Stop backup'),
			() => nas.callStFolder('forget', undefined, f.id, undefined).then((res) => {
				if (!res || !res.error) { nas.notify(_('"%s" is no longer backed up. Its photos stay on the NAS.').format(f.label)); this.refresh(true); }
				return res;
			}), true);
	},

	/* ------------------------------------------------------------------ page */

	renderBody(d) {
		if (!d || d.state == 'missing')
			return [ E('div', { class: 'nas-empty' }, [ nas.icon('phone', ''), E('div', {}, [
				E('b', {}, _('Phone backup is not installed')), E('br'),
				_('It is an optional plugin. Install it from your computer with: ./plugins.sh syncthing install') ]) ]) ];
		if (d.state != 'running') return [ this.renderServer(d) ];
		return [
			this.renderServer(d),
			this.renderRequests(d),
			this.renderPhones(d),
			E('h3', { style: 'margin:8px 0 12px' }, _('Backup folders')),
			this.renderFolders(d)
		];
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});

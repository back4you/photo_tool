import { h, fmtDate } from '../util.js';
import { listSources, addFsSource, importFiles, addPCloudSource, removeSource, syncSource, sourceStats } from '../sources.js';
import { pcloudApiLogin } from '../source-pcloud-api.js';
import { syncNow } from '../sync.js';
import { toast } from '../notify.js';
import { confirmDialog, progressDialog } from '../ui.js';

const KIND_LABEL = { fs: '📁 Lokaler Ordner', import: '⬆️ Importierte Fotos', pcloud: '☁️ pCloud' };

export async function renderSources(root) {
  root.textContent = '';

  const list = h('div', {});

  async function refresh() {
    list.textContent = '';
    const stats = await sourceStats();
    if (!stats.length) {
      list.append(h('div', { class: 'empty-state' },
        h('span', { class: 'big' }, '🔌'),
        h('p', {}, 'Noch keine Quelle verbunden. Füge unten einen lokalen Ordner, importiere Fotos oder verbinde pCloud.')
      ));
    }
    for (const { source, total, pending, kept, deleted } of stats) {
      const syncBtn = h('button', {
        class: 'btn secondary small',
        onclick: async (e) => {
          e.target.disabled = true;
          const dlg = progressDialog('Synchronisiere…');
          try {
            const r = await syncSource(source, (d, t) => dlg.update(d, t));
            dlg.close();
            toast(`${source.label}: ${r.added} neu, ${r.total} gesamt`);
            await syncNow();
          } catch (err) {
            dlg.close();
            toast('Fehler: ' + err.message);
          }
          refresh();
          e.target.disabled = false;
        }
      }, '🔄 Synchronisieren');
      list.append(h('div', { class: 'card src-card' },
        h('div', { class: 'row between' },
          h('strong', {}, `${KIND_LABEL[source.kind] || source.kind} — ${source.label}`),
          h('span', { class: 'chip' + (source.kind === 'pcloud' ? ' on' : '') }, source.kind === 'pcloud' ? `☁️ ${source.transport === 'api' ? 'API' : 'WebDAV'}` : source.kind)
        ),
        h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Fotos gesamt'), h('span', {}, String(total))),
        h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Offen'), h('span', {}, String(pending))),
        h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Behalten / gelöscht'), h('span', {}, `${kept} / ${deleted}`)),
        h('div', { class: 'kv' }, h('span', { class: 'k' }, 'Letzter Sync'), h('span', {}, source.lastSync ? fmtDate(source.lastSync) : '—')),
        source.kind === 'pcloud' ? h('div', { class: 'kv' }, h('span', { class: 'k' }, source.transport === 'api' ? 'API' : 'WebDAV'), h('span', { class: 'mono small' }, `${source.config.apiBase || source.config.baseUrl}${source.config.rootPath || '/'}`)) : null,
        h('div', { class: 'row' },
          syncBtn,
          h('button', {
            class: 'btn bad small',
            onclick: async () => {
              if (await confirmDialog(`Quelle „${source.label}“ trennen? Die zugehörigen Fotos und Entscheidungen in der App werden entfernt.`)) {
                await removeSource(source.id);
                toast('Quelle getrennt');
                refresh();
              }
            }
          }, 'Trennen')
        )
      ));
    }
  }

  const fsSupported = 'showDirectoryPicker' in window;
  const fsBtn = h('button', {
    class: 'btn secondary',
    ...(fsSupported ? {} : { disabled: '', title: 'Nur in Desktop-Browsern (Laptop) verfügbar' }),
    onclick: async () => {
      try {
        const source = await addFsSource();
        toast(`Ordner „${source.label}“ verbunden – synchronisiere…`);
        const dlg = progressDialog('Lese Ordner…');
        const r = await syncSource(source, (d, t) => dlg.update(d, t));
        dlg.close();
        toast(`${r.added} Fotos gefunden (${r.total} gesamt)`);
        refresh();
      } catch (e) {
        if (e.name !== 'AbortError') toast('Fehler: ' + e.message);
      }
    }
  }, fsSupported ? '📁 Lokalen Ordner wählen' : '📁 Ordner wählen (nur am Laptop)');

  const fileInput = h('input', { type: 'file', accept: 'image/*', multiple: true, style: 'display:none' });
  const importBtn = h('button', {
    class: 'btn secondary',
    onclick: () => fileInput.click()
  }, '⬆️ Fotos importieren');
  fileInput.addEventListener('change', async () => {
    try {
      const { added } = await importFiles(fileInput.files);
      toast(`${added} Fotos importiert`);
      fileInput.value = '';
      refresh();
    } catch (e) { toast('Fehler: ' + e.message); }
  });

  const pcTransport = h('select', { onchange: (e) => { pcBase.value = e.target.value === 'api' ? 'https://eapi.pcloud.com' : 'https://ewebdav.pcloud.com'; } },
    h('option', { value: 'api', selected: '' }, 'pCloud REST-API (empfohlen – funktioniert aus jedem Browser, kein Proxy nötig)'),
    h('option', { value: 'webdav' }, 'WebDAV (nur mit lokalem CORS-Proxy, siehe README)')
  );
  const pcBase = h('input', { type: 'text', value: 'https://eapi.pcloud.com', placeholder: 'API: https://eapi.pcloud.com (EU) / https://api.pcloud.com (US); WebDAV: https://ewebdav.pcloud.com (EU) / https://webdav.pcloud.com (US)' });
  const pcMail = h('input', { type: 'email', placeholder: 'pCloud-E-Mail' });
  const pcPass = h('input', { type: 'password', placeholder: 'pCloud-Kontopasswort' });
  const pcCode = h('input', { type: 'text', placeholder: 'Login-Code: aus pCloud-E-Mail ODER Authenticator-App (2FA)…', inputmode: 'numeric', maxlength: '8', autocomplete: 'one-time-code' });
  const pcRoot = h('input', { type: 'text', placeholder: 'Foto-Ordner, z. B. /Fotos', value: '/' });
  const pcLabel = h('input', { type: 'text', placeholder: 'Anzeigename, z. B. „pCloud Fotos“' });
  const pcClientId = h('input', { type: 'text', placeholder: 'pCloud App-ID (client_id) – siehe developers.pcloud.com', value: localStorage.getItem('ft-pcloud-client-id') || '' });
  const oauthBtn = h('button', {
    class: 'btn secondary',
    onclick: () => {
      const cid = pcClientId.value.trim();
      if (!cid) {
        toast('Zuerst App-ID eintragen: developers.pcloud.com → „My apps“ → neue App anlegen und als Redirect-URI exakt eintragen: ' + location.origin + location.pathname);
        return;
      }
      localStorage.setItem('ft-pcloud-client-id', cid);
      const webBase = /eapi/i.test(pcBase.value) ? 'https://e.pcloud.com' : 'https://my.pcloud.com';
      const redirect = encodeURIComponent(location.origin + location.pathname);
      location.href = `${webBase}/oauth2/authorize?response_type=token&client_id=${encodeURIComponent(cid)}&redirect_uri=${redirect}`;
    }
  }, '🔑 Bei pCloud anmelden (OAuth – empfohlen, keine E-Mail-Codes)');
  const pcBtn = h('button', {
    class: 'btn',
    onclick: async (e) => {
      e.target.disabled = true;
      try {
        const source = await addPCloudSource({
          transport: pcTransport.value,
          baseUrl: pcBase.value.trim(), username: pcMail.value.trim(), password: pcPass.value, code: pcCode.value.trim(),
          rootPath: pcRoot.value.trim() || '/', label: pcLabel.value.trim() || 'pCloud'
        });
        toast('pCloud verbunden – lade Dateiliste…');
        const dlg = progressDialog('pCloud wird durchsucht…');
        const r = await syncSource(source, (d, t) => dlg.update(d, t));
        dlg.close();
        await syncNow();
        toast(`pCloud: ${r.added} neue Fotos (${r.total} gesamt)`);
        refresh();
      } catch (err) {
        toast('Fehler: ' + err.message);
      }
      e.target.disabled = false;
    }
  }, '☁️ pCloud verbinden');

  root.append(
    h('h1', {}, 'Quellen 🔌'),
    h('p', { class: 'dim' }, 'Alle verbundenen Speicherorte werden zusammengefasst – lokal auf dem Gerät und in der Cloud (pCloud). Der Sortier-Fortschritt wird über pCloud zwischen Handy und Laptop abgeglichen.'),
    h('h2', {}, 'Verbunden'),
    list,
    h('h2', {}, 'Quelle hinzufügen'),
    h('div', { class: 'card' },
      h('div', { class: 'row wrap' }, fsBtn, importBtn, fileInput),
      fsSupported
        ? null
        : h('p', { class: 'muted small', style: 'margin:8px 0 0;' }, 'Auf dem Handy ist kein direkter Ordnerzugriff möglich (Browser-Einschränkung) – nutze „Fotos importieren“: damit kannst du in der Galerie beliebig viele Fotos auf einmal auswählen. Am Laptop geht der Ordner-Picker.')
    ),
    h('div', { class: 'card' },
      h('strong', {}, '☁️ pCloud (WebDAV)'),
      h('p', { class: 'muted small' }, '**Wege zur pCloud-Anbindung:** (1) **OAuth** (keine E-Mail-Codes): App-ID eintragen → „🔑 Bei pCloud anmelden“. App-ID bekommst du nach Login in der pCloud-Web-App unter **my.pcloud.com → Menü „Developers / My apps“** (developers.pcloud.com ist veraltet/404); Redirect-URI exakt diese App-Adresse. Achtung: pCloud pausiert teils die App-Neuanlage – dann Support fragen. (2) **Passwort + Code**: bei „please provide code“ den Code aus der pCloud-E-Mail (Spam prüfen, Absender team@pcloud.com ins Adressbuch) ins Code-Feld. (3) **Ohne API-Login:** pCloud-Drive-Desktop-App auf dem Laptop synct einen lokalen Ordner → am Laptop als „Lokaler Ordner“ anbinden. Datenregion: EU → eapi.pcloud.com / e.pcloud.com, US → api.pcloud.com / my.pcloud.com. Nur die **API-Variante** funktioniert direkt aus dem Browser ohne Proxy; WebDAV braucht den lokalen CORS-Proxy (tools/pcloud-proxy.py, siehe README).'),
      h('div', { class: 'form-row' }, h('label', {}, 'Transport'), pcTransport),
      h('div', { class: 'form-row' }, h('label', {}, 'API-/WebDAV-Adresse'), pcBase),
      h('div', { class: 'form-row' }, h('label', {}, 'E-Mail'), pcMail),
      h('div', { class: 'form-row' }, h('label', {}, 'Kontopasswort'), pcPass),
      h('div', { class: 'form-row' },
        h('label', {}, '2FA-/Login-Code (per E-Mail bei neuem Gerät, oder aus der Authenticator-App wenn 2FA aktiv – alle 30 s neu)'),
        h('div', { class: 'row' },
          pcCode,
          h('button', {
            class: 'btn ghost small',
            onclick: async () => {
              try {
                await pcloudApiLogin(pcMail.value.trim(), pcPass.value, pcBase.value.trim(), '');
                toast('Login ohne Code möglich – Gerät offenbar schon verifiziert ✅');
              } catch (e) {
                if (/code/i.test(e.message)) toast('📧 pCloud sendet jetzt eine E-Mail mit dem Code (Spam prüfen) – Code eintragen und „pCloud verbinden“ klicken. Das ist nur einmal nötig.');
                else toast('Fehler: ' + e.message);
              }
            }
          }, '📧 Code anfordern')
        )
      ),
      h('div', { class: 'form-row' }, h('label', {}, 'Foto-Ordner in pCloud'), pcRoot),
      h('div', { class: 'form-row' }, h('label', {}, 'Anzeigename (optional)'), pcLabel),
      h('div', { class: 'form-row' }, h('label', {}, 'pCloud App-ID für OAuth (einmalig anlegen: developers.pcloud.com → My apps → Redirect-URI: ' + location.origin + location.pathname + ')'), pcClientId),
      h('div', { class: 'row', style: 'margin-bottom:12px;' }, oauthBtn),
      pcBtn
    )
  );

  await refresh();
}

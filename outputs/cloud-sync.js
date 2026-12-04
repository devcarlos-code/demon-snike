(function () {
  'use strict';

  const PAYLOAD_VERSION = 1;
  const LOCAL_KEYS = [
    'arena_serpientes_save_v2',
    'arena_serpientes_survival_backup_v1',
    'arena_serpientes_profile_backup_v1',
    'demon_snike_skins',
    'arena_serpientes_best'
  ];
  const IMPORT_BACKUP_KEY = 'demon_snike_pre_cloud_import_backup_v1';
  const $ = id => document.getElementById(id);
  const panel = $('cloudSyncPanel');
  const client = window.DemonSnikeSupabase;
  if (!panel || !client) return;
  const status = $('cloudSyncStatus');
  const detail = $('cloudSyncDetail');
  const inspectButton = $('cloudSyncInspect');
  const uploadButton = $('cloudSyncUpload');
  const restoreButton = $('cloudSyncRestore');

  let currentUserId = null;
  let lastRemoteRevision = null;
  let lastRemotePayload = null;
  let busy = false;
  let hasRemote = false;
  let hasInspection = false;
  let lastLocalFingerprint = null;
  let lastLocalPayloadFingerprint = null;

  function say(message, isError) {
    if (status) {
      status.textContent = message;
      status.dataset.error = isError ? 'true' : 'false';
    }
  }

  function setDetail(message) {
    if (detail) detail.textContent = message || '';
  }

  function setBusy(value) {
    busy = value;
    if (inspectButton) inspectButton.disabled = value || !currentUserId;
    if (uploadButton) uploadButton.disabled = value || !currentUserId || !hasInspection || !lastLocalPayloadFingerprint;
    if (restoreButton) restoreButton.disabled = value || !currentUserId || !hasInspection || !hasRemote;
  }

  function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function readLocalStorage() {
    const storage = {};
    LOCAL_KEYS.forEach(key => {
      storage[key] = localStorage.getItem(key);
    });
    return storage;
  }

  function validateStorage(storage) {
    if (!isRecord(storage)) throw new Error('El respaldo de nube no tiene un formato válido.');
    const profileRaw = storage['arena_serpientes_save_v2'];
    if (typeof profileRaw !== 'string') throw new Error('No hay un perfil de juego válido en este respaldo.');
    let profile;
    try { profile = JSON.parse(profileRaw); } catch (_) { throw new Error('El perfil guardado está dañado.'); }
    if (!isRecord(profile) || profile.version !== 2) throw new Error('La versión del perfil no es compatible.');

    const survivalRaw = storage['arena_serpientes_survival_backup_v1'];
    if (survivalRaw !== null && survivalRaw !== undefined) {
      let survival;
      try { survival = JSON.parse(survivalRaw); } catch (_) { throw new Error('El checkpoint de supervivencia está dañado.'); }
      if (!isRecord(survival) || survival.version !== 1 || survival.mode !== 'survival' || !isRecord(survival.checkpoint)) {
        throw new Error('El checkpoint de supervivencia no es válido.');
      }
    }

    const profileBackupRaw = storage['arena_serpientes_profile_backup_v1'];
    if (profileBackupRaw !== null && profileBackupRaw !== undefined) {
      let backup;
      try { backup = JSON.parse(profileBackupRaw); } catch (_) { throw new Error('El respaldo secundario del perfil está dañado.'); }
      if (!isRecord(backup) || backup.version !== 1 || backup.kind !== 'profile' || !isRecord(backup.profile) || backup.profile.version !== 2) {
        throw new Error('El respaldo secundario del perfil no es válido.');
      }
    }

    const skinsRaw = storage.demon_snike_skins;
    if (skinsRaw !== null && skinsRaw !== undefined) {
      let skins;
      try { skins = JSON.parse(skinsRaw); } catch (_) { throw new Error('Los datos de pieles están dañados.'); }
      if (!isRecord(skins) || !Array.isArray(skins.owned)) throw new Error('Los datos de pieles no son válidos.');
    }
    return true;
  }

  function makePayload() {
    const storage = readLocalStorage();
    validateStorage(storage);
    let localSavedAt = 0;
    try { localSavedAt = Number(JSON.parse(storage['arena_serpientes_save_v2']).savedAt) || 0; } catch (_) {}
    try {
      const survival = JSON.parse(storage['arena_serpientes_survival_backup_v1'] || 'null');
      if (survival) localSavedAt = Math.max(localSavedAt, Number(survival.savedAt) || 0);
    } catch (_) {}
    const payload = {
      schema: 1,
      game: 'demon-snike',
      saved_at: localSavedAt > 0 ? new Date(localSavedAt).toISOString() : new Date().toISOString(),
      storage
    };
    const serialized = JSON.stringify(payload);
    if (serialized.length > 1500000) throw new Error('El guardado supera el límite de seguridad de 1,5 MB.');
    return payload;
  }

  async function readRemote() {
    const { data, error } = await client
      .from('player_saves')
      .select('payload,payload_version,revision,client_updated_at,updated_at')
      .eq('user_id', currentUserId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    if (data.payload_version !== PAYLOAD_VERSION || !isRecord(data.payload) ||
        data.payload.schema !== 1 || data.payload.game !== 'demon-snike') {
      throw new Error('La copia de nube usa una versión incompatible; no se modificó ningún dato.');
    }
    validateStorage(data.payload.storage);
    return data;
  }

  function formatDate(value) {
    if (!value) return 'fecha no disponible';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'fecha no disponible' : date.toLocaleString('es');
  }

  function localSummaryTime() {
    let savedAt = 0;
    try {
      const profile = JSON.parse(localStorage.getItem('arena_serpientes_save_v2') || 'null');
      if (isRecord(profile) && profile.version === 2) savedAt = Number(profile.savedAt) || 0;
    } catch (_) {}
    try {
      const survival = JSON.parse(localStorage.getItem('arena_serpientes_survival_backup_v1') || 'null');
      if (isRecord(survival)) savedAt = Math.max(savedAt, Number(survival.savedAt) || 0);
    } catch (_) {}
    return savedAt > 0 ? formatDate(savedAt) : 'sin perfil local válido';
  }

  async function inspect() {
    if (!currentUserId) throw new Error('Inicia sesión para consultar tu copia de nube.');
    hasInspection = false;
    lastRemoteRevision = null;
    lastRemotePayload = null;
    lastLocalFingerprint = null;
    lastLocalPayloadFingerprint = null;
    hasRemote = false;
    const remote = await readRemote();
    const localTime = localSummaryTime();
    let localPayloadFingerprint = null;
    try { localPayloadFingerprint = JSON.stringify(makePayload()); } catch (_) {}
    lastLocalFingerprint = JSON.stringify(readLocalStorage());
    lastLocalPayloadFingerprint = localPayloadFingerprint;
    hasInspection = true;
    lastRemoteRevision = remote ? Number(remote.revision) : 0;
    lastRemotePayload = remote ? remote.payload : null;
    hasRemote = !!remote;

    if (!remote) {
      say('No existe una copia en la nube para esta cuenta.', false);
      setDetail('Estado local: ' + localTime + (localPayloadFingerprint ? '. Perfil válido: puedes subirlo cuando decidas.' : '. No hay un perfil local válido para subir.'));
      if (uploadButton) uploadButton.disabled = !localPayloadFingerprint;
      if (restoreButton) restoreButton.disabled = true;
      return;
    }

    const remoteTime = remote.client_updated_at || remote.updated_at;
    say('Copia encontrada · revisión ' + remote.revision, false);
    setDetail('Nube: ' + formatDate(remoteTime) + ' · Este dispositivo: ' + localTime +
      (localPayloadFingerprint ? '. Elige si subes el progreso local o restauras la copia de nube.' : '. El guardado local no es válido para subir; puedes restaurar la copia de nube.'));
    if (uploadButton) uploadButton.disabled = !localPayloadFingerprint;
    if (restoreButton) restoreButton.disabled = false;
  }

  async function upload() {
    if (!currentUserId) throw new Error('Inicia sesión para sincronizar.');
    if (!hasInspection || lastRemoteRevision === null || !lastLocalPayloadFingerprint) throw new Error('Primero consulta la nube y comprueba que el guardado local sea válido.');
    const payload = makePayload();
    if (JSON.stringify(payload) !== lastLocalPayloadFingerprint || JSON.stringify(readLocalStorage()) !== lastLocalFingerprint) {
      hasInspection = false;
      lastRemoteRevision = null;
      lastRemotePayload = null;
      lastLocalFingerprint = null;
      lastLocalPayloadFingerprint = null;
      throw new Error('El progreso local cambió desde la comparación. Consulta de nuevo antes de elegir.');
    }
    const latest = await readRemote();
    const actualRevision = latest ? Number(latest.revision) : 0;
    if (actualRevision !== lastRemoteRevision) {
      lastRemoteRevision = null;
      lastRemotePayload = null;
      hasRemote = false;
      hasInspection = false;
      lastLocalFingerprint = null;
      lastLocalPayloadFingerprint = null;
      if (restoreButton) restoreButton.disabled = true;
      throw new Error('La copia de nube cambió desde la última consulta. Vuelve a consultar antes de elegir.');
    }

    const { data, error } = await client.rpc('save_player_progress', {
      p_payload: payload,
      p_payload_version: PAYLOAD_VERSION,
      p_client_updated_at: new Date().toISOString(),
      p_expected_revision: actualRevision
    });
    if (error) {
      if (error.code === '40001') {
        lastRemoteRevision = null;
        lastRemotePayload = null;
        hasRemote = false;
        hasInspection = false;
        lastLocalFingerprint = null;
        lastLocalPayloadFingerprint = null;
        if (restoreButton) restoreButton.disabled = true;
        throw new Error('Conflicto de revisión: otro dispositivo guardó cambios. Consulta de nuevo y elige cómo resolverlo.');
      }
      throw error;
    }
    const result = Array.isArray(data) ? data[0] : data;
    lastRemoteRevision = result && Number(result.revision);
    lastRemotePayload = payload;
    hasRemote = true;
    hasInspection = true;
    lastLocalFingerprint = JSON.stringify(readLocalStorage());
    lastLocalPayloadFingerprint = JSON.stringify(makePayload());
    if (restoreButton) restoreButton.disabled = false;
    say('Progreso local subido correctamente.', false);
    setDetail('Nueva revisión de nube: ' + (lastRemoteRevision || 'confirmada') +
      '. Los datos locales no se modificaron.');
  }

  function storageMatches(expected, actual) {
    if (!isRecord(expected) || !isRecord(actual)) return false;
    return LOCAL_KEYS.every(key => {
      const expectedValue = expected[key] === undefined ? null : expected[key];
      const actualValue = actual[key] === undefined ? null : actual[key];
      return expectedValue === actualValue;
    });
  }

  function createAndVerifyLocalBackup() {
    const before = readLocalStorage();
    const backup = {
      version: 1,
      kind: 'before-cloud-restore',
      saved_at: new Date().toISOString(),
      storage: before
    };
    const serialized = JSON.stringify(backup);
    localStorage.setItem(IMPORT_BACKUP_KEY, serialized);
    const verified = JSON.parse(localStorage.getItem(IMPORT_BACKUP_KEY) || 'null');
    if (!isRecord(verified) || verified.version !== 1 || verified.kind !== backup.kind ||
        JSON.stringify(verified.storage) !== JSON.stringify(before)) {
      throw new Error('No se pudo verificar el respaldo local. No se importó nada.');
    }
    return before;
  }

  async function restore() {
    if (!currentUserId || !hasInspection || !lastRemotePayload || lastRemoteRevision === null) throw new Error('Primero consulta y confirma que existe una copia de nube.');
    if (JSON.stringify(readLocalStorage()) !== lastLocalFingerprint) {
      hasInspection = false;
      lastRemoteRevision = null;
      lastRemotePayload = null;
      lastLocalFingerprint = null;
      lastLocalPayloadFingerprint = null;
      throw new Error('El progreso local cambió desde la comparación. Consulta de nuevo antes de restaurar.');
    }
    const latest = await readRemote();
    if (!latest || Number(latest.revision) !== lastRemoteRevision) {
      lastRemoteRevision = null;
      lastRemotePayload = null;
      hasRemote = false;
      hasInspection = false;
      lastLocalFingerprint = null;
      lastLocalPayloadFingerprint = null;
      throw new Error('La copia de nube cambió desde la última consulta. Vuelve a consultar antes de restaurar.');
    }
    const storage = lastRemotePayload.storage;
    validateStorage(storage);
    const before = createAndVerifyLocalBackup();

    try {
      LOCAL_KEYS.forEach(key => {
        const value = storage[key];
        if (value === null || value === undefined) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      });
      const after = readLocalStorage();
      if (!storageMatches(storage, after)) throw new Error('La verificación de la importación no coincidió.');
    } catch (error) {
      LOCAL_KEYS.forEach(key => {
        try { localStorage.removeItem(key); } catch (_) {}
      });
      LOCAL_KEYS.forEach(key => {
        try {
          const value = before[key];
          if (value !== null && value !== undefined) localStorage.setItem(key, value);
        } catch (_) {}
      });
      throw new Error('La restauración falló y se recuperaron los datos anteriores del dispositivo. ' + (error.message || ''));
    }

    say('Copia restaurada y verificada. Recargando el juego…', false);
    setDetail('El respaldo previo quedó guardado en este dispositivo.');
    window.setTimeout(() => window.location.reload(), 500);
  }

  async function run(action) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      console.error('Sincronización Demon-Snike:', { code: error && error.code, message: error && error.message });
      say(error && error.message ? error.message : 'No se pudo completar la operación.', true);
    } finally {
      setBusy(false);
    }
  }

  if (inspectButton) inspectButton.addEventListener('click', () => run(inspect));
  if (uploadButton) uploadButton.addEventListener('click', () => run(upload));
  if (restoreButton) restoreButton.addEventListener('click', () => run(restore));

  function setSession(session) {
    currentUserId = session && session.user ? session.user.id : null;
    if (panel) panel.hidden = !currentUserId;
    if (inspectButton) inspectButton.disabled = !currentUserId;
    if (uploadButton) uploadButton.disabled = !currentUserId || !hasInspection || !lastLocalPayloadFingerprint;
    if (restoreButton) restoreButton.disabled = !currentUserId || !hasInspection || !hasRemote;
    lastRemoteRevision = null;
    lastRemotePayload = null;
    hasRemote = false;
    hasInspection = false;
    lastLocalFingerprint = null;
    lastLocalPayloadFingerprint = null;
    if (currentUserId) {
      say('Cuenta conectada · consulta la nube para comparar las copias.', false);
      setDetail('No se sube ni se descarga nada automáticamente.');
    } else {
      say('Inicia sesión para usar la sincronización manual.', false);
      setDetail('');
    }
  }

  client.auth.onAuthStateChange((_event, session) => setSession(session));
  client.auth.getSession().then(({ data, error }) => {
    if (error) throw error;
    setSession(data.session);
  }).catch(error => {
    console.warn('No se pudo comprobar la sesión de sincronización:', error && error.code);
    say('No se pudo comprobar la sesión. Recarga la página.', true);
  });
})();
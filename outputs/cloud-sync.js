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
  const SYNC_OWNER_KEY = 'demon_snike_cloud_sync_owner_v1';
  const AUTO_SYNC_DELAY = 3500;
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
  let autoSyncTimer = null;
  let autoSyncReady = false;
  let autoSyncDirty = false;
  let autoSyncPaused = false;
  let sessionEpoch = 0;
  let sessionUserId = null;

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

  async function upload(isAutomatic = false) {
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
    autoSyncReady = true;
    try { localStorage.setItem(SYNC_OWNER_KEY, currentUserId); } catch (_) {}
    hasInspection = true;
    lastLocalFingerprint = JSON.stringify(readLocalStorage());
    lastLocalPayloadFingerprint = JSON.stringify(makePayload());
    if (restoreButton) restoreButton.disabled = false;
    say(isAutomatic ? 'Progreso sincronizado automáticamente.' : 'Progreso local subido correctamente.', false);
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

  async function restore(isAutomatic = false) {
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
    autoSyncPaused = true;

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
      autoSyncPaused = false;
      throw new Error('La restauración falló y se recuperaron los datos anteriores del dispositivo. ' + (error.message || ''));
    }

    try { localStorage.setItem(SYNC_OWNER_KEY, currentUserId); } catch (_) {}
    say(isAutomatic ? 'Copia de nube restaurada automáticamente. Recargando…' : 'Copia restaurada y verificada. Recargando el juego…', false);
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

  if (inspectButton) inspectButton.addEventListener('click', () => {
    autoSyncReady = false;
    autoSyncDirty = false;
    clearAutoSyncTimer();
    run(inspect);
  });
  if (uploadButton) uploadButton.addEventListener('click', () => run(upload));
  if (restoreButton) restoreButton.addEventListener('click', () => run(restore));

  function stableValue(value) {
    if (Array.isArray(value)) return value.map(stableValue);
    if (isRecord(value)) {
      const sorted = {};
      Object.keys(value).sort().forEach(key => { sorted[key] = stableValue(value[key]); });
      return sorted;
    }
    return value;
  }

  function stableStringify(value) { return JSON.stringify(stableValue(value)); }

  function payloadTime(payload) {
    const value = payload && payload.saved_at ? Date.parse(payload.saved_at) : 0;
    return Number.isFinite(value) ? value : 0;
  }

  function isPristineLocalPayload(payload) {
    try {
      const raw = payload && payload.storage && payload.storage['arena_serpientes_save_v2'];
      if (typeof raw !== 'string') return false;
      const profile = JSON.parse(raw);
      if (!isRecord(profile)) return false;
      const stats = isRecord(profile.stats) ? profile.stats : {};
      return Number(profile.coins || 0) === 0 &&
        Number(profile.best || 0) === 0 &&
        Number(profile.skillFragments || 0) === 0 &&
        Number(stats.runs || 0) === 0 &&
        Number(stats.kills || 0) === 0 &&
        (!Array.isArray(profile.sessions) || profile.sessions.length === 0) &&
        (!Array.isArray(profile.achievements) || profile.achievements.length === 0) &&
        (!Array.isArray(profile.campaignResults) || profile.campaignResults.length === 0);
    } catch (_) {
      return false;
    }
  }

  function clearAutoSyncTimer() {
    if (autoSyncTimer !== null) window.clearTimeout(autoSyncTimer);
    autoSyncTimer = null;
  }

  function scheduleAutoSync() {
    if (!currentUserId || !autoSyncReady || autoSyncPaused) return;
    autoSyncDirty = true;
    clearAutoSyncTimer();
    autoSyncTimer = window.setTimeout(() => runAutomaticSync(), AUTO_SYNC_DELAY);
  }

  async function bootstrapAutomaticSync(epoch) {
    await inspect();
    if (epoch !== sessionEpoch || !currentUserId) return;
    let localPayload = null;
    try { localPayload = makePayload(); } catch (_) {}
    const owner = localStorage.getItem(SYNC_OWNER_KEY);

    if (!hasRemote) {
      if (!localPayload) {
        autoSyncReady = true;
        say('Sincronización automática activada. El primer guardado válido se subirá a la nube.', false);
        setDetail('El progreso se sincronizará después de guardar una partida.');
        return;
      }
      if (owner && owner !== currentUserId) {
        say('Hay datos locales de otra cuenta. No se subirán automáticamente.', true);
        setDetail('Consulta las copias y elige manualmente para evitar mezclar cuentas.');
        return;
      }
      await upload(true);
      return;
    }

    if (!localPayload || (!owner && isPristineLocalPayload(localPayload))) {
      await restore(true);
      return;
    }

    if (stableStringify(localPayload) === stableStringify(lastRemotePayload)) {
      try { localStorage.setItem(SYNC_OWNER_KEY, currentUserId); } catch (_) {}
      autoSyncReady = true;
      say('Progreso actualizado. Sincronización automática activada.', false);
      setDetail('Este dispositivo y la nube tienen la misma copia. Los próximos guardados se sincronizarán solos.');
      return;
    }

    if (owner && owner !== currentUserId) {
      say('Hay datos locales vinculados a otra cuenta.', true);
      setDetail('No se modificó ninguna copia. Consulta las copias y elige manualmente para evitar mezclar cuentas.');
      return;
    }

    const localTime = payloadTime(localPayload);
    const remoteTime = payloadTime(lastRemotePayload);
    if (remoteTime > localTime) {
      await restore(true);
      return;
    }
    if (localTime > remoteTime) {
      if (owner === currentUserId) {
        await upload(true);
      } else {
        say('El progreso local parece más reciente que la nube.', true);
        setDetail('No se subió automáticamente porque este dispositivo aún no está vinculado a esta cuenta. Compara las copias manualmente.');
      }
      return;
    }

    say('Hay dos copias distintas con la misma fecha.', true);
    setDetail('No se sobrescribió ninguna. Consulta las copias y elige manualmente cuál conservar.');
  }

  async function runAutomaticSync() {
    autoSyncTimer = null;
    if (!currentUserId || !autoSyncReady || autoSyncPaused || !autoSyncDirty) return;
    if (busy) {
      autoSyncTimer = window.setTimeout(() => runAutomaticSync(), 1800);
      return;
    }
    autoSyncDirty = false;
    busy = true;
    setBusy(true);
    let failed = false;
    try {
      const localPayload = makePayload();
      const remote = await readRemote();
      if (!remote) {
        await inspect();
        if (!hasRemote && lastLocalPayloadFingerprint) await upload(true);
        return;
      }
      if (lastRemoteRevision === null) {
        autoSyncReady = false;
        say('Se necesita comparar las copias antes de sincronizar.', true);
        setDetail('Pulsa «Consultar nube» para resolver la diferencia de forma segura.');
        return;
      }
      if (Number(remote.revision) !== lastRemoteRevision) {
        if (stableStringify(remote.payload) === stableStringify(lastRemotePayload)) {
          lastRemoteRevision = Number(remote.revision);
          lastRemotePayload = remote.payload;
        } else {
          autoSyncReady = false;
          say('Otro dispositivo modificó la copia de nube.', true);
          setDetail('No se sobrescribió ningún progreso. Consulta las copias para resolver el conflicto.');
          return;
        }
      }
      if (stableStringify(remote.payload) === stableStringify(localPayload)) {
        lastRemotePayload = remote.payload;
        lastLocalFingerprint = JSON.stringify(readLocalStorage());
        lastLocalPayloadFingerprint = JSON.stringify(localPayload);
        say('Progreso sincronizado.', false);
        setDetail('Este dispositivo y la nube están actualizados.');
        return;
      }
      const expectedRevision = lastRemoteRevision;
      await inspect();
      if (lastRemoteRevision !== expectedRevision) {
        autoSyncReady = false;
        say('La nube cambió durante la sincronización.', true);
        setDetail('No se sobrescribió la copia nueva. Consulta la nube para resolver el conflicto.');
        return;
      }
      await upload(true);
    } catch (error) {
      failed = true;
      autoSyncDirty = true;
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      say(offline ? 'Sin conexión. El progreso sigue guardado en este dispositivo.' : 'No se pudo sincronizar. El progreso local está protegido.', true);
      setDetail('Se volverá a intentar cuando regrese la conexión o después del próximo guardado.');
      console.warn('Sincronización automática Demon-Snike:', error && error.code);
    } finally {
      setBusy(false);
      if (!failed && autoSyncDirty && autoSyncReady && !autoSyncPaused && navigator.onLine !== false) scheduleAutoSync();
    }
  }

  function watchLocalStorage() {
    if (Storage.prototype.__demonSnikeCloudWatch) return;
    const originalSetItem = Storage.prototype.setItem;
    const originalRemoveItem = Storage.prototype.removeItem;
    Storage.prototype.setItem = function (key, value) {
      const result = originalSetItem.call(this, key, value);
      if (this === window.localStorage && LOCAL_KEYS.includes(String(key)) && !autoSyncPaused) scheduleAutoSync();
      return result;
    };
    Storage.prototype.removeItem = function (key) {
      const result = originalRemoveItem.call(this, key);
      if (this === window.localStorage && LOCAL_KEYS.includes(String(key)) && !autoSyncPaused) scheduleAutoSync();
      return result;
    };
    Object.defineProperty(Storage.prototype, '__demonSnikeCloudWatch', { value: true });
  }

  function setSession(session) {
    const nextUserId = session && session.user ? session.user.id : null;
    if (nextUserId === sessionUserId) return;
    sessionUserId = nextUserId;
    sessionEpoch++;
    clearAutoSyncTimer();
    autoSyncDirty = false;
    autoSyncReady = false;
    autoSyncPaused = false;
    currentUserId = nextUserId;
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
      say('Cuenta conectada · comprobando las copias…', false);
      setDetail('La sincronización automática se activará cuando se verifique qué copia conservar.');
      const epoch = sessionEpoch;
      run(() => bootstrapAutomaticSync(epoch));
    } else {
      say('Inicia sesión para sincronizar tu progreso.', false);
      setDetail('La sincronización automática se activa al iniciar sesión.');
    }
  }

  watchLocalStorage();
  window.addEventListener('storage', event => {
    if (LOCAL_KEYS.includes(event.key) && !autoSyncPaused) scheduleAutoSync();
  });
  window.addEventListener('online', () => {
    if (autoSyncDirty && currentUserId && autoSyncReady) scheduleAutoSync();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && autoSyncDirty && currentUserId && autoSyncReady) scheduleAutoSync();
  });

  client.auth.onAuthStateChange((_event, session) => setSession(session));
  client.auth.getSession().then(({ data, error }) => {
    if (error) throw error;
    setSession(data.session);
  }).catch(error => {
    console.warn('No se pudo comprobar la sesión de sincronización:', error && error.code);
    say('No se pudo comprobar la sesión. Recarga la página.', true);
  });
})();
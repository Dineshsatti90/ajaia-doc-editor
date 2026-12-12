(function () {
  'use strict';

  var MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
  var ALLOWED_EXT = ['.txt', '.md', '.docx'];
  var AUTOSAVE_MS = 1200;

  var state = { me: null, demo: null, lists: { owned: [], shared: [] }, doc: null, dirty: false, timer: null, saveChain: Promise.resolve() };
  var $ = function (id) { return document.getElementById(id); };
  var editor = $('editor');

  // ---------- helpers ----------
  function api(method, url, body, isForm) {
    var opts = { method: method, headers: {}, credentials: 'same-origin' };
    if (body !== undefined) {
      if (isForm) opts.body = body;
      else { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    }
    return fetch(url, opts).then(function (res) {
      var ct = res.headers.get('content-type') || '';
      var parse = ct.indexOf('application/json') !== -1 ? res.json() : res.text();
      return parse.then(function (data) {
        if (!res.ok) {
          var err = new Error((data && data.error) || 'Request failed (' + res.status + ')');
          err.status = res.status;
          throw err;
        }
        return data;
      });
    });
  }

  var toastTimer;
  function toast(msg, isErr) {
    var t = $('toast');
    t.textContent = msg;
    t.className = 'toast' + (isErr ? ' err' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3200);
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function fmtTime(iso) {
    var d = new Date(iso);
    var sameDay = d.toDateString() === new Date().toDateString();
    return sameDay ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  function setStatus(text, cls) {
    var s = $('save-status');
    s.textContent = text;
    s.className = 'save-status small' + (cls ? ' ' + cls : '');
  }

  // ---------- auth ----------
  function showLogin() {
    $('app-view').hidden = true;
    $('login-view').hidden = false;
    renderDemoButtons();
  }

  function renderDemoButtons() {
    var box = $('demo-buttons');
    box.textContent = '';
    if (!state.demo || !state.demo.accounts.length) { $('demo-login').hidden = true; return; }
    state.demo.accounts.forEach(function (a) {
      var b = el('button', 'btn', a.name + '  (' + a.email + ')');
      b.type = 'button';
      b.addEventListener('click', function () { login(a.email, state.demo.password); });
      box.appendChild(b);
    });
  }

  function login(email, password) {
    $('login-error').textContent = '';
    return flushSave().then(function () {
      return api('POST', '/api/auth/login', { email: email, password: password });
    }).then(function (res) {
      state.me = res.user;
      state.doc = null;
      location.hash = '';
      return startApp();
    }).catch(function (err) {
      if ($('login-view').hidden) toast(err.message, true);
      else $('login-error').textContent = err.message;
    });
  }

  $('login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    login($('login-email').value, $('login-password').value);
  });

  $('logout-btn').addEventListener('click', function () {
    flushSave().then(function () { return api('POST', '/api/auth/logout'); }).then(function () {
      state.me = null; state.doc = null; location.hash = '';
      showLogin();
    });
  });

  $('user-switcher').addEventListener('change', function (e) {
    var email = e.target.value;
    if (email && email !== state.me.email) login(email, state.demo.password);
  });

  function startApp() {
    $('login-view').hidden = true;
    $('app-view').hidden = false;
    $('current-user').textContent = state.me.name;
    var sw = $('user-switcher');
    sw.textContent = '';
    var accounts = (state.demo && state.demo.accounts) || [];
    $('user-switcher').parentElement.hidden = !accounts.length;
    accounts.forEach(function (a) {
      var o = el('option', '', a.name);
      o.value = a.email;
      if (a.email === state.me.email) o.selected = true;
      sw.appendChild(o);
    });
    return loadLists().then(function () {
      var m = location.hash.match(/^#\/doc\/(\d+)$/);
      if (m) return openDoc(Number(m[1]));
      showEmpty();
    });
  }

  // ---------- sidebar ----------
  function loadLists() {
    return api('GET', '/api/documents').then(function (res) {
      state.lists = res;
      renderLists();
    });
  }

  function renderLists() {
    var owned = $('owned-list'), shared = $('shared-list');
    owned.textContent = ''; shared.textContent = '';
    var currentId = state.doc && state.doc.id;
    if (!state.lists.owned.length) owned.appendChild(el('li', 'empty-item', 'No documents yet.'));
    state.lists.owned.forEach(function (d) {
      var li = item(d, currentId);
      var m = li.querySelector('.m');
      m.appendChild(el('span', 'badge owner', 'Owner'));
      m.appendChild(el('span', '', d.shareCount ? 'Shared with ' + d.shareCount : 'Private'));
      m.appendChild(el('span', '', '· ' + fmtTime(d.updatedAt)));
      owned.appendChild(li);
    });
    if (!state.lists.shared.length) shared.appendChild(el('li', 'empty-item', 'Nothing shared with you yet.'));
    state.lists.shared.forEach(function (d) {
      var li = item(d, currentId);
      var m = li.querySelector('.m');
      m.appendChild(el('span', 'badge ' + d.role, d.role === 'editor' ? 'Editor' : 'Viewer'));
      m.appendChild(el('span', '', 'from ' + d.owner.name));
      shared.appendChild(li);
    });
  }

  function item(d, currentId) {
    var li = el('li', d.id === currentId ? 'active' : '');
    li.appendChild(el('div', 't', d.title));
    li.appendChild(el('div', 'm'));
    li.addEventListener('click', function () { openDoc(d.id); });
    return li;
  }

  // ---------- editor ----------
  function showEmpty() {
    state.doc = null;
    $('editor-view').hidden = true;
    $('empty-state').hidden = false;
    renderLists();
  }

  function openDoc(id) {
    return flushSave().then(function () {
      return api('GET', '/api/documents/' + id);
    }).then(function (res) {
      renderDoc(res.document);
      location.hash = '#/doc/' + id;
    }).catch(function (err) {
      toast(err.message, true);
      location.hash = '';
      showEmpty();
    });
  }

  function renderDoc(doc) {
    state.doc = doc;
    state.dirty = false;
    var p = doc.permissions;
    $('empty-state').hidden = true;
    $('editor-view').hidden = false;
    $('doc-title').value = doc.title;
    $('doc-title').readOnly = !p.canEdit;
    editor.innerHTML = doc.content; // already sanitized by the server
    editor.contentEditable = p.canEdit ? 'true' : 'false';
    editor.classList.toggle('readonly', !p.canEdit);
    $('toolbar').classList.toggle('disabled', !p.canEdit);
    $('save-btn').hidden = !p.canEdit;
    $('share-btn').hidden = !p.canShare;
    $('delete-btn').hidden = !p.canDelete;
    var banner = $('readonly-banner');
    if (doc.role === 'viewer') {
      banner.hidden = false;
      banner.textContent = 'View only. ' + doc.owner.name + ' shared this document with you as a viewer.';
    } else if (doc.role === 'editor') {
      banner.hidden = false;
      banner.className = 'banner info';
      banner.textContent = 'Shared by ' + doc.owner.name + '. You can edit; only the owner can delete or change sharing.';
    } else {
      banner.hidden = true;
    }
    if (doc.role === 'viewer') banner.className = 'banner';
    $('doc-meta').textContent = 'Owner: ' + doc.owner.name + ' · Your role: ' + doc.role + ' · Last updated ' + fmtTime(doc.updatedAt);
    setStatus(p.canEdit ? 'All changes saved' : '');
    renderLists();
  }

  function markDirty() {
    if (!state.doc || !state.doc.permissions.canEdit) return;
    state.dirty = true;
    setStatus('Unsaved changes', 'dirty');
    clearTimeout(state.timer);
    state.timer = setTimeout(function () { save(false); }, AUTOSAVE_MS);
  }

  // Saves are chained so an autosave and a manual save never race.
  function save(snapshot) {
    clearTimeout(state.timer);
    var doc = state.doc;
    if (!doc || !doc.permissions.canEdit) return Promise.resolve();
    if (!state.dirty && !snapshot) return state.saveChain;
    var title = $('doc-title').value.trim() || 'Untitled document';
    var payload = { title: title, content: editor.innerHTML, snapshot: !!snapshot };
    state.dirty = false;
    setStatus('Saving...');
    state.saveChain = state.saveChain.then(function () {
      return api('PUT', '/api/documents/' + doc.id, payload).then(function (res) {
        if (state.doc && state.doc.id === doc.id) {
          state.doc.updatedAt = res.document.updatedAt;
          state.doc.title = res.document.title;
          if (!state.dirty) setStatus((snapshot ? 'Saved (snapshot kept) ' : 'Saved ') + fmtTime(res.document.updatedAt));
        }
        return loadLists();
      }).catch(function (err) {
        state.dirty = true;
        setStatus('Save failed', 'err');
        toast(err.message, true);
      });
    });
    return state.saveChain;
  }

  function flushSave() {
    if (state.dirty) return save(false);
    return state.saveChain;
  }

  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* older browsers */ }

  editor.addEventListener('input', markDirty);
  $('doc-title').addEventListener('input', markDirty);
  $('save-btn').addEventListener('click', function () { state.dirty = true; save(true); });
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (state.doc && state.doc.permissions.canEdit) { state.dirty = true; save(true); }
    }
  });
  window.addEventListener('beforeunload', function (e) {
    if (state.dirty) { save(false); e.preventDefault(); e.returnValue = ''; }
  });

  // Toolbar: mousedown + preventDefault keeps the text selection inside the editor.
  document.querySelectorAll('#toolbar button[data-cmd]').forEach(function (b) {
    b.addEventListener('mousedown', function (e) {
      e.preventDefault();
      document.execCommand(b.dataset.cmd, false, null);
      markDirty();
      refreshToolbar();
    });
  });
  $('block-select').addEventListener('change', function (e) {
    editor.focus();
    document.execCommand('formatBlock', false, '<' + e.target.value + '>');
    markDirty();
  });

  function refreshToolbar() {
    if (!state.doc) return;
    document.querySelectorAll('#toolbar button[data-cmd]').forEach(function (b) {
      var on = false;
      try { on = document.queryCommandState(b.dataset.cmd); } catch (e) { on = false; }
      b.classList.toggle('on', on);
    });
    var block = '';
    try { block = String(document.queryCommandValue('formatBlock') || '').toLowerCase(); } catch (e) { block = ''; }
    $('block-select').value = ['h1', 'h2', 'h3'].indexOf(block) !== -1 ? block : 'p';
  }
  document.addEventListener('selectionchange', function () {
    if (editor.contains(document.getSelection().anchorNode)) refreshToolbar();
  });

  // ---------- create / delete / export ----------
  $('new-doc-btn').addEventListener('click', function () {
    flushSave().then(function () {
      return api('POST', '/api/documents', { title: 'Untitled document', content: '<p></p>' });
    }).then(function (res) {
      return loadLists().then(function () {
        renderDoc(res.document);
        location.hash = '#/doc/' + res.document.id;
        $('doc-title').select();
      });
    }).catch(function (err) { toast(err.message, true); });
  });

  $('delete-btn').addEventListener('click', function () {
    if (!state.doc || !confirm('Delete "' + state.doc.title + '" for everyone? This cannot be undone.')) return;
    var id = state.doc.id;
    state.dirty = false;
    clearTimeout(state.timer);
    api('DELETE', '/api/documents/' + id).then(function () {
      location.hash = '';
      toast('Document deleted');
      return loadLists().then(showEmpty);
    }).catch(function (err) { toast(err.message, true); });
  });

  $('export-select').addEventListener('change', function (e) {
    var fmt = e.target.value;
    e.target.value = '';
    if (!fmt || !state.doc) return;
    var id = state.doc.id;
    flushSave().then(function () {
      var a = document.createElement('a');
      a.href = '/api/documents/' + id + '/export?format=' + fmt;
      document.body.appendChild(a);
      a.click();
      a.remove();
    });
  });

  // ---------- upload ----------
  $('upload-btn').addEventListener('click', function () {
    $('upload-input').value = '';
    $('upload-error').textContent = '';
    $('upload-dialog').showModal();
  });

  function validateFile(file) {
    if (!file) return 'Choose a file first.';
    var dot = file.name.lastIndexOf('.');
    var ext = dot === -1 ? '' : file.name.slice(dot).toLowerCase();
    if (ALLOWED_EXT.indexOf(ext) === -1) return 'Unsupported file type "' + (ext || 'no extension') + '". Supported types: .txt, .md, .docx.';
    if (file.size > MAX_UPLOAD_BYTES) return 'File is too large (' + (file.size / 1048576).toFixed(1) + ' MB). The limit is 2 MB.';
    if (file.size === 0) return 'The file is empty.';
    return null;
  }

  $('upload-submit').addEventListener('click', function () {
    var file = $('upload-input').files[0];
    var problem = validateFile(file);
    if (problem) { $('upload-error').textContent = problem; return; }
    var fd = new FormData();
    fd.append('file', file);
    $('upload-submit').disabled = true;
    flushSave().then(function () {
      return api('POST', '/api/documents/upload', fd, true);
    }).then(function (res) {
      $('upload-dialog').close();
      toast('Imported "' + res.document.title + '"');
      return loadLists().then(function () {
        renderDoc(res.document);
        location.hash = '#/doc/' + res.document.id;
      });
    }).catch(function (err) {
      $('upload-error').textContent = err.message;
    }).then(function () { $('upload-submit').disabled = false; });
  });

  // ---------- sharing ----------
  $('share-btn').addEventListener('click', function () {
    if (!state.doc) return;
    $('share-doc-title').textContent = state.doc.title;
    $('share-error').textContent = '';
    Promise.all([api('GET', '/api/documents/' + state.doc.id + '/shares'), api('GET', '/api/users')]).then(function (r) {
      renderShares(r[0].shares, r[1].users);
      $('share-dialog').showModal();
    }).catch(function (err) { toast(err.message, true); });
  });

  function renderShares(shares, users) {
    state.users = users || state.users;
    var list = $('share-list');
    list.textContent = '';
    var ownerLi = el('li');
    ownerLi.appendChild(el('span', 'who', state.me.name + ' (you)'));
    ownerLi.appendChild(el('span', 'badge owner', 'Owner'));
    list.appendChild(ownerLi);
    shares.forEach(function (s) {
      var li = el('li');
      li.appendChild(el('span', 'who', s.name + ' · ' + s.email));
      var sel = el('select');
      ['editor', 'viewer'].forEach(function (r) {
        var o = el('option', '', r === 'editor' ? 'Editor' : 'Viewer');
        o.value = r;
        if (r === s.role) o.selected = true;
        sel.appendChild(o);
      });
      sel.addEventListener('change', function () { share(s.email, sel.value); });
      var rm = el('button', 'btn danger', 'Remove');
      rm.type = 'button';
      rm.addEventListener('click', function () {
        api('DELETE', '/api/documents/' + state.doc.id + '/shares/' + s.userId).then(function (res) {
          renderShares(res.shares);
          loadLists();
        }).catch(function (err) { $('share-error').textContent = err.message; });
      });
      li.appendChild(sel);
      li.appendChild(rm);
      list.appendChild(li);
    });
    var userSel = $('share-user');
    userSel.textContent = '';
    var sharedIds = shares.map(function (s) { return s.userId; });
    var available = state.users.filter(function (u) { return sharedIds.indexOf(u.id) === -1; });
    available.forEach(function (u) {
      var o = el('option', '', u.name + ' (' + u.email + ')');
      o.value = u.email;
      userSel.appendChild(o);
    });
    if (!available.length) userSel.appendChild(el('option', '', 'Everyone already has access'));
    $('share-add-btn').disabled = !available.length;
  }

  function share(email, role) {
    $('share-error').textContent = '';
    return api('POST', '/api/documents/' + state.doc.id + '/shares', { email: email, role: role }).then(function (res) {
      renderShares(res.shares);
      loadLists();
    }).catch(function (err) { $('share-error').textContent = err.message; });
  }
  $('share-add-btn').addEventListener('click', function () { share($('share-user').value, $('share-role').value); });

  // ---------- history ----------
  var REASONS = { save: 'Saved', created: 'Created', imported: 'Imported', 'before-restore': 'Before restore', restored: 'Restored' };
  $('history-btn').addEventListener('click', function () {
    if (!state.doc) return;
    flushSave().then(function () { return api('GET', '/api/documents/' + state.doc.id + '/versions'); }).then(function (res) {
      var list = $('history-list');
      list.textContent = '';
      if (!res.versions.length) list.appendChild(el('li', 'muted', 'No snapshots yet. Press Save to keep one.'));
      res.versions.forEach(function (v, i) {
        var li = el('li');
        var info = el('div', 'info');
        info.appendChild(el('div', '', fmtTime(v.createdAt) + ' · ' + (REASONS[v.reason] || v.reason) + (v.createdBy ? ' by ' + v.createdBy : '') + (i === 0 ? ' (latest)' : '')));
        info.appendChild(el('div', 'preview', v.title + ': ' + (v.preview || '(empty)')));
        li.appendChild(info);
        if (state.doc.permissions.canEdit) {
          var b = el('button', 'btn', 'Restore');
          b.type = 'button';
          b.addEventListener('click', function () {
            api('POST', '/api/documents/' + state.doc.id + '/versions/' + v.id + '/restore').then(function (r) {
              $('history-dialog').close();
              renderDoc(r.document);
              toast('Version restored');
              loadLists();
            }).catch(function (err) { toast(err.message, true); });
          });
          li.appendChild(b);
        }
        list.appendChild(li);
      });
      $('history-dialog').showModal();
    }).catch(function (err) { toast(err.message, true); });
  });

  window.addEventListener('hashchange', function () {
    if (!state.me) return;
    var m = location.hash.match(/^#\/doc\/(\d+)$/);
    if (m && (!state.doc || state.doc.id !== Number(m[1]))) openDoc(Number(m[1]));
  });

  // ---------- boot ----------
  api('GET', '/api/demo-accounts').then(function (d) { state.demo = d; }).catch(function () { state.demo = null; }).then(function () {
    return api('GET', '/api/auth/me');
  }).then(function (res) {
    state.me = res.user;
    return startApp();
  }).catch(function () { showLogin(); });
})();

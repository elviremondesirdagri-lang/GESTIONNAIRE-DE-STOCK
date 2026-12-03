/* Mini-exécuteur de tests (aucune dépendance). */
(function () {
  var tests = [];
  window.test = function (name, fn) { tests.push({ name: name, fn: fn }); };

  window.eq = function (actual, expected, msg) {
    var a = JSON.stringify(actual), e = JSON.stringify(expected);
    if (a !== e) throw new Error((msg ? msg + ' — ' : '') + 'attendu ' + e + ', obtenu ' + a);
  };
  window.ok = function (cond, msg) { if (!cond) throw new Error(msg || 'condition fausse'); };
  /** Vérifie qu'une fonction lève une erreur (avec le code métier attendu, si fourni). */
  window.throws = function (fn, code, msg) {
    try { fn(); } catch (e) {
      if (code && e.code !== code) throw new Error((msg ? msg + ' — ' : '') + 'code attendu ' + code + ', obtenu ' + e.code + ' (' + e.message + ')');
      return e;
    }
    throw new Error((msg ? msg + ' — ' : '') + 'une erreur était attendue');
  };

  /** Vérifie qu'une promesse est rejetée (avec le code métier attendu, si fourni). */
  window.rejects = function (promise, code, msg) {
    return promise.then(function () { throw new Error((msg ? msg + ' — ' : '') + 'un rejet était attendu'); }, function (e) {
      if (code && e.code !== code) throw new Error((msg ? msg + ' — ' : '') + 'code attendu ' + code + ', obtenu ' + e.code + ' (' + e.message + ')');
      return e;
    });
  };

  window.addEventListener('load', function () {
    var out = document.getElementById('out'), pass = 0, fail = 0;
    // Les tests s'exécutent l'un après l'autre ; un test peut renvoyer une promesse (test asynchrone).
    var chain = Promise.resolve();
    tests.forEach(function (t) {
      chain = chain.then(function () {
        var li = document.createElement('li');
        var reussi = function () { pass++; li.innerHTML = '<span class="ok">✓</span> ' + GC.u.esc(t.name); out.appendChild(li); };
        var echec = function (e) {
          fail++;
          li.innerHTML = '<span class="ko">✗ ' + GC.u.esc(t.name) + '</span><pre>' + GC.u.esc((e && (e.stack || e.message)) || String(e)) + '</pre>';
          console.error(t.name, e);
          out.appendChild(li);
        };
        try {
          var r = t.fn();
          if (r && typeof r.then === 'function') return r.then(reussi, echec);
          reussi();
        } catch (e) { echec(e); }
      });
    });
    chain.then(function () {
      var s = document.getElementById('sum');
      s.className = 'sum ' + (fail ? 'ko' : 'ok');
      s.textContent = (fail ? '✗ ' : '✓ ') + pass + ' réussi(s), ' + fail + ' échoué(s) sur ' + tests.length + ' tests.';
      document.title = (fail ? 'ÉCHEC ' : 'OK ') + pass + '/' + tests.length;
    });
  });
})();

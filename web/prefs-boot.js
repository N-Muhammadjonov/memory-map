// Classic (blocking) script that runs before the app modules. It restores the saved interface
// preferences into localStorage and mirrors later changes back to the app, so theme, language,
// spelling and accessibility survive restarts even though each launch uses a new local address.
(function () {
  "use strict";
  var token = location.hash.slice(1);
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return;
  var ALLOWED = {
    "xotira-theme": 1, "xotira-lang": 1, "xotira-a11y": 1, "memorymap-spell-en": 1, "memorymap-spell-language": 1, "xotira-word-goal": 1,
    "xotira-graph-pill": 1, "xotira-home-dismissed": 1, "xotira-fsrs-v1": 1, "memorymap-note-wide": 1
  };
  function send(payload) {
    try {
      fetch("/api/ui-prefs", {
        method: "POST", keepalive: true, cache: "no-store",
        headers: {"Authorization": "Bearer " + token, "Content-Type": "application/json"},
        body: JSON.stringify(payload)
      }).catch(function () {});
    } catch (error) { /* preferences are optional */ }
  }
  try {
    var request = new XMLHttpRequest();
    request.open("GET", "/api/ui-prefs", false);
    request.setRequestHeader("Authorization", "Bearer " + token);
    request.send();
    if (request.status === 200) {
      var saved = JSON.parse(request.responseText).prefs || {};
      var unsent = {};
      Object.keys(ALLOWED).forEach(function (key) {
        if (typeof saved[key] === "string") localStorage.setItem(key, saved[key]);
        else if (localStorage.getItem(key) !== null) unsent[key] = localStorage.getItem(key);
      });
      if (Object.keys(unsent).length) send({set: unsent});
    }
  } catch (error) { return; }
  var setItem = Storage.prototype.setItem, removeItem = Storage.prototype.removeItem;
  Storage.prototype.setItem = function (key, value) {
    var result = setItem.apply(this, arguments);
    if (this === window.localStorage && ALLOWED[key] === 1) send({set: Object.fromEntries([[key, String(value)]])});
    return result;
  };
  Storage.prototype.removeItem = function (key) {
    var result = removeItem.apply(this, arguments);
    if (this === window.localStorage && ALLOWED[key] === 1) send({remove: [key]});
    return result;
  };
})();

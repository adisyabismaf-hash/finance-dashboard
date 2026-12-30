// Latar foto: satu lapisan foto + lapisan gelap/terang supaya teks tetap terbaca.
(function () {
  if (document.querySelector('.langit')) return;
  var box = document.createElement('div'); box.className = 'langit'; box.setAttribute('aria-hidden', 'true');
  var f = document.createElement('div'); f.className = 'foto';
  var l = document.createElement('div'); l.className = 'lapis';
  box.appendChild(f); box.appendChild(l);
  document.body.insertBefore(box, document.body.firstChild);
})();

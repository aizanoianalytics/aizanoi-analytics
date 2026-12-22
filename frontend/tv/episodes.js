/* "Research notes" links point at a closed <details>; browsers scroll to it but leave it closed. */
(function (root) {
  'use strict';
  var doc = root.document;
  function openTarget(hash) {
    var target = hash && hash.length > 1 ? doc.getElementById(hash.slice(1)) : null;
    if (target && target.tagName === 'DETAILS') target.open = true;
  }
  doc.addEventListener('click', function (event) {
    var link = event.target.closest('a[href^="#"]');
    if (link) openTarget(link.getAttribute('href'));
  });
  openTarget(root.location.hash);
})(globalThis);

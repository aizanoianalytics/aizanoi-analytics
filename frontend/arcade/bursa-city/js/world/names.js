// Real names are shown only for public places; private businesses keep their own name out of the game.
const PUBLIC = /^(amenity=(school|university|library|police|post_office|townhall|marketplace|place_of_worship|hospital)|leisure=(park|sports_centre)|railway=station|building=mosque|office=government)$/;
const PRIVATE = /(^| )özel (?!eğitim)|okulları|kolej|kurumları|hekim|hastanesi$|^(energy|tofaş|star park)|teraspark|çarşı|lojman|ek bina$/;
const STATE_HOSPITAL = /eğitim ve araştırma|devlet|şehir hastanesi/;

export function publicPlace(label, tag) {
  if (!label || !PUBLIC.test(tag)) return false;
  const name = label.toLocaleLowerCase('tr');
  return STATE_HOSPITAL.test(name) || !PRIVATE.test(name);
}
